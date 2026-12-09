#!/usr/bin/env python3
"""Apply the additive patch against the 08-Dec GreenSync source, with guards."""
import argparse, pathlib, re, shutil, subprocess, sys, ast

def once(s, old, new):
    if s.count(old)!=1: raise ValueError('Expected exactly one anchor: '+old[:95])
    return s.replace(old,new,1)

def firmware(s, addon):
    if 'BEGIN GREENSYNC HISTORY ADDON' in s: return s
    if "'V21':'ricePump'" not in s or 'async def task_camera()' not in s: raise ValueError('Wrong firmware version; expected 08-Dec final V21')
    s=once(s,'async def task_network():',addon.rstrip()+'\n\nasync def task_network():')
    s=once(s,'    create_task(task_network())','    create_task(task_network())\n    create_task(task_history())')
    ast.parse(s)
    return s

def html(s):
    if 'aria-labelledby="gsTelegramTitle"' in s:
        s,n=re.subn(r'<section\b[^>]*aria-labelledby="gsTelegramTitle"[^>]*>.*?</section>', '',s,flags=re.S)
        if n!=1: raise ValueError('Unexpected Telegram panel count')
    if 'href="history.html"' not in s:
        s=once(s,'<div class="v2-nav__items">','<div class="v2-nav__items">\n<a class="v2-nav__button" href="history.html" style="text-decoration:none"><span aria-hidden="true">▥</span><span>Lịch sử</span></a>')
    return s

def monitor(s):
    if 'let tgBusy=' not in s:
        if re.search(r'telegramAction|renderTelegram|tgBusy',s): raise ValueError('Unexpected Telegram code layout')
        return s
    a=s.index(' let tgBusy='); b=s.index(' function renderSettings(',a)
    s=s[:a]+s[b:]
    s=once(s,'if(!tgBusy||force)renderTelegram(data.telegram);','')
    s=once(s,"; Telegram ${d.telegram||0} tin được chấp nhận${d.telegramFailed?`, ${d.telegramFailed} lỗi`:''}",'')
    s=once(s,'renderTelegram(null);key=', 'key=')
    a=s.index("$('telegramEnabled')?.addEventListener"); b=s.index('renderModelSettings();',a)
    s=s[:a]+s[b:]
    s=once(s,'renderTelegram(null);if(session())','if(session())')
    if re.search(r'telegram|tgBusy|tgState|tgExpires',s,re.I): raise ValueError('Unrecognized Telegram references remain; manual review required')
    return s

def sw(s):
    if "'greensync-static-history-20261209-v1'" in s: return s
    s,n=re.subn(r"const CACHE_NAME\s*=\s*'[^']+';", "const CACHE_NAME = 'greensync-static-history-20261209-v1';",s)
    if n!=1: raise ValueError('Missing cache anchor')
    # History API never cached. Offline fallback for this page should not show overview.
    s=once(s,"const APP_SHELL = [", "const APP_SHELL = [\n  './history.html', './history.css', './history.js', './history-config.js',")
    s=once(s,".catch(() => caches.match(HOME_URL)));", ".catch(() => url.pathname.endsWith('/history.html') ? caches.match(request, {ignoreSearch:true}) : caches.match(HOME_URL)));")
    s=once(s,"if (url.pathname === new URL('./push-config.js', self.registration.scope).pathname)","if (['./push-config.js','./history-config.js'].some(path => url.pathname === new URL(path, self.registration.scope).pathname))")
    return s

def main():
    p=argparse.ArgumentParser();p.add_argument('repo',type=pathlib.Path);p.add_argument('--apply',action='store_true');args=p.parse_args();root=args.repo.resolve();pkg=pathlib.Path(__file__).resolve().parents[1]
    if root==pkg: raise SystemExit('Pass the existing repository, not this package')
    changes={}
    for rel,fn in [('firmware/GreenSync_OhStem_Final.py',lambda s: firmware(s,(pkg/'firmware/history_task.inc.py').read_text())),('site/index.html',html),('site/monitor.js',monitor),('site/service-worker.js',sw)]:
        path=root/rel; old=path.read_text(encoding='utf-8');new=fn(old)
        if new!=old:changes[rel]=new
    for folder in ('site','history-worker','tools','tests','docs'):
        for src in (pkg/folder).rglob('*'):
            if not src.is_file() or '__pycache__' in src.parts:continue
            rel=str(src.relative_to(pkg));dst=root/rel
            if dst.exists():
                if src.read_bytes()!=dst.read_bytes() and rel!='site/history-config.js': raise ValueError('Existing file differs: '+rel)
                continue
            changes[rel]=src.read_text(encoding='utf-8')
    rel='.gitignore';old=(root/rel).read_text() if (root/rel).exists() else '';marker='# GreenSync private history setup'
    if marker not in old:changes[rel]=old.rstrip()+'\n\n'+marker+'\nhistory-accounts.local.json\nhistory-worker/.wrangler/\nfirmware/history_ca.der\nfirmware/GreenSync_History.local.py\n'
    # Validate patched JS syntax where Node is installed before writing.
    if shutil.which('node'):
        for rel,src in changes.items():
            if rel.endswith(('.js','.mjs')):
                args2=['node','--check'] if rel.endswith('.js') else ['node','--input-type=module','--check']
                subprocess.run(args2,input=src,text=True,check=True)
    print('\n'.join(changes) or 'No changes required.')
    if not args.apply:print('Dry run only; rerun with --apply after backup.');return
    for rel,src in changes.items():
        dst=root/rel;dst.parent.mkdir(parents=True,exist_ok=True);dst.write_text(src,encoding='utf-8')
    print('Applied. Review git diff before committing; firmware .json is NOT updated.')
if __name__=='__main__':main()
