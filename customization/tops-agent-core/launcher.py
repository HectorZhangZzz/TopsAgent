#!/usr/bin/python3
"""EA6530 Web entry point, with a pinned deployment overlay and a shared data home."""
import os
import sys
from pathlib import Path
release=Path('/opt/tops-agent/releases/20261124-core')
args=sys.argv[1:]
if args[:1]==['plugin']:
    sys.exit('请在 Tops Agent 的插件页上传 TopsFuture 官方插件（.topsagent）。')
if args[:2]==['--profile','web']: args=args[2:]
elif args[:1] in (['web'],['--profile=web']): args=args[1:]
if args[:1] in (['--version'],['-V']): print('Tops Agent 2026.11.24'); sys.exit(0)
if args[:1] in (['--help'],['-h']):
    print('Tops Agent 2026.11.24\n启动 Web 服务：tops-agent [--host IP] [--port PORT] [--no-open]')
    sys.exit(0)
overlays={str(release/('tops-'+mode+'.patch.yml')) for mode in ('authenticated','test-access')}
selected=str(release/'tops-authenticated.patch.yml')
if args[:1]==['--patch'] and len(args)>=2 and args[1] in overlays:
    selected=args[1]
    args=args[2:]
if any(x.split('=',1)[0] in ('--profile','--patch','--from-default-profile') for x in args):
    sys.exit('Tops Agent 使用固定的开发板运行配置。')
node='/opt/em20-dsh/bin/node'
os.environ['PATH']='/opt/em20-dsh/bin:/opt/em20-dsh/node-v24.21.0-linux-riscv64/bin:'+os.environ.get('PATH','')
os.environ.setdefault('DSH_HOME','/opt/em20-dsh/home')
# File-lock initialization inspects libc via Node's report. Avoid synchronous reverse DNS
# for browser sockets when constructing that report on the board.
os.execv(node,[node,'--report-exclude-network','--expose-internals',str(release/'app/node_modules/@deepseek-ai/dsh/lib/bin.js'),'--profile','web','--patch',selected,*args])
