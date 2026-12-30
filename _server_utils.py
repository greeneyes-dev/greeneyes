import asyncio
import atexit
import signal
from datetime import datetime
from functools import wraps
from typing import Callable, Any, Coroutine
from quart_jwt_extended import verify_jwt_in_request, get_jwt_identity, get_jwt_claims, decode_token
import threading
import json
import subprocess
import sqlite3
import os
import _utils as utils
from _message import WebsocketResponse, TelemetryMessage
from quart import Quart, websocket, jsonify, render_template, send_file, g, request, current_app
from quart import Response, has_request_context, has_websocket_context, Websocket
import queue
from queue import Queue
import random
import _schema as schema
import socket
import requests
import psutil
from _logger import log
import re



def get_local_ip():
    try:
        # Connect to an external host and get the local IP used for the connection
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception as e:
        pass  # print(f"Error fetching local IP: {e}")
        return None


def get_public_ip():
    try:
        response = requests.get("https://api.ipify.org?format=json", timeout=5)
        response.raise_for_status()
        ip = response.json().get("ip", "")

        # Allow only digits, colons, and dots (IPv4 or IPv6)
        if re.fullmatch(r"[0-9a-fA-F:.]+", ip):
            return ip
        else:
            pass  # print(f"Invalid IP characters: {ip!r}")
            return None

    except requests.RequestException as e:
        pass  # print(f"Error fetching public IP: {e}")
        return None


def get_server_binding(port):
    try:
        # Get the current process's connections
        connections = psutil.Process().connections(kind="inet")
        for conn in connections:
            if conn.laddr.port == port and conn.status == psutil.CONN_LISTEN:
                return conn.laddr.ip  # Return the bound IP
    except psutil.AccessDenied:
        pass  # print("Permission denied to read server binding.")
    except Exception as e:
        pass  # print(f"An error occurred: {e}")
    return None


async def make_internal_http_call(route_fn: Callable[[Any], Coroutine],
                                  *args, **kwargs) -> tuple[str, dict | list | None, str | None, int]:
    """Returns status, data, message, http response code"""
    try:
        res = await route_fn(*args, **kwargs)
        res_raw, res_http_status_code = res
        res_json = await res_raw.get_json()
        return res_json.get("status"), res_json.get("data"), res_json.get("message"), res_http_status_code
    except Exception as e:
        return "error", None, "An unknown error occurred during the request.", 400


def server_http_res(status: int, text: str | Exception = None, data: Any = None) -> tuple[Response, int]:
    if status >= 200 and status <= 299:
        res = {"status": "success"}
    elif status >= 400 and status <= 599:
        res = {"status": "error"}
    else:
        res = {}

    if text is not None:
        res["message"] = str(text)
    if data is not None:
        res["data"] = data

    return jsonify(res), status


def simple_query_builder(table: str, params: dict, supported_cols: list) -> tuple[str, tuple]:
    """
    Constructs a SELECT ALL sql statement + params from the provided table. Supports ORDER BY, DESC, OFFSET, and LIMIT
    clauses if passed along with the params dictionary as 'order_by', 'descending', 'offset', and 'limit'. Any other
    items in the params dictionary are treated under the WHERE clause as '{key} = {value}' if the key in the params
    dict is in the supported columns list.
    """
    params = params.copy()
    order_by = params.get("order_by")
    descending = params.get("descending")
    offset = params.get("offset")
    limit = params.get("limit")
    sql_stmt = ""
    sql_params = []

    if bool(order_by) and order_by in supported_cols:
        sql_stmt = f"ORDER BY {order_by}"
        del params["order_by"]
        if bool(descending):
            sql_stmt += " DESC"
            del params["descending"]
    if bool(limit):
        sql_stmt = f"{sql_stmt} LIMIT ?".strip()
        sql_params.insert(0, limit)
        del params["limit"]
    if bool(offset):
        sql_stmt = f"{sql_stmt} OFFSET ?".strip()
        sql_params.insert(0, offset)
        del params["offset"]

    for criteria in params.items():
        arrName, val = criteria
        if arrName in supported_cols:
            sql_stmt = f"AND {arrName} = ? {sql_stmt}".strip()
            sql_params.insert(0, val)

    if sql_stmt.startswith("AND"):
        sql_stmt = "WHERE" + sql_stmt[3:]

    sql_stmt = f"SELECT * FROM {table} {sql_stmt}"
    sql_params = tuple(sql_params)
    return sql_stmt, sql_params


def telemetry_query_builder(proj_id: int, inst_id: int, subscription: TelemetryMessage.SubscriptionInfo)\
        -> tuple[str, tuple]:
    cte_stmt = ""
    sql_stmt = ""
    col_filters = []
    state_dict = dict()
    curr_cte_no = 0
    sql_args = []
    filterable_relations = {"=", "!=", "<=", ">=", "<", ">"}
    filterable_cols = {"channel_msg_no", "timestamp", "tag_num", "tag_str", "tag_bool", "tag_datetime", "value_num",
                       "value_str", "value_bool", "value_datetime"}
    col_num_name_map = {i: cn for i, cn in enumerate(schema.TelemetryData.col_names()) if cn in filterable_cols}

    # Add subscription channel names to the sql args list as they will be the first that appear in the statement
    sql_args.extend(subscription.channels)

    # Parse and create filters for static columns (if any) first while collecting filters on the same state (if any)
    for lhs_var, relation, rhs_val in subscription.filters:
        if relation not in filterable_relations:
            continue
        if isinstance(lhs_var, int) and lhs_var in col_num_name_map:
            col_filters.append(f"{col_num_name_map[lhs_var]} {relation} ?")
            sql_args.append(rhs_val)
        elif isinstance(lhs_var, str):
            # lhs_var is assumed to be a user named, created state if it is a string
            # collect this filter in the state dictionary in order to group multiple filters in on the same state
            state_dict[lhs_var] = state_dict.get(lhs_var, [])
            state_dict[lhs_var].append((relation, rhs_val))

    # Create cte and add it to the sql statement with the filters we have so far
    cte_stmt += f"""WITH Telemetry{curr_cte_no} AS (
                       SELECT * FROM Project{proj_id}Instance{inst_id}Telemetry
                       WHERE channel IN ({', '.join('?' for _ in subscription.channels)})
                           {'AND ' + ' AND '.join(col_filters) if len(col_filters) > 0 else ''})"""


    # Parse and create filters for filters on states if any
    for state_name, filters in state_dict.items():
        filter_stmt_list = []
        sql_args.append(state_name)

        for relation, rhs_val in filters:
            value_col = ("value_num" if isinstance(rhs_val, (float, int)) else
                         "value_bool" if isinstance(rhs_val, bool) else
                         "value_datetime" if utils.is_iso_date(rhs_val) else "value_str")
            filter_stmt_list.append(f"{value_col} {relation} ?")
            sql_args.append(datetime.fromisoformat(rhs_val) if value_col == "value_datetime" else rhs_val)

        cte_stmt += f""",\nStateRange{curr_cte_no} AS (
                            SELECT src_id, msg_no,
                                COALESCE(LEAD(msg_no) OVER (PARTITION BY src_id, channel ORDER BY msg_no),
                                         (SELECT MAX(msg_no) FROM Project{proj_id}Instance{inst_id}Telemetry)) AS next_msg_no
                            FROM Project{proj_id}Instance{inst_id}Telemetry
                            WHERE channel = ? AND {' AND '.join(filter_stmt_list)})"""

        cte_stmt += f""",\nTelemetry{curr_cte_no + 1} AS (
                            SELECT tel{curr_cte_no}.* FROM Telemetry{curr_cte_no} AS tel{curr_cte_no}
                            INNER JOIN StateRange{curr_cte_no} AS sr{curr_cte_no}
                            ON tel{curr_cte_no}.src_id = sr{curr_cte_no}.src_id
                                AND tel{curr_cte_no}.msg_no 
                                    BETWEEN sr{curr_cte_no}.msg_no AND sr{curr_cte_no}.next_msg_no)"""

        curr_cte_no += 1

    # Construct final part of sql statement based on order by clause
    if isinstance(subscription.order_by, int) and subscription.order_by in col_num_name_map:
        # Order by clause is a static column
        sql_stmt += f"SELECT * FROM Telemetry{curr_cte_no} ORDER BY {col_num_name_map[subscription.order_by]}"
    elif isinstance(subscription.order_by, str) and bool(subscription.order_by):
        # Order by clause is a user named, created state
        cte_stmt += f""",\nStateRange{curr_cte_no} AS (
                            SELECT src_id, value_num, value_str, value_bool, value_datetime, msg_no,
                                COALESCE(LEAD(msg_no) OVER (PARTITION BY src_id, channel ORDER BY msg_no),
                                         (SELECT MAX(msg_no) FROM Project{proj_id}Instance{inst_id}Telemetry)) AS next_msg_no
                            FROM Project{proj_id}Instance{inst_id}Telemetry
                            WHERE channel = ?)"""

        sql_args.append(subscription.order_by)

        sql_stmt += f"""SELECT tel{curr_cte_no}.* FROM Telemetry{curr_cte_no} AS tel{curr_cte_no}
                        INNER JOIN StateRange{curr_cte_no} AS sr{curr_cte_no}
                        ON tel{curr_cte_no}.src_id = sr{curr_cte_no}.src_id
                            AND tel{curr_cte_no}.msg_no 
                                BETWEEN sr{curr_cte_no}.msg_no AND sr{curr_cte_no}.next_msg_no
                        ORDER BY sr{curr_cte_no}.value_num, sr{curr_cte_no}.value_str, sr{curr_cte_no}.value_bool,
                            sr{curr_cte_no}.value_datetime\n"""
    else:
        # No order by clause
        sql_stmt += f"SELECT * FROM Telemetry{curr_cte_no}"

    return f"{cte_stmt}\n{sql_stmt}", tuple(sql_args)


def start_server(host="localhost",
                 port=8000,
                 workers=1,
                 threads=16,
                 require_token: bool | str = True,
                 use_tls=False,
                 inactivity_timeout=60,
                 secret: str = None,
                 credentials: str = None):
    # # Check if there is a telemetry server already running on the specified target
    # try:
    #     targ_url = utils.url_maker("http", use_tls, host, port, "/ping")
    #     ping_res = utils.http_get(targ_url)
    #     if ping_res.status_code == 200:
    #         # TODO: make a subsequent request to get session info like 'code' and 'auth' - we can safely give this
    #         #  info if the requester's IP address matches the server's - NOT
    #         pass  # print("Telemetry server already running...")
    #         return
    #     else:
    #         pass  # print(ping_res.status_code, ping_res.text)
    # except:
    #     pass

    # Get module name and define start command for gunicorn
    start_app_command = [
        "hypercorn",
        "--bind", f"{host}:{port}",  # Bind to host and port (for IPv6 use '[::]' as host name for public hosting)
        "--workers", f"{workers}",
        "--log-level", "info",
        f"_server:app"
    ]

    # Set SSL/TLS context if needed
    if use_tls:
        key_file = os.getenv("GE_SSL_KEY_FILE")
        cert_file = os.getenv("GE_SSL_CERT_FILE")
        if not bool(key_file) or not bool(cert_file):
            key_file = ".self_signed_ssl_key.pem"
            cert_file = ".self_signed_ssl_cert.pem"
            if utils.create_self_signed_ssl_certificate(key_file_dest=key_file, cert_file_dest=cert_file):
                os.environ["GE_SSL_KEY_FILE"] = os.path.abspath(key_file)
                os.environ["GE_SSL_CERT_FILE"] = os.path.abspath(cert_file)
            else:
                use_tls = False
        if use_tls:
            start_app_command[-1:-1] = ["--keyfile", key_file, "--certfile", cert_file]

    # Define environment variables for server subproc
    env_vars = os.environ.copy()
    env_vars["GREENEYES_SERVER_INACTIVITY_TIMEOUT"] = str(inactivity_timeout) if inactivity_timeout is not None else ""
    env_vars["GREENEYES_SERVER_SECRET"] = secret or ""

    # Start server via hypercorn command
    server_proc = subprocess.Popen(start_app_command, env=env_vars, start_new_session=True)

    atexit.register(lambda: server_proc.wait())
    signal.signal(signal.SIGINT, lambda pid, sts: server_proc.wait())
    signal.signal(signal.SIGTERM, lambda pid, sts: server_proc.wait())

    # Wait for server to start and return a pong before returning control to the caller
    ping_url = utils.url_maker("http", use_tls, host, port, "/ping")
    ping_res = utils.http_get(ping_url, retry_attempts=10, retry_interval=0.5)
    if ping_res.status_code != 200:
        raise Exception(f"Failed to start telemetry server. Reason: {ping_res.text}")

    # If a secret was provided, it is assumed authorization is required to communicate with server. As such,
    # automatically authenticate this client here from the provided credentials (if provided) and return the access
    # key
    if secret:
        auth_url = utils.url_maker("http", use_tls, host, port, "/authenticate")
        auth_res = utils.http_post(auth_url, payload=credentials or "")

        if auth_res.status_code != 200:
            log.error(f"Failed to authenticate with telemetry server. Reason: {auth_res.text}")
            return use_tls, None, None

        # Check to see if this is the first time authenticating with the server. If so, a full access key object
        # will be present in the response
        try:
            auth_res_json = auth_res.json()
            access_key = schema.AccessKey.from_json(auth_res_json.get("data"))

            # First time authenticating. Log root access code info message
            key_str = access_key.name + " " + access_key.code
            log.warn(f"Successfully authenticated with the server for the first time using the following"
                     f" access key: '{key_str}'. DO NOT LOSE THIS ACCESS KEY. IT WILL NOT BE"
                     f" VIEWABLE AGAIN")

            # Call authentication endpoint for a second time to obtain access and refresh tokens
            auth_res = utils.http_post(auth_url, payload=key_str)
            if auth_res.status_code != 200:
                log.error(f"Failed to authenticate with telemetry server despite using new, valid, root access key."
                          f" Reason: {auth_res.text}")
                return use_tls, None, None

            auth_res_json = utils.safe_parse_json(from_response=auth_res, default={"data": {}})
            return use_tls, auth_res_json.get("data").get("access_token"), auth_res_json.get("data").get("refresh_token")

        except (json.JSONDecodeError, AttributeError, KeyError, TypeError):
            # Not authenticating for the first time
            pass  # print(auth_res.text)
            auth_res_json = utils.safe_parse_json(from_response=auth_res, default={"data": {}})
            return use_tls, auth_res_json.get("data").get("access_token"), auth_res_json.get("data").get("refresh_token")

    return use_tls, None, None


def check_if_token_in_blocklist(jwt_payload) -> bool:
    blacklist = current_app.config["JWT_BLACKLIST"]
    jti = jwt_payload["jti"]
    sub = jwt_payload["sub"]
    kid = jwt_payload["user_claims"]["kid"]
    sig = f"{sub}({kid})"
    return jti in blacklist or sig in blacklist


def get_jwt_from_websocket(ws: Websocket) -> dict:
    # Since quart_jwt can't support multiple header search locations, and since no request headers
    # can be set for websocket requests in the browser except for the Sec-WebSocket-Protocol header,
    # we need to manually grab the token from this location - hence this function - (and yes, the
    # Sec-WebSocket-Protocol header is the least worst place for the token - see
    # https://stackoverflow.com/questions/4361173/http-headers-in-websockets-client-api)

    if not ws:
        raise Exception("cannot parse jwt from a non-extant websocket context")

    ws_protocols = ws.headers.get("Sec-WebSocket-Protocol")
    ws_protocols = ws_protocols.split(",")
    jwt = ws_protocols[-1].strip()  # all clients should be inserting the JWT at the end of the protocol list
    return decode_token(jwt)  # raises exception if invalid or expired token


async def verify_jwt_in_websocket(ws: Websocket):
    """Manually implemented websocket-context counterpart for the `verify_jwt_in_request` found in
    the quart_jwt_extended library"""

    jwt = get_jwt_from_websocket(ws)

    # Manually check blacklist
    if check_if_token_in_blocklist(jwt):
        raise Exception("Unauthorized: invalid or missing token")


def auth_required(auth_enabled: bool, role_requirement: int, identity_requirement: str = None,
                  project_scope: str = None) -> Callable:
    def outer_wrapper(wrapped_fn: Callable):
        @wraps(wrapped_fn)
        async def handle_request(*args, **kwargs):

            # If auth is not enabled, call the request handler and return the result; don't proceed further
            if not auth_enabled:
                return await wrapped_fn(*args, **kwargs)

            try:
                # Ensure there is a websocket or request context
                if not has_websocket_context() and not has_request_context():
                    return server_http_res(status=401, text="Request context missing and cannot be authorized.")

                # Check if auth can be bypassed for this request
                if getattr(g, "bypass_auth", False):
                    # Auth is being bypassed, reset the bypass auth flag immediately before allowing request through
                    del g.bypass_auth
                    return await wrapped_fn(*args, **kwargs)

                # Define JWT checkup operations based on context
                if has_websocket_context():
                    # Websocket context
                    verify_jwt_in_context = lambda: verify_jwt_in_websocket(websocket)
                    resolve_jwt_claims_in_context = lambda: get_jwt_from_websocket(websocket)["user_claims"]
                else:
                    # Request context (http)
                    verify_jwt_in_context = verify_jwt_in_request
                    resolve_jwt_claims_in_context = get_jwt_claims

                # Verify JWT in context
                try:
                    await verify_jwt_in_context()
                except Exception as e:
                    raise Exception("Unauthorized: invalid or missing token")

                # Inspect JWT claims
                try:
                    claims = resolve_jwt_claims_in_context()
                    claim_role = int(claims["role"])
                    claim_proj_scope = str(claims["project_scope"] if claims["project_scope"] is not None else "*")

                    if claim_role > role_requirement:
                        raise Exception("Unauthorized: access restricted for resource")

                    if claim_proj_scope != "*" and project_scope is not None:
                        if project_scope.startswith("<") and project_scope.endswith(">"):
                            required_proj_scope = (websocket or request).view_args.get(project_scope[1:-1])
                        else:
                            required_proj_scope = project_scope
                        if required_proj_scope != claim_proj_scope:
                            raise Exception("Unauthorized: access restricted for resource")

                    if identity_requirement is not None and claim_role != schema.AccessKey.ROLE_TYPE_ADMIN:
                        claim_identity = get_jwt_identity()
                        if identity_requirement.startswith("<") and identity_requirement.endswith(">"):
                            required_identity = (websocket or request).view_args.get(identity_requirement[1:-1])
                        else:
                            required_identity = identity_requirement
                        if required_identity != claim_identity:
                            raise Exception("Unauthorized: access restricted for resource")

                except (KeyError, TypeError):
                    raise Exception("Unauthorized: unable to establish claims")

                return await wrapped_fn(*args, **kwargs)

            except Exception as e:
                if has_websocket_context():
                    return await websocket.close(code=4401, reason=str(e))
                else:
                    return server_http_res(status=401, text=str(e))

        return handle_request
    return outer_wrapper


class DBManager:
    _instance = None  # Singleton instance
    _lock = threading.Lock()  # For thread-safe singleton initialization

    def __new__(cls, db_path: str):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
                cls._instance._initialized = False
        return cls._instance

    def __init__(self, db_path: str):
        if not self._initialized:
            utils.create_dir_if_needed(os.path.dirname(db_path))
            self._initialized = True
            self.db_path = db_path
            self.write_queue = queue.Queue()
            self.writer_thread = threading.Thread(target=self._writer_thread, daemon=True)
            self._setup_database()
            self.writer_thread.start()

    def __del__(self):
        self.shutdown()

    def _setup_database(self):
        """Set up the database, including enabling WAL mode."""
        connection = sqlite3.connect(self.db_path)
        connection.execute("PRAGMA journal_mode=WAL;")  # Enable Write-Ahead Logging
        connection.commit()
        connection.execute("PRAGMA foreign_keys = ON;")  # Enable Foreign key constraints
        connection.commit()
        connection.close()

    def _writer_thread(self):
        """The writer thread function to handle serialized writes."""
        conn = sqlite3.connect(self.db_path)
        while True:
            task = self.write_queue.get()
            if task is None:  # Shutdown signal
                break
            query, params = task
            try:
                conn.execute(query, params)
                conn.commit()
            except sqlite3.OperationalError as e:
                current_app.logger.error(f"Write failed: {e}")
        conn.close()

    def execute_write(self, query: str, params: tuple = ()) -> tuple:
        """Queue a write operation."""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        cursor.execute(query, params)
        new_row = cursor.fetchone()
        conn.commit()
        conn.close()
        return new_row

    def execute_write_many(self, query: str, params_list: list[tuple]):
        """Queue multiple write operations."""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        cursor.executemany(query, params_list)
        conn.commit()
        conn.close()

    def execute_read(self, query: str, params: tuple = ()) -> list:
        """Perform a read operation."""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        cursor.execute(query, params)
        results = cursor.fetchall()
        conn.close()
        return results

    def get_table_size(self, table_name: str):
        """
        Calculates the size of a table in bytes for an SQLite database (returns size in bytes).
        """
        try:
            size_rows = self.execute_read("SELECT SUM(pgsize) AS table_size FROM dbstat WHERE name = ?", (table_name,))
            return size_rows[0][0] or 0
        except sqlite3.Error as e:
            pass  # print(f"dbstat probably is not available (check below error for confirmation)")
            pass  # print(f"SQLite error: {e}")
            return 0
        except IndexError:
            return 0

    def get_db_size(self):
        """
        Calculates the size of entire database.
        """
        try:
            size_rows = self.execute_read("SELECT SUM(pgsize) AS total_size FROM dbstat")
            return size_rows[0][0] or 0
        except sqlite3.Error as e:
            pass  # print(f"dbstat probably is not available (check below error for confirmation)")
            pass  # print(f"SQLite error: {e}")
            return 0
        except IndexError:
            return 0

    def erase_database(self):
        os.remove(self.db_path)


class TelemetryConnectionManager:
    def __init__(self):
        self._lock = asyncio.Lock()
        self._rng = random.Random()
        self._src_conns_dict: dict[str, dict[str, dict[int, asyncio.Queue]]] = {}
        self._cmr_conns_dict: dict[str, dict[str, dict[int, asyncio.Queue]]] = {}
        self._src_chan_addr_dict: dict[str, set[str]] = {}
        self._cmr_chan_addr_dict: dict[str, set[str]] = {}
        self._subscription_dict: dict[str, dict[int, TelemetryMessage.SubscriptionInfo]] = {}

    def __del__(self):
        pass

    async def n_active_source_conns_for_ip(self, proj: str, inst: int, ip_addr: str) -> int:
        try:
            if self._src_conns_dict.get(f"{proj}/{inst}", False):
                if self._src_conns_dict[f"{proj}/{inst}"].get(ip_addr, False):
                    return len(self._src_conns_dict[f"{proj}/{inst}"][ip_addr])
            return 0
        except (KeyError, AttributeError):
            return 0

    async def n_active_consumer_conns_for_ip(self, proj: str, inst: int, ip_addr: str) -> int:
        try:
            if self._cmr_conns_dict.get(f"{proj}/{inst}", False):
                if self._cmr_conns_dict[f"{proj}/{inst}"].get(ip_addr, False):
                    return len(self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr])
            return 0
        except (KeyError, AttributeError):
            return 0

    async def list_active_source_conns(self, proj: str, inst: int) -> [str]:
        try:
            src_ip_addr_entries = self._src_conns_dict[f"{proj}/{inst}"]
            return list(src_ip_addr_entries.keys())
        except (KeyError, AttributeError):
            return []

    async def add_source_connection(self, proj: str, inst: int, ip_addr: str, wsid: int) -> asyncio.Queue:
        async with self._lock:
            self._src_conns_dict[f"{proj}/{inst}"] = self._src_conns_dict.get(f"{proj}/{inst}", {})
            self._src_conns_dict[f"{proj}/{inst}"][ip_addr] = self._src_conns_dict[f"{proj}/{inst}"].get(ip_addr, {})
            # self._src_conns_dict[f"{proj}/{inst}"][ip_addr][wsid] = queue.Queue()
            self._src_conns_dict[f"{proj}/{inst}"][ip_addr][wsid] = asyncio.Queue()
            return self._src_conns_dict[f"{proj}/{inst}"][ip_addr][wsid]

    async def add_consumer_connection(self, proj: str, inst: int, ip_addr: str, wsid: int) -> asyncio.Queue:
        async with self._lock:
            self._cmr_conns_dict[f"{proj}/{inst}"] = self._cmr_conns_dict.get(f"{proj}/{inst}", {})
            self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr] = self._cmr_conns_dict[f"{proj}/{inst}"].get(ip_addr, {})
            # self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr][wsid] = queue.Queue()
            self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr][wsid] = asyncio.Queue()
            return self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr][wsid]

    async def set_source_channel_route(self, proj: str, inst: int, ip_addr: str, chan: str):
        async with self._lock:
            k = f"{proj}/{inst}/{chan}"
            self._src_chan_addr_dict[k] = self._src_chan_addr_dict.get(k, set())
            self._src_chan_addr_dict[k].add(ip_addr)

    async def set_consumer_channel_route(self, proj: str, inst: int, ip_addr: str, chan: str):
        async with self._lock:
            k = f"{proj}/{inst}/{chan}"
            self._cmr_chan_addr_dict[k] = self._cmr_chan_addr_dict.get(k, set())
            self._cmr_chan_addr_dict[k].add(ip_addr)

    async def set_subscription(self, proj: str, inst: int, ip_addr: str, sub_info: TelemetryMessage.SubscriptionInfo):
        async with self._lock:
            for chan in sub_info.channels:
                k = f"{proj}/{inst}/{chan}/{ip_addr}"
                self._subscription_dict[k] = self._subscription_dict.get(k, {})
                self._subscription_dict[k][sub_info.id] = sub_info

    async def drop_source_connection(self, proj: str, inst: int, ip_addr: str, wsid: int):
        async with self._lock:
            del self._src_conns_dict[f"{proj}/{inst}"][ip_addr][wsid]
            if len(self._src_conns_dict[f"{proj}/{inst}"][ip_addr]) == 0:
                del self._src_conns_dict[f"{proj}/{inst}"][ip_addr]
                if len(self._src_conns_dict[f"{proj}/{inst}"]) == 0:
                    del self._src_conns_dict[f"{proj}/{inst}"]

            for k, v in self._src_chan_addr_dict.items():
                if v == ip_addr:
                    self._src_chan_addr_dict[k].remove(ip_addr)
                    if len(self._src_chan_addr_dict[k]) == 0:
                        del self._src_chan_addr_dict[k]

    async def drop_consumer_connection(self, proj: str, inst: int, ip_addr: str, wsid: int):
        async with self._lock:
            del self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr][wsid]
            if len(self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr]) == 0:
                del self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr]
                if len(self._cmr_conns_dict[f"{proj}/{inst}"]) == 0:
                    del self._cmr_conns_dict[f"{proj}/{inst}"]

            for k, v in self._cmr_chan_addr_dict.items():
                if v == ip_addr:
                    self._cmr_chan_addr_dict[k].remove(ip_addr)
                    if len(self._cmr_chan_addr_dict[k]) == 0:
                        del self._cmr_chan_addr_dict[k]

                if f"{k}/{ip_addr}" in self._subscription_dict:
                    del self._subscription_dict[f"{k}/{ip_addr}"]

    async def drop_source_channel(self, proj: str, inst: int, ip_addr: str, chan: str):
        async with self._lock:
            try:
                self._src_chan_addr_dict[f"{proj}/{inst}/{chan}"].remove(ip_addr)
                if len(self._src_chan_addr_dict[f"{proj}/{inst}/{chan}"]) == 0:
                    del self._src_chan_addr_dict[f"{proj}/{inst}/{chan}"]
            except (KeyError, AttributeError):
                pass

    async def drop_consumer_channel(self, proj: str, inst: int, ip_addr: str, chan: str):
        async with self._lock:
            try:
                self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"].remove(ip_addr)
                if len(self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"]) == 0:
                    del self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"]
            except (KeyError, AttributeError):
                pass

    async def drop_subscription(self, proj: str, inst: int, ip_addr: str, sub_info: TelemetryMessage.SubscriptionInfo):
        async with self._lock:
            try:
                for chan in sub_info.channels:
                    del self._subscription_dict[f"{proj}/{inst}/{chan}/{ip_addr}"][sub_info.id]
                    if len(self._subscription_dict[f"{proj}/{inst}/{chan}/{ip_addr}"]) == 0:
                        del self._subscription_dict[f"{proj}/{inst}/{chan}/{ip_addr}"]
            except (KeyError, AttributeError):
                pass

    async def rectify_dropped_messages(self, proj: str, inst: int, ip_addr: str, error_msg: str, should_try_reroute: bool,
                                 dropped_msg: TelemetryMessage | None, dead_msg_queue: Queue = None,
                                 is_source=False, is_consumer=False):
        assert is_consumer != is_source, "consumer or source must be set to true for the sender type, and not both"

        async with self._lock:

            # Gather dead messages
            dead_msgs = [text for text in [dropped_msg] if text is not None]
            if dead_msg_queue is not None:
                while not dead_msg_queue.empty():
                    dead_msgs.append(dead_msg_queue.get_nowait())

            # Get active connections for this client
            active_connections = (await self.n_active_source_conns_for_ip(proj, inst, ip_addr) if is_source else
                                  await self.n_active_consumer_conns_for_ip(proj, inst, ip_addr))

            # If there are still active connections for this client, attempt to reroute the messages
            # through one of those connections
            if active_connections > 0 and should_try_reroute:
                if is_source:
                    [self.notify_source_with_ip(proj, inst, ip_addr, text) for text in dead_msgs]
                else:
                    [self.notify_consumer_with_ip(proj, inst, ip_addr, text) for text in dead_msgs]
            else:
                for text in dead_msgs:
                    # Notify the message sender of the dead connection error if possible
                    # Parse sender info
                    sender_addr, sender_type = text.get_sender_info()

                    # Update the opcode of the failed message to an alert, and set the alert info
                    dropped_msg.api_opcode = text.API_OPCODE_ALERT
                    dropped_msg.set_alert_info(error_msg, is_error=True)

                    # Determine if the sender is a telemetry source or consumer, then attempt to send the alert message
                    if sender_type == "consumer":
                        await self.notify_consumer_with_ip(proj, inst, sender_addr, text)
                    elif sender_type == "source":
                        await self.notify_source_with_ip(proj, inst, sender_addr, text)

                current_app.logger.warning(f"(server) Connection to a telemetry {'source' if is_source else 'consumer'}"
                                           f" was dropped unexpectedly. {len(dead_msgs)} message(s) could not be"
                                           f" delivered. Error (if any): {error_msg}")

    async def notify_sources_for_chan(self, proj: str, inst: int, chan: str, text: TelemetryMessage):
        try:
            for src_ip in self._src_chan_addr_dict[f"{proj}/{inst}/{chan}"]:
                src_conns = self._src_conns_dict[f"{proj}/{inst}"][src_ip]
                avail_wsid = self._rng.choice(list(src_conns))
                src_ws_queue = src_conns[avail_wsid]
                await src_ws_queue.put(text)
        except (AttributeError, KeyError):
            current_app.logger.debug(f"(server) Could not notify telemetry source(s) for message: {text}. Reason:"
                                     f" connection to channel source(s) was not established or no longer exists")

    async def notify_consumers_for_chan(self, proj: str, inst: int, chan: str, text: TelemetryMessage):
        try:
            for cmr_ip in self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"]:
                cmr_conns = self._cmr_conns_dict[f"{proj}/{inst}"][cmr_ip]
                avail_wsid = self._rng.choice(list(cmr_conns))
                cmr_ws_queue = cmr_conns[avail_wsid]
                await cmr_ws_queue.put(text)
        except (AttributeError, KeyError) as e:
            current_app.logger.debug(f"(server) Could not notify telemetry consumer(s) for message: {text}. Reason:"
                                     f" connection to consumer(s) for this channel was not established or no"
                                     f" longer exists")

    async def notify_consumer_chan_explorers(self, proj: str, inst: int, text: TelemetryMessage):
        chan_discovery_data = {data.channel: data for data in text.data()}

        for chan, data in chan_discovery_data.items():
            try:
                for cmr_ip in self._cmr_conns_dict[f"{proj}/{inst}"]:
                    if f"{proj}/{inst}/{chan}" not in self._cmr_chan_addr_dict:
                        self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"] = {cmr_ip}
                    elif cmr_ip in self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"]:
                        continue
                    self._cmr_chan_addr_dict[f"{proj}/{inst}/{chan}"].add(cmr_ip)
                    cmr_conns = self._cmr_conns_dict[f"{proj}/{inst}"][cmr_ip]
                    avail_wsid = self._rng.choice(list(cmr_conns))
                    cmr_ws_queue = cmr_conns[avail_wsid]
                    await cmr_ws_queue.put(TelemetryMessage(text.proj, text.inst, TelemetryMessage.API_OPCODE_DISCOVERY,
                                                      text.msg_no, data))
            except (AttributeError, KeyError) as e:
                current_app.logger.debug(f"(server) Could not notify telemetry consumers of channel: {chan}. Reason:"
                                         f" no active consumer connections exist under this instance")

    async def notify_source_with_ip(self, proj: str, inst: int, ip_addr: str, text: TelemetryMessage):
        try:
            src_conns = self._src_conns_dict[f"{proj}/{inst}"][ip_addr]
            avail_wsid = self._rng.choice(list(src_conns))
            src_ws_queue = src_conns[avail_wsid]
            await src_ws_queue.put(text)
        except (AttributeError, KeyError):
            current_app.logger.debug(f"(server) Could not notify telemetry source for message: {text}. Reason:"
                                     f" connection to source with this ip address was not established or no longer"
                                     f" exists")

    async def notify_consumer_with_ip(self, proj: str, inst: int, ip_addr: str, text: TelemetryMessage):
        try:
            cmr_conns = self._cmr_conns_dict[f"{proj}/{inst}"][ip_addr]
            avail_wsid = self._rng.choice(list(cmr_conns))
            cmr_ws_queue = cmr_conns[avail_wsid]
            await cmr_ws_queue.put(text)
        except (AttributeError, KeyError) as e:
            current_app.logger.debug(f"(server) Could not notify telemetry consumer for message: {text}. Reason:"
                                     f" connection to consumer with this ip address was not established or no"
                                     f" longer exists")

    async def notify_subscribers(self, proj: str, inst: int, text: TelemetryMessage):
        for data in text.data():
            data_row = data.to_row()

            if f"{proj}/{inst}/{data.channel}" not in self._cmr_chan_addr_dict:
                continue

            for cmr_ip in self._cmr_chan_addr_dict[f"{proj}/{inst}/{data.channel}"]:

                if f"{proj}/{inst}/{data.channel}/{cmr_ip}" not in self._subscription_dict:
                    continue

                subs = self._subscription_dict[f"{proj}/{inst}/{data.channel}/{cmr_ip}"]
                did_pass_filter = True

                for sub in subs.values():
                    for lhs_name, relation, rhs_val in sub.filters:
                        lhs_val = None
                        if isinstance(lhs_name, int) and lhs_name < len(data_row):
                            _, lhs_val = data_row[lhs_name]
                        elif isinstance(lhs_name, str):
                            lhs_val = data.state.get(lhs_name)
                        try:
                            if relation == "=":
                                did_pass_filter = lhs_val == rhs_val
                            elif relation == "!=":
                                did_pass_filter = lhs_val != rhs_val
                            elif relation == "<=":
                                did_pass_filter = lhs_val <= rhs_val
                            elif relation == ">=":
                                did_pass_filter = lhs_val >= rhs_val
                            elif relation == "<":
                                did_pass_filter = lhs_val < rhs_val
                            elif relation == ">":
                                did_pass_filter = lhs_val > rhs_val
                        except TypeError:
                            did_pass_filter = False
                        if not did_pass_filter:
                            break

                    if did_pass_filter:
                        msg_part = TelemetryMessage(proj, inst, text.api_opcode, text.msg_no, data, text.info.copy())
                        msg_part.set_subscription_id(sub.id)
                        await self.notify_consumer_with_ip(proj, inst, cmr_ip, msg_part)
