#!/usr/bin/env python3
"""Password-free metadata validation and isolated-role SQL, never a provider client."""
import json
import re
import sys

EXTENSIONS = {"plpgsql": "1.0", "pg_stat_statements": "1.11", "pgcrypto": "1.3",
              "uuid-ossp": "1.1", "supabase_vault": "0.3.2"}
NAME = re.compile(r"^[a-zA-Z_][a-zA-Z_0-9$-]{0,62}$")
FLAGS = ("rolsuper", "rolinherit", "rolcreatedb", "rolcreaterole", "rolreplication", "rolbypassrls", "rolcanlogin")


def identifier(value):
    if not isinstance(value, str) or not NAME.fullmatch(value):
        raise ValueError("invalid metadata identifier")
    return '"' + value + '"'


def validate(data):
    if not isinstance(data, dict) or data.get("server_version_num") != "170012":
        raise ValueError("reviewed PostgreSQL version required")
    extensions = data.get("extensions")
    if not isinstance(extensions, list) or len(extensions) != len(EXTENSIONS):
        raise ValueError("extension inventory incomplete")
    if {e.get("extname"): e.get("extversion") for e in extensions} != EXTENSIONS:
        raise ValueError("extension inventory changed")
    roles = data.get("roles")
    if not isinstance(roles, list) or not 1 <= len(roles) <= 100:
        raise ValueError("role inventory incomplete")
    names = set()
    for role in roles:
        name = role.get("rolname")
        identifier(name)
        if name.startswith("pg_") or name in names:
            raise ValueError("invalid or duplicate role")
        names.add(name)
        if any(type(role.get(flag)) is not bool for flag in FLAGS):
            raise ValueError("role attributes incomplete")
        if type(role.get("rolconnlimit")) is not int or not -1 <= role["rolconnlimit"] <= 100000:
            raise ValueError("invalid connection limit")
        if role["rolsuper"] and name != "supabase_admin":
            raise ValueError("unexpected superuser")
    if "supabase_admin" not in names or not next(r for r in roles if r["rolname"] == "supabase_admin")["rolsuper"]:
        raise ValueError("bootstrap role missing")
    for extension in extensions:
        identifier(extension.get("schema"))
        if extension.get("owner") not in names:
            raise ValueError("extension owner missing")
    memberships = data.get("memberships")
    if not isinstance(memberships, list) or len(memberships) > 500:
        raise ValueError("memberships incomplete")
    seen = set()
    for grant in memberships:
        pair = (grant.get("granted_role"), grant.get("member"))
        for name in pair:
            identifier(name)
            if name not in names and not name.startswith("pg_"):
                raise ValueError("membership role missing")
        if pair in seen or pair[0] == pair[1] or any(type(grant.get(k)) is not bool for k in ("admin_option", "inherit_option", "set_option")):
            raise ValueError("invalid membership")
        seen.add(pair)
    schemas = data.get("schema_owners")
    if not isinstance(schemas, list) or len(schemas) > 100:
        raise ValueError("schema ownership inventory incomplete")
    for schema in schemas:
        identifier(schema.get("schema"))
        if schema.get("owner") not in names | {"pg_database_owner"}:
            raise ValueError("schema owner missing")
    events = data.get("event_triggers")
    if not isinstance(events, list) or len(events) > 100:
        raise ValueError("event inventory incomplete")
    for event in events:
        for field in ("evtname", "function_schema", "function_name"):
            identifier(event.get(field))
        if event.get("owner") not in names or event.get("evtenabled") not in ("O", "D", "R", "A"):
            raise ValueError("invalid event owner or mode")
    for key in ("schema_grants", "functions", "function_grants", "default_grants"):
        if not isinstance(data.get(key), list) or len(data[key]) > 20000:
            raise ValueError("permission inventory incomplete")
    return data


def roles_sql(data):
    # Mirror authorization attributes/membership in a disposable namespace.
    # Every provider login is locked. Only the local bootstrap role can connect.
    statements = []
    for role in data["roles"]:
        name = role["rolname"]
        if name == "supabase_admin":
            continue
        flags = ["NOLOGIN"]
        for key, flag in (("rolsuper", "SUPERUSER"), ("rolinherit", "INHERIT"),
                          ("rolcreatedb", "CREATEDB"), ("rolcreaterole", "CREATEROLE"),
                          ("rolreplication", "REPLICATION"), ("rolbypassrls", "BYPASSRLS")):
            flags.append(flag if role[key] else "NO" + flag)
        statements.append(f"CREATE ROLE {identifier(name)} {' '.join(flags)} CONNECTION LIMIT {role['rolconnlimit']};")
    for grant in data["memberships"]:
        # Built-in pg_monitor memberships already exist in a fresh cluster.
        if grant["member"].startswith("pg_"):
            continue
        for key, option in (("admin_option", "ADMIN"), ("inherit_option", "INHERIT"), ("set_option", "SET")):
            statements.append(f"GRANT {identifier(grant['granted_role'])} TO {identifier(grant['member'])} WITH {option} {'TRUE' if grant[key] else 'FALSE'};")
    return "\n".join(statements)


def compare(expected, actual):
    # Login locks are deliberate containment, never permission to activate them.
    names = {r["rolname"] for r in expected["roles"]}
    if names != {r["rolname"] for r in actual["roles"]}:
        raise ValueError("role inventory differs")
    normalize_roles = lambda rows: sorted([{k: r[k] for k in ("rolname", *FLAGS, "rolconnlimit") if k != "rolcanlogin"}
                                           for r in rows if r["rolname"] in names], key=lambda r: r["rolname"])
    if normalize_roles(expected["roles"]) != normalize_roles(actual["roles"]):
        raise ValueError("role attributes differ")
    if any(r["rolcanlogin"] for r in actual["roles"] if r["rolname"] != "supabase_admin"):
        raise ValueError("unexpected login role")
    for key in ("extensions", "memberships", "schema_owners", "event_triggers", "schema_grants",
                "functions", "function_grants", "default_grants"):
        canonical = lambda rows: sorted(json.dumps(row, sort_keys=True) for row in rows)
        reference = expected[key]
        if key == "extensions":
            # pg_dump has no extension-owner restore command. New extensions
            # belong to the restoring bootstrap superuser. Do not edit catalogs
            # or impersonate managed-provider extension privileges to hide this.
            reference = [{**row, "owner": "supabase_admin"} for row in reference]
        if canonical(reference) != canonical(actual[key]):
            raise ValueError("restored metadata differs")


if __name__ == "__main__":
    try:
        with open(sys.argv[2], encoding="utf-8") as handle:
            data = validate(json.load(handle))
        if sys.argv[1] == "roles":
            print(roles_sql(data))
        elif sys.argv[1] == "compare":
            with open(sys.argv[3], encoding="utf-8") as handle:
                compare(data, validate(json.load(handle)))
        elif sys.argv[1] != "validate":
            raise ValueError("invalid command")
    except (ValueError, KeyError, TypeError, IndexError, OSError):
        print("Recovery metadata validation failed.", file=sys.stderr)
        sys.exit(1)
