#!/usr/bin/env bash
# Verifies active catalog objects before any GCS writes. --apply provisions only
# the production analytics bucket and seeds verified EXISTING lake objects.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in --plan|--apply) ;; *) echo 'Usage: bash scripts/history-lake-seed.sh --plan|--apply' >&2; exit 1;; esac
python3 - "$1" <<'PY'
import hashlib, json, os, re, subprocess, sys
from pathlib import Path
mode = sys.argv[1]
project, bucket, region = 'gyanwire', 'gyanwire-analytics-lake', 'asia-south1'
identity = '1023853361537-compute@developer.gserviceaccount.com'
def local_root():
    env = dict(os.environ)
    for p in (Path('.env'), Path('gyanwire-server/.env')):
        if not p.exists(): continue
        for line in p.read_text().splitlines():
            if line.startswith('DUCKDB_LAKE_LOCAL_DIR='):
                env['DUCKDB_LAKE_LOCAL_DIR'] = line.split('=',1)[1].strip().strip('"\'')
    return (Path('gyanwire-server') / env.get('DUCKDB_LAKE_LOCAL_DIR','data/lake')).resolve()
def manifest():
    try:
        return subprocess.check_output(['bash','scripts/history-db-status.sh','--lake-manifest'],text=True)
    except subprocess.CalledProcessError:
        sys.exit('Cannot read the active catalog; no additional GCS operations will run.')
def sha(file):
    with file.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def cli(*args, capture=False):
    return subprocess.run(['gcloud',*args],check=True,capture_output=capture)
root = local_root(); snapshot = manifest(); entries=[]; failed=False
for line in snapshot.splitlines():
    key, rel, size, checksum, origin = line.split('\t')
    if not re.fullmatch(r'(?:silver|gold)/[A-Za-z0-9_./-]+',rel) or any(p in ('','.','..') for p in rel.split('/')):
        print(f'FAIL {key}: non-canonical object path'); failed=True; continue
    path=(root/rel).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        print(f'MISSING {key}: {rel}'); failed=True; continue
    digest=sha(path)
    if path.stat().st_size != int(size) or not re.fullmatch(r'[A-Fa-f0-9]{64}',checksum) or digest.lower()!=checksum.lower():
        print(f'MISMATCH {key}: {rel} (catalog bytes/hash do not match local file)'); failed=True; continue
    print(f'MATCH {key}: {rel} | {size} bytes | {origin}')
    entries.append((key,rel,path,digest))
if failed or not entries:
    sys.exit('Preflight stopped. No GCS changes were made. Resolve missing or mismatched active objects first.')
print(f'Verified {len(entries)} existing active objects.')
if mode == '--plan':
    print('Read-only plan complete. No production changes made.')
    sys.exit(0)
# No market source is fetched by this script. User execution of --apply authorizes
# seeding the existing project objects for which cloud retention is permitted.
if manifest()!=snapshot: sys.exit('Catalog changed during preflight. No GCS changes made; rerun.')
listed=cli('storage','buckets','list','--project='+project,'--format=value(name)',capture=True).stdout.decode().splitlines()
if bucket not in listed:
    cli('storage','buckets','create','gs://'+bucket,'--project='+project,'--location='+region,'--default-storage-class=STANDARD','--uniform-bucket-level-access','--public-access-prevention')
meta=json.loads(cli('storage','buckets','describe','gs://'+bucket,'--format=json',capture=True).stdout)
if meta.get('location','').lower()!=region or meta.get('public_access_prevention')!='enforced' or meta.get('uniform_bucket_level_access') is not True:
    sys.exit('Production bucket must be private with uniform access in asia-south1; refusing uploads.')
for key,rel,path,digest in entries:
    if sha(path)!=digest: sys.exit('Local object changed since preflight: '+key)
    uri='gs://'+bucket+'/'+rel
    result=subprocess.run(['gcloud','storage','cp','--if-generation-match=0',str(path),uri],capture_output=True)
    if result.returncode: print(f'{key}: upload did not create a new object; checking existing object.')
    data=cli('storage','cat',uri,capture=True).stdout
    if hashlib.sha256(data).hexdigest()!=digest: sys.exit('GCS checksum mismatch: '+key)
    print(f'GCS MATCH {key}')
if manifest()!=snapshot: sys.exit('Catalog changed during seed. Re-run to verify the new active objects before deployment.')
for role in ('roles/storage.objectViewer','roles/storage.objectCreator'):
    cli('storage','buckets','add-iam-policy-binding','gs://'+bucket,'--member=serviceAccount:'+identity,'--role='+role)
print('PASS: all active objects copied and verified; staging remains separate. No application deployed or database rows modified.')
PY
