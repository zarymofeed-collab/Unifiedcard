"""Apply once, only to the specified empty Unifiedcard project via Supabase Management API."""
import json
import os
from pathlib import Path
import sys
import urllib.request
import urllib.error

REF = "ozrwtsnlgfuhabmtvrbj"
ROOT = Path(__file__).resolve().parents[1]
URL = "https://api.supabase.com/v1/projects/" + REF + "/database/query"
CHECK = """select current_setting('server_version') as version,
 (select count(*) from pg_tables where schemaname='public') as tables,
 (select count(*) from auth.users) as accounts,
 (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r' and not c.relrowsecurity) as unprotected"""

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def query(sql):
    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not token:
        sys.exit("SUPABASE_ACCESS_TOKEN missing")
    req = urllib.request.Request(URL, json.dumps({"query":sql}).encode(),
        {"Authorization":"Bearer "+token,"Content-Type":"application/json"})
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=90) as response:
            return json.load(response)
    except urllib.error.HTTPError as e:
        sys.exit(f"Supabase HTTP {e.code}. Check project state before retrying.")
    except (OSError, ValueError):
        sys.exit("Management API unavailable. Check project state before retrying.")

def migration():
    parts = ["begin;","""do $$ begin
    if exists(select from pg_tables where schemaname='public') or exists(select from auth.users)
    then raise exception 'project is not empty'; end if; end$$;"""]
    for f in sorted((ROOT/"supabase"/"migrations").glob("*.sql")):
        text = f.read_text(encoding="utf-8").strip()
        if not text.startswith("begin;") or not text.endswith("commit;"):
            sys.exit("unexpected migration structure")
        parts.append(text[6:-7])
    parts.append("commit;")
    return "\n".join(parts)

if __name__=="__main__":
    mode = sys.argv[1] if len(sys.argv)>1 else "check"
    if mode=="render":
        print(migration())
        sys.exit()
    result = query(CHECK)[0]
    print(result)
    if mode=="apply":
        if int(result["tables"]) or int(result["accounts"]):
            sys.exit("Not an empty project")
        query(migration())
        result=query(CHECK)[0]
        print(result)
        if int(result["unprotected"]) or not int(result["tables"]):
            sys.exit("RLS or schema verification failed")
    if mode=="test":
        print(query((ROOT/"tests"/"acceptance.sql").read_text(encoding="utf-8")))
