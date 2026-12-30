import _utils as utils
import sqlite3
import os

def _db_init(database: str):

    # Delete any previous database instance if it exists
    if os.path.exists(database):
        os.remove(database)

    # Create database
    conn = sqlite3.connect(database)
    cur = conn.cursor()

    # Create user projects table
    cur.execute("""CREATE TABLE UserProjects(
                        name TEXT PRIMARY KEY
                        created DATETIME DEFAULT CURRENT_TIMESTAMP)"""); conn.commit()

    # Create user instances table
    cur.execute("""CREATE TABLE UserInstances(
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name TEXT NOT NULL,
                        project TEXT NOT NULL,
                        persistent INTEGER NOT NULL,
                        FOREIGN KEY(project) REFERENCES UserProjects(name)"""); conn.commit()

    # Create user states table
    cur.execute("""CREATE TABLE UserStates(
                        id INTEGER PRIMARY KEY AUTOINCREMENT
                        name TEXT,
                        project_id INTEGER NOT NULL,
                        instance_id INTEGER NOT NULL,
                        value_text TEXT,
                        value_num NUMERICAL,
                        FOREIGN KEY(project_id) REFERENCES UserProjects(id),
                        FOREIGN KEY(instance_id) REFERENCES UserInstances(id))"""); conn.commit()

    # Create default user states index
    cur.execute("""CREATE INDEX default_idx 
                        ON UserStates(name, project_id, instance_id)"""); conn.commit()

    # Create user metrics table
    cur.execute("""CREATE TABLE UserMetrics(
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        metric TEXT NOT NULL,
                        tag TEXT,
                        value_text TEXT,
                        value_num NUMERICAL)"""); conn.commit()

    # Create default user metrics index
    cur.execute("""CREATE INDEX default_idx 
                        ON UserMetrics(project, instance, id)"""); conn.commit()