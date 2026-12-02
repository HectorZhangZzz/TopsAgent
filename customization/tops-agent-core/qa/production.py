"""Read-only checks of the normal board entry point after selection of the core release."""
from urllib import request, error
import json, sys, uuid
from pathlib import Path
server=sys.argv[1].rstrip('/')
client=request.build_opener()
if len(sys.argv)==3:
    import http.cookiejar,re
    assert server=='http://127.0.0.1:3187'
    client=request.build_opener(request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    url=next(u for u in re.findall(r'http://127\.0\.0\.1:3187/[^\s\x1b]+',Path(sys.argv[2]).read_text()) if '?' in u)
    assert client.open(url,timeout=30).status==200
def read(path,payload=None,headers=None):
    req=request.Request(server+path,data=payload,headers=headers or {})
    try:
        with client.open(req,timeout=50) as resp: return resp.status,resp.read()
    except error.HTTPError as e:
        return e.code,e.read()
def rpc(name,args=None):
    data={'type':'client-request','rpcId':str(uuid.uuid4()),'method':name,'payload':{'args':args or {}}}
    status,body=read('/api/'+name,json.dumps(data).encode(),{'Content-Type':'application/json'})
    return status,json.loads(body) if body[:1]==b'{' else {}
def value(name,args=None):
    status,res=rpc(name,args)
    assert status==200 and res.get('result',{}).get('ok')==True,name
    return res['result']['value']
checks={}
status,boot=read('/')
checks['tops_home']=status==200 and b'<title>Tops Agent</title>' in boot
for pkg in ['@tops/board-plugins','@tops/runtime-settings','@tops/agent-ui','@tops/performance']:
    checks['client_loaded_'+pkg]=pkg.encode() in boot
status,body=read('/api/tops.performance')
sample=json.loads(body) if status==200 else {}
checks['board_performance']=bool(sample.get('cpu',{}).get('cores')) and all(
    key in sample for key in ['memory','npu','media','network','storage'])
off=['@deepseek-ai/dsh-client-ui-subagent','@deepseek-ai/dsh-client-ui-workflow-run','@deepseek-ai/dsh-client-ui-plugin-manager','@deepseek-ai/dsh-client-ui-brand-official','@deepseek-ai/dsh-client-ui-agent-preset','@deepseek-ai/dsh-client-ui-message-feedback','@deepseek-ai/dsh-client-ui-settings-account','@deepseek-ai/dsh-client-ui-settings-session-log','@deepseek-ai/dsh-client-ui-entry-customization']
checks['retired_frontends_absent']=all(pkg.encode() not in boot for pkg in off)
for endpoint in ['session/initializeDefaultModel','subagents/prompt','subagents/interruptByParent','account/getState','account/startSignIn','messageFeedback/list','sessionFeedback/record','pluginManager/listBundles','pluginManager/installBundle','pluginManager/setPluginEnabled','pluginInventory/list','agentPresets/read','agentPresets/select']:
    status,res=rpc(endpoint)
    code=res.get('result',{}).get('error',{}).get('code')
    checks['unmounted_'+endpoint]=status==404 or code=='gateway/invocation-unavailable'
roster=value('agentPresets/list')
checks['only_standard']=sum(1 for obj in roster.get('items',roster.get('presets',[])) if obj['id']=='standard')==1 and len(roster.get('items',roster.get('presets',[])))==1
checks['schedule_catalog']=isinstance(value('schedule/catalog'),(dict,list))
settings=value('settings/describe')
ns={i['ns'] for i in settings['namespaces']}
checks['retired_settings_absent']=ns.isdisjoint({'subagent','subagent-model-selection-settings','web','web-search-deepseek','web-deepseek-api','agent-loop'})
checks['shared_settings_available']={'agent-default-model','llm-deepseek','bash-sandbox','ui-theme'} <= ns
sessions=value('session/list',{'_request':{}})['items']
models=value('session/modelCatalog')
status,body=read('/api/tops.plugins')
installed=json.loads(body) if status==200 else {}
checks['official_plugin_center']=status==200 and isinstance(installed.get('installed'),list)
upload_headers={'Content-Type':'application/octet-stream','Origin':server}
status,_=read('/api/tops.plugins.install',b'TOPS-UNAPPROVED-QA',{**upload_headers,'X-Tops-Plugin-Filename':'probe.mjs'})
checks['old_plugin_extension_rejected']=status==415
status,body=read('/api/tops.plugins.install',b'TOPS-UNAPPROVED-QA',{**upload_headers,'X-Tops-Plugin-Filename':'probe.topsagent'})
checks['unlisted_file_rejected']=status==403
checks['model_catalog']=bool(models['groups']) and not models['failures']
report={'checks':checks,'counts':{'sessions':len(sessions),'settings':len(ns),'providers':len(models['groups']),'models':sum(len(g['models']) for g in models['groups']),'installed_plugins':len(installed.get('installed',[]))}}
print(json.dumps(report,indent=2))
if not all(checks.values()): sys.exit(1)
