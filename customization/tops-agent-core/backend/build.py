"""Build the single-agent Web runtime changes against the board's pinned bundles."""
import hashlib
import re
import sys
from pathlib import Path

source, output = (Path(p).resolve() for p in sys.argv[1:])
if source == output or output.is_relative_to(source) or source.is_relative_to(output):
    raise ValueError('Use a separate output tree')

digests = {
    'dsh-schedule': 'f06a57f6fd5d7b0d2666b4d1b1a27d96aa3035a66de40ad2fc9cef3eba580040',
    'dsh-tool-schedule': 'd6c3f9b7a3287b4dd15e8fd9573ba7ceb6ce45851c3a03772a3520b9634674fd',
    'dsh-subagent': '5aad8aadee1879f1e8a878431630f885adbe6f9ee9cb1832838abbc56bc1fbea',
    'dsh-agent-loop': 'a6fa8e0c7c90191caf5f4a3bb5c624a86e9845cf3c79d020b71420d0e20ae4c1',
    'dsh-web': '4736589a5afea12000b6df96764873fd0d72546e2dcbda4136e4cbc0ca1b64cd',
    'dsh-tool-web': '129af8e6bf485d47d3f5f562877b5c266fd57f1a5cc14bfebacc2780b2837d46',
}
def path(pkg):
    return Path('@deepseek-ai') / pkg / 'lib/index.js'

bundles = {}
for pkg, expected in digests.items():
    data = (source / path(pkg)).read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'Unexpected board baseline for {pkg}')
    bundles[pkg] = data.decode()

def omit(text, start, end):
    begin = text.index(start)
    return text[:begin] + text[text.index(end, begin + len(start)):]

# Both schedule callers retain the original guard for older child-session headers.
subagent = bundles.pop('dsh-subagent')
depth = re.search(r'^function delegationDepthOf\(agent\) \{.*?^\}', subagent, re.M | re.S)[0]
dependency = 'import { delegationDepthOf } from "@deepseek-ai/dsh-subagent";'
schedule = bundles['dsh-schedule'].replace(dependency+'\n','')
i = schedule.index('//#region')
bundles['dsh-schedule'] = schedule[:i] + 'export ' + depth + '\n' + schedule[i:]
bundles['dsh-tool-schedule'] = bundles['dsh-tool-schedule'].replace(dependency+'\n','').replace(
    'import { DEFAULT_LIST_LIMIT,', 'import { delegationDepthOf, DEFAULT_LIST_LIMIT,')

# Read the existing profile value at startup without publishing a live editing namespace.
bundles['dsh-agent-loop'] = bundles['dsh-agent-loop'].replace(
    'maxParallelToolCalls: z.number().step(1).min(1).default(10).volatile()',
    'maxParallelToolCalls: z.number().step(1).min(1).default(10)').replace(
    'this.loopCtx.agentLoop.config.maxParallelToolCalls.get()',
    'this.loopCtx.agentLoop.config.maxParallelToolCalls')

web = bundles['dsh-web']
web = omit(web, '\t/**\n\t* Register a search provider.', '\t/**\n\t* Register a fetch provider.')
web = omit(web, '\t/**\n\t* Run one search through', '\t/**\n\t* Retrieve one URL')
web = omit(web, '/** Enforce `maxResults`', '//#endregion')
web = '\n'.join(line for line in web.split('\n') if not any(fragment in line for fragment in (
    'searchProvider: z.string()', 'searchProviders =', 'searchProviderEnv;', 'this.searchProviderEnv =')))
bundles['dsh-web'] = web.replace('fetchProvider: z.string().volatile()', 'fetchProvider: z.string()').replace(
    'this.config.fetchProvider.get()', 'this.config.fetchProvider')

tool = omit(bundles['dsh-tool-web'], '//#region lib/types/search.js', '//#region lib/types/fetch.js')
# Keep the native fetch tool, its URL handling, scope, budgets and HTTP provider intact.
tool = '\n'.join(line for line in tool.split('\n') if not re.search(
    r'^\s*(search(\w*): z\.|assertPositiveInteger\("search|if \(resolved\.search\))', line))
before, exports = tool.rsplit('export { ', 1)
names = [item for item in exports.split(' };',1)[0].split(', ') if 'search' not in item.lower()]
bundles['dsh-tool-web'] = before + 'export { ' + ', '.join(names) + ' };\n'

for pkg,text in bundles.items():
    target = output / path(pkg)
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(text)

# The account-only post-login method also lived in the ordinary Session controller.
# Remove the handler and the matching generated wire descriptors as a unit.
def patch_bundle(package, filename, expected, transform):
    relative = Path('@deepseek-ai') / package / 'lib' / filename
    raw = (source / relative).read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f'Unexpected board baseline for {relative}')
    text = transform(raw.decode())
    if 'initializeDefaultModel' in text:
        raise ValueError(f'Incomplete account RPC removal in {relative}')
    target = output / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)


def session_controller(text):
    text = text.replace('import { credentialRef } from "@deepseek-ai/dsh-credentials";\n', '')
    text = omit(text, '/**\n* Check configured provider API-key references', '//#endregion')
    text = omit(text, '\t\t\t__esDecorate(this, null, _initializeDefaultModel_decorators,', '\t\t\t__esDecorate(this, null, _modelCatalog_decorators,')
    text = omit(text, '\t\t/**\n\t\t* Select the first available account model', '\t\t/**\n\t\t* Describe every currently routable model')
    return '\n'.join(line for line in text.split('\n') if '_initializeDefaultModel_decorators' not in line)


def session_manifest(text):
    text = re.sub(r'^.*session_initializeDefaultModel_result\$schema.*\n', '', text, flags=re.M)
    endpoint = r'^(\s*)(["\x27])session/initializeDefaultModel\2: \{\n[\s\S]*?(?=^\1\2session/list\2: \{)'
    text, count = re.subn(endpoint, '', text, flags=re.M)
    if count != 1:
        raise ValueError('Unexpected Session invocation manifest')
    return re.sub(r'(?m)^          \{\n            "kind": "method",\n            "name": "initializeDefaultModel",[\s\S]*?^          \},\n', '', text)


controller = 'dsh-api-session-controller'
patch_bundle(controller, 'index.js', '4cf6c66e65cce865d270fa89405b96d048ffa62e493e4ffbd1a826be2207a4cd', session_controller)
patch_bundle(controller, 'typert.host.js', 'f379a3a521f34078b9e540025ceeb4ab8727ef0116e8f36f6f031e6d47478aed', session_manifest)
patch_bundle(controller, 'typert.remote-client.js', 'ab88a2d3522b4f0d86af040c1673402efa0d66569bc6b296bac4e3281339bbcd', session_manifest)
patch_bundle('dsh-api-remotes', 'client.js', '7e2fb3438bddc44c65a5448842b23397ce8a31b0591490386072a19d6b8ddf6c', session_manifest)
