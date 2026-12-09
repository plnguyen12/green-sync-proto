#!/usr/bin/env python3
"""Generate per-farm credentials locally; no network or secret printing."""
import argparse,json,pathlib,re,secrets
p=argparse.ArgumentParser();p.add_argument('username');p.add_argument('--file',type=pathlib.Path,default=pathlib.Path('history-accounts.local.json'));a=p.parse_args()
if not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',a.username):p.error('Use letters, digits, underscore, dash only')
data=json.loads(a.file.read_text()) if a.file.exists() else {}
if a.username in data:p.error('Account exists; do not rotate inadvertently')
data[a.username]={'read':secrets.token_urlsafe(32),'write':secrets.token_urlsafe(32)}
with a.file.open('w',encoding='utf-8') as f:json.dump(data,f,indent=2)
try:a.file.chmod(0o600)
except OSError:pass
print('Credentials saved locally; keep private:',a.file)
