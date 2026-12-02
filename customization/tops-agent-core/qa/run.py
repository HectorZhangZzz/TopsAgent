"""Exercise an isolated, authenticated board server and its loopback Messages fixture."""
import http.cookiejar
import json
import re
import sys
import time
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPCookieProcessor, Request

base = Path(__file__).resolve().parent
port = 3187
origin = f'http://127.0.0.1:{port}'
client = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
log = (base/'web.log').read_text()
matches = re.findall(r'http://127\.0\.0\.1:3187/[^\s\x1b]+',log)
url = next((u for u in matches if '?' in u),None)
if not url: raise RuntimeError('Isolated launch URL unavailable')
assert client.open(url,timeout=30).status==200

def rpc(method,args):
    envelope={'type':'client-request','rpcId':str(uuid.uuid4()),'method':method,'payload':{'args':args}}
    request=Request(origin+'/api/'+method, data=json.dumps(envelope).encode(), headers={'Content-Type':'application/json'})
    result=json.load(client.open(request, timeout=120))['result']
    if not result['ok']:
        raise RuntimeError((method, result.get('error',{}).get('code')))
    return result['value']

session=rpc('session/create',{'request':{'cwd':str(base/'workspace')}})
sid=session['sessionId']
checks={'default_standard':session.get('agentPreset')=='standard'}
def turn(text,expected):
    rpc('session/prompt',{'request':{'sessionId':sid,'requestId':str(uuid.uuid4()),'mode':'queue','content':[{'type':'text','text':text}]}})
    until=time.monotonic()+65
    while time.monotonic()<until:
        value=rpc('session/wait',{'request':{'sessionId':sid,'timeoutMs':3000}})
        if expected in json.dumps(value['output']) and value['reason']=='idle': return True
        time.sleep(.4)
    return False

checks['messages_reply']=turn('Connectivity check','BOARD_CHAT_OK')
checks['standard_file_tool_roundtrip']=turn('READ_FIXTURE_FILE','BOARD_TOOL_READ_OK')
checks['terminal_tool_response']=turn('LIST_FIXTURE_FILES','BOARD_SHELL_')
checks['known_url_fetch_roundtrip']=turn('FETCH_EXAMPLE_PAGE','BOARD_FETCH_OK')
records=[json.loads(row) for row in (base/'requests.jsonl').read_text().splitlines()]
checks['log_and_plugin_inventory_absent']=all(not (row['log_in_body'] or row['packages_in_body']) for row in records)
checks['product_persona']=any(row['tops_persona'] for row in records) and all(not row['old_persona'] for row in records)
checks['no_plugin_tools']=all(not row['plugin_management_tools'] for row in records)
checks['tool_result_at_model']=any(row['tool_result_seen'] for row in records)
tool_sets=[set(row['tool_names']) for row in records if row['read_file_available']]
required={'bash','read','web_fetch','schedule_create','schedule_list','schedule_view','schedule_edit'}
forbidden={'web_search','subagent','subagent_fork','list_subagent_models','list_agents','send_message','interrupt_agent','wait_agent','workflow'}
checks['required_standard_tools']=bool(tool_sets) and all(required <= names for names in tool_sets)
checks['retired_tools_absent']=all(not forbidden.intersection(row['tool_names']) for row in records)
shell_outcome = 'executed' if any(r['shell_command_executed'] for r in records) else 'sandbox_unavailable' if any(r['shell_sandbox_unavailable'] for r in records) else 'unknown'
checks['terminal_outcome_observed']=shell_outcome!='unknown'
print(json.dumps({'checks':checks,'shell_outcome':shell_outcome,'messages_requests':len(records)}))
if not all(checks.values()): sys.exit(1)
