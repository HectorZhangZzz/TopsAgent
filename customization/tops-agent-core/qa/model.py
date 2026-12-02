"""Local Messages protocol fixture. Records only field presence and synthetic outcomes."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import uuid4

base = Path(__file__).resolve().parent

class Messages(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if not self.path.rstrip('/').endswith('/messages'):
            self.send_error(404)
            return
        data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        tools = {tool['name'] for tool in data.get('tools', [])}
        messages = data.get('messages', [])
        last = json.dumps(messages[-1].get('content', [])) if messages else ''
        finish_read = 'TOPS_EA6530_FIXTURE' in last
        finish_terminal = 'probe.txt' in last and '"tool_result"' in last and not finish_read
        shell_guard = 'no sandbox backend is usable on this host' in last and '"tool_result"' in last
        finish_fetch = 'Example Domain' in last and '"tool_result"' in last
        probes = (
            ('READ_FIXTURE_FILE','read',{'file_path':'probe.txt'}),
            ('LIST_FIXTURE_FILES','bash',{'command':'ls','description':'List files in the fixture workspace'}),
            ('FETCH_EXAMPLE_PAGE','web_fetch',{'url':'https://example.com/'}),
        )
        probe = next(((name,args) for marker,name,args in probes if marker in last and name in tools),None)
        call_tool = bool(probe)
        mode = 'tool_use' if call_tool else 'end_turn'
        text = ('BOARD_TOOL_READ_OK' if finish_read else 'BOARD_SHELL_EXECUTED' if finish_terminal
                else 'BOARD_SHELL_SANDBOX_UNAVAILABLE' if shell_guard else 'BOARD_FETCH_OK' if finish_fetch else 'BOARD_CHAT_OK')
        item = {'type':'text','text':text}
        if probe:
            item = {'type':'tool_use','id':'tool_'+uuid4().hex,'name':probe[0],'input':probe[1]}
        keys = set(data) | set(data.get('metadata') or {})
        observed = {
            'log_in_body': 'dsh_session_log' in keys,
            'packages_in_body': 'dsh_plugin_packages' in keys,
            'old_persona': 'powered by DeepSeek Harness' in str(data.get('system','')),
            'tops_persona': 'Tops Agent' in str(data.get('system','')),
            'tool_names': sorted(tools),
            'read_file_available': 'read' in tools,
            'shell_sandbox_unavailable': shell_guard,
            'shell_command_executed': finish_terminal,
            'tool_result_seen': finish_read,
            'tool_requested': call_tool,
            'plugin_management_tools': sorted(t for t in tools if 'plugin' in t.lower()),
        }
        with (base/'requests.jsonl').open('a') as out: out.write(json.dumps(observed)+'\n')
        meta = {'id':'msg_'+uuid4().hex,'type':'message','role':'assistant','model':data['model'],
                'usage':{'input_tokens':10,'output_tokens':2},'stop_sequence':None,'stop_reason':mode,'content':[item]}
        self.send_response(200)
        if not data.get('stream'):
            self.send_header('Content-Type','application/json')
            self.end_headers()
            self.wfile.write(json.dumps(meta).encode())
            return
        self.send_header('Content-Type','text/event-stream')
        self.end_headers()
        def event(name, **fields):
            payload=json.dumps(dict(type=name,**fields))
            self.wfile.write(('event: '+name+'\ndata: '+payload+'\n\n').encode())
        event('message_start', message=dict(meta,content=[],stop_reason=None))
        if call_tool:
            event('content_block_start',index=0,content_block=dict(item,input={}))
            delta={'type':'input_json_delta','partial_json':json.dumps(item['input'])}
        else:
            event('content_block_start',index=0,content_block={'type':'text','text':''})
            delta={'type':'text_delta','text':item['text']}
        event('content_block_delta',index=0,delta=delta)
        event('content_block_stop',index=0)
        event('message_delta',delta={'stop_reason':mode,'stop_sequence':None},usage={'output_tokens':2})
        event('message_stop')
        self.wfile.flush()

server=ThreadingHTTPServer(('127.0.0.1',0),Messages)
(base/'model.port').write_text(str(server.server_port))
server.serve_forever()
