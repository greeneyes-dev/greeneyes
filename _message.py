"""API Response Model"""

import json
import base64
from flask import Response
from flask import stream_with_context
from typing import Optional, Any, Generator
from io import BytesIO
from typing import Any, Callable, Iterable, Union, Tuple, List, Dict, Generator
from _utils import safe_unpack
from _schema import TelemetryData


class TelemetryMessage:
    class SubscriptionInfo:
        def __init__(self, _id: int, channels: list[str], aggregation: str, order_by: str | int,
                     filters: List[Tuple[str | int, str, Any]], canceled: bool):
            self.id = _id
            self.channels = channels
            self.aggregation = aggregation
            self.order_by = order_by
            self.filters = filters
            self.canceled = canceled

    class CaptureInfo:
        def __init__(self, _id: int, channels: list[str], hold: bool, canceled: bool):
            self.id = _id
            self.channels = channels
            self.hold = hold
            self.canceled = canceled

    class BusmsgInfo:
        def __init__(self, text: str, code: str, dest: str, n_routes: int):
            self.text = text
            self.code = code
            self.dest = dest
            self.n_routes = n_routes

    # WebSocket opcodes
    WS_OPCODE_CONT = 0x0
    WS_OPCODE_TEXT = 0x1
    WS_OPCODE_BINARY = 0x2
    WS_OPCODE_CLOSE = 0x8
    WS_OPCODE_PING = 0x9
    WS_OPCODE_PONG = 0xA

    # API opcodes
    API_OPCODE_CLOSE = 0x0
    API_OPCODE_INSERT_DATA = 0x1
    API_OPCODE_UPDATE_STATE = 0x2
    API_OPCODE_PASSTHROUGH = 0x3
    API_OPCODE_SUBSCRIPTION = 0x4
    API_OPCODE_CAPTURE = 0x5
    API_OPCODE_ALERT = 0x6
    API_OPCODE_ACK = 0x7
    API_OPCODE_PING = 0x8
    API_OPCODE_HELLO = 0x9
    API_OPCODE_DISCOVERY = 0xA
    API_OPCODE_BUSMSG = 0xB

    def __init__(self,
                 proj: str,
                 inst: int,
                 api_opcode: int,
                 msg_no: int = -1,
                 data: Union[Union[TelemetryData, List[TelemetryData]],
                             Callable[[], Union[TelemetryData, List[TelemetryData]]]] = None,
                 info: Dict[str, Any] = None):
        self.proj = proj
        self.inst = inst
        self.api_opcode = api_opcode
        self.msg_no = msg_no
        self._data = data
        self.info = info or {}

    def __str__(self):
        return self.to_jsonstr()

    def data(self) -> Generator[TelemetryData, None, None]:
        if self._data is None:
            return
        sender_addr, sender_type = safe_unpack(self.get_sender_info(), n_expected=2)
        if isinstance(self._data, Callable):
            data = self._data()
        else:
            data = self._data
        if isinstance(data, List):
            for item in data:
                item.src_id = item.src_id or sender_addr
                item.msg_no = item.msg_no or self.msg_no
                yield item
        else:
            data.src_id = data.src_id or sender_addr
            data.msg_no = data.msg_no or self.msg_no
            yield data

    def get_alert_info(self) -> tuple[str, bool] | None:
        try:
            alert = self.info["alert"]
            alert_msg = alert["text"]
            alert_is_err = alert["is_err"]
            return alert_msg, alert_is_err
        except (KeyError, AttributeError):
            return None

    def set_alert_info(self, text: str, is_error: bool = False):
        self.info["alert"] = {"text": text, "is_err": is_error}

    def get_sender_info(self) -> tuple[str, str] | None:
        try:
            sender = self.info["sender"]
            sender_ip = sender["ip_addr"]
            sender_type = sender["type"]
            return sender_ip, sender_type
        except (KeyError, AttributeError):
            return None

    def set_sender_info(self, ip_addr: str, is_consumer: bool = False, is_source: bool = False):
        assert is_consumer != is_source, "consumer or source must be set to true for the sender type, and not both"
        self.info["sender"] = {"ip_addr": ip_addr, "type": "consumer" if is_consumer else "source"}

    def get_passthrough_target(self) -> str | None:
        return self.info.get("passthrough_target")

    def set_passthrough_target(self, addr: str):
        self.info["passthrough_target"] = addr

    def get_subscription_info(self) -> "SubscriptionInfo":
        try:
            sub = self.info["subscription"]
            sub_id = sub["id"]
            sub_chans = sub["channels"]
            sub_agg = sub["aggregation"]
            sub_order_by = sub["order_by"]
            sub_filters = sub["filters"]
            sub_canceled = sub["canceled"]
            return TelemetryMessage.SubscriptionInfo(sub_id, sub_chans, sub_agg, sub_order_by, sub_filters, sub_canceled)
        except (KeyError, AttributeError):
            return None

    def get_subscription_id(self) -> int | None:
        sub_info = self.get_subscription_info()

        if sub_info is not None:
            return sub_info.id
        else:
            return self.info.get("subscription_id")

    def set_subscription_id(self, _id: int):
        self.info["subscription_id"] = _id

    def get_capture_info(self) -> "CaptureInfo":
        try:
            cap = self.info["capture"]
            cap_id = cap["id"]
            cap_chans = cap["channels"]
            cap_hold = cap["hold"]
            cap_canceled = cap["canceled"]
            return TelemetryMessage.CaptureInfo(cap_id, cap_chans, cap_hold, cap_canceled)
        except (KeyError, AttributeError):
            return None
        
    def set_busmsg_info(self, busmsg: BusmsgInfo):
        self.info["busmsg"] = {
            "text": busmsg.text,
            "code": busmsg.code,
            "dest": busmsg.dest,
            "n_routes": busmsg.n_routes
        }

    def get_busmsg_info(self) -> "BusmsgInfo":
        try:
            busmsg = self.info["busmsg"]
            busmsg_text = busmsg["text"]
            busmsg_code = busmsg["code"]
            busmsg_dest = busmsg["dest"]
            busmsg_n_routes = busmsg["n_routes"]
            return TelemetryMessage.BusmsgInfo(busmsg_text, busmsg_code, busmsg_dest, busmsg_n_routes)
        except (KeyError, AttributeError):
            return None

    def to_json(self) -> dict:
        return {
            "project": self.proj,
            "instance": self.inst,
            "api_opcode": self.api_opcode,
            "msg_no": self.msg_no,
            "data": [item.to_json() for item in self.data()] if self._data is not None else None,
            "info": self.info
        }

    def to_jsonstr(self) -> str:
        return json.dumps(self.to_json())

    @classmethod
    def from_json(cls, obj: dict) -> Optional["TelemetryMessage"]:
        try:
            proj = obj["project"]
            inst = obj["instance"]
            api_opcode = obj["api_opcode"]
            msg_no = obj["msg_no"]
            data = [TelemetryData.from_json(item) for item in obj["data"]] if obj["data"] is not None else None
            info = obj["info"]
            t_msg = TelemetryMessage(proj, inst, api_opcode, msg_no, data, info)
            return t_msg
        except (KeyError, AttributeError):
            return None

    @classmethod
    def from_jsonstr(cls, s: str) -> Optional["TelemetryMessage"]:
        try:
            return cls.from_json(json.loads(s))
        except json.JSONDecodeError:
            return None


class WebsocketResponse:

    # Websocket response status codes
    STATUS_CODE_ERR = 0x0
    STATUS_CODE_OK = 0x1

    def __init__(self,
                 status: int,
                 text: str,
                 res_no: int):
        self.status = status
        self.text = text
        self.res_no = res_no

    def to_json(self) -> dict:
        return {
            "status": self.status,
            "text": self.text,
            "res_no": self.res_no
        }

    def to_jsonstr(self) -> str:
        return json.dumps(self.to_json())

    @classmethod
    def from_json(cls, obj: dict) -> "WebsocketResponse":
        status = obj["status"]
        text = obj["text"]
        res_no = obj["res_no"]
        return WebsocketResponse(status, text, res_no)

    @classmethod
    def from_jsonstr(cls, s: str) -> "WebsocketResponse":
        return cls.from_json(json.loads(s))


class ApiHttpResponse(Response):
    """
    Wrapper class for the flask.Response object that helps standardize responses returned from this app. This class
    accepts either data as anything that can be serialized to JSON or an error message as a string and pipes it back to
    the caller via an octet stream.
    """

    def __init__(self, data: Optional[Any] = None, error: Optional[str] = None):
        """
        Creates a wrapper around the Flask response object.

        Parameters
        ----------
        data : Optional[Any]
            response data (must be JSON serializable)
        error : Optional[str]
            response error message
        """

        response_wrapper = {
            "data": data,
            "error": error
        }

        # Check for lack of data
        if data is None:
            del response_wrapper["data"]

        # Check for lack of error
        if error is None:
            del response_wrapper["error"]

        # Convert json response to bytes buffer
        json_str = json.dumps(response_wrapper)
        json_bytes = json_str.encode('utf-8')
        json_base64 = base64.b64encode(json_bytes)
        buffer = self.stream_buffer_generator

        super().__init__(
            response=stream_with_context(buffer(json_base64)),
            headers={
                'Content-Type': 'application/octet-stream',
                'Content-Disposition': 'attachment; filename=response.txt'
            }
        )

    def stream_buffer_generator(self, data: bytes, buffer_size: int = 1024 * 1024) -> Generator[bytes, Any, None]:
        """
        Stream Buffer Generator. Generator function that creates a stream buffer for the response object.

        Parameters
        ----------
        data : bytes
            data in bytes format to yield
        buffer_size : int
            determines how large data chunks should be to yield back to the caller

        Returns
        -------
        generator : Generator[bytes, Any, None]
            stream buffer generator
        """

        bio = BytesIO(data)

        # Pipe data chunks back to the caller until we have reached the end of the data buffer
        while True:
            buffer = bio.read(buffer_size)

            if buffer:
                yield buffer
            else:
                break
