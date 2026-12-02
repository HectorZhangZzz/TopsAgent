import re,json,sys,time,uuid,http.cookiejar
from pathlib import Path
from urllib.request import build_opener,HTTPCookieProcessor,Request
qa=Path(__file__).resolve().parent
origin='http://127.0.0.1:3187'
url=next(u for u in re.findall(r'http://127\.0\.0\.1:3187/[^\s\x1b]+',(qa/'web.log').read_text()) if '?' in u)
client=build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
client.open(url,timeout=10).close()
def rpc(name,arg):
    doc={'type':'client-request','rpcId':str(uuid.uuid4()),'method':name,'payload':{'args':arg}}
    reply=json.load(client.open(Request(origin+'/api/'+name,json.dumps(doc).encode(),{'Content-Type':'application/json'}), timeout=20))['result']
    if not reply['ok']:raise ValueError((name,reply['error'].get('code')))
    return reply['value']
session=rpc('session/create',{'request':{'cwd':str(qa/'workspace')}})
target=session['sessionId']
task=rpc('schedule/create',{'request':{'title':'Tops QA reminder','prompt':'Board reminder delivery check','timing':{'kind':'after','after_seconds':5},'target':{'kind':'session','sessionId':target}}})
tid=task['id']
try:
    for i in range(32):
        history=rpc('schedule/history',{'request':{'id':tid,'limit':1}})
        if history['records']:break
        time.sleep(1)
    row=history['records'][0]
    checks={'standard_session':session['agentPreset']=='standard','one_shot_delivered':row['targetSessionId']==target,'prompt_matched':row.get('prompt')=='Board reminder delivery check'}
    print(json.dumps(checks))
    assert all(checks.values())
finally:
    rpc('schedule/edit',{'request':{'id':tid,'action':'delete'}})
