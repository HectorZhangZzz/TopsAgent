"""Embed the EA6530 HTTPS terminal in the standard sidebar tab."""
import hashlib
import sys
from pathlib import Path

source, output = map(Path, sys.argv[1:])
raw = source.read_bytes()
if hashlib.sha256(raw).hexdigest() != 'eacbd3ab5ab276e74bcc7ed11c503616722fb9644a48b633a879d628634fae97':
    raise ValueError('Unexpected terminal sidebar version')
if source.resolve() == output.resolve():
    raise ValueError('Use an independent output path')

text = raw.decode()
start = text.index('\t\t//#region ')
end = text.index('\t\t//#region lib/types/client/locales.js', start)
pane = '''        function TerminalPane({ t }) {
            const frame = react.useRef(null);
            const [attempt, setAttempt] = react.useState(0);
            const [unavailable, setUnavailable] = react.useState(false);
            const origin = "https://" + window.location.hostname + ":3443";
            react.useEffect(() => {
                const timer = window.setTimeout(() => setUnavailable(true), 12000);
                function receive(event) {
                    if (event.origin === origin && event.source === frame.current?.contentWindow &&
                        event.data === "tops-terminal:ready") {
                        window.clearTimeout(timer);
                        setUnavailable(false);
                    }
                }
                window.addEventListener("message", receive);
                return () => {
                    window.clearTimeout(timer);
                    window.removeEventListener("message", receive);
                };
            }, [origin, attempt]);
            return react_jsx_runtime.jsxs(react.Fragment, { children: [
                unavailable && react_jsx_runtime.jsxs("div", {
                    role: "status", style: { display: "flex", alignItems: "center", gap: 8, padding: 8 },
                    children: [t("disconnected"), react_jsx_runtime.jsx("button", {
                        type: "button", onClick: () => { setUnavailable(false); setAttempt(value => value + 1); },
                        children: t("retry")
                    })]
                }),
                react_jsx_runtime.jsx("iframe", {
                    ref: frame, src: origin + "/", title: t("title"),
                    sandbox: "allow-scripts allow-same-origin", referrerPolicy: "no-referrer",
                    style: { display: "block", border: 0, flex: "1 1 auto", width: "100%", height: "100%", minHeight: 0 },
                    onLoad: () => frame.current?.contentWindow?.postMessage("tops-terminal:check", origin)
                }, attempt)
            ] });
        }
'''
text = text[:start] + pane + text[end:]
text = text.replace('\t\t\t"webTerminals",\n', '').replace('\t\t\t"theme",\n', '')
start = text.index('\n', text.index('function apply(ctx) {'))
end = text.index('\t\t\tconst namespace = "sidebarTerminal";', start)
text = text[:start] + '\n' + text[end:]
# Use the native guide card, shortcut and layout actions, including restored tabs.
text = text.replace('title: () => t("new"),\n', 'title: () => t("new"),\n                    commandId: "terminal.new",\n')
start = text.index('\t\t\tctx.effect(() => ctx.sidebarRight.registerCloseHandler')
end = text.index('\n\t\t}', start)
text = text[:start] + '''            ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({
                name: "sidebar.right.pane.tab", key: id, locale: namespace
            }, TerminalPane));''' + text[end:]
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(text)
