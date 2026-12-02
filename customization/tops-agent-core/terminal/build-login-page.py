"""Brand the pinned embedded ttyd client and size its PTY to the phone viewport."""
import base64
import hashlib
import re
import sys
from pathlib import Path

source, logo, output = map(Path,sys.argv[1:])
raw = source.read_bytes()
if hashlib.sha256(raw).hexdigest() != '065fa93ecafdd9e5c8bb687b9c59e8aa3c292518b20b4e896abb858b2ae67fe8':
    raise ValueError('Unexpected embedded ttyd client')
html = raw.decode().replace('<title>ttyd - Terminal</title>',
    '<meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content">'
    '<title>Tops Agent · 终端</title>')
icon = base64.b64encode(logo.read_bytes()).decode()
html, n = re.subn(r'<link rel="icon"[^>]+>', '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,'+icon+'">',html, count=1)
assert n==1
# Only report that the TLS document loaded. SSH input/output stays in its own origin.
sidebar_check = """<script>
window.addEventListener("message", function (event) {
  if (window.parent === window || event.source !== window.parent || event.data !== "tops-terminal:check") return;
  const board = window.location.hostname + ":3080";
  if (event.origin !== "http://" + board && event.origin !== "https://" + board) return;
  window.parent.postMessage("tops-terminal:ready", event.origin);
});
</script>"""
# The HTTPS page alone receives the single-use WebSocket ticket. The fallback is
# tab-scoped for browsers that partition storage and suppress third-party cookies.
fetch_token = 'const e=await fetch(this.options.tokenUrl);if(e.ok){const t=await e.json();this.token=t.token}'
assert html.count(fetch_token) == 1
html = html.replace(fetch_token, 'this.token=await topsTerminalTicket(this.options.tokenUrl)')
session_ui = """<style>
#terminal-container{height:calc(100% - 28px);margin-top:28px}
#tops-session-bar{position:fixed;inset:0 0 auto;height:28px;box-sizing:border-box;display:flex;align-items:center;justify-content:flex-end;padding:0 10px;background:#26282c;border-bottom:1px solid #383a3e}
#tops-session-bar button{background:none;color:#e0e2e6;border:0;padding:3px 6px;font:13px system-ui;cursor:pointer}
</style><script>
const topsStorageKey = "tops-terminal-session";
function topsSessionHeaders() {
  const headers = {"X-Tops-Terminal":"1"};
  try { const key=sessionStorage.getItem(topsStorageKey); if(key)headers["X-Tops-Session"]=key; } catch {}
  return headers;
}
async function topsTerminalTicket(url) {
  const response=await fetch(url,{headers:topsSessionHeaders(),cache:"no-store"});
  if(!response.ok) throw Error("Terminal connection unavailable");
  const result=await response.json();
  try { if(result.tabKey)sessionStorage.setItem(topsStorageKey,result.tabKey); } catch {}
  return result.token;
}
window.addEventListener("DOMContentLoaded",()=>{
  const bar=document.createElement("div"); bar.id="tops-session-bar";
  const button=document.createElement("button"); button.type="button";
  button.textContent=navigator.language.toLowerCase().startsWith("zh")?"退出登录":"Sign out";
  button.onclick=async()=>{
    button.disabled=true;
    try {
      const response=await fetch("/logout",{method:"POST",headers:topsSessionHeaders()});
      if(!response.ok)throw Error("Sign-out failed");
      try {sessionStorage.removeItem(topsStorageKey);} catch {}
      location.replace("/");
    } finally {button.disabled=false;}
  };
  bar.append(button);document.body.append(bar);
});
</script>"""
output.write_text(html.replace('</head>', sidebar_check + session_ui + '</head>'))
