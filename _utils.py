import inspect
import json
import time
from datetime import datetime
import multiprocessing
import sqlite3
import re
import os
import subprocess
import platform
from typing import Callable, Any, Iterable, Union, Generic, TypeVar, Generator
import numpy as np
import requests
import websocket
import threading
import queue
import ssl
import requests
import secrets
import string
from urllib.parse import quote_plus as urlencode
from functools import wraps

def add_column_if_needed(db_conn, table_name, column_name, column_type):
    # Ensure column name is a valid sql identifier
    if not is_valid_sql_identifier(column_name):
        raise f"Invalid column name '{column_name}'"

    # Create cursor for db conn
    cursor = db_conn.cursor()

    # Check if the column already exists
    cursor.execute(f"PRAGMA table_info({table_name});")
    columns = [arrName[1] for arrName in cursor.fetchall()]  # Fetch column names

    if column_name not in columns:
        # Add the new column
        cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_type};")

    # Commit changes
    db_conn.commit()


def resolve_sqlite_column_type(value):
    # Get the type of the value if it's not already a type
    python_type = type(value) if not isinstance(value, type) else value

    # Mapping of Python types to SQLite types
    type_mapping = {
        int: "INTEGER",
        float: "REAL",
        str: "TEXT",
        bytes: "BLOB",
        bool: "INTEGER",  # SQLite uses 0/1 for booleans
        type(None): "NULL",  # NULL for NoneType
    }

    # Default to TEXT if no mapping is found
    return type_mapping.get(python_type, "TEXT")


def is_valid_sql_identifier(text):
    valid_identifier = re.compile(r"^[a-zA-Z_][a-zA-Z0-9_]*$")
    return bool(valid_identifier.match(text))


def is_iso_date(val):
    if isinstance(val, str):
        try:
            dt = datetime.fromisoformat(val)
            return dt is not None
        except:
            return False
    else:
        return isinstance(val, datetime)


def is_url_safe(input_string: str) -> bool:
    """
    Checks if a string contains only URL-safe characters.

    Allowed characters:
        - Alphanumeric: A-Z, a-z, 0-9
        - Special characters: '-', '_', '.', '~'
        - Reserved characters for URLs: ':', '/', '?', '#', '[', ']', '@', '!', '$', '&', "'", '(', ')', '*', '+', ',', ';', '='

    Args:
        input_string (str): The string to validate.

    Returns:
        bool: True if the string is URL-safe, False otherwise.
    """
    # Regular expression for URL-safe characters
    url_safe_pattern = re.compile(r'^[A-Za-z0-9\-._~]*$')

    # Match the string against the pattern
    return bool(url_safe_pattern.fullmatch(input_string))


def create_dir_if_needed(dir_path: str):
    """
    Creates a directory if it doesn't exist.
    """
    try:
        # Use os.makedirs with exist_ok=True for safety
        os.makedirs(dir_path, exist_ok=True)
    except OSError as e:
        pass


def create_self_signed_ssl_certificate(key_file_dest: str, cert_file_dest: str) -> bool:
    try:
        subprocess.run([
            "openssl", "req", "-x509", "-newkey", "rsa:4096",
            "-keyout", key_file_dest, "-out", cert_file_dest, "-days", "365", "-nodes",
            "-addext", "subjectAltName=DNS:localhost",
            "-subj", "/C=US/ST=California/L=San Francisco/O=App/CN=localhost"
        ], check=True, stderr=subprocess.DEVNULL)
        return True
    except subprocess.CalledProcessError as e:
        print(f"Using http instead of https. Reason: {e}")
        return False


def compile_extension_functions(source_file, output_dir=None, sqlite_include_path=None):
    """
    Compiles `extension-functions.c` into a dynamic library based on the operating system.

    Args:
        source_file (str): Path to the `extension-functions.c` file.
        output_dir (str, optional): Directory to save the compiled library. Defaults to the current directory.
        sqlite_include_path (str, optional): Path to SQLite headers (e.g., sqlite3ext.h).
            Required on Windows and optionally for macOS.

    Returns:
        str: Path to the compiled library.

    Raises:
        FileNotFoundError: If the source file is not found.
        RuntimeError: If the compilation fails.
    """
    if not os.path.exists(source_file):
        raise FileNotFoundError(f"Source file '{source_file}' not found.")

    # Determine output directory
    output_dir = output_dir or os.getcwd()
    os.makedirs(output_dir, exist_ok=True)

    # Get the operating system
    system = platform.system()

    # Determine the output file name and compilation command
    if system == "Linux":
        output_file = os.path.join(output_dir, "libsqlitefunctions.so")
        command = [
            "gcc", "-fPIC", "-lm", "-shared", source_file, "-o", output_file
        ]
    elif system == "Darwin":  # macOS
        output_file = os.path.join(output_dir, "libsqlitefunctions.dylib")
        command = [
            "gcc", "-fno-common", "-dynamiclib", source_file, "-o", output_file
        ]
        # Add optional flags if SQLite is installed via MacPorts or Fink
        if sqlite_include_path:
            command.extend([
                f"-I{sqlite_include_path}/include",
                f"-L{sqlite_include_path}/lib",
                "-lsqlite3"
            ])
    elif system == "Windows":
        output_file = os.path.join(output_dir, "libsqlitefunctions.so")
        command = [
            "gcc", "-shared", f"-I{find_python_sqlite_path()}", "-o", output_file, source_file
        ]
    else:
        raise RuntimeError(f"Unsupported operating system: {system}")

    # Execute the compilation command
    try:
        subprocess.run(command, check=True)
        print(f"Compiled library saved to: {output_file}")
        return output_file
    except subprocess.CalledProcessError as e:
        raise RuntimeError(f"Compilation failed: {e}")


# # Example usage:
# # Provide the path to `extension-functions.c` and the SQLite include path if required
# source_file = "extension-functions.c"
# output_dir = "./build"
# sqlite_include_path = "C:/path/to/sqlite"  # Only required for Windows
#
# try:
#     compiled_library = compile_extension_functions(source_file, output_dir, sqlite_include_path)
#     print(f"Library compiled successfully: {compiled_library}")
# except (FileNotFoundError, RuntimeError, ValueError) as e:
#     print(f"Error: {e}")


def find_python_sqlite_path():
    sqlite_binary = sqlite3.__file__
    sqlite_dir = os.path.dirname(sqlite_binary)
    sqlite_include = os.path.join(sqlite_dir, "include")
    if os.path.exists(sqlite_include):
        return sqlite_include
    return sqlite_dir


def find_sqlite3_binary():
    """
    Finds the path to the sqlite3 binary on macOS.

    Returns:
        str: The path to the sqlite3 binary, or None if not found.
    """
    try:
        # Use the `which` command to locate the sqlite3 binary
        result = subprocess.run(["which", "sqlite3"], capture_output=True, text=True, check=True)
        binary_path = result.stdout.strip()
        if binary_path:
            return binary_path
        else:
            return None
    except subprocess.CalledProcessError:
        return None


def generate_random_token(length=32):
    characters = string.ascii_letters + string.digits  # A-Z, a-z, 0-9
    code = ''.join(secrets.choice(characters) for _ in range(length))
    return code


def url_maker(protocol: str, use_tls: bool, host: str, port: int, path: str = None, code: str = None, **url_params):
    return (f"{protocol}"
            f"{('s' if use_tls else '')}"
            f"://{host}:{port}"
            f"{'/' if path is not None and path[0] != '/' else ''}"
            f"{path if path is not None else ''}"
            f"{'?code=' + urlencode(code) if code is not None else ''}"
            f"{'?' if code is None and bool(url_params) else '&' if bool(url_params) else ''}"
            f"{'&'.join([urlencode(key) + '=' + urlencode(str(val)) for key, val in url_params.items()])}")


def http_post(url: str, payload: dict | str, auth: str = None, verify=None, timeout=None, retry_attempts=0,
              retry_interval=0.5):

    # Derive payload content type
    if isinstance(payload, dict):
        content_type = 'application/json'
    elif isinstance(payload, str):
        content_type = 'text/plain'
    else:
        raise "Received unsupported content type in POST body"

    # Set headers with authorization
    headers = {
        'Authorization': f'Bearer {auth}' if auth is not None else '',
        'Content-Type': content_type
    }

    if url.startswith("https") and verify is None:
        verify = os.getenv("GE_SSL_CERT_FILE")

    for attempt_no in range(retry_attempts + 1):
        try:
            # Make the POST request
            response = requests.post(url,
                                     json=(payload if isinstance(payload, dict) else None),
                                     data=(payload if not isinstance(payload, dict) else None),
                                     headers=headers, verify=verify, timeout=timeout)
            return response
        except Exception as e:
            if attempt_no < retry_attempts:
                time.sleep(retry_interval)
            else:
                raise e



def http_get(url: str, params: dict = None, auth: str = None, verify=None, timeout=None, retry_attempts=0,
             retry_interval=0.5):
    # Set headers with authorization
    headers = {
        'Authorization': f'Bearer {auth}' if auth is not None else ''
    }

    if url.startswith("https") and verify is None:
        verify = os.getenv("GE_SSL_CERT_FILE")

    for attempt_no in range(retry_attempts + 1):
        try:
            # Make the GET request
            response = requests.get(url, headers=headers, params=params, verify=verify, timeout=timeout)
            return response
        except Exception as e:
            if attempt_no < retry_attempts:
                time.sleep(retry_interval)
            else:
                raise e


def http_delete(url: str, params: dict = None, auth: str = None, verify=None, timeout=None, retry_attempts=0,
                retry_interval=0.5):
    # Set headers with authorization
    headers = {
        'Authorization': f'Bearer {auth}' if auth is not None else ''
    }

    # Use environment variable for SSL certificate if not explicitly provided
    if url.startswith("https") and verify is None:
        verify = os.getenv("GE_SSL_CERT_FILE")

    for attempt_no in range(retry_attempts + 1):
        try:
            # Make the DELETE request
            response = requests.delete(url, headers=headers, params=params, verify=verify, timeout=timeout)
            return response
        except Exception as e:
            if attempt_no < retry_attempts:
                time.sleep(retry_interval)
            else:
                raise e


def safe_parse_json(from_response: requests.Response = None, from_str: str = None, default: Any = None) -> dict | Any:
    try:
        if from_str is not None:
            return json.loads(from_str)
        elif from_response is not None:
            return from_response.json()
        else:
            return default
    except:
        return default



def safe_unpack(stuff, n_expected: int) -> tuple:
    vals = [None for _ in range(n_expected)]
    if isinstance(stuff, Iterable):
        for i, val in enumerate(stuff):
            if i >= n_expected:
                break
            vals[i] = val
    else:
        vals[0] = stuff
    return tuple(vals)


def exception_handled(handler: Callable) -> Callable:
    def outer_wrapper(wrapped_fn: Callable):

        @wraps(wrapped_fn)
        def inner_wrapper(*args, **kwargs):
            try:
                return wrapped_fn(*args, **kwargs)
            except Exception as e:
                return handler(e)

        return inner_wrapper

    return outer_wrapper


def get_caller_id(n_look_behind=2) -> str:
    call_stack = inspect.stack()
    if len(call_stack) > n_look_behind:
        caller_frame = call_stack[n_look_behind]
        caller_id = caller_frame.function + caller_frame.filename + str(caller_frame.lineno)
        return caller_id
    return str()


def convert_types(data):
    """
    Recursively converts elements in a dictionary, list, or tuple into their appropriate types
    (int, float, bool, datetime, or str).
    """
    def parse_value(value):
        if isinstance(value, str):
            lower_value = value.lower()
            if lower_value == "true":
                return True
            elif lower_value == "false":
                return False

            try:
                return int(value)
            except ValueError:
                pass

            try:
                return float(value)
            except ValueError:
                pass

            try:
                return datetime.fromisoformat(value)
            except ValueError:
                pass

        return value

    if isinstance(data, dict):
        return {key: convert_types(value) for key, value in data.items()}
    elif isinstance(data, list):
        return [convert_types(item) for item in data]
    elif isinstance(data, tuple):
        return tuple(convert_types(item) for item in data)
    else:
        return parse_value(data)


_K = TypeVar("_K")
_V = TypeVar("_V")
class AtomicDict(Generic[_K, _V]):
    def __init__(self):
        self._dict: dict[_K, _V] = {}
        self._lock = threading.Lock()

    def __len__(self):
        return len(self._dict)

    def __getstate__(self):
        state = self.__dict__.copy()
        del state['_lock']
        return state

    def __setstate__(self, state):
        self.__dict__.update(state)
        self._lock = threading.Lock()

    def get(self, key) -> _V | None:
        with self._lock:
            return self._dict.get(key)

    def get_or_create(self, key, create_fn: Callable[[], _V]) -> _V:
        with self._lock:
            if self._dict.get(key) is None:
                new_val = create_fn()
                self._dict[key] = new_val
            return self._dict[key]

    def set(self, key, value):
        with self._lock:
            self._dict[key] = value

    def delete(self, key):
        with self._lock:
            del self._dict[key]

    def items(self) -> Generator[tuple[_K, _V], None, None]:
        with self._lock:
            for k, v in self._dict.items():
                yield k, v



class AtomicCounter:
    def __init__(self, initial=0):
        self._value = initial
        self._lock = threading.Lock()

    def __getstate__(self):
        state = self.__dict__.copy()
        del state['_lock']
        return state

    def __setstate__(self, state):
        self.__dict__.update(state)
        self._lock = threading.Lock()

    def increment(self, amount=1):
        with self._lock:
            self._value += amount
            return self._value

    def decrement(self, amount=1):
        with self._lock:
            self._value -= amount
            return self._value

    def value(self):
        with self._lock:
            return self._value
