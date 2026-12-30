import multiprocessing
from multiprocessing.connection import Connection
import os
# import pickle
from typing import Callable, Any
import websocket
import threading
import queue
import ssl
from _message import TelemetryMessage, WebsocketResponse
from _utils import AtomicCounter, AtomicDict, safe_unpack
import sys
import socket
import struct
from _logger import log


class TelemetryClientWebsocketProxy:
    """Proxy for TelemetryClientWebsocketManager"""
    def __init__(self,
                 url: str,
                 verbose: bool,
                 max_reconnect_attempts: int = 1,
                 max_resend_attempts: int = 1,
                 ws_rcv_timeout: int = 10,
                 optimal_msg_size_bytes: int = 1024 * 64,
                 use_subproc: bool = False,
                 auth: str = ""):

        self._tcwm: TelemetryClientWebsocketManager | Connection
        self._tcwm_res_queue: queue.Queue | None

        # Handle for unsolicited/push messages - intended to be reassigned by proxy owner
        self.on_unsolicited_message: Callable[[TelemetryMessage], TelemetryMessage] = lambda msg: msg

        # Create the underlying TelemetryClientWebsocketManager for which this class instance will serve as a proxy to
        tcwm = TelemetryClientWebsocketManager(url, verbose, max_reconnect_attempts, max_resend_attempts,
                                               ws_rcv_timeout, optimal_msg_size_bytes, auth)

        # If the 'use subprocess' flag was passed as true, start a new process and set the target to the interprocess
        # communication event loop of the tcwm, and open a multiprocessing connection pipe between the current process
        # and the new process. Subsequent access to the underlying tcwm will be facilitated through the conn pipe rather
        # than through the tcwm directly
        if use_subproc:
            parent_conn, child_conn = multiprocessing.Pipe()
            multiprocessing.Process(target=tcwm.start_ipc_event_loop, args=(child_conn,), daemon=True).start()
            self._tcwm = parent_conn
            self._tcwm_res_queue = queue.Queue()
            threading.Thread(target=self._start_ipc_res_loop, daemon=True).start()
        else:
            # Direct, process-internal, access to the tcwm
            self._tcwm = tcwm
            self._tcwm.on_unsolicited_message = self.on_unsolicited_message
            self._tcwm_res_queue = None

    def __del__(self):
        # If this TelemetryClientWebsocketProxy instance is being deallocated, and the underlying
        # TelemetryClientWebsocketManager is a process connection pipe rather than an actual instance of
        # TelemetryClientWebsocketManager, ensure the event loop on the other end of the process pipe is exited
        # gracefully by sending a null message through the pipe
        if isinstance(self._tcwm, multiprocessing.connection.Connection):
            self._tcwm.send(...)

    def _start_ipc_res_loop(self):
        # Type checking for the linter
        if not isinstance(self._tcwm, Connection) or not isinstance(self._tcwm_res_queue, queue.Queue):
            return

        while True:
            try:
                msg = self._tcwm.recv()
                if msg is ...:
                    break
                if isinstance(msg, tuple) and len(msg) >= 1 and isinstance(getattr(self, f"_{msg[0]}"), Callable):
                    fn_name, fn_args = safe_unpack(msg, n_expected=2)
                    if fn_args is not None:
                        getattr(self, f"_{fn_name}")(*fn_args)
                    else:
                        getattr(self, f"_{fn_name}")()
                else:
                    self._tcwm_res_queue.put(msg)

            except (EOFError, Exception) as e:
                log.error(e)
                break

    def startup(self, n_connections: int):
        """Proxy method for TelemetryClientWebsocketManager.startup(self)"""
        if isinstance(self._tcwm, multiprocessing.connection.Connection):
            self._tcwm.send(("startup", (n_connections,)))
            return self._tcwm_res_queue.get()
        else:
            return self._tcwm.startup(n_connections)

    def send(self, msg: TelemetryMessage) -> bool:
        """Proxy method for TelemetryClientWebsocketManager.send(self, msg)"""
        if isinstance(self._tcwm, multiprocessing.connection.Connection):
            self._tcwm.send(("send", (msg,)))
            return self._tcwm_res_queue.get()
        else:
            return self._tcwm.send(msg)

    def teardown(self) -> bool:
        """Proxy method for TelemetryClientWebsocketManager.teardown(self)"""
        if isinstance(self._tcwm, multiprocessing.connection.Connection):
            self._tcwm.send(("teardown",))
            return self._tcwm_res_queue.get()
        else:
            return self._tcwm.teardown()

    def is_running(self) -> bool:
        """Proxy method for TelemetryClientWebsocketManager.is_running(self)"""
        if isinstance(self._tcwm, multiprocessing.connection.Connection):
            self._tcwm.send(("is_running",))
            return self._tcwm_res_queue.get()
        else:
            return self._tcwm.is_running()

    def _on_unsolicited_message(self, msg: TelemetryMessage):
        res_msg = self.on_unsolicited_message(msg)

        if res_msg is None:
            return

        if isinstance(self._tcwm, multiprocessing.connection.Connection):
            self._tcwm.send(("send", (res_msg,)))
            self._tcwm.recv()  # discard subsequent rcv response
        else:
            self._tcwm.send(res_msg)

class TelemetryClientWebsocketManager:
    def __init__(self,
                 url: str,
                 verbose: bool,
                 max_reconnect_attempts: int,
                 max_resend_attempts: int,
                 ws_rcv_timeout: int,
                 optimal_msg_size_bytes: int,
                 auth: str):
        self.ipc_pipe = None
        self._url = url
        self._auth = auth
        self._use_tls = url.startswith("wss")
        self._verbose = verbose
        self._max_reconnect_attempts = max_reconnect_attempts
        self._max_resend_attempts = max_resend_attempts
        self._ws_rcv_timeout = ws_rcv_timeout
        self._optimal_msg_size_bytes = optimal_msg_size_bytes
        self._n_reconnect_attempts = AtomicCounter()
        self._msg_counter = AtomicCounter()
        self._n_active_connections = AtomicCounter()
        self._chan_msg_counter_dict: AtomicDict[str, AtomicCounter] = AtomicDict()
        self._ws_status_dict: AtomicDict[int, tuple[bool, bool, Any]] = AtomicDict()
        self._ws_msg_queue_dict: AtomicDict[int, queue.Queue] = AtomicDict()
        self._ws_last_pending_msg_dict: AtomicDict[int, TelemetryMessage | None] = AtomicDict()
        self._ws_ack_queue_dict: AtomicDict[int, queue.Queue] = AtomicDict()
        self._chan_ws_queue_dict: AtomicDict[str, tuple[int, AtomicCounter]] = AtomicDict()
        self._broken_chan_dict: AtomicDict[str, bool] = AtomicDict()
        self._did_terminate = False
        self._is_running = False
        self._msg_queue: queue.Queue = None

    def __del__(self):
        self.teardown()

    def startup(self, n_connections: int):
        # Initialize msg queue
        self._msg_queue = queue.Queue()

        # Open websockets
        for _ in range(n_connections):
            self._open_websocket()

        # Start message event loop
        threading.Thread(target=self._start_msg_event_loop, daemon=True).start()

    def send(self, msg: TelemetryMessage) -> bool:
        if self._is_running:
            self._msg_queue.put(msg)
        return self._is_running

    def teardown(self) -> bool:
        if self._is_running:
            # Placing anything in the msg queue other than an instance of TelemetryMessage will close all connections
            # and terminate all event loops
            self._did_terminate = True
            self._msg_queue.put(None)
        return self._is_running

    def is_running(self) -> bool:
        return self._is_running

    def on_unsolicited_message(self, msg: TelemetryMessage) -> str:
        return ""  # This function is intended to be reassigned as a hook

    def start_ipc_event_loop(self, pipe: Connection):
        self.ipc_pipe = pipe
        # Interprocess communication event loop - waits for incoming messages on a process pipe which are all assumed
        # to be calls to the class instance methods, then executes the indicated method and returns the result through
        # the process pipe.
        # This function is intended to only be called externally, and executed on a subprocess.
        # Start event loop
        while True:
            msg = pipe.recv()  # blocks thread until a message comes through the process pipe

            # If the message is anything except a string (name of instance method to be called, presumably) or a tuple
            # with the method name in the first abs_pos, and method args (tuple) in the second abs_pos, assume the
            # message is a signal to close the event loop.
            if not isinstance(msg, str):
                if not isinstance(msg, tuple) or len(msg) == 0 or not isinstance(msg[0], str):
                    pipe.send(...)
                    break
                if len(msg) > 1 and not isinstance(msg[1], tuple):
                    pipe.send(...)
                    break

            fn_name, fn_args = safe_unpack(msg, n_expected=2)

            if fn_args is not None:
                fn_result = getattr(self, fn_name)(*fn_args)
            else:
                fn_result = getattr(self, fn_name)()

            # Pipe the result of the function call back to the parent end of the pipe
            pipe.send(fn_result)

    def _log_teardown_error_msg(self):
        log.error(f"Client connection to telemetry server has been completely lost. Connection failure(s):")
        item_no = 0
        for ws_id, ws_status in self._ws_status_dict.items():
            log.error(f"socket: {ws_id}")
            log.error(f"error: {ws_status[-1]}")
            dropped_msg = self._ws_last_pending_msg_dict.get(ws_id)
            if dropped_msg is not None:
                log.error(f"failed trying to send data on channel: '{next(dropped_msg.data()).channel}'")
            msg_queue = self._ws_msg_queue_dict.get(ws_id)
            if msg_queue is not None:
                log.error(f"number of messages dropped: {self._ws_msg_queue_dict.get(ws_id).qsize()}")
            if item_no < len(self._ws_status_dict) - 1:
                log.error("")
            item_no += 1

    def _open_websocket(self, old_ws: websocket.WebSocketApp = None):

        print(self._url)
        print('auth', self._auth)
        # Create new websocket if needed
        ws = websocket.WebSocketApp(
            self._url,
            header={"Sec-WebSocket-Protocol": f"json{',' + self._auth if self._auth else ''}"},
            on_open=self._on_open,
            on_message=self._on_message,
            on_close=self._on_close,
            on_error=self._on_error)

        # Create a new queue to deliver messages to this websocket and store it in the ws msg queue dict
        self._ws_msg_queue_dict.set(id(ws), queue.Queue())

        # Create a new queue to deliver acknowledgements to this websocket and add it to the websocket ack queue dict
        self._ws_ack_queue_dict.set(id(ws), queue.Queue())

        # Create status entry in the websocket status dict to keep track of the status of this websocket
        self._ws_status_dict.set(id(ws), (False, False, None))  # (is_connected, is_terminated, error)

        ws_run_kwargs = {"sockopt": [(socket.SOL_SOCKET, socket.SO_RCVTIMEO,
                                      struct.pack("ll", self._ws_rcv_timeout, 0))]}

        # Resolve ssl (tls) context if tls is enabled and path to ssl certificate is set
        if self._use_tls:
            verify_ssl_cert_file = os.getenv("GE_SSL_CERT_FILE")
            if bool(verify_ssl_cert_file):
                ssl_context = ssl.create_default_context()
                ssl_context.load_verify_locations(cafile=verify_ssl_cert_file)
                ws_run_kwargs["sslopt"] = {"context": ssl_context}

        # Start websocket
        threading.Thread(target=ws.run_forever, kwargs=ws_run_kwargs, daemon=True).start()

    def _start_msg_event_loop(self):
        self._is_running = True

        # Enter event loop
        while True:
            msg = self._msg_queue.get()  # Blocks thread until a message is available

            # If the message is anything except a telemetry message, terminate connection(s) and exit event loops.
            # Also perform the same behavior if the 'terminate' flag was set
            if not isinstance(msg, TelemetryMessage) or self._did_terminate is True:
                for ws_id, msg_queue in self._ws_msg_queue_dict.items():
                    self._ws_msg_queue_dict.get(msg_queue).put(None)
                break

            # For telemetry that is being sent over the bus and therefor does not belong to any channel, bypass
            # the below logic and forward the message straight to a websocket message queue
            if msg.api_opcode == msg.API_OPCODE_BUSMSG:
                _, first_ws_msg_queue = next(iter(self._ws_msg_queue_dict.items()))
                first_ws_msg_queue.put(msg)
                continue

            # Unpack telemetry data, collect channels, and apply order numbers
            chan_data_chunks_dict = {}
            for data in msg.data():

                # Ensure the channel for this data is not broken
                if self._broken_chan_dict.get(data.channel) is True:
                    continue

                # Increment the message counter for this channel and assign the order/count number to the data obj
                chan_msg_counter = self._chan_msg_counter_dict.get_or_create(data.channel, lambda: AtomicCounter())
                chan_msg_count = chan_msg_counter.increment()
                data.channel_msg_no = chan_msg_count

                # Ensure there is an entry in the chunks dict and calculate the current chunk byte size and len
                chan_data_chunks_dict[data.channel] = chan_data_chunks_dict.get(data.channel, [[]])
                curr_chunk_bsize = sys.getsizeof(chan_data_chunks_dict[data.channel][-1])
                curr_chunk_len = len(chan_data_chunks_dict[data.channel][-1])

                # Split data off into another chunk (list) if the current chunk exceeds the optimal msg size
                if sys.getsizeof(data) + curr_chunk_bsize > self._optimal_msg_size_bytes and curr_chunk_len != 0:
                    chan_data_chunks_dict[data.channel].append([data])
                else:
                    chan_data_chunks_dict[data.channel][-1].append(data)

            # Iterate through data chunks and place them in the websocket message queues
            for chan, data in chan_data_chunks_dict.items():
                for chunk in data:
                    if len(chunk) == 0:
                        continue

                    # Check if there is a websocket message queue that is already processing data for this channel
                    ws_msg_queue_id, n_chan_msgs = safe_unpack(self._chan_ws_queue_dict.get(chan), n_expected=2)

                    # If there is an entry for this channel in the dict, but number of channel messages is zero,
                    # or the websocket message queue for this channel is no longer available, delete the entry and
                    # proceed as if there is no entry for this channel in the dict
                    if n_chan_msgs == 0:
                        self._chan_ws_queue_dict.delete(chan)
                        ws_msg_queue_id = None

                    # Find the least busy websocket message queue if no queue is currently processing data for this
                    # channel
                    if ws_msg_queue_id is None or n_chan_msgs == 0:
                        min_queue_size = None
                        for ws_id, msg_queue in self._ws_msg_queue_dict.items():

                            # Check status of this websocket to ensure it has not been terminated
                            is_connected, is_terminated, error = self._ws_status_dict.get(ws_id)
                            if is_terminated is True:
                                continue

                            # Compare this websocket message queue size with the smallest size found so far
                            if min_queue_size is None or min_queue_size > msg_queue.qsize():
                                ws_msg_queue_id = ws_id
                                min_queue_size = msg_queue.qsize()
                            if min_queue_size == 0:
                                break

                    # Update the channel websocket message queue dictionary to indicate that this channel is being
                    # processed under the message queue derived above
                    if n_chan_msgs is None or n_chan_msgs == 0:
                        self._chan_ws_queue_dict.set(chan, (ws_msg_queue_id, AtomicCounter(1)))
                    else:
                        self._chan_ws_queue_dict.get(chan)[1].increment()

                    # Wrap this data in a new, separate telemetry message
                    new_msg = TelemetryMessage(proj=msg.proj, inst=msg.inst, data=chunk, api_opcode=msg.api_opcode,
                                               info=msg.info)

                    # Increment message counter and assign the current message number to this message
                    new_msg.msg_no = self._msg_counter.increment() - 1

                    # Add telemetry message for this channel to the target websocket message queue
                    self._ws_msg_queue_dict.get(ws_msg_queue_id).put(new_msg)

        # Event loop exited
        # Perform clean up operations and reset variables
        self._is_running = False

    def _start_ws_msg_event_loop(self, ws: websocket.WebSocketApp,
                                 ws_msg_queue: queue.Queue,
                                 ws_ack_queue: queue.Queue):
        retry_msg = None
        retry_count = 0
        is_ws_conn_terminated = lambda: self._ws_status_dict.get(id(ws))[1]

        while not is_ws_conn_terminated():
            msg = retry_msg or ws_msg_queue.get()  # Blocks thread until a message is available

            # Set new message as last message for tracking and recovery purposes
            self._ws_last_pending_msg_dict.set(id(ws), msg)

            # If the message is anything except a telemetry message, terminate connection and exit event loop.
            # Also perform the same behavior if the 'terminate' flag was set
            if not isinstance(msg, TelemetryMessage) or self._did_terminate:
                ws.close()
                break

            # Get channel for this message from the telemetry data chunks
            # (note: all data chunks in the telemetry message are guaranteed to have the same channel at this point)
            msg_chan = getattr(next(msg.data(), None), 'channel', None)

            # Ensure this channel is not broken
            if self._broken_chan_dict.get(msg_chan) is True:
                continue

            try:
                # Send telemetry message
                ws.send(msg.to_jsonstr())
                log.debug(f"(client) WebSocket message sent [channel: {msg_chan}] [num: {msg.msg_no}]")

                # Wait for a response for THIS message
                res: WebsocketResponse = None
                while res is None or res.res_no != msg.msg_no:
                    res = ws_ack_queue.get(timeout=self._ws_rcv_timeout)

                # Ensure successful response
                if res.status != WebsocketResponse.STATUS_CODE_OK:
                    raise Exception(res.text)

                # Decrement msg count for this chan in this queue
                if self._chan_msg_counter_dict.get(msg_chan) is not None:
                    self._chan_ws_queue_dict.get(msg_chan)[1].decrement()

                # Rezero retry variables and last pending message dictionary for this websocket
                retry_msg = None
                retry_count = 0
                self._ws_last_pending_msg_dict.set(id(ws), None)
            except Exception as e:
                # If this websocket connection has been terminated, do not proceed. Recovery operations, if possible,
                # will take place in a proxy ws queue via a dead letter queue transfer
                if is_ws_conn_terminated():
                    break

                # Treat all exceptions as errors and try to resend the message if the max resend attempts permits
                if self._max_resend_attempts > retry_count:
                    retry_msg = msg
                    retry_count += 1
                    continue
                elif msg_chan is not None:
                    # Max resend attempts reached
                    # Consider the data pipeline for this channel broken and add entry for this channel in the broken
                    # channels dictionary
                    self._broken_chan_dict.set(msg_chan, True)
                    err = "Server took to long to respond." if isinstance(e, queue.Empty) else str(e)
                    log.error(f"(client) Broken channel error: failed to transmit telemetry data on channel, "
                              f"'{msg_chan}' after {self._max_resend_attempts + 1} attempt(s). Reason: {err}")
                else:
                    log.error(e)

    def _attach_to_proxy_ws_msg_queue(self, dead_ws_id: int, dead_ws_msg_queue: queue.Queue):
        # This method is only called when a websocket connection has been terminated and still has messages to deliver
        # yet left in its queue.
        # Splicing the dead websocket message queue directly to another websocket message queue, bypassing the
        # preprocessing message queue, is necessary/easier in order to maintain the send-order of messages with
        # respect to their channels.
        # Find the most suitable websocket msg queue that has not been terminated to splice this dead msg queue with
        min_queue_size = None
        proxy_ws_msg_queue = None
        for ws_id, ws_msg_queue in self._ws_msg_queue_dict.items():

            # Check status of this websocket to ensure it has not been terminated
            is_connected, is_terminated, error = self._ws_status_dict.get(ws_id)
            if is_terminated is True:
                continue

            # Compare this websocket message queue size with the smallest size found so far
            if min_queue_size is None or min_queue_size > ws_msg_queue.qsize():
                proxy_ws_msg_queue = ws_msg_queue
                min_queue_size = ws_msg_queue.qsize()
            if min_queue_size == 0:
                break

        # Ensure a suitable proxy message queue was found. If none was found, it would mean all websocket connections
        # have been terminated and we should send a closeout message to shut down the websocket manager
        if proxy_ws_msg_queue is None:
            # Shutdown websocket manger
            self._log_teardown_error_msg()
            self.teardown()
            return

        # Check for potential dropped message that was the last item to be pulled from the dead_ws_msg_queue
        dropped_msg = self._ws_last_pending_msg_dict.get(dead_ws_id)

        # Splice the dead message queue to the proxy message queue via msg event loop
        while True:
            msg = dropped_msg or dead_ws_msg_queue.get()  # Blocks thread until a message is available
            dropped_msg = None

            # If the message is anything except a telemetry message, exit the event loop.
            # Also perform the same behavior if the 'terminate' flag was set
            if not isinstance(msg, TelemetryMessage) or self._did_terminate:
                break

            # Move message to proxy queue
            proxy_ws_msg_queue.put(msg)

    def _on_open(self, ws):
        log.debug(f"(client) WebSocket connection opened [socket: {id(ws)}]")

        # Get current websocket status
        was_connected, is_terminated, error = self._ws_status_dict.get(id(ws))

        # Update websocket status and increment active connections counter
        self._ws_status_dict.set(id(ws), (True, False, None))  # (is_connected, is_terminated, error)
        self._n_active_connections.increment()

        # Get the websocket msg & ack queues to pass to the run loop
        ws_msg_queue = self._ws_msg_queue_dict.get(id(ws))
        ws_ack_queue = self._ws_ack_queue_dict.get(id(ws))

        # Open new thread for websocket event loop
        threading.Thread(target=self._start_ws_msg_event_loop,
                         args=(ws, ws_msg_queue, ws_ack_queue),
                         daemon=True).start()

    def _on_message(self, ws, message):
        log.debug(f"(client) WebSocket message received: {message}")

        # Parse response message
        try:
            # Check and parse this message as a websocket response
            res = WebsocketResponse.from_jsonstr(message)
            # Add message to the rcv/ack queue to notify the event loop for this websocket that
            # a response has been received
            self._ws_ack_queue_dict.get(id(ws)).put(res)
        except (KeyError, AttributeError):
            # Check and parse this message as an unsolicited telemetry message
            msg = TelemetryMessage.from_jsonstr(message)
            self._on_unsolicited_message(msg)
        except Exception:
            log.warn(f'Received message with an unknown format: {message}')

    def _on_unsolicited_message(self, msg: TelemetryMessage):
        # Check if we are outside the main process. This fact is knowable by checking if we have an ipc pipe
        if isinstance(self.ipc_pipe, Connection):
            # Send a message through the ipc pipe back to the parent process to notify them that we have
            # received an unsolicited message
            self.ipc_pipe.send(('on_unsolicited_message', (msg,)))
        else:
            # We are in the main process. Call traditional callback handle counterpart
            self.on_unsolicited_message(msg)

    def _on_close(self, ws, close_status_code, close_msg):

        # Get current websocket status
        was_connected, is_terminated, error = self._ws_status_dict.get(id(ws))
        will_reconnect = False

        # Decrement active connections if this websocket had a connection opened
        if was_connected:
            self._n_active_connections.decrement()

        # If the websocket manager has not yet been terminated, try to reestablish a new websocket connection if max
        # reconnect attempts was not exceeded
        if not self._did_terminate and self._n_reconnect_attempts.value() < self._max_reconnect_attempts:
            self._n_reconnect_attempts.increment()
            self._ws_status_dict.set(id(ws), (False, is_terminated, error))
            self._open_websocket()
            will_reconnect = True

        # Update this websocket's status as terminated
        self._ws_status_dict.set(id(ws), (False, True, error))

        # Log websocket closure info
        if not self._did_terminate and will_reconnect == False:
            log.warn(f"(client) WebSocket connection closed unexpectedly [socket: {id(ws)}] [code: {close_status_code}]"
                     f" [error: '{close_msg or error or 'An unknown error has occurred'}']."
                     f" {self._n_active_connections.value()} active connection(s) remain.")
        elif not self._did_terminate:
            log.info(f"(client) WebSocket connection closed unexpectedly [socket: {id(ws)}]. "
                     f"Attempting to reconnect.")
        else:
            log.debug(f"(client) WebSocket connection closed [socket: {id(ws)}]")

        # If there were any messages left in the queue for this websocket, they need to be reallocated to another
        # websocket message queue
        dead_ws_msg_queue = self._ws_msg_queue_dict.get(id(ws))
        if dead_ws_msg_queue.qsize() > 0:
            threading.Thread(target=self._attach_to_proxy_ws_msg_queue,
                             args=(id(ws), dead_ws_msg_queue),
                             daemon=True).start()

    def _on_error(self, ws, error):
        # Get current websocket status
        is_connected, is_terminated, dated_error_if_any = self._ws_status_dict.get(id(ws))

        # Update error status of websocket
        self._ws_status_dict.set(id(ws), (is_connected, is_terminated, error))
        log.info(f"(client) WebSocket error: '{error}' [socket: {id(ws)}]")
