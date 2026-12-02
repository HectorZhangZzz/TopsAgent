"""Exercise the production Agent and its configured model with a private fixture."""
import json
import time
import uuid
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import URLError

origin = 'http://192.168.11.1:3080'
ready_deadline = time.monotonic() + 90
while True:
    try:
        with urlopen(origin, timeout=5) as response:
            if response.status == 200:
                break
    except URLError:
        if time.monotonic() >= ready_deadline:
            raise
    time.sleep(1)


def rpc(method, args):
    data = {'type': 'client-request', 'rpcId': str(uuid.uuid4()),
            'method': method, 'payload': {'args': args}}
    request = Request(origin + '/api/' + method, data=json.dumps(data).encode(),
                      headers={'Content-Type': 'application/json'})
    with urlopen(request, timeout=90) as response:
        result = json.load(response)['result']
    if not result['ok']:
        raise RuntimeError(result)
    return result['value']


workspace = Path('/opt/tops-agent/sandbox-evaluation') / ('production-' + uuid.uuid4().hex)
workspace.mkdir()
token = 'TOPS_SANDBOX_' + uuid.uuid4().hex
session_id = rpc('session/create', {'request': {'cwd': str(workspace)}})['sessionId']
command = f'printf {token} > acceptance.txt; readlink /proc/self/ns/pid > pid-namespace.txt; cat acceptance.txt pid-namespace.txt'
rpc('session/prompt', {'request': {'sessionId': session_id, 'requestId': str(uuid.uuid4()),
    'mode': 'queue', 'content': [{'type': 'text', 'text':
    '这是 TOPS Agent 沙箱验收任务。请调用 bash 工具原样执行下面的命令，完成后报告输出。\n' + command}]}})
deadline = time.monotonic() + 180
output = []
while time.monotonic() < deadline:
    value = rpc('session/wait', {'request': {'sessionId': session_id, 'timeoutMs': 3000}})
    output.append(value)
    if value['reason'] == 'idle':
        break
    time.sleep(.3)
artifact = workspace / 'acceptance.txt'
namespace = workspace / 'pid-namespace.txt'
checks = {
    'production_model_completed': bool(output) and output[-1]['reason'] == 'idle',
    'exact_artifact_written': artifact.exists() and artifact.read_text() == token,
    'distinct_pid_namespace': namespace.exists() and namespace.read_text().strip() != str(Path('/proc/self/ns/pid').readlink()),
}
print(json.dumps({'checks': checks, 'session_id': session_id, 'workspace': str(workspace),
                  'output': output}, ensure_ascii=False, indent=2))
if not all(checks.values()):
    raise SystemExit(1)
