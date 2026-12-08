"""Read-only production backup; restore and migration rehearsal use a local socket only."""
import sys
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.parse import unquote, urlparse, quote

ROOT = Path(__file__).resolve().parent.parent
BACKUP = ROOT / "backups" / (sys.argv[1] if len(sys.argv)>1 else "cart-homologacao-definitiva-20261203")
PROJECT = "edc2e902-7ff8-4377-9a75-adf2eec66dcc"
APP = "7cbf9c90-f2c7-4351-b1c2-3939491353be"
POSTGRES = "612d8c23-b0e6-4c6c-90d4-b972c7c772ec"
BIN = Path("/usr/lib/postgresql/18/bin")
os.umask(0o077)
BACKUP.mkdir(mode=0o700, parents=True, exist_ok=True)

def run(args, env=None):
    result = subprocess.run([str(x) for x in args], cwd=ROOT, env=env,
                            capture_output=True, text=True)
    if result.returncode:
        # Never print arguments or environment: they may contain credentials.
        raise RuntimeError(f"{Path(str(args[0])).name} failed ({result.returncode}): {result.stderr[-1600:]}")
    return result.stdout

def variables(service):
    text = run(["railway", "variable", "list", "--project", PROJECT,
                "--environment", "production", "--service", service, "--json"])
    return json.loads(text)

app_vars = variables(APP)
db_vars = variables(POSTGRES)
(BACKUP / "app-variables.private.json").write_text(json.dumps(app_vars))
(BACKUP / "db-variables.private.json").write_text(json.dumps(db_vars))
url = db_vars.get("DATABASE_PUBLIC_URL")
dump = BACKUP / "postgres-before.dump"
if dump.exists():
    raise RuntimeError("Backup already exists; refusing to overwrite")
print("Reading production snapshot and writing a private PostgreSQL backup...", flush=True)
if url:
    parsed = urlparse(url)
    remote_env = dict(os.environ, PGHOST=parsed.hostname, PGPORT=str(parsed.port or 5432),
                      PGUSER=unquote(parsed.username or "postgres"), PGPASSWORD=unquote(parsed.password or ""),
                      PGDATABASE=parsed.path.lstrip("/"), PGSSLMODE="require", PGCONNECT_TIMEOUT="20",
                      PGAPPNAME="ocean-cart-backup-readonly")
    run([BIN / "pg_dump", "--format=custom", "--no-owner", "--no-acl", "--file", dump], remote_env)
else:
    # Existing Railway private service, temporary account key; stdout is binary, never printed.
    with dump.open("xb") as output:
        result = subprocess.run([
            "ssh", "-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
            "-o", "UserKnownHostsFile=/tmp/ocean-cart-railway-known-hosts",
            "-i", os.environ.get("CART_RAILWAY_SSH_KEY", "/tmp/ocean-b2b-railway-key"),
            "b04006c7-868c-4fd8-a324-fe3fa169d147@ssh.railway.com",
            'pg_dump --format=custom --no-owner --no-acl -h 127.0.0.1 -U "$PGUSER" "$PGDATABASE"',
        ], stdout=output, stderr=subprocess.PIPE)
    if result.returncode:
        raise RuntimeError("Private backup failed: " + result.stderr.decode()[-1600:])
listing = run([BIN / "pg_restore", "--list", dump])
(BACKUP / "postgres-backup-contents.private.txt").write_text(listing)
print(f"Backup created ({dump.stat().st_size} bytes). Restoring locally...", flush=True)
local = Path(tempfile.mkdtemp(prefix="ocean-cart-restore-"))
local_env = dict(os.environ, PGHOST=str(local), PGPORT="55441", PGUSER="backup_verify",
                 PGDATABASE="postgres", PGSSLMODE="disable")
local_env.pop("PGPASSWORD", None)
started = False
try:
    run([BIN / "initdb", "-D", local / "data", "-A", "trust", "-U", "backup_verify", "--no-locale", "-E", "UTF8"])
    run([BIN / "pg_ctl", "-D", local / "data", "-l", local / "server.log",
         "-o", f"-k {local} -c listen_addresses='' -p 55441 -F", "-w", "start"])
    started = True
    run([BIN / "pg_restore", "--exit-on-error", "--clean", "--if-exists", "--no-owner", "--no-acl", "-d", "postgres", dump], local_env)
    def sql(query):
        return run([BIN / "psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", query], local_env).strip()
    tables = json.loads(sql("SELECT json_agg(tablename ORDER BY tablename) FROM pg_tables WHERE schemaname='public'"))
    expected = ["Session", "ActivityEvent", "CustomerIdentityGrant"]
    assert all(t in tables for t in expected), "Existing Pixel tables missing from restored backup"
    counts = {t: int(sql(f'SELECT count(*) FROM "{t}"')) for t in expected}
    migrations = json.loads(sql('SELECT json_agg(t) FROM (SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at) t'))
    baseline = ROOT / "prisma/production/migrations/00000000000000_ocean_joias_init/migration.sql"
    baseline_checksum = hashlib.sha256(baseline.read_bytes()).hexdigest()
    for migration in migrations:
        path = ROOT / "prisma/production/migrations" / migration["migration_name"] / "migration.sql"
        assert path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == migration["checksum"], "Applied migration checksum differs"
        assert migration["finished_at"] and not migration["rolled_back_at"], "Incomplete migration"
    old_cart_columns = sql("SELECT string_agg(quote_ident(column_name), ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name='PersistentCart' AND column_name <> 'expiresAt'")
    old_cart_hash = sql(f'SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY row_to_json(t)::text),\'\')) FROM (SELECT {old_cart_columns} FROM "PersistentCart") t') if old_cart_columns else None
    pixel_schema_query = "SELECT json_agg(t) FROM (SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('Session','ActivityEvent','CustomerIdentityGrant') ORDER BY table_name,ordinal_position) t"
    pixel_before = sql(pixel_schema_query)
    # Verify existing rows are byte-identical after the additive migration on this restored copy.
    hashes = {t: sql(f'SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY row_to_json(t)::text),\'\')) FROM "{t}" t') for t in expected}
    local_url = f"postgresql://backup_verify@localhost:55441/postgres?host={quote(str(local), safe='')}"
    migration_env = dict(local_env, DATABASE_URL=local_url)
    schema = ROOT / "prisma/production/schema.prisma"
    result = run(["node", "node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", schema], migration_env)
    (BACKUP / "migration-rehearsal.txt").write_text(result)
    assert sql(pixel_schema_query) == pixel_before, "Pixel schema changed"
    for table in expected:
        assert int(sql(f'SELECT count(*) FROM "{table}"')) == counts[table], "Existing rows lost"
        assert sql(f'SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY row_to_json(t)::text),\'\')) FROM "{table}" t') == hashes[table], "Existing rows changed"
    if old_cart_columns:
        assert sql(f'SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY row_to_json(t)::text),\'\')) FROM (SELECT {old_cart_columns} FROM "PersistentCart") t') == old_cart_hash, "Existing cart data changed"
    assert int(sql('SELECT count(*) FROM "PersistentCart" WHERE "expiresAt" > "updatedAt" + interval \'7 days\'')) == 0, "Cart retention exceeds seven days"
    diff = run(["node", "node_modules/prisma/build/index.js", "migrate", "diff", "--from-url", local_url,
                "--to-schema-datamodel", schema, "--exit-code"], migration_env)
    (BACKUP / "schema-diff-after-rehearsal.txt").write_text(diff)
    scopes = json.loads(sql('SELECT json_agg(t) FROM (SELECT shop, scope FROM "Session" WHERE "isOnline"=false) t'))
    summary = {"backup": str(dump), "bytes": dump.stat().st_size,
               "sha256": hashlib.sha256(dump.read_bytes()).hexdigest(),
               "restoreVerified": True, "existingTables": tables, "restoredCounts": counts,
               "migrationsBefore": migrations, "pixelDataUnchangedAfterMigration": True,
               "migrationRehearsalPassed": True, "offlineSessionScopes": scopes,
               "productionWritesPerformed": False,
               "originalCartFlags": {k: app_vars.get(k) for k in ["OCEAN_CART_ENABLED", "OCEAN_CART_CUSTOMER_ALLOWLIST", "OCEAN_CART_RESTORE_ENABLED", "OCEAN_CART_ORDER_WEBHOOK_READY"]}}
    (BACKUP / "preflight.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, ensure_ascii=False), flush=True)
finally:
    if started:
        run([BIN / "pg_ctl", "-D", local / "data", "-m", "fast", "-w", "stop"])
    # The restored database contains real backup data: remove only this owned temporary cluster.
    if local.name.startswith("ocean-cart-restore-") and local.parent == Path(tempfile.gettempdir()):
        shutil.rmtree(local)
