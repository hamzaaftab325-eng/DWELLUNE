"""Native multi-connection checkout QA. Use only a CLEAN disposable local QA DB."""
import argparse
import concurrent.futures
import json
import os
import re
import statistics
import subprocess
import time
import uuid

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--database", required=True)
parser.add_argument("--port", type=int, default=55432)
args = parser.parse_args()
if not re.fullmatch(r"dwellune_qa_[a-z0-9_]+", args.database) or not 1024 <= args.port <= 65535:
    raise SystemExit("Only a disposable local dwellune_qa_* database is permitted")
env = {key: os.environ[key] for key in ("PATH", "HOME", "LANG", "SYSTEMROOT") if key in os.environ}
env.update(PGCONNECT_TIMEOUT="5", PGSSLMODE="disable")
cmd = ["psql", "-X", "-w", "-qAt", "-h", "127.0.0.1", "-p", str(args.port), "-U", "postgres", "-d", args.database, "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
def sql(statement, must_pass=True):
    start = time.perf_counter()
    run = subprocess.run(cmd + ["-c", statement], env=env, capture_output=True, text=True, timeout=45)
    elapsed = (time.perf_counter() - start) * 1000
    if must_pass and run.returncode:
        raise RuntimeError("Local QA query failed: " + (re.search(r"ERROR:\s+([0-9A-Z]{5})", run.stderr) or ["", "unknown"])[1])
    return run, elapsed
def value(statement):
    return sql(statement)[0].stdout.strip()
def require(condition, label):
    if not condition:
        raise AssertionError(label)
    print("PASS " + label, flush=True)
def metrics(values):
    values=sorted(values)
    return {"count":len(values),"p50_ms":round(statistics.median(values),2),"p95_ms":round(values[min(len(values)-1,int(.95*len(values)))],2),"max_ms":round(values[-1],2)}

require(value("select inet_server_addr()::text||'|'||current_database()") == "127.0.0.1/32|" + args.database, "local disposable target guard")
require(value("select count(*) from public.catalog_products") == "0" and value("select count(*) from public.orders") == "0", "clean database")
sql("""
insert into public.catalog_categories(id,slug,name) values('c1500000-0000-4000-8000-000000000101','qa15-race','QA race');
insert into public.catalog_products(id,category_id,slug,name,description,seo_title,seo_description,status,approved_at) values('c1500000-0000-4000-8000-000000000102','c1500000-0000-4000-8000-000000000101','qa15-race-item','QA race item','Fixture','QA','QA','published',now());
insert into public.catalog_variants(id,product_id,sku,name,price_minor) values('c1500000-0000-4000-8000-000000000103','c1500000-0000-4000-8000-000000000102','QA15-RACE','QA variant',100000);
insert into public.inventory_balances(variant_id,quantity) values('c1500000-0000-4000-8000-000000000103',1);
insert into public.catalog_media(product_id,path,alt_text) values('c1500000-0000-4000-8000-000000000102','qa15-race/front.webp','QA media');
insert into public.delivery_rules(city_slug,city_name,fee_minor,is_active) values('qa15-race-city','QA city',25000,true);
""")
items='[{"sku":"QA15-RACE","quantity":1}]'
quote=json.loads(value(f"set role service_role; select public.quote_promoted_checkout('{items}','qa15-race-city','+923001500010','')"))
token=quote["quote_token"]
require(quote["total_minor"] == 125000 and re.fullmatch("[a-f0-9]{64}",token), "canonical server quote")
def place(request):
    return f"set role service_role; select public.place_settings_cod_order('{items}','qa15-race-city','QA fixture','+923001500010','Synthetic QA address',null,'{request}',125000,'','{token}',null)"
ids=[str(uuid.uuid4()) for _ in range(20)]
def attempt(request):
    run,elapsed=sql(place(request),must_pass=False)
    code="OK" if run.returncode==0 else (re.search(r"ERROR:\s+([0-9A-Z]{5})",run.stderr) or ["","unknown"])[1]
    return request,code,elapsed,run.stdout.strip() if code=="OK" else None
with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
    outcomes=list(pool.map(attempt,ids))
accepted=[row for row in outcomes if row[1]=="OK"]
denied=[row for row in outcomes if row[1]=="DW002"]
require(len(accepted)==1 and len(denied)==19, "20 concurrent final-unit requests: 1 accepted, 19 out of stock")
require(value("select count(*) from public.orders")=="1", "exactly one committed order")
require(value("select quantity from public.inventory_balances where variant_id='c1500000-0000-4000-8000-000000000103'")=="0", "stock never negative")
require(value("select count(*) from public.inventory_movements where order_id is not null")=="1", "one inventory ledger debit")
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
    replays=list(pool.map(attempt,[accepted[0][0]]*10))
require(all(row[1]=="OK" and row[3]==accepted[0][3] for row in replays), "10 concurrent identical retries return original receipt")
require(value("select count(*) from public.orders")=="1" and value("select count(*) from public.inventory_movements where order_id is not null")=="1", "replay creates no new order or debit")
def listing(_):
    run,elapsed=sql("set role anon;select public.list_catalog_products(null,'newest',false,1)")
    if json.loads(run.stdout)["total"]!=1:
        raise AssertionError("listing count mismatch")
    return elapsed
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
    timings=list(pool.map(listing,range(100)))
print("CHECKOUT_MS",json.dumps(metrics([r[2] for r in outcomes])))
print("REPLAY_MS",json.dumps(metrics([r[2] for r in replays])))
print("CATALOG_MS",json.dumps(metrics(timings)))
print("CONCURRENCY_PASS: leave the disposable database for inspection, then drop it locally")
