#!/usr/bin/env python3
"""Redacted secret audit. Never prints credentials or matching source lines."""
import argparse, base64, hashlib, json, re, subprocess, sys, zipfile
from pathlib import Path

PATTERNS = {
 'supabase-secret': rb'sb_secret_[A-Za-z0-9_-]{16,}',
 'stripe-secret': rb'(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}',
 'openai-secret': rb'sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}',
 'github-token': rb'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})',
 'supabase-access-token': rb'sbp_[a-fA-F0-9]{32,}',
 'private-key': rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
}
JWT = re.compile(rb'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+')
ROOT = Path(__file__).resolve().parent.parent

def git(*args):
 return subprocess.check_output(['git', '-C', str(ROOT), *args], stderr=subprocess.DEVNULL)

def detect(data):
 result = []
 for kind, pattern in PATTERNS.items():
  for match in re.finditer(pattern, data):
   result.append((kind, hashlib.sha256(match.group()).hexdigest()[:12]))
 for match in JWT.finditer(data):
  try:
   payload = match.group().split(b'.')[1]
   claims = json.loads(base64.urlsafe_b64decode(payload + b'=' * (-len(payload) % 4)))
   if claims.get('role') == 'service_role':
    result.append(('supabase-service-role-jwt', hashlib.sha256(match.group()).hexdigest()[:12]))
   elif 'scopes' in claims and 'jti' in claims and 'aud' in claims:
    result.append(('oauth-api-token', hashlib.sha256(match.group()).hexdigest()[:12]))
  except (ValueError, TypeError, UnicodeError): pass
 return sorted(set(result))

def audit(scope):
 findings=[]; count=0
 def check(label,data):
  nonlocal count
  count+=1
  for kind,fingerprint in detect(data):
   findings.append({'location':label,'kind':kind,'fingerprint':fingerprint})
 if scope=='index':
  for entry in git('ls-files','--stage','-z').split(b'\0'):
   if not entry: continue
   meta,path=entry.split(b'\t',1); mode,oid,stage=meta.split()
   if mode==b'160000': continue
   check(path.decode(errors='replace'),git('cat-file','blob',oid.decode()))
 elif scope=='worktree':
  for path in ROOT.rglob('*'):
   if any(p in {'.git','node_modules'} for p in path.relative_to(ROOT).parts) or not path.is_file(): continue
   check(str(path.relative_to(ROOT)),path.read_bytes())
 elif scope=='history':
  objects=git('rev-list','--objects','HEAD').splitlines()
  for entry in objects:
   oid,_,path=entry.partition(b' ')
   kind=git('cat-file','-t',oid.decode()).strip()
   if kind in {b'blob',b'commit'}:
    check(f'{oid.decode()}:{path.decode(errors="replace")}',git('cat-file',kind.decode(),oid.decode()))
 else:
  with zipfile.ZipFile(scope) as archive:
   for item in archive.infolist():
    if not item.is_dir():check(item.filename,archive.read(item))
 return {'scope':scope,'items_checked':count,'findings':findings,
         'limitation':'Pattern-based scan; absence of matches does not prove absence of every possible secret.'}

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('scope',help='worktree, index, history, or a zip path')
 parser.add_argument('--report',type=Path);args=parser.parse_args()
 report=audit(args.scope); rendered=json.dumps(report,ensure_ascii=False,indent=2)
 if args.report:args.report.write_text(rendered+'\n')
 print(rendered)
 sys.exit(1 if report['findings'] else 0)
