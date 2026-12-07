#!/usr/bin/env python3
"""Encrypted Dwellune backup/recovery. Never restores into hosted production."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

LOOPBACK = {"127.0.0.1", "localhost", "::1"}
MAX_FILE = 100 * 1024 * 1024
PRODUCTION_HOST = "ozszcecoqftlvdkatane.supabase.co"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = urllib.request.build_opener(NoRedirect())


def run(args, *, env=None, capture=False):
    # Never print provider error bodies or command environment: they may contain PII.
    result = subprocess.run(args, env=env, stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, check=False)
    if result.returncode:
        raise RuntimeError(f"{Path(args[0]).name} failed ({result.returncode})")
    return result.stdout if capture else None


def setting(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing {name}")
    return value


def origin(value, fixture=False):
    u = urllib.parse.urlsplit(value)
    if u.username or u.password or u.query or u.fragment or u.path not in ("", "/"):
        raise RuntimeError("Invalid provider origin")
    if fixture:
        if u.scheme != "http" or u.hostname not in LOOPBACK:
            raise RuntimeError("Fixture sources must use loopback")
    elif u.scheme != "https" or not u.hostname:
        raise RuntimeError("Provider must use HTTPS")
    return f"{u.scheme}://{u.netloc}"


def safe_url(url, fixture):
    u = urllib.parse.urlsplit(url)
    if u.username or u.password or u.fragment:
        raise RuntimeError("Invalid asset URL")
    if fixture:
        if u.scheme != "http" or u.hostname not in LOOPBACK:
            raise RuntimeError("Fixture media must use loopback")
    elif u.scheme != "https" or u.hostname != "res.cloudinary.com":
        raise RuntimeError("Unexpected Cloudinary delivery host")
    return url


def query(sql):
    value = run(["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql], capture=True)
    return json.loads(value.decode().strip())


def inventory():
    return query("""
    select jsonb_build_object(
      'buckets',coalesce((select jsonb_agg(to_jsonb(b) order by b.id) from storage.buckets b),'[]'::jsonb),
      'storage',coalesce((select jsonb_agg(to_jsonb(o) order by o.bucket_id,o.name) from storage.objects o),'[]'::jsonb),
      'cloudinary',coalesce((select jsonb_agg(to_jsonb(c) order by c.cloudinary_asset_id) from
        (select distinct cloudinary_asset_id,cloudinary_public_id,cloudinary_version from public.catalog_media
         where provider='cloudinary' and cloudinary_asset_id is not null) c),'[]'::jsonb))
    """)


def hash_file(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def request(url, headers):
    return HTTP.open(urllib.request.Request(url, headers=headers), timeout=30)


def download(url, headers, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    total = 0
    with request(url, headers) as response, path.open("xb") as target:
        if response.status != 200:
            raise RuntimeError("Provider did not return file")
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > MAX_FILE:
                raise RuntimeError("File exceeds configured backup limit")
            target.write(chunk)
    return total


def capture(args):
    fixture = args.fixture
    if fixture:
        if setting("PGHOST") not in LOOPBACK or os.environ.get("PGHOSTADDR") not in (None,"",*LOOPBACK) or os.environ.get("PGSERVICE") or not setting("PGDATABASE").startswith("dwellune_qa_"):
            raise RuntimeError("Fixture database must be explicitly isolated")
    elif os.environ.get("DWELLUNE_BACKUP_APPROVED") != "true":
        raise RuntimeError("Production capture requires explicit destination approval")
    destination = Path(args.destination).resolve()
    if not destination.is_dir():
        raise RuntimeError("Approved destination must already exist")
    supabase = origin(setting("DWELLUNE_BACKUP_SUPABASE_ORIGIN"), fixture)
    cloud_api = origin(setting("DWELLUNE_BACKUP_CLOUDINARY_API_ORIGIN") if fixture else "https://api.cloudinary.com", fixture)
    cloud = setting("DWELLUNE_BACKUP_CLOUDINARY_CLOUD")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", cloud):
        raise RuntimeError("Invalid cloud name")
    storage_key = setting("DWELLUNE_BACKUP_STORAGE_KEY")
    cloud_auth = base64.b64encode((setting("DWELLUNE_BACKUP_CLOUDINARY_KEY")+":"+setting("DWELLUNE_BACKUP_CLOUDINARY_SECRET")).encode()).decode()
    old_umask = os.umask(0o077)
    try:
        with tempfile.TemporaryDirectory(prefix="dw-backup-") as work:
            root = Path(work)
            initial = inventory()
            run(["pg_dump", "--format=custom", "--file", str(root/"database.dump")])
            files = []
            for item in initial["storage"]:
                bucket, name = item["bucket_id"], item["name"]
                rel = "storage/"+hashlib.sha256(json.dumps([bucket,name]).encode()).hexdigest()
                path = root/rel
                endpoint = supabase+"/storage/v1/object/authenticated/"+urllib.parse.quote(bucket,safe="")+"/"+urllib.parse.quote(name,safe="/")
                headers={"apikey":storage_key}
                if not storage_key.startswith("sb_secret_"):
                    headers["Authorization"]="Bearer "+storage_key
                size = download(endpoint, headers, path)
                files.append({"kind":"storage","bucket":bucket,"name":name,"path":rel,"bytes":size,"sha256":hash_file(path)})
            for item in initial["cloudinary"]:
                asset = item["cloudinary_asset_id"]
                if not isinstance(asset,str) or not re.fullmatch(r"[a-fA-F0-9]{32}",asset):
                    raise RuntimeError("Invalid Cloudinary asset ID")
                endpoint=cloud_api+"/v1_1/"+cloud+"/resources/"+asset
                with request(endpoint,{"Authorization":"Basic "+cloud_auth}) as response:
                    detail=json.loads(response.read(1024*1024))
                if detail.get("asset_id")!=asset or detail.get("public_id")!=item["cloudinary_public_id"] or str(detail.get("version"))!=str(item["cloudinary_version"]):
                    raise RuntimeError("Cloudinary asset changed or inventory mismatch")
                rel="cloudinary/"+asset
                path=root/rel
                size=download(safe_url(detail["secure_url"],fixture),{},path)
                if detail.get("bytes") is not None and size!=int(detail["bytes"]):
                    raise RuntimeError("Cloudinary download size mismatch")
                files.append({"kind":"cloudinary","asset_id":asset,"public_id":detail["public_id"],"version":detail["version"],"path":rel,"bytes":size,"sha256":hash_file(path)})
            if inventory()!=initial:
                raise RuntimeError("Media inventory changed during capture; retry from a stable snapshot")
            (root/"inventory.json").write_text(json.dumps(initial,sort_keys=True),encoding="utf8")
            files.extend({"kind":"metadata","path":name,"bytes":(root/name).stat().st_size,"sha256":hash_file(root/name)} for name in ["database.dump","inventory.json"])
            manifest={"version":1,"captured_at":datetime.now(timezone.utc).isoformat(),"fixture":fixture,"files":files,
                      "storage_objects":len(initial["storage"]),"cloudinary_assets":len(initial["cloudinary"]),
                      "consistency":"pg_dump database snapshot; matching media inventories before/after capture"}
            (root/"manifest.json").write_text(json.dumps(manifest,sort_keys=True),encoding="utf8")
            archive=root/"payload.tar.gz"
            with tarfile.open(archive,"w:gz") as tar:
                for entry in ["manifest.json",*[f["path"] for f in files]]:
                    tar.add(root/entry,arcname=entry,recursive=False)
            stamp=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            final=destination/f"dwellune-{stamp}.cms"
            temporary=destination/(final.name+".partial")
            try:
                run(["openssl","cms","-encrypt","-aes-256-gcm","-binary","-in",str(archive),"-outform","DER","-out",str(temporary),str(Path(args.certificate).resolve())])
                os.chmod(temporary,0o600)
                os.replace(temporary,final)
            finally:
                temporary.unlink(missing_ok=True)
            print(json.dumps({"result":"captured","archive":final.name,"storage_objects":manifest["storage_objects"],"cloudinary_assets":manifest["cloudinary_assets"],"encrypted_bytes":final.stat().st_size}))
    finally:
        os.umask(old_umask)


def restore(args):
    if os.environ.get("PGHOSTADDR") not in (None,"",*LOOPBACK) or os.environ.get("PGSERVICE") or os.environ.get("PGSERVICEFILE"):
        raise RuntimeError("Restore does not accept alternate host or service configuration")
    if setting("PGHOST") not in LOOPBACK or not setting("PGDATABASE").startswith("dwellune_qa_restore_"):
        raise RuntimeError("Restore requires a loopback database named dwellune_qa_restore_*")
    count=query("select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')")
    if count:
        raise RuntimeError("Restore database is not empty")
    target=Path(args.destination).resolve()
    if not target.is_dir() or any(target.iterdir()):
        raise RuntimeError("Restore destination must be a new empty directory")
    old_umask=os.umask(0o077)
    try:
        with tempfile.TemporaryDirectory(prefix="dw-restore-") as work:
            root=Path(work)
            archive=root/"payload.tar.gz"
            run(["openssl","cms","-decrypt","-binary","-inform","DER","-in",str(Path(args.archive).resolve()),"-recip",str(Path(args.certificate).resolve()),"-inkey",str(Path(args.private_key).resolve()),"-out",str(archive)])
            extracted=root/"data"
            extracted.mkdir()
            with tarfile.open(archive,"r:gz") as tar:
                members=tar.getmembers()
                if any(not m.isfile() or m.size>MAX_FILE*10 for m in members):
                    raise RuntimeError("Unsafe archive contents")
                tar.extractall(extracted,filter="data")
            manifest=json.loads((extracted/"manifest.json").read_text())
            expected={"manifest.json"}
            for item in manifest["files"]:
                name=item["path"]
                if not re.fullmatch(r"(database\.dump|inventory\.json|(?:storage|cloudinary)/[a-f0-9]{32,64})",name) or name in expected:
                    raise RuntimeError("Invalid or duplicate manifest path")
                expected.add(name)
                file=extracted/name
                if file.stat().st_size!=item["bytes"] or hash_file(file)!=item["sha256"]:
                    raise RuntimeError("Backup integrity check failed")
            if {str(f.relative_to(extracted)) for f in extracted.rglob("*") if f.is_file()}!=expected:
                raise RuntimeError("Unexpected backup contents")
            run(["pg_restore","--exit-on-error","--single-transaction","--no-owner","--dbname",setting("PGDATABASE"),str(extracted/"database.dump")])
            for path in expected-{"database.dump"}:
                out=target/path
                out.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(extracted/path,out)
            print(json.dumps({"result":"restored","storage_objects":manifest["storage_objects"],"cloudinary_assets":manifest["cloudinary_assets"],"checksums_verified":len(manifest["files"])}))
    finally:
        os.umask(old_umask)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="action",required=True)
    cap=sub.add_parser("capture")
    cap.add_argument("--fixture",action="store_true")
    cap.add_argument("--destination",required=True)
    cap.add_argument("--certificate",required=True)
    res=sub.add_parser("restore")
    res.add_argument("--archive",required=True)
    res.add_argument("--destination",required=True)
    res.add_argument("--certificate",required=True)
    res.add_argument("--private-key",required=True)
    args=parser.parse_args()
    try:
        (capture if args.action=="capture" else restore)(args)
    except (OSError,ValueError,KeyError,RuntimeError,urllib.error.URLError,tarfile.TarError) as exc:
        # Only controlled error descriptions; no response bodies, paths or credentials.
        print(json.dumps({"result":"failed","reason":str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__}))
        raise SystemExit(1) from None


if __name__=="__main__":
    main()
