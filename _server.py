import asyncio
import datetime
import sys
import signal
from quart_jwt_extended import JWTManager, verify_jwt_in_request, get_jwt_identity, decode_token
from quart_jwt_extended import create_access_token, create_refresh_token
import sqlite3
import os
import _utils as utils
from _message import WebsocketResponse, TelemetryMessage
import bcrypt
from platformdirs import user_data_dir
from quart import Quart, websocket, jsonify, render_template, send_file
from quart import g, request, has_request_context, redirect, url_for
from _server_utils import start_server, auth_required, DBManager, server_http_res, simple_query_builder
from _server_utils import make_internal_http_call, TelemetryConnectionManager, telemetry_query_builder
from _server_utils import get_public_ip, get_local_ip, get_server_binding, check_if_token_in_blocklist
from _server_utils import verify_jwt_in_websocket
import _schema as schema
from datetime import datetime, timedelta

app = Quart(__name__)

# Define configurable globals
DATABASE_DIR = os.getenv("GREENEYES_SERVER_DATABASE_DIR", user_data_dir(appname="greeneyes"))
DATABASE = os.path.join(DATABASE_DIR, "greeneyes.db")
INACTIVITY_TIMEOUT = os.getenv("GREENEYES_SERVER_INACTIVITY_TIMEOUT", None)
SECRET = os.getenv("GREENEYES_SERVER_SECRET", None)
JWT_ACCESS_TOKEN_DURATION = int(os.getenv("GREENEYES_SERVER_JWT_ACCESS_TOKEN_DURATION", 60 * 15))
JWT_REFRESH_TOKEN_DURATION = int(os.getenv("GREENEYES_SERVER_JWT_REFRESH_TOKEN_DURATION", 60 * 60 * 24))
JWT_SHARE_TOKEN_DURATION = int(os.getenv("GREENEYES_SERVER_JWT_SHARE_TOKEN_DURATION", 60 * 60 * 8))
# TODO: reinstate secrete auth required
IS_AUTH_REQUIRED = False  # bool(SECRET)

app.config["JWT_SECRET_KEY"] = SECRET
app.config["JWT_BLACKLIST_ENABLED"] = True
app.config["JWT_IDENTITY_CLAIM"] = "sub"
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = JWT_ACCESS_TOKEN_DURATION
app.config["JWT_REFRESH_TOKEN_EXPIRES"] = JWT_REFRESH_TOKEN_DURATION
app.config["JWT_BLACKLIST"] = set()

jwt = JWTManager(app)

# Define non-configurable globals
PONG_MSG = "'PONG' - GREENEYES TELEMETRY SERVER"
RESERVED_SHARE_TOKEN_NAME = "greeneyes-default-share-token"
SHUTDOWN_EVENT_FLAG_KEY = "SHUTDOWN_EVENT_FLAG_KEY"
db_helper = DBManager(DATABASE)
telconn_manager = TelemetryConnectionManager()

ROLE_TYPE_ADMIN = schema.AccessKey.ROLE_TYPE_ADMIN
ROLE_TYPE_READWRITE = schema.AccessKey.ROLE_TYPE_READWRITE
ROLE_TYPE_READONLY = schema.AccessKey.ROLE_TYPE_READONLY

# if __name__ == "_server":
#     if multiprocessing.current_process().name == "MainProcess":
#         print("never prints with hypercorn")


@app.after_request
async def add_cors_headers(response):
    # TODO: maybe add some security options here
    response.headers["Access-Control-Allow-Origin"] = "*"
    # response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS, PUT, DELETE"
    # response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    # response.headers["Access-Control-Expose-Headers"] = "Server"
    response.headers["Access-Control-Allow-Methods"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "*"
    response.headers["Access-Control-Expose-Headers"] = "*"
    return response


@jwt.token_in_blacklist_loader
def _check_if_token_in_blocklist(jwt_payload):
    return check_if_token_in_blocklist(jwt_payload)


@app.route('/')
async def index():
    return redirect(url_for('get_welcome_dom'))
    # return redirect("/demo", code=302)

@app.route('/ping')
def ping():
    app.logger.debug("(server) Ping!")
    return PONG_MSG, 200

# @app.route('/demo', methods=['GET'])
# async def get_demo_dom():
#     return await render_template("welcome.html")

@app.route('/menu', methods=['GET'])
# @app.route('/browse', methods=['GET'])
@app.route('/projects/<proj_name>/menu', methods=['GET'])
@app.route('/projects/<proj_name>/instances/<int:inst_id>/menu', methods=['GET'])
async def get_welcome_dom(proj_name: str = None, inst_id: int = None):
    return await render_template("welcome.html", __ENV_IDE_SERVER__=False)


@app.route('/projects/<proj_name>/instances/<int:inst_id>/telemetry', methods=['GET'])
async def get_telemetry_dom(proj_name: str = None, inst_id: int = None):
    return await render_template("telemetry.html", __ENV_IDE_SERVER__=False)

@app.route('/authenticate', methods=['POST'])
async def authenticate():
    """Call when client does not have a valid access token or refresh token. Expects access key in request body"""
    try:
        # Create access keys table and specs if needed
        for sql_stmt in schema.AccessKey.sql_table_spec():
            db_helper.execute_write(sql_stmt)

        # Check to see if there are any access keys on file yet
        is_first_auth = len(db_helper.execute_read("SELECT id FROM AccessKeys")) == 0

        # At this point, if this is the first time anyone has tried authenticating with the server, it is assumed this
        # must be the root user trying to authenticate. As such, add an entry to the access keys table for the
        # root user with admin privileges
        if is_first_auth:
            # Construct new access keys
            new_key = schema.AccessKey("root", schema.AccessKey.ROLE_TYPE_ADMIN, None, "", None)

            # Set the bypass auth flag to true so that we can talk to the end point for creating access keys (this
            # flag will automatically reset to false/none after the request, and the flag is only good for this
            # request and is not accessible by other requests that may be taking place at the same time)
            g.bypass_auth = True
            return await create_access_key(internal_request=new_key.to_json())

        # Get credentials from body
        credentials = await request.data
        credentials = credentials.decode("utf-8")
        cred_name, cred_code = str.split(credentials, " ")  # raises exception for too many or too few values to unpack

        # Lookup key code hash from database for this credential name
        query_stmt, query_params = simple_query_builder(table="AccessKeys", params={"name": cred_name},
                                                        supported_cols=schema.AccessKey.col_names())
        query_res = db_helper.execute_read(query_stmt, query_params)

        # Ensure an entry for this credential name was found in the database before continuing
        if len(query_res) == 0:
            return server_http_res(status=404, text="Access key not found.")

        # Decode row result from query
        db_key = schema.AccessKey.from_row(query_res[0])

        # Compare provided code with hashed code in database
        if not bcrypt.checkpw(cred_code.encode("utf-8"), db_key.code.encode("utf-8")):
            # Unauthorized
            return server_http_res(status=401, text="Provided credentials are not valid.")

        # Provided access key checks out
        # Ensure this access key has not expired
        curr_date = datetime.now()
        if db_key.expires is not None and db_key.expires < curr_date:
            # Unauthorized - access key expired
            return server_http_res(status=401, text="Provided credentials have expired.")

        # Create an access token and a refresh token to represent this access key
        # Set access token claims
        token_claims = {"role": db_key.role, "project_scope": db_key.project_scope, "kid": db_key.id}

        # Set time-to-live for tokens
        ttl_cap = db_key.expires - curr_date if db_key.expires is not None else None
        max_access_ttl = timedelta(seconds=JWT_ACCESS_TOKEN_DURATION) if bool(JWT_ACCESS_TOKEN_DURATION) else ttl_cap
        max_refresh_ttl = timedelta(seconds=JWT_REFRESH_TOKEN_DURATION) if bool(JWT_REFRESH_TOKEN_DURATION) else ttl_cap
        access_ttl_delta = max_access_ttl or False if ttl_cap is None else min(ttl_cap, max_access_ttl)
        refresh_ttl_delta = max_refresh_ttl or False if ttl_cap is None else min(ttl_cap, max_refresh_ttl)

        # Return tokens
        access_token = create_access_token(db_key.name, expires_delta=access_ttl_delta, user_claims=token_claims)
        refresh_token = create_refresh_token(db_key.name, expires_delta=refresh_ttl_delta, user_claims=token_claims)
        return server_http_res(status=200, data={"access_token": access_token, "refresh_token": refresh_token})

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/reauthenticate', methods=['POST'])
async def reauthenticate():
    """Call when client's access token has expired and needs a new access token. Expects refresh token in request body"""
    try:
        # Get refresh token from body
        refresh_token = (await request.data).decode("utf-8").strip()
        if not refresh_token:
            return server_http_res(status=400, text="Missing refresh token")

        # Decode the token, verify it is a refresh token type, and parse identity and claims
        try:
            decoded_token = decode_token(refresh_token)  # will raise exception if token is expired

            # Ensure token is not blacklisted
            if check_if_token_in_blocklist(decoded_token):
                return server_http_res(status=401, text="Unauthorized: invalid token")

            # Ensure this token is a refresh token and not an access token
            if decoded_token["type"] != "refresh":
                return server_http_res(status=401, text="Unauthorized: invalid token type")

            identity = decoded_token["sub"]
            claims = decoded_token["user_claims"]
        except:
            return server_http_res(status=401, text="Unauthorized: invalid token")

        # Create and return access token
        jwt_token = create_access_token(identity, user_claims=claims)
        return server_http_res(status=200, data=jwt_token)

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/unauthenticate', methods=['POST'])
async def unauthenticate():
    """Call to invalidate an access token or a refresh token. Expects token in request body"""
    try:
        # Get token from body
        token = (await request.data).decode("utf-8").strip()
        if not token:
            return server_http_res(status=400, text="Missing token")

        # Decode the token and add it to the black list
        try:
            decoded_token = decode_token(token)  # will raise exception if token is expired

            # Black list this token
            app.config["JWT_BLACKLIST"].add(decoded_token["jti"])
        except:
            return server_http_res(status=200, text="Token already invalid")

        return server_http_res(status=200, text="OK")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/access-keys/<key_name>', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN, identity_requirement="<key_name>")
async def get_access_key(key_name: str):
    g.bypass_auth = True
    return await get_access_keys(internal_request={"name": key_name}, singular=True)


@app.route('/access-keys', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def get_access_keys(internal_request: dict = None, singular=False):
    try:
        # Create access keys table and specs if needed
        for sql_stmt in schema.AccessKey.sql_table_spec():
            db_helper.execute_write(sql_stmt)

        # Parse request params and build query
        req_params = internal_request or utils.convert_types(request.args.to_dict())
        query_stmt, query_params = simple_query_builder(table="AccessKeys", params=req_params,
                                                        supported_cols=schema.AccessKey.col_names())

        # Run query and parse results
        query_res = db_helper.execute_read(query_stmt, query_params)
        keys = [schema.AccessKey.from_row(row).to_json() for row in query_res]
        keys = next(iter(keys), None) if singular is True else keys

        if keys is None:
            return server_http_res(status=404, text="Access key not found.")
        else:
            return server_http_res(status=200, data=keys)

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/access-keys', methods=['POST'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def create_access_key(internal_request: dict = None):
    try:
        # Create access keys table and specs if needed
        for sql_stmt in schema.AccessKey.sql_table_spec():
            db_helper.execute_write(sql_stmt)

        # Get new access key from request
        req_data = internal_request or await request.get_json()
        new_key = schema.AccessKey.from_json(req_data)

        # Ensure new key name does not contain any spaces - this is illegal (see authentication method)
        if str(" ") in new_key.name:
            server_http_res(status=400, text="Access key names must not contain spaces.")

        # Ensure new key name does not match the reserved share token name - this is illegal
        if new_key.name == RESERVED_SHARE_TOKEN_NAME:
            server_http_res(status=400, text="The provided name for the access key in the request is a reserved name.")

        # At this point, the code from the access key in the request is assumed to be empty, so we will create
        # random code and apply a one-way hash for it here
        new_key_value = utils.generate_random_token(32)
        new_key.code = bcrypt.hashpw(new_key_value.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

        # Insert row for new access key
        col_names, new_row_vals = zip(*new_key.to_row())
        new_row = db_helper.execute_write(f"""INSERT INTO AccessKeys ({",".join(col_names)})
                                              VALUES({','.join(['?'] * len(col_names))}) RETURNING *""", new_row_vals)

        # Deserialize access key once again from new row so that we may replace the key code hash value with the
        # non-hashed key code value as to inform the caller, just this once, what the actual key code value is
        new_key = schema.AccessKey.from_row(new_row)
        new_key.code = new_key_value

        # Return successful response along with the new row
        return server_http_res(status=200, data=new_key.to_json())

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/access-keys/<key_name>', methods=['DELETE'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def delete_access_key(key_name: str):
    try:
        # Ensure access key exists
        _, key_res_data, _, _ = await make_internal_http_call(get_access_key, key_name=key_name)
        if bool(key_res_data):
            key = schema.AccessKey.from_json(key_res_data)
        else:
            return server_http_res(status=404, text="Access key not found.")

        # Delete access key from database
        db_helper.execute_write("DELETE FROM AccessKeys WHERE name = ?", (key.name,))

        # Add access key name to blacklist
        app.config["JWT_BLACKLIST"].add(f"{key.name}({key.id})")

        return server_http_res(status=200, text="OK")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="<proj_name>")
async def get_project(proj_name: str):
    g.bypass_auth = True
    return await get_projects(internal_request={"name": proj_name}, singular=True)


@app.route('/projects', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="*")
async def get_projects(internal_request: dict = None, singular=False):
    try:
        # Create project table and specs if needed
        for sql_stmt in schema.Project.sql_table_spec():
            db_helper.execute_write(sql_stmt)

        # Parse request params and build query
        req_params = internal_request or utils.convert_types(request.args.to_dict())
        query_stmt, query_params = simple_query_builder(table="Projects", params=req_params,
                                                        supported_cols=schema.Project.col_names())

        # Run query and parse results
        query_res = db_helper.execute_read(query_stmt, query_params)
        projects = [schema.Project.from_row(row).to_json() for row in query_res]
        projects = next(iter(projects), None) if singular is True else projects

        if projects is None:
            return server_http_res(status=404, text="Project not found.")
        else:
            return server_http_res(status=200, data=projects)

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects', methods=['POST'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def create_project():
    try:
        # Create project table and specs if needed
        for sql_stmt in schema.Project.sql_table_spec():
            db_helper.execute_write(sql_stmt)

        # Get new project from request
        req_data = await request.get_json()
        new_proj = schema.Project.from_json(req_data)

        # Ensure project name is valid
        if not utils.is_url_safe(new_proj.name):
            return server_http_res(status=400, text="Invalid project name. Project name must be a URL safe string.")

        # Insert row for new project
        col_names, new_row_vals = zip(*new_proj.to_row())
        new_row = db_helper.execute_write(f"""INSERT INTO Projects ({",".join(col_names)})
                                              VALUES({','.join(['?'] * len(col_names))}) RETURNING *""", new_row_vals)

        # Return successful response along with the new row
        return server_http_res(status=200, data=schema.Project.from_row(new_row).to_json())

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>', methods=['DELETE'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def delete_project(proj_name: str):
    try:
        # TODO: remove demo logic
        if proj_name == "demo":
            return server_http_res(status=404, text="Cannot delete root demo project")

        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Delete project
        db_helper.execute_write("DELETE FROM Projects WHERE name = ?", (proj.name,))

        # Delete all instances under project
        inst_id_rows = db_helper.execute_read(f"SELECT id FROM Project{proj.id}Instances")
        for inst_id, in inst_id_rows:
            await make_internal_http_call(delete_instance, inst_id=inst_id)

        # Drop project instances table and vacuum
        db_helper.execute_write(f"DROP TABLE IF EXISTS Project{proj.id}Instances")
        db_helper.execute_write("VACUUM")

        return server_http_res(status=200, text="OK")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances/<int:inst_id>', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="<proj_name>")
async def get_instance(proj_name: str, inst_id: int):
    g.bypass_auth = True
    return await get_instances(proj_name=proj_name, internal_request={"id": inst_id}, singular=True)


@app.route('/projects/<proj_name>/instances', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="<proj_name>")
async def get_instances(proj_name: str, internal_request: dict = None, singular=False):
    try:
        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Create instances table and specs if needed
        for sql_stmt in schema.Instance.sql_table_spec(proj_id=proj.id):
            db_helper.execute_write(sql_stmt)

        # Parse request params and build query
        req_params = internal_request or utils.convert_types(request.args.to_dict())
        query_stmt, query_params = simple_query_builder(table=f"Project{proj.id}Instances", params=req_params,
                                                        supported_cols=schema.Instance.col_names())

        # Run query and parse results
        query_res = db_helper.execute_read(query_stmt, query_params)
        instances = [schema.Instance.from_row(row).to_json() for row in query_res]
        instances = next(iter(instances), None) if singular is True else instances

        if instances is None:
            return server_http_res(status=404, text="Instance not found.")
        else:
            return server_http_res(status=200, data=instances)

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances', methods=['POST'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READWRITE, project_scope="<proj_name>")
async def create_instance(proj_name: str):
    try:
        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Create instance table and specs if needed
        for sql_stmt in schema.Instance.sql_table_spec(proj_id=proj.id):
            db_helper.execute_write(sql_stmt)

        # Get new instance from request
        req_data = await request.get_json()
        new_inst = schema.Instance.from_json(req_data)

        # Insert row for new instance
        col_names, new_row_vals = zip(*new_inst.to_row())
        new_row = db_helper.execute_write(f"""INSERT INTO Project{proj.id}Instances ({",".join(col_names)})
                                              VALUES({','.join(['?'] * len(col_names))}) RETURNING *""", new_row_vals)

        # Parse new instance from new row
        new_inst = schema.Instance.from_row(new_row)

        # Get new row after trigger updates are made to increment the instance iteration and update the name_iter
        new_row = db_helper.execute_read(f"SELECT * FROM Project{proj.id}Instances WHERE id = ?", (new_inst.id,))[0]

        # Create telemetry table under this instance
        for sql_stmt in schema.TelemetryData.sql_table_spec(proj_id=proj.id, inst_id=new_inst.id):
            db_helper.execute_write(sql_stmt)

        # Allow this new instance to inherit its widgets from the previous instance if one exists
        await make_internal_http_call(inherit_widgets, proj_name=proj.name, inst_id=new_inst.id)

        # Return successful response along with the new row
        return server_http_res(status=200, data=schema.Instance.from_row(new_row).to_json())

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances/<int:inst_id>', methods=['DELETE'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READWRITE, project_scope="<proj_name>")
async def delete_instance(proj_name: str, inst_id: int):
    try:
        # TODO: remove demo logic
        if proj_name == "demo" and inst_id == 1:
            return server_http_res(status=404, text="Cannot delete root demo instance")

        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Perform soft delete on instance
        db_helper.execute_write(f"UPDATE Project{proj.id}Instances SET deleted = ? WHERE id = ?", (True, inst_id))

        # Delete telemetry table if one exists under this instance
        db_helper.execute_write(f"DROP TABLE IF EXISTS Project{proj.id}Instance{inst_id}Telemetry")

        # Delete widgets table if one exists under this instance
        db_helper.execute_write(f"DROP TABLE IF EXISTS Project{proj.id}Instance{inst_id}Widgets")

        return server_http_res(status=200, text="OK")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances/<int:inst_id>/widgets/<int:widget_id>', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="<proj_name>")
async def get_widget(proj_name: str, inst_id: int, widget_id: int):
    g.bypass_auth = True
    return await get_widgets(proj_name=proj_name, inst_id=inst_id, internal_request={"id": widget_id}, singular=True)


@app.route('/projects/<proj_name>/instances/<int:inst_id>/widgets', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="<proj_name>")
async def get_widgets(proj_name: str, inst_id: int, internal_request: dict = None, singular=False):
    try:
        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Ensure instance exists
        _, inst_res_data, _, _ = await make_internal_http_call(get_instance, proj_name=proj_name, inst_id=inst_id)
        if bool(inst_res_data):
            inst = schema.Instance.from_json(inst_res_data)
        else:
            return server_http_res(status=404, text="Instance not found.")

        # Create widgets table and specs if needed
        for sql_stmt in schema.Widget.sql_table_spec(proj_id=proj.id, inst_id=inst.id):
            db_helper.execute_write(sql_stmt)

        # Parse request params and build query
        req_params = internal_request or utils.convert_types(request.args.to_dict())
        query_stmt, query_params = simple_query_builder(table=f"Project{proj.id}Instance{inst.id}Widgets",
                                                        params=req_params, supported_cols=schema.Widget.col_names())

        # Run query and parse results
        query_res = db_helper.execute_read(query_stmt, query_params)
        widgets = [schema.Widget.from_row(row).to_json() for row in query_res]
        widgets = next(iter(widgets), None) if singular is True else widgets

        if widgets is None:
            return server_http_res(status=404, text="Widget not found.")
        else:
            return server_http_res(status=200, data=widgets)

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances/<int:inst_id>/widgets', methods=['POST', 'PUT'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READWRITE, project_scope="<proj_name>")
async def create_or_update_widget(proj_name: str, inst_id: int):
    try:
        # TODO: remove demo logic
        # --- DEMO ROOT INSTANCE PROTECTION -----------------------------------------
        if proj_name == "demo" and inst_id == 1:

            # Extract auth header
            auth_header = request.headers.get("Authorization", None)

            if not auth_header or not auth_header.startswith("Bearer "):
                # No token → treat as if widget modification does not exist
                return server_http_res(status=400, text="Cannot modify root demo widgets")

            # Extract JWT token string
            token = auth_header.split(" ", 1)[1]

            try:
                decoded = decode_token(token)
            except Exception:
                # Invalid token → pretend this route doesn't exist
                return server_http_res(status=400, text="Cannot modify root demo widgets")

            # Check subject claim
            sub = decoded.get("sub")

            if sub != "root":
                # Token is valid but NOT the Big Chief token → deny access
                return server_http_res(status=400, text="Cannot modify root demo widgets")
        # ---------------------------------------------------------------------------

        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Ensure instance exists
        _, inst_res_data, _, _ = await make_internal_http_call(get_instance, proj_name=proj_name, inst_id=inst_id)
        if bool(inst_res_data):
            inst = schema.Instance.from_json(inst_res_data)
        else:
            return server_http_res(status=404, text="Instance not found.")

        # Create widgets table and specs if needed
        for sql_stmt in schema.Widget.sql_table_spec(proj_id=proj.id, inst_id=inst.id):
            db_helper.execute_write(sql_stmt)

        # Get new or updated widget from request
        req_data = await request.get_json()
        new_widget = schema.Widget.from_json(req_data)

        # Insert row or update row for new widget
        col_names, new_row_vals = zip(*new_widget.to_row())
        sql_op = "INSERT" if request.method.upper() == "POST" else "INSERT OR REPLACE"
        new_row = db_helper.execute_write(f"""{sql_op} INTO Project{proj.id}Instance{inst.id}Widgets 
                                              ({",".join(col_names)})
                                              VALUES({','.join(['?'] * len(col_names))}) RETURNING *""", new_row_vals)

        # Return successful response along with the new row
        return server_http_res(status=200, data=schema.Widget.from_row(new_row).to_json())

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances/<int:inst_id>/widgets/<int:widget_id>', methods=['DELETE'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READWRITE, project_scope="<proj_name>")
async def delete_widget(proj_name: str, inst_id: int, widget_id: int):
    try:
        # TODO: remove demo logic
        # --- DEMO ROOT INSTANCE PROTECTION -----------------------------------------
        if proj_name == "demo" and inst_id == 1:

            # Extract auth header
            auth_header = request.headers.get("Authorization", None)

            if not auth_header or not auth_header.startswith("Bearer "):
                # No token → treat as if widget modification does not exist
                return server_http_res(status=400, text="Cannot modify root demo widgets")

            # Extract JWT token string
            token = auth_header.split(" ", 1)[1]

            try:
                decoded = decode_token(token)
            except Exception:
                # Invalid token → pretend this route doesn't exist
                return server_http_res(status=400, text="Cannot modify root demo widgets")

            # Check subject claim
            sub = decoded.get("sub")

            if sub != "root":
                # Token is valid but NOT the Big Chief token → deny access
                return server_http_res(status=400, text="Cannot modify root demo widgets")
        # ---------------------------------------------------------------------------

        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Ensure instance exists
        _, inst_res_data, _, _ = await make_internal_http_call(get_instance, proj_name=proj_name, inst_id=inst_id)
        if bool(inst_res_data):
            inst = schema.Instance.from_json(inst_res_data)
        else:
            return server_http_res(status=404, text="Instance not found.")

        # Delete widget row from database
        db_helper.execute_write(f"DELETE FROM Project{proj.id}Instance{inst.id}Widgets WHERE id = ?", (widget_id,))

        return server_http_res(status=200, text="OK")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/projects/<proj_name>/instances/<int:inst_id>/widgets/inherit', methods=['POST', 'PUT'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READWRITE, project_scope="<proj_name>")
async def inherit_widgets(proj_name: str, inst_id: int):
    try:
        # Ensure project exists
        _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
        if bool(proj_res_data):
            proj = schema.Project.from_json(proj_res_data)
        else:
            return server_http_res(status=404, text="Project not found.")

        # Ensure instance exists
        _, inst_res_data, _, _ = await make_internal_http_call(get_instance, proj_name=proj_name, inst_id=inst_id)
        if bool(inst_res_data):
            inst = schema.Instance.from_json(inst_res_data)
        else:
            return server_http_res(status=404, text="Instance not found.")

        # Create widgets table and specs if needed
        for sql_stmt in schema.Widget.sql_table_spec(proj_id=proj.id, inst_id=inst.id):
            db_helper.execute_write(sql_stmt)

        # TODO: remove demo logic
        demo_id = 2 if proj_name == "demo" else inst.id
        # Lookup last ancestor instance
        prev_inst_rows = db_helper.execute_read(f"""SELECT * FROM Project{proj.id}Instances
                                                    WHERE id < ? ORDER BY id DESC LIMIT 1""", (demo_id,))

        # Ensure this instance has at least one ancestor instance
        if len(prev_inst_rows) == 0:
            return server_http_res(status=200, text="NOOP")

        # Fetch widgets owned by latest ancestor instance
        prev_inst = schema.Instance.from_row(prev_inst_rows[0])
        widget_rows = db_helper.execute_read(f"SELECT * FROM Project{proj.id}Instance{prev_inst.id}Widgets")

        # Ensure there is at least one widget to inherit from
        if len(widget_rows) == 0:
            return server_http_res(status=200, text="NOOP")

        # Copy over widgets from the latest ancestor instance
        db_helper.execute_write_many(f"""INSERT INTO Project{proj.id}Instance{inst.id}Widgets
                                         VALUES ({",".join("?" for _ in range(len(widget_rows[0])))})""",
                                     widget_rows)

        return server_http_res(status=200, text="OK")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.websocket('/projects/<proj_name>/instances/<int:inst_id>/telemetry/incoming')
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READWRITE, project_scope="<proj_name>")
async def incoming_telemetry(proj_name: str, inst_id: int):
    await websocket.accept(subprotocol="json")

    # Get client details
    client_ip, client_port = utils.safe_unpack(websocket.scope.get("client"), n_expected=2)
    if client_ip is None or client_port is None:
        await websocket.close(code=4000, reason="Could not resolve client address info.")
        return
    else:
        src_addr = f"{client_ip}:{client_port}"

    # Ensure project exists
    _, proj_res_data, _, http_status = await make_internal_http_call(get_project, proj_name=proj_name)
    if bool(proj_res_data):
        proj = schema.Project.from_json(proj_res_data)
    else:
        # Avoid calling websocket.close() for 401 (unauthorized responses since the auth_required decorator will
        # automatically close the websocket on a 401
        if http_status != 401:
            await websocket.close(code=4000, reason="Project not found.")
        return

    # Ensure instance exists
    _, inst_res_data, _, http_status = await make_internal_http_call(get_instance, proj_name=proj_name, inst_id=inst_id)
    if bool(inst_res_data):
        inst = schema.Instance.from_json(inst_res_data)
    else:
        # Avoid calling websocket.close() for 401 (unauthorized responses since the auth_required decorator will
        # automatically close the websocket on a 401
        if http_status != 401:
            await websocket.close(code=4000, reason="Instance not found.")
        return

    # Define proactive event loop function for sending unsolicited messages to the telemetry source
    async def proactive_event_loop(q: asyncio.Queue):
        while True:
            try:
                # Wait for message to come through queue, but don't block the async event loop in this thread
                pro_msg = await q.get()  # pro_msg = await asyncio.to_thread(q.get)

                # Ensure message is a valid telemetry message; otherwise, drop the connection and exit event loop
                if not isinstance(pro_msg, TelemetryMessage):
                    await telconn_manager.drop_source_connection(proj.name, inst.id, src_addr, id(websocket))
                    break

                # Ensure the opcode for the telemetry message is supported for sending unsolicited messages to the
                # telemetry source
                if pro_msg.api_opcode not in [pro_msg.API_OPCODE_CAPTURE, pro_msg.API_OPCODE_ALERT,
                                              pro_msg.API_OPCODE_BUSMSG]:
                    app.logger.debug(f"(server) Unsupported message type found in the proactive event loop for sending"
                                     f" messages to telemetry source. [opcode: {pro_msg.api_opcode}] [text: {pro_msg}]")
                    continue

                # Send message to telemetry source
                await websocket.send(pro_msg.to_jsonstr())
                app.logger.debug(f"(server) Sent message to telemetry source: {pro_msg}")

            except asyncio.CancelledError:
                # Websocket connection no longer active, drop it from the connection manager
                await telconn_manager.drop_source_connection(proj.name, inst.id, src_addr, id(websocket))

                # Perform any message recovery or damage control operations as needed
                await telconn_manager.rectify_dropped_messages(proj.name, inst.id, src_addr,
                                                               error_msg=(
                                                                   "Message could not be delivered to telemetry source"
                                                                   " due to a client server disconnect."),
                                                               should_try_reroute=True,
                                                               dropped_msg=pro_msg if "pro_msg" in locals() else None,
                                                               dead_msg_queue=q, is_source=True)

                # Re-raise exception for asyncio event loop
                raise

            except Exception as pel_e:
                # Unknown exception occurred
                # If the exception occurred during the transmitting of a message, notify the message sender of the error
                # if possible
                if "pro_msg" in locals():
                    await telconn_manager.rectify_dropped_messages(proj.name, inst.id, src_addr,
                                                                   error_msg=(
                                                                       f"An unknown error occurred during the attempt"
                                                                       f" to deliver this message. Error: {pel_e}"),
                                                                   should_try_reroute=False,
                                                                   dropped_msg=pro_msg,
                                                                   is_source=True)

                # Carry on so long as the websocket connection is still active
                continue

    # Add a source connection to the connection manager, and start the send event loop
    pro_msg_queue = await telconn_manager.add_source_connection(proj.name, inst.id, src_addr, id(websocket))
    asyncio.create_task(proactive_event_loop(pro_msg_queue))

    # Send hello message to source
    await pro_msg_queue.put(TelemetryMessage(proj.name, inst.id, TelemetryMessage.API_OPCODE_HELLO, msg_no=-1))

    # Enter the reactive event loop to listen for messages sent from the telemetry source
    while True:
        try:
            msg = await websocket.receive()  # Blocks async task until messages are received from the client
            msg = TelemetryMessage.from_jsonstr(msg)
            app.logger.debug(f"(server) WebSocket message received from source: {msg}")

            # Verify client authorization status if needed
            if IS_AUTH_REQUIRED:
                await verify_jwt_in_websocket(websocket)

            # Peek prior sender info tied to the message (if any - this would be the initiator), then reset message
            # sender info
            initiator_info = msg.get_sender_info()
            msg.set_sender_info(src_addr, is_source=True)

            # Set channel paths to source in connection manager
            [await telconn_manager.set_source_channel_route(proj.name, inst.id, src_addr, data.channel) for data in
             msg.data()]

            # Check application level opcode to figure out what task the sender wants to perform
            if msg.api_opcode == TelemetryMessage.API_OPCODE_CLOSE:
                await websocket.close(code=1000)
                break

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_INSERT_DATA:
                # Insert telemetry data into sql database
                data_tbl = f"Project{proj.id}Instance{inst.id}Telemetry"
                col_names = schema.TelemetryData.col_names()
                insert_op = f"INSERT INTO {data_tbl}({','.join(col_names)}) VALUES({','.join(['?'] * len(col_names))})"
                col_vals_list = [list(zip(*data.to_row()))[1] for data in msg.data()]
                db_helper.execute_write_many(insert_op, col_vals_list)

                # Notify subscribers (if any) of new data
                await telconn_manager.notify_subscribers(proj.name, inst.id, msg)

                # Notify active consumers of new channel data if needed
                await telconn_manager.notify_consumer_chan_explorers(proj.name, inst.id, msg)

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_PASSTHROUGH:
                # Check if this passthrough message has a specific consumer target
                if msg.get_passthrough_target() is not None:
                    await telconn_manager.notify_consumer_with_ip(proj.name, inst.id, msg.get_passthrough_target(), msg)
                else:
                    # Forward the telemetry data from this message directly to any subscribers that are listening
                    await telconn_manager.notify_subscribers(proj.name, inst.id, msg)

                    # Notify active consumers of new channel data if needed
                    await telconn_manager.notify_consumer_chan_explorers(proj.name, inst.id, msg)

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_BUSMSG:
                # Bus message received - a response from a tel source initiated by a request from a tel consumer
                # Resolve initiator (tel consumer) info
                initiator_ip, initiator_type = utils.safe_unpack(initiator_info, 2)

                # Notify the initiator
                await telconn_manager.notify_consumer_with_ip(proj.name, inst.id, initiator_ip, msg)

            else:
                raise Exception(f"Server received unsupported application level opcode ({msg.api_opcode})"
                                f" from telemetry source")

            # Send successful response back to the source
            res = WebsocketResponse(WebsocketResponse.STATUS_CODE_OK, "OK", msg.msg_no)
            await websocket.send(res.to_jsonstr())


        except asyncio.CancelledError:
            # Connection terminated
            # Insert null item into proactive message queue in order to ensure termination of the proactive event loop,
            # then drop source connection (in reverse order)
            await telconn_manager.drop_source_connection(proj.name, inst.id, src_addr, id(websocket))
            await pro_msg_queue.put(None)
            app.logger.debug("(server) WebSocket connection to telemetry source closed.")

            # Re-raise exception for asyncio event loop
            raise

        except Exception as e:
            # Unknown exception occurred
            # As long as the connection has not been closed, try and send an error response back to source and carry on
            if "msg" in locals():
                try:
                    res = WebsocketResponse(WebsocketResponse.STATUS_CODE_ERR,
                                            (f"Server encountered an error while attempting to process message."
                                             f" Error: {e}"),
                                            msg.__dict__.get("msg_no"))
                    await websocket.send(res.to_jsonstr())
                except:
                    # If any exception occurs here, something is wrong
                    # Break the reactive event loop and exit connection
                    break

    # Insert null item into proactive message queue in order to ensure termination of the proactive event loop, then
    # drop source connection (in reverse order)
    await telconn_manager.drop_source_connection(proj.name, inst.id, src_addr, id(websocket))
    await pro_msg_queue.put(None)
    app.logger.debug("(server) WebSocket connection to telemetry source closed.")


@app.websocket('/projects/<proj_name>/instances/<int:inst_id>/telemetry/outgoing')
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_READONLY, project_scope="<proj_name>")
async def outgoing_telemetry(proj_name: str, inst_id: int):
    await websocket.accept(subprotocol="json")

    # Get client details
    client_ip, client_port = utils.safe_unpack(websocket.scope.get("client"), n_expected=2)
    if client_ip is None or client_port is None:
        await websocket.close(code=4000, reason="Could not resolve client address info.")
        return
    else:
        cmr_addr = f"{client_ip}:{client_port}"

    # Ensure project exists
    _, proj_res_data, _, _ = await make_internal_http_call(get_project, proj_name=proj_name)
    if bool(proj_res_data):
        proj = schema.Project.from_json(proj_res_data)
    else:
        await websocket.close(code=4000, reason="Project not found.")
        return

    # TODO: remove demo logic
    if proj_name == "demo":
        inst_id = 1  # root demo instance

    # Ensure instance exists
    _, inst_res_data, _, _ = await make_internal_http_call(get_instance, proj_name=proj_name, inst_id=inst_id)
    if bool(inst_res_data):
        inst = schema.Instance.from_json(inst_res_data)
    else:
        await websocket.close(code=4000, reason="Instance not found.")
        return

    # Define proactive event loop function for sending unsolicited messages to the telemetry consumer
    async def proactive_event_loop(q: asyncio.Queue):
        while True:
            try:
                # Wait for message to come through queue, but don't block the async event loop in this thread
                pro_msg = await q.get()  # await asyncio.to_thread(q.get)
                # loop = asyncio.get_running_loop()
                # pro_msg = await loop.run_in_executor(None, q.get)

                # Ensure message is a valid telemetry message; otherwise, drop the connection and exit event loop
                if not isinstance(pro_msg, TelemetryMessage):
                    await telconn_manager.drop_consumer_connection(proj.name, inst.id, cmr_addr, id(websocket))
                    break

                # Check if the opcode for the telemetry message is a subscription op code since it requires special
                # handling and is not meant to be forwarded directly to consumers like any other proactive message
                if pro_msg.api_opcode == pro_msg.API_OPCODE_SUBSCRIPTION:
                    # Receiving a proactive message with a subscription op code here indicates we need to send what
                    # data has been received so far pertaining to this subscription from the database.
                    # Build and run the query for this subscription
                    query_stmt, query_args = telemetry_query_builder(proj.id, inst.id, pro_msg.get_subscription_info())
                    query_res = db_helper.execute_read(query_stmt, query_args)

                    # Serialize telemetry data from query result and put it into a telemetry message
                    sub_data_msg = TelemetryMessage(proj.name, inst.id,
                                                    api_opcode=TelemetryMessage.API_OPCODE_SUBSCRIPTION,
                                                    msg_no=pro_msg.msg_no,
                                                    data=[schema.TelemetryData.from_row(row) for row in query_res])

                    # Set subscription id for message, then send to consumer
                    sub_data_msg.set_subscription_id(pro_msg.get_subscription_id())
                    await websocket.send(sub_data_msg.to_jsonstr())
                    continue

                # Ensure the opcode for the telemetry message is supported for sending unsolicited messages to the
                # telemetry consumer
                if pro_msg.api_opcode not in [pro_msg.API_OPCODE_PASSTHROUGH, pro_msg.API_OPCODE_INSERT_DATA,
                                              pro_msg.API_OPCODE_ALERT, pro_msg.API_OPCODE_DISCOVERY,
                                              pro_msg.API_OPCODE_BUSMSG]:
                    app.logger.debug(f"(server) Unsupported message type found in the proactive event loop for sending"
                                     f" messages to telemetry consumer. [opcode: {pro_msg.api_opcode}] [text: {pro_msg}]")
                    continue

                # Send message to telemetry consumer
                await websocket.send(pro_msg.to_jsonstr())
                app.logger.debug(f"(server) Sent message to telemetry consumer: {pro_msg}")

            except asyncio.CancelledError as cancel_e:
                # Websocket connection no longer active, drop it from the connection manager
                await telconn_manager.drop_consumer_connection(proj.name, inst.id, cmr_addr, id(websocket))

                # Perform any message recovery or damage control operations as needed
                await telconn_manager.rectify_dropped_messages(proj.name, inst.id, cmr_addr,
                                                               error_msg=(
                                                                   "Message could not be delivered to telemetry source"
                                                                   " due to a client server disconnect."),
                                                               should_try_reroute=True,
                                                               dropped_msg=pro_msg if "pro_msg" in locals() else None,
                                                               dead_msg_queue=q, is_consumer=True)

                # Re-raise exception for asyncio event loop
                raise

            except Exception as pel_e:
                # Unknown exception occurred
                # If the exception occurred during the transmitting of a message, notify the message sender of the error
                # if possible
                if "pro_msg" in locals():
                    await telconn_manager.rectify_dropped_messages(proj.name, inst.id, cmr_addr,
                                                                   error_msg=(
                                                                       f"An unknown error occurred during the attempt"
                                                                       f" to deliver this message. Error: {pel_e}"),
                                                                   should_try_reroute=False,
                                                                   dropped_msg=pro_msg,
                                                                   is_consumer=True)

                # Carry on so long as the websocket connection is still active
                continue

    # Add a source connection to the connection manager, and start the send event loop
    pro_msg_queue = await telconn_manager.add_consumer_connection(proj.name, inst.id, cmr_addr, id(websocket))
    asyncio.create_task(proactive_event_loop(pro_msg_queue))

    # Send hello message to consumer
    await pro_msg_queue.put(TelemetryMessage(proj.name, inst.id, TelemetryMessage.API_OPCODE_HELLO, msg_no=-1))

    # Tell the newly connected consumer about all the awesome channels that are available
    chan_discovery_query = f"SELECT * FROM Project{proj.id}Instance{inst.id}Telemetry WHERE channel_msg_no = 1"
    chan_discovery_res = db_helper.execute_read(chan_discovery_query)
    await pro_msg_queue.put(TelemetryMessage(proj.name, inst.id,
                                       api_opcode=TelemetryMessage.API_OPCODE_DISCOVERY,
                                       msg_no=-1,
                                       data=[schema.TelemetryData.from_row(row) for row in chan_discovery_res]))

    # Enter the reactive event loop for receiving messages from the telemetry consumer
    while True:
        try:
            msg = await websocket.receive()  # Blocks async task until messages are received from the client
            msg = TelemetryMessage.from_jsonstr(msg)
            app.logger.debug(f"(server) WebSocket message received from consumer: {msg}")

            # Verify authorization status if needed
            if IS_AUTH_REQUIRED:
                await verify_jwt_in_websocket(websocket)

            # Set message sender info
            msg.set_sender_info(cmr_addr, is_consumer=True)

            # Check application level opcode to figure out what task the sender wants to perform
            if msg.api_opcode == TelemetryMessage.API_OPCODE_CLOSE:
                await websocket.close(code=1000)
                break

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_SUBSCRIPTION:
                # Subscription related message received
                # Get subscription info
                sub = msg.get_subscription_info()

                # Check to see if this subscription has been canceled
                if sub.canceled is True:
                    await telconn_manager.drop_subscription(proj.name, inst.id, cmr_addr, sub)
                else:
                    # Set channel paths to consumer in connection manager
                    for chan in sub.channels:
                        await telconn_manager.set_consumer_channel_route(proj.name, inst.id, cmr_addr, chan)

                    # Put this message in the proactive event loop queue for sending messages to this consumer so that
                    # we may run the query to get the telemetry data for this subscription in the same thread/queue that
                    # is responsible for pushing new telemetry data for the subscription to the consumer. This is done
                    # so that we can guarantee the consumer will receive the older data (if any) that already exists in
                    # the database before it receives new data, keeping a chronological send order
                    await telconn_manager.notify_consumer_with_ip(proj.name, inst.id, cmr_addr, msg)

                    # Add this subscription to the connection manager
                    await telconn_manager.set_subscription(proj.name, inst.id, cmr_addr, sub)

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_CAPTURE:
                # Capture related message received
                # Get capture info
                cap = msg.get_capture_info()

                # Set channel paths to consumer in connection manager
                for chan in cap.channels:
                    await telconn_manager.set_consumer_channel_route(proj.name, inst.id, cmr_addr, chan)

                # Notify telemetry sources of capture event (note: it's a little awkward, but since the capture info
                # will contain all the channels that the consumer wants to capture, we only need to send one message,
                # so we only need to notify the telemetry sources for one of the channels that is to be captured)
                await telconn_manager.notify_sources_for_chan(proj.name, inst.id, next(iter(cap.channels), None), msg)

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_BUSMSG:
                # Bus related message received
                # Get bus message info
                busmsg = msg.get_busmsg_info()

                # Check if this bus message has a specific destination
                if bool(busmsg.dest):
                    # Set number of bus routes on the bus message to just one
                    busmsg.n_routes = 1
                    msg.set_busmsg_info(busmsg)
                    await telconn_manager.notify_source_with_ip(proj.name, inst.id, busmsg.dest, msg)
                else:
                    # No destination specified. Relay this message to all active telemetry source connections
                    all_active_src_conns = set(await telconn_manager.list_active_source_conns(proj.name, inst.id))
                    # Set number of bus routes on the bus message
                    busmsg.n_routes = len(all_active_src_conns)
                    msg.set_busmsg_info(busmsg)
                    # Notify all source connections
                    for src_ip_addr in all_active_src_conns:
                        await telconn_manager.notify_source_with_ip(proj.name, inst.id, src_ip_addr, msg)

            elif msg.api_opcode == TelemetryMessage.API_OPCODE_PING:
                pass  # No-op, fall though to response
            else:
                raise Exception(f"Server received unsupported application level opcode ({msg.api_opcode})"
                                f" from telemetry consumer")

            # Send successful response back to the consumer
            res = TelemetryMessage(proj.name, inst.id, TelemetryMessage.API_OPCODE_ACK, msg.msg_no)
            await websocket.send(res.to_jsonstr())


        except asyncio.CancelledError:
            # Connection terminated
            # Insert null item into proactive message queue in order to ensure termination of the proactive event loop,
            # then drop connection to consumer (in reverse order)
            await telconn_manager.drop_consumer_connection(proj.name, inst.id, cmr_addr, id(websocket))
            await pro_msg_queue.put(None)
            app.logger.debug("(server) WebSocket connection to telemetry consumer closed.")

            # Re-raise exception for asyncio event loop
            raise

        except Exception as e:
            # Unknown exception occurred
            # As long as the connection has not been closed, try to send an error response back to consumer and carry on
            if "msg" in locals():
                try:
                    res = TelemetryMessage(proj.name, inst.id, TelemetryMessage.API_OPCODE_ALERT,
                                           msg.__dict__.get("msg_no"))
                    res.set_alert_info(f"Server encountered an error while attempting to process message. Error: {e}",
                                       is_error=True)
                    await websocket.send(res.to_jsonstr())
                except:
                    # If any exception occurs here, something is wrong
                    # Break the reactive event loop and exit connection
                    break

    # Insert null item into proactive message queue in order to ensure termination of the proactive event loop, then
    # drop connection to consumer (in reverse order)
    await telconn_manager.drop_consumer_connection(proj.name, inst.id, cmr_addr, id(websocket))
    await pro_msg_queue.put(None)
    app.logger.debug("(server) WebSocket connection to telemetry consumer closed.")


@app.route('/admin/disk-usage', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def get_disk_usage(internal_request: dict = None):
    try:
        disk_usage_res = {"aggregate": {"project_count": 0, "instances_count": 0, "db_size_bytes": .0},
                          "projects": [], "instances": []}

        # Get total db size
        disk_usage_res["aggregate"]["db_size_bytes"] = db_helper.get_db_size()

        # Get all projects matching request params
        internal_request = utils.convert_types(request.args.to_dict())
        _, proj_res_data, _, _ = await make_internal_http_call(get_projects, internal_request=internal_request)
        proj_list = [schema.Project.from_json(proj_data) for proj_data in proj_res_data]

        # Iterate over all projects in the query result
        for proj in proj_list:
            proj_details = {"project": proj.name, "size_bytes": db_helper.get_table_size(f"Project{proj.id}Instances"),
                            "instances": 0}

            # Get all instances matching request params
            _, inst_res_data, _, _ = await make_internal_http_call(get_instances, proj_name=proj.name,
                                                                   internal_request=internal_request)
            inst_list = [schema.Instance.from_json(inst_data) for inst_data in inst_res_data]

            # Iterate over all instances in the query result
            for inst in inst_list:
                inst_details = {"instance_id": inst.id, "instance_name": f"{inst.name}({inst.iteration})",
                                "size_bytes": .0}

                # Calculate size of all tables used for this instance
                inst_size = db_helper.get_table_size(f"Project{proj.id}Instance{inst.id}Telemetry")
                inst_size += db_helper.get_table_size(f"Project{proj.id}Instance{inst.id}Widgets")
                inst_details["size_bytes"] = inst_size
                disk_usage_res["instances"].append(inst_details)
                proj_details["size_bytes"] += inst_size
                proj_details["instances"] += 1
                disk_usage_res["aggregate"]["instances_count"] += 1

            disk_usage_res["projects"].append(proj_details)
            disk_usage_res["aggregate"]["project_count"] += 1

        return server_http_res(status=200, data=disk_usage_res)

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/admin/vacuum', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def vacuum_database():
    try:
        db_helper.execute_write("VACUUM")
        return server_http_res(status=200, data={})

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/admin/restore', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def restore_database():
    try:
        # TODO: remove demo block
        raise Exception("Cannot restore database in demo mode")

        db_helper.erase_database()
        return server_http_res(status=200, data={})

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/admin/info', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def info():
    try:
        resolved_host_ip, host_port = request.server
        bind_host_ip = get_server_binding(host_port)
        return server_http_res(status=200, data={
            "web_server": app.response_class().headers.get("Server", None),
            "visibility": 'public' if bind_host_ip == '0.0.0.0' else 'private',
            "authorization_required": bool(SECRET),
            "bind_ip_address": bind_host_ip,
            "bind_port": host_port,
            "private_ip_address": get_local_ip(),
            "public_ip_address": (get_public_ip() or 'not found') if bind_host_ip == '0.0.0.0' else 'N/A',
            "python_version": sys.version,
            "sqlite_version": sqlite3.sqlite_version,
            "disk_storage_location": DATABASE_DIR
        })
    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/admin/sigterm', methods=['GET'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def terminate_server_proc():
    try:
        # TODO: remove demo block
        raise Exception("Cannot kill server process in demo mode")

        # Define a background task target for shutting down the server
        async def shutdown_task():
            await asyncio.sleep(5)
            os.kill(os.getpid(), signal.SIGTERM)

        # Run shutdown task in the background
        asyncio.create_task(shutdown_task())

        # Notify client that the server has successfully received shutdown event
        return server_http_res(status=200, text="Server will shutdown in 5 seconds or less")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/tokens/echo-decoded', methods=['POST'])
async def echo_decoded_token():
    try:
        # Get refresh token from body
        token = (await request.data).decode("utf-8").strip()
        if not token:
            return server_http_res(status=400, text="Missing token")

        # Decode the token and return its info
        try:
            decoded_token = decode_token(token)  # will raise exception if token is expired

            # Ensure token is not blacklisted
            if check_if_token_in_blocklist(decoded_token):
                return server_http_res(status=401, text="Unauthorized: invalid token")

            return server_http_res(status=200, data=decoded_token)
        except:
            return server_http_res(status=401, text="Invalid token")

    except Exception as e:
        return server_http_res(status=400, text=e)


@app.route('/tokens/generate-share-token', methods=['POST'])
@auth_required(IS_AUTH_REQUIRED, role_requirement=ROLE_TYPE_ADMIN)
async def generate_share_token():
    try:
        # Get json payload from request
        req_data = await request.get_json()

        # Ensure a project scope was provided (I don't think it's necessary to check if the project exists)
        project_scope = req_data.get("project", req_data.get("project_scope"))
        if not project_scope:
            return server_http_res(status=400, text="Project scope missing in request")

        # Set claims and time-to-live
        claims = {"role": ROLE_TYPE_READONLY, "project_scope": project_scope, "kid": -1}  # -1 for not being for a key
        ttl = timedelta(seconds=JWT_SHARE_TOKEN_DURATION)

        # Create and return access token
        access_token = create_access_token(RESERVED_SHARE_TOKEN_NAME, expires_delta=ttl, user_claims=claims)
        return server_http_res(status=200, data=access_token)

    except Exception as e:
        return server_http_res(status=400, text=e)
