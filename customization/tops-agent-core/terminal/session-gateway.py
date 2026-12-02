"""Private ttyd and authenticated OpenSSH connection per browser session, on one board address."""
import asyncio
import contextlib
import os
from pathlib import Path
import secrets
import json
import shutil
import ssl
import sys
import tempfile
import time

from aiohttp import ClientSession, ClientTimeout, UnixConnector, WSMsgType, web

BUNDLE = Path('/usr/local/lib/tops-terminal/session-v1')
RUNTIME = Path(os.environ['RUNTIME_DIRECTORY'])
IP, PORT = sys.argv[1:3]
AUTHORITY = f'{IP}:{PORT}'
ORIGIN = f'https://{AUTHORITY}'
COOKIE = '__Host-TopsTerminal'
PROBE = '__Host-TopsStorage'
IDLE = 30 * 60
MAX_AGE = 8 * 3600
sessions = {}
tickets = {}


class Session:
    def __init__(self):
        self.born = self.active = time.monotonic()
        self.directory = None
        self.worker = None
        self.lock = asyncio.Lock()
        self.peers = set()
        self.closed = False

    async def socket(self):
        async with self.lock:
            if self.closed:
                raise web.HTTPUnauthorized()
            if self.worker is None:
                self.directory = Path(tempfile.mkdtemp(prefix='t-', dir=RUNTIME))
                endpoint = self.directory / 'tty.sock'
                self.worker = await asyncio.create_subprocess_exec(
                    BUNDLE/'ttyd', '-i', endpoint, '-W', '-m', '8', '-d', '1',
                    '-t', 'titleFixed=Tops Agent · 终端', '-t', 'disableReconnect=true',
                    '-t', 'disableLeaveAlert=true', '--', BUNDLE/'login.sh', self.directory,
                    start_new_session=True)
                for _ in range(150):
                    if endpoint.is_socket() or self.worker.returncode is not None:
                        break
                    await asyncio.sleep(.02)
            endpoint = self.directory / 'tty.sock'
            if self.worker.returncode is not None or not endpoint.is_socket():
                raise web.HTTPServiceUnavailable(text='Terminal unavailable')
            return endpoint

    async def close(self):
        self.closed = True
        await asyncio.gather(*(peer.close(code=1000, message=b'Session ended')
                               for peer in list(self.peers)), return_exceptions=True)
        async with self.lock:
            if not self.directory:
                return
            if self.worker and self.worker.returncode is None:
                self.worker.terminate()
                try:
                    await asyncio.wait_for(self.worker.wait(), 3)
                except asyncio.TimeoutError:
                    self.worker.kill()
                    await self.worker.wait()
            # Stop an authenticated master, including one which forked during ttyd shutdown.
            if (self.directory/'ssh').is_socket():
                stop = await asyncio.create_subprocess_exec(
                    '/usr/bin/ssh', '-F', '/dev/null', '-S', self.directory/'ssh', '-O', 'exit', '127.0.0.1',
                    stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
                await stop.wait()
            shutil.rmtree(self.directory, ignore_errors=True)

    def expired(self):
        now = time.monotonic()
        return now - self.active >= IDLE or now - self.born >= MAX_AGE


def key_for(request):
    for key in (request.cookies.get(COOKIE), request.headers.get('X-Tops-Session')):
        session = sessions.get(key)
        if session and not session.closed and not session.expired():
            return key
    return None


def new_session():
    if len(sessions) >= 64:
        raise web.HTTPTooManyRequests(text='Terminal busy')
    key = secrets.token_urlsafe(32)
    sessions[key] = Session()
    return key


def cookie(response, key):
    response.headers.add('Set-Cookie', f'{COOKIE}={key}; Path=/; Secure; HttpOnly; SameSite=None; Partitioned')


@web.middleware
async def fence(request, handler):
    if request.host != AUTHORITY:
        raise web.HTTPForbidden()
    response = await handler(request)
    return response


async def headers(request, response):
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Content-Security-Policy'] = (
        f"frame-ancestors 'self' http://{IP}:3080 https://{IP}:3080; object-src 'none'; base-uri 'none'")


async def index(request):
    # Issue the browser cookie on the following same-origin API call, not on arbitrary iframe navigation.
    response = web.Response(body=(BUNDLE/'index.html').read_bytes(), content_type='text/html', charset='utf-8')
    if PROBE not in request.cookies:
        response.headers.add('Set-Cookie', f'{PROBE}=1; Path=/; Secure; HttpOnly; SameSite=None; Partitioned')
    return response


def same_origin_api(request):
    # Requiring a custom header prevents drive-by cross-origin requests. We do not serve CORS.
    if request.headers.get('X-Tops-Terminal') != '1' or request.headers.get('Origin', ORIGIN) != ORIGIN:
        raise web.HTTPForbidden()


async def issue(request):
    same_origin_api(request)
    key = key_for(request)
    created = key is None
    if created:
        key = new_session()
    session = sessions[key]
    session.active = time.monotonic()
    # A ticket can start one WebSocket on the terminal origin. Never put credentials in a URL.
    if sum(1 for owner, _ in tickets.values() if owner == key) >= 10:
        raise web.HTTPTooManyRequests()
    ticket = secrets.token_urlsafe(32)
    tickets[ticket] = (key, time.monotonic()+45)
    body = {'token': ticket}
    if created and PROBE not in request.cookies:
        # Session storage preserves sign-in for the same tab when third-party cookies are blocked.
        body['tabKey'] = key
    response = web.json_response(body)
    if created:
        cookie(response, key)
    return response


async def sign_out(request):
    same_origin_api(request)
    key = key_for(request)
    if key:
        session = sessions.pop(key)
        await session.close()
    response = web.Response(status=204)
    response.headers.add('Set-Cookie', f'{COOKIE}=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=None; Partitioned')
    return response


async def relay(source, dest, on_input=None):
    async for msg in source:
        if msg.type == WSMsgType.BINARY:
            if on_input and msg.data[:1] == b'0':
                on_input.active = time.monotonic()
            await dest.send_bytes(msg.data)
        elif msg.type == WSMsgType.TEXT:
            await dest.send_str(msg.data)
        else:
            break


async def connect(request):
    if request.headers.get('Origin') != ORIGIN:
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(protocols=('tty',), max_msg_size=256*1024, heartbeat=35)
    await ws.prepare(request)
    session = None
    try:
        msg = await ws.receive(timeout=6)
        if msg.type != WSMsgType.BINARY or len(msg.data) > 2048:
            return ws
        hello = json.loads(msg.data)
        if not isinstance(hello, dict) or not isinstance(hello.get('AuthToken'), str):
            return ws
        key, expires = tickets.pop(hello['AuthToken'], (None, 0))
        candidate = sessions.get(key)
        if not candidate or expires < time.monotonic() or candidate.expired() or candidate.closed or len(candidate.peers) >= 8:
            return ws
        session = candidate
        session.peers.add(ws)
        session.active = time.monotonic()
        endpoint = await session.socket()
        async with ClientSession(connector=UnixConnector(path=str(endpoint)), timeout=ClientTimeout(total=None, sock_connect=5)) as client:
            async with client.ws_connect('http://localhost/ws', protocols=('tty',), max_msg_size=256*1024) as backend:
                # ttyd only sees terminal size. The browser ticket is consumed at the TLS boundary.
                await backend.send_bytes(json.dumps({'columns':hello.get('columns',80),'rows':hello.get('rows',24),'AuthToken':''}).encode())
                tasks=[asyncio.create_task(relay(ws,backend,session)),asyncio.create_task(relay(backend,ws))]
                try:
                    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    for task in tasks:
                        task.cancel()
                    await asyncio.gather(*tasks,return_exceptions=True)
    except (TimeoutError, ValueError, OSError, web.HTTPException):
        pass
    finally:
        if session:
            session.peers.discard(ws)
        await ws.close()
    return ws


async def sweep():
    while True:
        await asyncio.sleep(15)
        now = time.monotonic()
        for ticket, (key, until) in list(tickets.items()):
            if until <= now or key not in sessions:
                tickets.pop(ticket, None)
        for key, session in list(sessions.items()):
            # Drop unused login-page allocations promptly.
            if session.expired() or (not session.directory and now-session.born > 90):
                sessions.pop(key, None)
                await session.close()


async def lifetime(app):
    janitor = asyncio.create_task(sweep())
    yield
    janitor.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await janitor
    await asyncio.gather(*(s.close() for s in sessions.values()))


tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
tls.minimum_version=ssl.TLSVersion.TLSv1_2
tls.load_cert_chain(BUNDLE/'terminal.crt', Path(os.environ['CREDENTIALS_DIRECTORY'])/'terminal.key')
app=web.Application(middlewares=[fence], client_max_size=4096)
app.on_response_prepare.append(headers)
app.cleanup_ctx.append(lifetime)
app.add_routes([web.get('/',index),web.get('/token',issue),web.post('/logout',sign_out),web.get('/ws',connect)])
web.run_app(app,host=IP,port=int(PORT),ssl_context=tls,access_log=None,print=None,shutdown_timeout=4)
