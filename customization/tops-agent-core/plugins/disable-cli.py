"""Run on the new release's copied CLI bundle before switching services."""
from pathlib import Path
import hashlib
import sys

p = Path(sys.argv[1])
source = p.read_bytes()
if hashlib.sha256(source).hexdigest() != 'b6640801a5a65aae9f53ca21bcce3b2ea28bd9e9554c939c1ff7c4448d91fa18':
    raise SystemExit('Unexpected launcher baseline')
s = source.decode()
start = s.index('\tif (first === "plugin") {')
end = s.index('\n\ttry {', start)
s = s[:start] + '\tif (first === "plugin") {\n\t\tconsole.error("Upload official TopsFuture .topsagent plugins on the Tops Agent Plugins page.");\n\t\tprocess.exit(1);\n\t}' + s[end:]
start = s.index('\t\tcase "plugin": {')
end = s.index('\t\tcase "dump-config":', start)
s = s[:start] + s[end:]
s = s.replace(r'\n       dsh plugin --profile <name> <pnpm-args...>', '')
s = '\n'.join(line for line in s.split('\n') if not line.startswith('  dsh plugin --profile'))
# Atomic replace also protects other releases if the input was staged as a hard link.
out = p.with_name(p.name + '.tops-new')
with out.open('xb') as stream:
    stream.write(s.encode())
out.chmod(p.stat().st_mode & 0o777)
out.replace(p)
