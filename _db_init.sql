-- Create Projects table
CREATE TABLE IF NOT EXISTS Projects (
    name TEXT PRIMARY KEY,
    passcode TEXT,
    created DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Create Instances table
CREATE TABLE IF NOT EXISTS Instances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    project TEXT NOT NULL,
    persistent INTEGER NOT NULL,
    created DATETIME DEFAULT CURRENT_TIMESTAMP
    FOREIGN KEY(project) REFERENCES Projects(name)
);

("id", self.id),
                ("channel", self.channel),
                ("value_num", self.value if isinstance(self.value, (int, float)) else None),
                ("value_bool", self.value if isinstance(self.value, bool) else None),
                ("value_str", self.value if isinstance(self.value, str) else None),
                ("value_blob", self.value if isinstance(self.value, bytes) else None),
                ("value_datetime", self.value if isinstance(self.value, datetime) else None),
                ("value_tensor", json.dumps({"array": self.value.tobytes().hex(),
                                             "shape": self.value.shape,
                                             "dtype": str(self.value.dtype)})
                                 if isinstance(self.value, np.ndarray) else None),

                ("tag_num", self.tag if isinstance(self.tag, int) else None),
                ("tag_bool", self.tag if isinstance(self.tag, bool) else None),
                ("tag_str", self.tag if isinstance(self.tag, str) else None),
                ("order_no", self.order_no),
                ("timestamp", self.timestamp),

-- Create Instances table
CREATE TABLE IF NOT EXISTS TelemetryData (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project TEXT NOT NULL
    instance
    channel TEXT NOT NULL,
    value_num NUMERIC,
    value_bool INTEGER,
    value_str TEXT,
    value_blob BLOB,
    value_datetime DATETIME,
    value_tensor TEXT,
    project TEXT NOT NULL,
    persistent INTEGER NOT NULL,
    created DATETIME DEFAULT CURRENT_TIMESTAMP
    FOREIGN KEY(project) REFERENCES Projects(name)
);

