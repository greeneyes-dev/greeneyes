import json
from typing import Any, Callable, Iterable, Union, Tuple, List, Dict
import numpy as np
from datetime import datetime
from abc import ABC, abstractmethod, abstractproperty, abstractclassmethod
from typing import Type, TypeVar
from dateutil import parser as dateparser
import base64


# IDEA: If more tables/objects need to be supported, or a substantial amount of new features are ever needed, it would
#  probably be best to turn to an ORM tool or library like SQLAlchemy to make schema updates/maintenance more manageable


class SchemaObject(ABC):
    T = TypeVar("T", bound="SchemaObject")

    @abstractmethod
    def to_json(self) -> dict:
        raise NotImplementedError()

    def to_jsonstr(self) -> str:
        return json.dumps(self.to_json())

    @classmethod
    @abstractmethod
    def from_json(cls: Type[T], obj: dict) -> T:
        raise NotImplementedError()

    @classmethod
    def from_jsonstr(cls: Type[T], s: str) -> T:
        return cls.from_json(json.loads(s))

    @classmethod
    @abstractmethod
    def col_defs(cls) -> List[Tuple[str, Tuple[str, ...]]]:
        """Expects a return value of a list of (column_name, (column_type, column_constraints, ...))"""
        raise NotImplementedError()

    @classmethod
    def col_names(cls) -> List[str]:
        col_names, _ = zip(*cls.col_defs())
        return col_names

    @classmethod
    @abstractmethod
    def index_defs(cls) -> List[Tuple[str, Tuple[str, ...], str]]:
        """Expects a return value of a list of (index_name, (column_names, ...), condition)"""
        raise NotImplementedError()

    @classmethod
    @abstractmethod
    def trigger_defs(cls, table_name: str) -> List[Tuple[str, str, str, str]]:
        """Expects a return value of a list of (trigger_name, trigger_event, trigger_condition, trigger_ops)"""
        raise NotImplementedError()

    @abstractmethod
    def to_row(self) -> List[Tuple[str, Any]]:
        """Expects a return value of a list of (column_name, column_value)"""
        raise NotImplementedError()

    @classmethod
    @abstractmethod
    def from_row(cls: Type[T], row: Tuple[Any]) -> T:
        """Expects a row input value of a table row in the form of a tuple"""
        raise NotImplementedError()

    @classmethod
    def sql_table_spec(cls, table_name: str = None) -> [str]:
        """Generates SQL expressions to define and support the table for the object on an 'if needed' basis"""
        table_name = table_name if bool(table_name) else cls.__name__ + "s"
        col_spec = [name + " " + ", ".join(crit) for name, crit in cls.col_defs()]
        col_spec_str = ",\n".join(col_spec)
        tbl_spec_str = f"CREATE TABLE IF NOT EXISTS {table_name}({col_spec_str})"
        idx_spec_strs = []
        for idx_name, idx_col_names, idx_cond in cls.index_defs():
            idx_spec_str = f"CREATE INDEX IF NOT EXISTS {idx_name} ON {table_name}({','.join(idx_col_names)})"
            idx_spec_str += f" WHERE {idx_cond}" if bool(idx_cond) else ""
            idx_spec_strs.append(idx_spec_str)
        trig_spec_strs = []
        for trig_name, trig_event, trig_cond, trig_ops in cls.trigger_defs(table_name=table_name):
            trig_spec_str = f"CREATE TRIGGER IF NOT EXISTS {table_name}_{trig_name} {trig_event} ON {table_name}\n"
            trig_spec_str += "FOR EACH ROW\n"
            trig_spec_str += f"WHEN {trig_cond}\n" if bool(trig_cond) else ""
            trig_spec_str += f"BEGIN\n{trig_ops}\nEND"
            trig_spec_strs.append(trig_spec_str)
        return [tbl_spec_str, *idx_spec_strs, *trig_spec_strs]


class Project(SchemaObject):
    def __init__(self, name: str):
        self.id: int = None
        self.name = name
        self.created = datetime.now()


    def to_json(self) -> dict:
        return {
            "id":       self.id,
            "name":     self.name,
            "created":  self.created.isoformat()
        }

    @classmethod
    def from_json(cls, obj: dict) -> "Project":
        _id =      obj["id"]
        name =     obj["name"]
        created =  obj["created"]

        project = Project(name)
        project.id = _id
        project.created = dateparser.isoparse(created)
        return project

    @classmethod
    def col_defs(cls) -> List[Tuple[str, Tuple[str, ...]]]:
        return [("id",       ("INTEGER PRIMARY KEY AUTOINCREMENT",)),
                ("name",     ("TEXT UNIQUE",)),
                ("created",  ("DATETIME NOT NULL",))]

    @classmethod
    def index_defs(cls) -> List[Tuple[str, Tuple[str, ...], str]]:
        return [("index1", ("created",), ""),
                ("index2", ("name",),    "")]

    @classmethod
    def trigger_defs(cls, table_name: str) -> List[Tuple[str, str, str, str]]:
        return []

    def to_row(self) -> List[Tuple[str, Any]]:
        col_names, _ = zip(*self.col_defs())

        return [(col_names[0], self.id),
                (col_names[1], self.name),
                (col_names[2], self.created)]

    @classmethod
    def from_row(cls, row: Tuple[Any]) -> "Project":
        _id =     row[0]
        name =    row[1]
        created = row[2]

        project = Project(name)
        project.id = _id
        project.created = datetime.fromisoformat(created)
        return project


class Instance(SchemaObject):
    def __init__(self, name: str, persistent: bool):
        self.id: int = None
        self.name = name
        self.iteration: int = 0
        self.persistent = persistent
        self.deleted = False
        self.created = datetime.now()

    def to_json(self) -> dict:
        return {
            "id":         self.id,
            "name":       self.name,
            "iteration":  self.iteration,
            "persistent": self.persistent,
            "deleted":    self.deleted,
            "created":    self.created.isoformat()
        }

    @classmethod
    def from_json(cls, obj: dict) -> "Instance":
        _id =        obj["id"]
        name =       obj["name"]
        iteration =  obj["iteration"]
        persistent = obj["persistent"]
        deleted =    obj["deleted"]
        created =    obj["created"]

        instance = Instance(name, persistent)
        instance.id = _id
        instance.iteration = iteration
        instance.deleted = deleted
        instance.created = dateparser.isoparse(created)
        return instance

    @classmethod
    def col_defs(cls) -> List[Tuple[str, Tuple[str, ...]]]:
        return [
            ("id",         ("INTEGER PRIMARY KEY AUTOINCREMENT",)),
            ("name",       ("TEXT NOT NULL",)),
            ("iteration",  ("INTEGER NOT NULL",)),
            ("persistent", ("INTEGER NOT NULL",)),
            ("deleted",    ("INTEGER NOT NULL",)),
            ("created",    ("DATETIME NOT NULL",))
        ]

    @classmethod
    def index_defs(cls) -> List[Tuple[str, Tuple[str, ...], str]]:
        return [("index1", ("deleted",), ""),
                ("index2", ("name",),    "")]

    @classmethod
    def trigger_defs(cls, table_name: str) -> List[Tuple[str, str, str, str]]:
        return [("trigger1", "AFTER INSERT", "", f"""
                                                 UPDATE {table_name} SET iteration = (SELECT COUNT(name) FROM {table_name}
                                                                                      WHERE name = NEW.name) - 1
                                                 WHERE id = NEW.id;
                                                 """)]

    def to_row(self) -> List[Tuple[str, Any]]:
        col_names, _ = zip(*self.col_defs())

        return [(col_names[0], self.id),
                (col_names[1], self.name),
                (col_names[2], self.iteration),
                (col_names[3], self.persistent),
                (col_names[4], self.deleted),
                (col_names[5], self.created)]

    @classmethod
    def from_row(cls, row: Tuple[Any]) -> "Instance":
        _id =        row[0]
        name =       row[1]
        iteration =  row[2]
        persistent = bool(row[3])
        deleted =    row[4]
        created =    row[5]

        instance = Instance(name, persistent)
        instance.id = _id
        instance.iteration = iteration
        instance.deleted = bool(deleted)
        instance.created = datetime.fromisoformat(created)
        return instance

    @classmethod
    def sql_table_spec(cls, proj_id: int) -> [str]:
        return super(Instance, cls).sql_table_spec(table_name=f"Project{proj_id}Instances")


class Widget(SchemaObject):

    # Widget types
    WIDGET_TYPE_STACK = 0x0
    WIDGET_TYPE_TABLE = 0x1
    WIDGET_TYPE_LOG = 0x2
    WIDGET_TYPE_LINE_GRAPH = 0x3
    WIDGET_TYPE_BAR_GRAPH = 0x4
    WIDGET_TYPE_HISTOGRAM = 0x5
    WIDGET_TYPE_SCATTER_PLOT = 0x6
    WIDGET_TYPE_PIE_CHART = 0x7
    WIDGET_TYPE_HEAT_MAP = 0x8
    WIDGET_TYPE_PICTOGRAPH = 0x9
    WIDGET_TYPE_GAUGE = 0xA
    WIDGET_TYPE_CAPTURE = 0xB

    def __init__(self,
                 widget_type: int,
                 input_exp: str,
                 filters: list,
                 group_id: int,
                 abs_pos: int,
                 description: str,
                 settings: dict):
        self.id: int = None
        self.widget_type = widget_type
        self.input_exp = input_exp
        self.filters = filters
        self.group_id = group_id
        self.abs_pos = abs_pos
        self.rel_pos = 0
        self.description = description
        self.settings = settings
        self.rel_width = 0.0
        self.rel_height = 0.0
        self.abs_height = 0.0
        self.created = datetime.now()

    def to_json(self) -> dict:
        return {
            "id":          self.id,
            "widget_type": self.widget_type,
            "input_exp":   self.input_exp,
            "filters":     self.filters,
            "group_id":    self.group_id,
            "abs_pos":     self.abs_pos,
            "rel_pos":     self.rel_pos,
            "description": self.description,
            "settings":    self.settings,
            "rel_width":   self.rel_width,
            "rel_height":  self.rel_height,
            "abs_height":  self.abs_height,
            "created":     self.created.isoformat()
        }

    @classmethod
    def from_json(cls, obj: dict) -> "Widget":
        _id =         obj["id"]
        widget_type = obj["widget_type"]
        input_exp =   obj["input_exp"]
        filters =     obj["filters"]
        group_id =    obj["group_id"]
        abs_pos =     obj["abs_pos"]
        rel_pos =     obj["rel_pos"]
        description = obj["description"]
        settings =    obj["settings"]
        rel_width =   obj["rel_width"]
        rel_height =  obj["rel_height"]
        abs_height =  obj["abs_height"]
        created =     obj["created"]

        widget = Widget(widget_type, input_exp, filters, group_id, abs_pos,
                        description, settings)
        widget.id = _id
        widget.rel_pos = rel_pos
        widget.rel_width = rel_width
        widget.rel_height = rel_height
        widget.abs_height = abs_height
        widget.created = dateparser.isoparse(created)
        return widget

    @classmethod
    def col_defs(cls) -> List[Tuple[str, Tuple[str, ...]]]:
        return [
            ("id",          ("INTEGER PRIMARY KEY AUTOINCREMENT",)),
            ("widget_type", ("INTEGER NOT NULL",)),
            ("input_exp",   ("TEXT NOT NULL",)),
            ("filters",     ("TEXT NOT NULL",)),
            ("group_id",    ("INTEGER",)),
            ("abs_pos",     ("REAL NOT NULL",)),
            ("rel_pos",     ("REAL NOT NULL",)),
            ("description", ("TEXT",)),
            ("settings",    ("TEXT",)),
            ("rel_width",   ("REAL NOT NULL",)),
            ("rel_height",  ("REAL NOT NULL",)),
            ("abs_height",  ("REAL NOT NULL",)),
            ("created",     ("DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP",))
        ]

    @classmethod
    def index_defs(cls) -> List[Tuple[str, Tuple[str, ...], str]]:
        return [("index1", ("project", "abs_pos", "rel_pos"), "")]

    @classmethod
    def trigger_defs(cls, table_name: str) -> List[Tuple[str, str, str, str]]:
        return []

    def to_row(self) -> List[Tuple[str, Any]]:
        col_names, _ = zip(*self.col_defs())

        return [(col_names[0],  self.id),
                (col_names[1],  self.widget_type),
                (col_names[2],  self.input_exp),
                (col_names[3],  json.dumps(self.filters)),
                (col_names[4],  self.group_id),
                (col_names[5],  self.abs_pos),
                (col_names[6],  self.rel_pos),
                (col_names[7],  self.description),
                (col_names[8],  json.dumps(self.settings)),
                (col_names[9],  self.rel_width),
                (col_names[10], self.rel_height),
                (col_names[11], self.abs_height),
                (col_names[12], self.created)]

    @classmethod
    def from_row(cls, row: Tuple[Any]) -> "Widget":
        _id =         row[0]
        widget_type = row[1]
        input_exp =   row[2]
        filters =     row[3]
        group_id =    row[4]
        abs_pos =     row[5]
        rel_pos =     row[6]
        description = row[7]
        settings =    row[8]
        rel_width =   row[9]
        rel_height =  row[10]
        abs_height =  row[11]
        created =     row[12]

        widget = Widget(widget_type, input_exp, json.loads(filters), group_id, abs_pos,
                        description, json.loads(settings))
        widget.id = _id
        widget.rel_pos = rel_pos
        widget.rel_width = rel_width
        widget.rel_height = rel_height
        widget.abs_height = abs_height
        widget.created = dateparser.isoparse(created)
        return widget

    @classmethod
    def sql_table_spec(cls, proj_id: int, inst_id: int) -> [str]:
        return super(Widget, cls).sql_table_spec(table_name=f"Project{proj_id}Instance{inst_id}Widgets")


class TelemetryData(SchemaObject):

    # Value types
    VALUE_TYPE_NULL = 0x0
    VALUE_TYPE_STRING = 0x1
    VALUE_TYPE_NUMBER = 0x2
    VALUE_TYPE_BOOLEAN = 0x3
    VALUE_TYPE_DATE = 0x4
    VALUE_TYPE_TENSOR = 0x5
    VALUE_TYPE_BYTES = 0x6
    VALUE_TYPE_BYTES_IMG_MONO = 0x10
    VALUE_TYPE_BYTES_IMG_RGB = 0x11
    VALUE_TYPE_BYTES_IMG_RGBA = 0x12
    VALUE_TYPE_BYTES_JPEG = 0x13
    VALUE_TYPE_BYTES_PNG = 0x14
    VALUE_TYPE_BYTES_MP3 = 0x20
    VALUE_TYPE_BYTES_WAV = 0x21
    VALUE_TYPE_BYTES_MP4 = 0x30

    def __init__(self,
                 channel: str,
                 value: Union[int, float, str, bool, bytes, datetime, np.ndarray, None],
                 tag: Union[int, str, bool, datetime, None] = None,
                 is_state: bool = False,
                 state: dict = None):
        self.id: int = None
        self.channel = channel
        self.value = value
        self.tag = tag
        self.channel_msg_no: int = None
        self.msg_no: int = None
        self.timestamp = datetime.now()
        self.is_state = is_state
        self.state = state
        self.src_id: str = None

    def to_json(self) -> dict:
        value = None
        value_type = None
        tag = None
        tag_type = None

        if self.value is None:
            value_type = TelemetryData.VALUE_TYPE_NULL
        elif isinstance(self.value, (int, float)):
            value = self.value
            value_type = TelemetryData.VALUE_TYPE_NUMBER
        elif isinstance(self.value, str):
            value = self.value
            value_type = TelemetryData.VALUE_TYPE_STRING
        elif isinstance(self.value, bool):
            value = self.value
            value_type = TelemetryData.VALUE_TYPE_BOOLEAN
        elif isinstance(self.value, bytes):
            value = base64.b64encode(self.value).decode('utf-8')
            value_type = TelemetryData.VALUE_TYPE_BYTES
        elif isinstance(self.value, datetime):
            value = self.value.isoformat()
            value_type = TelemetryData.VALUE_TYPE_DATE
        elif isinstance(self.value, np.ndarray):
            value = {"array": base64.b64encode(self.value.tobytes()).decode('utf-8'), "shape": self.value.shape,
                     "dtype": str(self.value.dtype)}
            value_type = TelemetryData.VALUE_TYPE_TENSOR

        if self.tag is None:
            tag_type = TelemetryData.VALUE_TYPE_NULL
        elif isinstance(self.tag, (int, float)):
            tag = self.tag
            tag_type = TelemetryData.VALUE_TYPE_NUMBER
        elif isinstance(self.tag, str):
            tag = self.tag
            tag_type = TelemetryData.VALUE_TYPE_STRING
        elif isinstance(self.tag, bool):
            tag = self.tag
            value_type = TelemetryData.VALUE_TYPE_BOOLEAN
        elif isinstance(self.tag, datetime):
            tag = self.tag.isoformat()
            tag_type = TelemetryData.VALUE_TYPE_DATE

        return {
            "id":             self.id,
            "channel":        self.channel,
            "value":          value,
            "value_type":     value_type,
            "tag":            tag,
            "tag_type":       tag_type,
            "channel_msg_no": self.channel_msg_no,
            "msg_no":         self.msg_no,
            "timestamp":      self.timestamp.isoformat(),
            "is_state":       self.is_state,
            "state":          self.state,
            "src_id":         self.src_id
        }

    @classmethod
    def from_json(cls, obj: dict) -> "TelemetryData":
        _id =            obj["id"]
        channel =        obj["channel"]
        value =          obj["value"]
        value_type =     obj["value_type"]
        tag =            obj["tag"]
        tag_type =       obj["tag_type"]
        channel_msg_no = obj["channel_msg_no"]
        msg_no =         obj["msg_no"]
        timestamp =      obj["timestamp"]
        is_state =       obj["is_state"]
        state =          obj["state"]
        src_id =         obj["src_id"]

        if value_type >= TelemetryData.VALUE_TYPE_BYTES:
            value = base64.b64decode(value)
        elif value_type == TelemetryData.VALUE_TYPE_DATE:
            value = datetime.fromisoformat(value)
        elif value_type == TelemetryData.VALUE_TYPE_TENSOR:
            value = np.frombuffer(base64.b64decode(value["array"]),
                                  dtype=np.dtype(value["dtype"])).reshape(value["shape"])

        if tag_type == TelemetryData.VALUE_TYPE_DATE:
            tag = datetime.fromisoformat(tag)

        telemetry_data = TelemetryData(channel, value, tag, is_state, state)
        telemetry_data.id = _id
        telemetry_data.channel_msg_no = channel_msg_no
        telemetry_data.msg_no = msg_no
        telemetry_data.timestamp = datetime.fromisoformat(timestamp)
        telemetry_data.src_id = src_id
        return telemetry_data

    @classmethod
    def col_defs(cls) -> List[Tuple[str, Tuple[str, ...]]]:
        return [("id",             ("INTEGER PRIMARY KEY AUTOINCREMENT",)),
                ("channel",        ("TEXT NOT NULL",)),
                ("value_num",      ("NUMERIC",)),
                ("value_bool",     ("INTEGER",)),
                ("value_str",      ("TEXT",)),
                ("value_blob",     ("BLOB",)),
                ("value_datetime", ("DATETIME",)),
                ("value_tensor",   ("TEXT",)),
                ("tag_num",        ("NUMERIC",)),
                ("tag_bool",       ("INTEGER",)),
                ("tag_str",        ("TEXT",)),
                ("tag_datetime",   ("DATETIME",)),
                ("channel_msg_no", ("INTEGER NOT NULL",)),
                ("msg_no",         ("INTEGER NOT NULL",)),
                ("timestamp",      ("DATETIME NOT NULL",)),
                ("is_state",       ("INTEGER",)),
                ("state",          ("TEXT",)),
                ("src_id",         ("TEXT NOT NULL",))]

    @classmethod
    def index_defs(cls) -> List[Tuple[str, Tuple[str, ...], str]]:
        return [("index1",  ("channel", "msg_no",),         ""),
                ("index2",  ("channel", "channel_msg_no",), ""),
                ("index3",  ("channel", "timestamp",),      ""),
                ("index4",  ("channel", "value_num",),      "value_num IS NOT NULL"),
                ("index5",  ("channel", "value_bool",),     "value_bool IS NOT NULL"),
                ("index6",  ("channel", "value_str",),      "value_str IS NOT NULL"),
                ("index7",  ("channel", "value_datetime",), "value_datetime IS NOT NULL"),
                ("index8",  ("channel", "tag_num",),        "tag_num IS NOT NULL"),
                ("index9",  ("channel", "tag_bool",),       "tag_bool IS NOT NULL"),
                ("index10", ("channel", "tag_str",),        "tag_str IS NOT NULL"),
                ("index11", ("channel", "tag_datetime",),   "tag_datetime IS NOT NULL"),
                ("index12", ("channel", "is_state",),       ""),
                ("index13", ("channel", "src_id",),         "")]

    @classmethod
    def trigger_defs(cls, table_name: str) -> List[Tuple[str, str, str, str]]:
        return []

    def to_row(self) -> List[Tuple[str, Any]]:
        col_names, _ = zip(*self.col_defs())
        numpy_str = lambda arr: json.dumps({"array": base64.b64encode(arr.tobytes()).decode('utf-8'),
                                            "shape": arr.shape,
                                            "dtype": str(arr.dtype)})
        return [(col_names[0],  self.id),
                (col_names[1],  self.channel),
                (col_names[2],  self.value if isinstance(self.value, (int, float)) else None),
                (col_names[3],  self.value if isinstance(self.value, bool) else None),
                (col_names[4],  self.value if isinstance(self.value, str) else None),
                (col_names[5],  self.value if isinstance(self.value, bytes) else None),
                (col_names[6],  self.value if isinstance(self.value, datetime) else None),
                (col_names[7],  numpy_str(self.value) if isinstance(self.value, np.ndarray) else None),
                (col_names[8],  self.tag if isinstance(self.tag, int) else None),
                (col_names[9],  self.tag if isinstance(self.tag, bool) else None),
                (col_names[10], self.tag if isinstance(self.tag, str) else None),
                (col_names[11], self.tag if isinstance(self.tag, datetime) else None),
                (col_names[12], self.channel_msg_no),
                (col_names[13], self.msg_no),
                (col_names[14], self.timestamp),
                (col_names[15], self.is_state),
                (col_names[16], json.dumps(self.state)),
                (col_names[17], self.src_id)]

    @classmethod
    def from_row(cls, row: Tuple[Any]) -> "TelemetryData":
        numpy_arr = lambda jdata: np.frombuffer(base64.b64decode(jdata["array"]),
                                                dtype=np.dtype(jdata["dtype"])).reshape(jdata["shape"])
        _id =            row[0]
        channel =        row[1]
        value =          row[2]
        value =          row[3] if row[3] is not None else value
        value =          bool(row[4]) if row[4] is not None else value
        value =          row[5] if row[5] is not None else value
        value =          datetime.fromisoformat(row[6]) if row[6] is not None else value
        value =          numpy_arr(json.loads(row[7])) if row[7] is not None else value
        tag =            row[8]
        tag =            bool(row[9]) if row[9] is not None else tag
        tag =            row[10] if row[10] is not None else tag
        tag =            datetime.fromisoformat(row[11]) if row[11] is not None else tag
        channel_msg_no = row[12]
        msg_no =         row[13]
        timestamp =      row[14]
        is_state =       bool(row[15])
        state =          json.loads(row[16])
        src_id =         row[17]

        telemetry_data = TelemetryData(channel, value, tag, is_state, state)
        telemetry_data.id = _id
        telemetry_data.channel_msg_no = channel_msg_no
        telemetry_data.msg_no = msg_no
        telemetry_data.timestamp = datetime.fromisoformat(timestamp)
        telemetry_data.src_id = src_id
        return telemetry_data

    @classmethod
    def sql_table_spec(cls, proj_id: int, inst_id: int) -> [str]:
        return super(TelemetryData, cls).sql_table_spec(table_name=f"Project{proj_id}Instance{inst_id}Telemetry")


class AccessKey(SchemaObject):

    ROLE_TYPE_ADMIN = 0x0
    ROLE_TYPE_READWRITE = 0x1
    ROLE_TYPE_READONLY = 0x2

    def __init__(self, name: str, role: int, project_scope: str | None, code: str, expires: datetime | None):
        self.id: int = None
        self.name = name
        self.role = role
        self.project_scope = project_scope
        self.code = code
        self.expires = expires
        self.created = datetime.now()

    def to_json(self) -> dict:
        return {
            "id":            self.id,
            "name":          self.name,
            "role":          self.role,
            "project_scope": self.project_scope,
            "code":          self.code,
            "expires":       self.expires.isoformat() if isinstance(self.expires, datetime) else None,
            "created":       self.created.isoformat()
        }

    @classmethod
    def from_json(cls, obj: dict) -> "AccessKey":
        _id =           obj["id"]
        name =          obj["name"]
        role =          obj["role"]
        project_scope = obj["project_scope"]
        code =          obj["code"]
        expires =       dateparser.isoparse(obj["expires"]) if isinstance(obj["expires"], str) else None
        created =       obj["created"]

        access_key = AccessKey(name, role, project_scope, code, expires)
        access_key.id = _id
        access_key.created = dateparser.isoparse(created)
        return access_key

    @classmethod
    def col_defs(cls) -> List[Tuple[str, Tuple[str, ...]]]:
        # "FOREIGN KEY(project_scope) REFERENCES projects(name)"
        return [("id",            ("INTEGER PRIMARY KEY AUTOINCREMENT",)),
                ("name",          ("TEXT UNIQUE NOT NULL",)),
                ("role",          ("INTEGER NOT NULL",)),
                ("project_scope", ("TEXT",)),
                ("code",          ("TEXT NOT NULL",)),
                ("expires",       ("DATETIME",)),
                ("created",       ("DATETIME NOT NULL",))]



    @classmethod
    def index_defs(cls) -> List[Tuple[str, Tuple[str, ...], str]]:
        return [("index1", ("created",),       ""),
                ("index2", ("name",),          ""),
                ("index3", ("project_scope",), "")]

    @classmethod
    def trigger_defs(cls, table_name: str) -> List[Tuple[str, str, str, str]]:
        return []

    def to_row(self) -> List[Tuple[str, Any]]:
        col_names, _ = zip(*self.col_defs())

        return [(col_names[0], self.id),
                (col_names[1], self.name),
                (col_names[2], self.role),
                (col_names[3], self.project_scope),
                (col_names[4], self.code),
                (col_names[5], self.expires),
                (col_names[6], self.created)]

    @classmethod
    def from_row(cls, row: Tuple[Any]) -> "AccessKey":
        _id =           row[0]
        name =          row[1]
        role =          row[2]
        project_scope = row[3]
        code =          row[4]
        expires =       datetime.fromisoformat(row[5]) if isinstance(row[5], str) else None
        created =       row[6]

        access_key = AccessKey(name, role, project_scope, code, expires)
        access_key.id = _id
        access_key.created = datetime.fromisoformat(created)
        return access_key

