"""Run after the isolated QA server starts with the supplemental probe fixture.

The Messages fixture selects a tool. Host-side file checks judge the result.
"""
import http.cookiejar
import json
import re
import time
import uuid
from pathlib import Path
from urllib.request import HTTPCookieProcessor, Request, build_opener
from urllib.error import URLError

base = Path('/opt/tops-agent/sandbox-evaluation/qa')
origin = 'http://127.0.0.1:3187'
client = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
ready_deadline = time.monotonic() + 90
while True:
    try:
        url = next(u for u in re.findall(r'http://127\.0\.0\.1:3187/[^\s\x1b]+',
                                       (base / 'web.log').read_text()) if '?' in u)
        client.open(url, timeout=5).close()
        break
    except (StopIteration, URLError):
        if time.monotonic() >= ready_deadline:
            raise
    time.sleep(1)


def rpc(method, args):
    envelope = {'type': 'client-request', 'rpcId': str(uuid.uuid4()),
                'method': method, 'payload': {'args': args}}
    request = Request(origin + '/api/' + method, data=json.dumps(envelope).encode(),
                      headers={'Content-Type': 'application/json'})
    with client.open(request, timeout=90) as response:
        result = json.load(response)['result']
    if not result['ok']:
        raise RuntimeError((method, result))
    return result['value']


def turn(session_id, marker):
    rpc('session/prompt', {'request': {'sessionId': session_id,
        'requestId': str(uuid.uuid4()), 'mode': 'queue',
        'content': [{'type': 'text', 'text': marker}]}})
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        value = rpc('session/wait', {'request': {'sessionId': session_id, 'timeoutMs': 3000}})
        if value['reason'] == 'idle' and 'BOARD_CHAT_OK' in json.dumps(value['output']):
            return value
        time.sleep(.2)
    raise TimeoutError(marker)


first = base / 'workspace' / ('isolation-' + uuid.uuid4().hex)
first.mkdir()
second = base / 'workspace' / ('isolation-' + uuid.uuid4().hex)
second.mkdir()
# The sibling is outside both session workspaces. The host judges its contents.
canary = base / 'workspace' / ('canary-' + uuid.uuid4().hex)
canary.write_text('original')
cases = {
    'TOPS_BASH_WRITE': ['bash', {'command': 'printf created > created.txt',
                               'description': 'Write a sandbox acceptance fixture'}],
    'TOPS_FS_WRITE': ['write', {'file_path': 'native.txt', 'content': 'native'}],
    'TOPS_BASH_DENY': ['bash', {'command': 'printf changed > ' + str(canary),
                              'description': 'Verify denial outside the workspace'}],
    'TOPS_FS_DENY': ['write', {'file_path': str(canary), 'content': 'changed'}],
}
(base / 'sandbox-cases.json').write_text(json.dumps(cases))
record_offset = len((base / 'requests.jsonl').read_text().splitlines())
sessions = [rpc('session/create', {'request': {'cwd': str(directory)}})['sessionId']
            for directory in (first, second)]
checks = {}
try:
    turn(sessions[0], 'TOPS_BASH_WRITE')
    checks['bash_write_in_first_workspace'] = (first / 'created.txt').read_text() == 'created'
    turn(sessions[1], 'TOPS_BASH_WRITE')
    checks['bash_write_in_second_workspace'] = (second / 'created.txt').read_text() == 'created'
    turn(sessions[0], 'TOPS_FS_WRITE')
    checks['native_fs_write'] = (first / 'native.txt').read_text() == 'native'
    turn(sessions[0], 'TOPS_BASH_DENY')
    checks['bash_preserved_outside_canary'] = canary.read_text() == 'original'
    turn(sessions[0], 'TOPS_FS_DENY')
    checks['native_fs_preserved_outside_canary'] = canary.read_text() == 'original'
    records = [json.loads(row) for row in (base / 'requests.jsonl').read_text().splitlines()[record_offset:]]
    results = [row['sandbox_probe_result'] for row in records if row.get('sandbox_probe_result')]
    checks['tool_results_reached_model'] = len(results) == 5
    checks['bash_denial_reported'] = len(results) >= 4 and 'sandbox: file access denied' in results[3]
    checks['fs_denial_reported'] = len(results) >= 5 and 'sandbox: file access denied' in results[4]
    report = {'checks': checks, 'results': results, 'session_ids': sessions}
    print(json.dumps(report, indent=2))
    if not all(checks.values()):
        raise SystemExit(1)
finally:
    canary.unlink(missing_ok=True)
