"""#Functions to send data to the greeneyes web app"""

import threading
import queue
from datetime import datetime
import numpy as np
import websocket
import time
import warnings
from multiprocessing import Process, Pipe
from _utils import http_post, http_get, http_delete, url_maker, exception_handled, safe_unpack, get_caller_id
from _utils import safe_parse_json
from _tcwm import TelemetryClientWebsocketProxy
from _message import TelemetryMessage
from _schema import TelemetryData, Project, Instance
from typing import Any, Callable, Iterable, Union, Tuple, List, Dict, Set
from _logger import log

_Value = Union[int, float, str, bool, bytes, datetime, np.ndarray]
_Tag = Union[int, str, bool, None]
_State = Dict[str, Union[int, str, bool, None]]
_ValueOrList = Union[_Value, List[_Value]]
_TagOrList = Union[_Tag, List[_Tag]]
_StateOrList = Union[_State, List[_State]]
_StrOrList = Union[str, List[str]]


class Telemetry:
    LOGLVL_SUPRESS = 0x0
    LOGLVL_ERRORS = 0x1
    LOGLVL_INFO = 0x2
    LOGLVL_DEBUG = 0x3

    def __init__(self):
        self._targ_host: str = None
        self._targ_port: int = None
        self._targ_proj: Project = None
        self._targ_inst: Instance = None
        self._targ_token: str = None
        self._targ_tls_enabled: bool = None
        self._targ_auth: str = None
        self._targ_err: str = None
        self._tcwp: TelemetryClientWebsocketProxy = None
        self._err_ledger: Dict[str, int] = {}
        self._hook_dict: Dict[str, Callable[[str], str]] = {}
        self._capture_status_dict: Dict[str, int] = {}
        self._throttle_status_dict: Dict[str, (datetime | None, int | None)] = {}
        self._log_level = Telemetry.LOGLVL_INFO
        self._log_allows_duplicates = False

    def set_log_level(self, level: int, duplicates_allowed: bool = False):
        if level == Telemetry.LOGLVL_SUPRESS:
            self._log_level = level
        elif level == Telemetry.LOGLVL_ERRORS:
            self._log_level = level
        elif level == Telemetry.LOGLVL_INFO:
            self._log_level = level
        elif level == Telemetry.LOGLVL_DEBUG:
            self._log_level = level
        else:
            self.log_if_needed(debug=f"Attempted to set unknown log level: {level}. Using {self._log_level} instead.")

        self._log_allows_duplicates = duplicates_allowed

    def log_if_needed(self, info: str = None, err: str | Exception = None, debug: str = None):
        if err is not None and self._log_level >= Telemetry.LOGLVL_ERRORS:
            warnings.warn(err)
        elif info is not None and self._log_level >= Telemetry.LOGLVL_INFO:
            print(info)
        elif debug is not None and self._log_level == Telemetry.LOGLVL_DEBUG:
            print(debug)

    def validate_targ(self, host: str = None, port: int = None, use_tls=False, code: str = None,
                      auth: str = None, check_ping=False, check_websocket=False):
        host = self._targ_host if host is None else host
        port = self._targ_port if port is None else port
        use_tls = self._targ_tls_enabled if use_tls is None else use_tls
        code = self._targ_token if code is None else code
        auth = self._targ_auth if auth is None else auth
        ws = self._tcwp

        if not all(val is not None for val in [host, port, use_tls]):
            raise Exception("Target not set.")

        if check_websocket and (ws is None or ws.is_running() is False):
            raise Exception("WebSocket connection not established to telemetry target.")
        # elif check_websocket and ws.is_running() is False:
        #     ws_err = ws.
        #     if ws.handshake_completed:
        #         raise Exception(f"Lost WebSocket connection to telemetry target. [{ws_err or 'User terminated'}]")
        #     elif ws.last_error_encountered is not None:
        #         raise Exception(f"Could not establish WebSocket connection to telemetry target. [{ws_err}]")

        if check_ping:
            ping_url = url_maker("http", use_tls, host, port, "/ping", code)
            ping_res = http_get(ping_url, auth=auth)
            if ping_res.status_code != 200:
                raise Exception(f"Could not connect to telemetry target. [{ping_res.text}].")

    def set_target(self,
                   proj: str,
                   inst: str,
                   iteration: int = None,
                   host: str = "localhost",
                   port: int = 8000,
                   code: str = None,
                   use_tls: bool = False,
                   auth: str = None,
                   use_subproc: bool = False):
        # TODO: probably should split this method up into three separate methods: 1) set_target, 2) set_project,
        #  3) set_instance

        self.unset_current_target()

        try:
            self.validate_targ(host=host, port=port, use_tls=use_tls, code=code, auth=auth, check_ping=True)
        except Exception as e:
            self.log_if_needed(err=f"Failed to connect to telemetry target. Reason: {e}")
            return

        # Create request to check if project exists
        get_proj_url = url_maker("http", use_tls, host, port, f"/projects/{proj}", code)
        get_proj_res = http_get(get_proj_url, auth=auth)

        if get_proj_res.status_code == 200:
            # Project found
            proj_obj = Project.from_json(get_proj_res.json().get("data"))
        elif get_proj_res.status_code == 404:
            # Project does not yet exist; create it
            new_proj = Project(name=proj)
            create_proj_url = url_maker("http", use_tls, host, port, "/projects", code)
            create_proj_res = http_post(create_proj_url, payload=new_proj.to_json(), auth=auth)

            if create_proj_res.status_code != 200:
                res_json = safe_parse_json(from_response=create_proj_res, default={})
                log.error(f"Failed to connect to telemetry target. Reason: {res_json.get('message', res_json)}")
                return
            else:
                proj_obj = Project.from_json(create_proj_res.json().get("data"))
        else:
            # Server error

            res_json = safe_parse_json(from_response=get_proj_res, default={})
            log.error(f"Failed to connect to telemetry target. Reason: {res_json.get('message', res_json)}")
            return

        print('project verified')

        # Check if user wants to set a specific instance as the target
        if iteration is not None:
            # Create request to check if an instance with this name and iteration number exists
            get_inst_list_url = url_maker("http", use_tls, host, port, f"/projects/{proj}/instances", code, name=inst,
                                          iteration=iteration)
            get_inst_list_res = http_get(get_inst_list_url, auth=auth)

            if get_inst_list_res.status_code == 200:
                # Parse instances from response data
                inst_list = [Instance.from_json(item) for item in get_inst_list_res.json().get("data")]
                specified_inst = next(iter(inst_list), None)

                if specified_inst is not None:
                    inst_obj = specified_inst
                else:
                    log.error(f"Failed to connect to telemetry target. Reason: iteration ({iteration}) not found for"
                              f" instance ({inst})")
                    return
            else:
                res_json = safe_parse_json(from_response=get_proj_res, default={})
                log.error(f"Failed to connect to telemetry target. Reason: {res_json.get('message', res_json)}")
                return
        else:
            # Create request to check if any instance iterations exist with the specified instance name
            get_inst_list_url = url_maker("http", use_tls, host, port, f"/projects/{proj}/instances", code, name=inst,
                                          order_by="iteration", descending=True, limit=1)
            get_inst_list_res = http_get(get_inst_list_url, auth=auth)

            print('here 1')
            if get_inst_list_res.status_code == 200:
                inst_list = [Instance.from_json(item) for item in get_inst_list_res.json().get("data")]
                prev_inst = next(iter(inst_list), None)

                print('here 2')

                if prev_inst is not None:
                    # A previous iteration of this instance exists; if it is not a persistent instance, it needs to be
                    # deleted at this point since a new iteration is about to be created
                    print('here 3')

                    if prev_inst.persistent is False:
                        delete_inst_url = url_maker("http", use_tls, host, port, f"/projects/{proj}/instances", code,
                                                    name=inst)
                        delete_inst_res = http_delete(delete_inst_url, auth=auth)
                        print(delete_inst_res.text)
                        print('here 4')

                        if delete_inst_res.status_code != 200:
                            res_json = safe_parse_json(from_response=delete_inst_res, default={})
                            log.error(f"Failed to connect to telemetry target."
                                      f" Reason: {res_json.get('message', res_json)}")

                            print('here 5')

                            return

            # Create request to create new instance
            # TODO: persistent param in instance object should be dynamic
            new_inst = Instance(name=inst, persistent=False)
            create_inst_url = url_maker("http", use_tls, host, port, f"/projects/{proj}/instances", code)
            create_inst_res = http_post(create_inst_url, payload=new_inst.to_json(), auth=auth)

            if create_inst_res.status_code != 200:
                res_json = safe_parse_json(from_response=create_inst_res, default={"message": create_inst_res.text})
                log.error(f"Failed to connect to telemetry target. Reason: {res_json.get('message')}")
                return
            else:
                inst_obj = Instance.from_json(create_inst_res.json().get("data"))

        # Everything checks out with the target, project, and instance. Set variables
        self._targ_host = host
        self._targ_port = port
        self._targ_proj = proj_obj
        self._targ_inst = inst_obj
        self._targ_token = code
        self._targ_auth = auth
        self._targ_tls_enabled = use_tls

        # Create a TelemetryClientWebsocketProxy and establish the websocket connections
        self._tcwp = TelemetryClientWebsocketProxy(
            url=url_maker("ws", use_tls, host, port, f"/projects/{proj}/instances/{inst_obj.id}/telemetry/incoming",
                          code),
            verbose=True,
            max_resend_attempts=0,
            use_subproc=use_subproc,
            auth=auth)
        # TODO: number of connections used by the telemetry client websocket proxy should be dynamic
        self._tcwp.startup(n_connections=1)
        self._tcwp.on_unsolicited_message = self._on_push_message

        inst_telemetry_url = url_maker("http", use_tls, host, port, f"projects/{proj}/instances/{inst_obj.id}/telemetry")
        log.info(f"Telemetry available at: {inst_telemetry_url}")

    def unset_current_target(self):
        self._targ_host = None
        self._targ_port = None
        self._targ_proj = None
        self._targ_token = None
        self._targ_auth = None
        self._targ_tls_enabled = None
        self._err_ledger = {}
        self._hook_dict: Dict[str, Callable[[str], str]] = {}
        self._capture_status_dict = {}
        self._throttle_status_dict = {}

        if self._tcwp is not None:
            self._tcwp.teardown()
            self._tcwp = None

    def get_projects(self, name: str = None):
        pass

    def set_project(self):
        pass

    def set_state(self, name: str, value):
        pass

    def send(self,
             channel: _StrOrList = None,
             value: _ValueOrList = None,
             tag: _TagOrList = None,
             override_state: _StateOrList = None,
             computable: Callable[[Any, Any], Union[_ValueOrList,
                                                    Tuple[_ValueOrList, _TagOrList],
                                                    Tuple[_StrOrList, _ValueOrList, _TagOrList],
                                                    Tuple[_StrOrList, _ValueOrList, _TagOrList, _StateOrList]]] = None,
             computable_args: List[Any] = None,
             computable_kwargs: Dict[str, Any] = None,
             passthrough: bool = False,
             throttle_ms: int = None,
             throttle_n: int = None):

        def parse_telemetry_data(_channel: _StrOrList,
                                 _value: _ValueOrList,
                                 _tag: _TagOrList,
                                 _override_state: _StateOrList) -> List[TelemetryData]:

            _channels = [_channel] if not isinstance(_channel, List) else _channel
            _values = [_value] if not isinstance(_value, List) else _value
            _tags = [_tag] if not isinstance(_tag, List) else _tag
            _override_states = [_override_state] if not isinstance(_override_state, List) else _override_state
            data = []

            for i in range(max(len(_channels), len(_values), len(_tags), len(_override_states))):
                data.append(TelemetryData(
                    channel=_channels[i] if len(_channels) > i else _channels[-1],
                    value=_values[i] if len(_values) > i else _values[-1],
                    tag=_tags[i] if len(_tags) > i else _tags[-1],
                    state=_override_states[i] if len(_override_states) > i else _override_states[-1]))

            return data

        def computable_wrapper() -> List[TelemetryData]:

            data = computable(*computable_args, **computable_kwargs)

            if not isinstance(data, Tuple):
                return parse_telemetry_data(channel, data, tag, override_state)
            elif len(data) == 1:
                return parse_telemetry_data(channel, data[0], tag, override_state)
            elif len(data) == 2:
                return parse_telemetry_data(channel, data[0], data[1], override_state)
            elif len(data) == 3:
                return parse_telemetry_data(data[0], data[1], data[2], override_state)
            else:
                return parse_telemetry_data(data[0], data[1], data[2], data[3])

        try:
            # Check if message needs to be throttled
            if throttle_ms is not None or throttle_n is not None:
                caller_id = get_caller_id()
                last_throttle_time, last_throttle_count = safe_unpack(self._throttle_status_dict.get(caller_id), 2)

                if throttle_ms is not None:
                    if last_throttle_time is not None:
                        if (datetime.now() - last_throttle_time).total_seconds() * 1000 < throttle_ms:
                            return
                    self._throttle_status_dict[caller_id] = (datetime.now(), None)

                if throttle_n is not None and throttle_ms is None:
                    self._throttle_status_dict[caller_id] = (None, (last_throttle_count or 0) + 1)
                    if last_throttle_count is not None and last_throttle_count < throttle_n:
                        return
                    else:
                        self._throttle_status_dict[caller_id] = (None, 0)  # Reset count

            # Set appropriate API opcode
            api_opcode = (TelemetryMessage.API_OPCODE_PASSTHROUGH
                          if passthrough is True
                          else TelemetryMessage.API_OPCODE_INSERT_DATA)

            # Construct telemetry message
            if computable is not None:
                msg = TelemetryMessage(proj=self._targ_proj.name, inst=self._targ_inst.id,
                                       data=computable_wrapper, api_opcode=api_opcode)
            else:
                msg = TelemetryMessage(proj=self._targ_proj.name, inst=self._targ_inst.id,
                                       data=parse_telemetry_data(channel, value, tag, override_state),
                                       api_opcode=api_opcode)

            # Send telemetry message if possible
            if self._tcwp is not None:
                self._tcwp.send(msg)

        except Exception as e:
            self.log_if_needed(err=e)

    def gsend(self):
        # TODO: implmenet a specialized method for sending node graph data that utilizes the send() method
        """
        Suggested format/usage:

            telemetry.gsend(
              channel='myGraph',
              nodes=['A', 'B'],
              edges=[['A', 'B']],
              node_meta={
                'A': {'label': 'Start'},
                'B': {'label': 'End'},
              },
              edge_meta={
                ('A', 'B'): {
                  'label': 'transitions',
                  'weight': 0.8,
                  'style': { 'color': 'orange', 'dashed': True }
                }
              }
            )
        """
        pass

    def capture(self,
                channel: _StrOrList,
                value: _ValueOrList = None,
                tag: _TagOrList = None,
                override_state: _StateOrList = None,
                computable: Callable[[Any, Any], Union[_ValueOrList, Tuple[_ValueOrList, _TagOrList]]] = None,
                *args,
                **kwargs):

        if self._capture_status_dict.get(channel) is True:
            del self._capture_status_dict[channel]
            self.send(channel, value, tag, override_state, computable, passthrough=True, *args, **kwargs)

    def hook(self, callback: Callable[[str], str], code: str | int | None = None):
        self._hook_dict[str(code or "")] = callback

    def _on_push_message(self, msg: TelemetryMessage) -> TelemetryMessage:
        if msg.api_opcode == msg.API_OPCODE_BUSMSG:
            busmsg_info =  msg.get_busmsg_info()
            busmsg_hook = self._hook_dict.get(busmsg_info.code)

            if busmsg_hook is not None:
                try:
                    res_text = f"{busmsg_hook(busmsg_info.text) or 'OK'}"
                except Exception as e:
                    res_text = f"(bad-op) Hook raised the following exception during execution: {e}"
            else:
                res_text = "(no-op) Telemetry source received message, but did not do anything with the message"

            busmsg_info.text = res_text
            msg.set_busmsg_info(busmsg_info)

        return msg


telemetry = Telemetry()
