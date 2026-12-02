"""Build a reviewed overlay from the board's 0.2.2-rc.1 + Tops UI baseline."""
import argparse
import hashlib
import json
import re
from pathlib import Path


def cut(source, first, after):
    """Remove a block whose boundary markers uniquely identify it."""
    if source.count(first) != 1:
        raise ValueError(f"Ambiguous start: {first}")
    start = source.index(first)
    return source[:start] + source[source.index(after, start + len(first)):]


def sub(source, pattern, replacement, expected=1):
    result, count = re.subn(pattern, replacement, source, flags=re.M)
    if count != expected:
        raise ValueError(f"Expected {expected} matches, found {count}: {pattern}")
    return result


def conversation(source):
    source = sub(source, r'^[ \t]*"hero\.preview": [^\n]*\n', '', 8)
    source = sub(source, r'\.pXSMma_previewBadge\{[^}]*\}', '')
    source = sub(source, r'^[ \t]*"previewBadge": "pXSMma_previewBadge",\n', '')
    source = sub(source, r'\(0, react_jsx_runtime\.jsxs\)\("span", \{\n([ \t]*className: HeroShell_module_css_default\.titleGroup,)',
                 '(0, react_jsx_runtime.jsx)("span", {\n' + r'\1')
    return sub(source,
               r'children: \[\(0, react_jsx_runtime\.jsx\)\("span", \{ children: '
               r't\("hero\.headline"\) \}\), \(0, react_jsx_runtime\.jsx\)\("span", \{\n'
               r'[ \t]*className: HeroShell_module_css_default\.previewBadge,\n'
               r'[ \t]*children: t\("hero\.preview"\)\n[ \t]*\}\)\]',
               'children: t("hero.headline")')


def models(source):
    source = cut(source, r'		//#region \0dsh-css:/home/runner/work/deepseek-harness/deepseek-harness/packages/client/ui-settings-models/src/client/WelcomeNotice.',
                 '		//#region lib/types/client/operations.js')
    source = cut(source, '			const welcomeController =', '			ctx.effect(() => {\n				const refreshModels')
    source = sub(source, r'^[ \t]*welcomeController\.dispose\(\);\n', '')
    source = cut(source, '			if (!("dshDesktop" in globalThis)) ctx.slots.inject("settings.onboarding",',
                 '			ctx.slots.inject("settings.onboarding",')
    return sub(source, r'^[ \t]*"?welcome(?:Title|Body|Continue|Error)"?: "[^\n]*\n', '', 32)


def registry(source):
    # A blank session may still call the native select method while being claimed.
    # Only its Web RPC and the read-document RPC are removed. Session projections,
    # binding, composition inheritance and retention stay upstream.
    source = cut(source, '	let _readDocument_decorators;', '	return class AgentPresetRegistry')
    source = cut(source, '			_readDocument_decorators =', '			__esDecorate(this, null, _remoteExportList_decorators')
    source = cut(source, '			__esDecorate(this, null, _readDocument_decorators', '			if (_metadata) Object.defineProperty')
    source = cut(source, '			ctx.inject(["settings"],', '			ctx.on("session/event"')
    source = sub(source, r'\t\t\tdefault: z.string\(\).required\(\),\n\t\t\tselectedDefault: z.string\(\).volatile\(\)',
                 '			default: z.const("standard").default("standard")')
    source = sub(source, r'return this\.config\.selectedDefault\.get\(\) \?\? this\.config\.default;', 'return "standard";')
    return sub(source, r'if \(!definition.id\.trim\(\)\) throw new Error\("Preset id must not be empty"\);',
               'if (definition.id !== "standard") throw new Error("Tops Agent supports only the standard preset");')


def host_face(source):
    # Generated strict invocation set. Remove wire descriptors as well as runtime
    # decorators (above), so strict and source-fallback discovery agree.
    source = cut(source, "let _deepseek_ai_dsh_agent_preset_registry_agentPresets_read_parameter_0$schema$value\n", "const $remote =")
    return cut(source, "    'agentPresets/read':", "  },\n}, z)")


def standard(source):
    # These are the last two child rows in the audited version.
    source = source[:source.index('          - id: tool-plugin-manager\n')]
    source = cut(source, '          - id: delegation\n', '          - id: tool-ask-user\n')
    source = sub(source, r'^              searchTimeoutMs: 60000\n', '')
    return sub(source, r'prefix: You are a coding agent powered by the \{\{model\}\} model\.',
               'prefix: You are Tops Agent, a coding and task assistant on the EA6530 development board, powered by the {{model}} model.')


def general(_):
    # The host half only publishes the retired welcome-ack setting. The browser
    # half of this separate package still owns the full General settings shell.
    return '/** Tops Agent general-settings browser plugin carrier. */\nexport function apply() {}\n'


FILES = {
    'dsh-client-ui-conversation/lib/client.js': ('539115767a23a00586438031a9751019cd35547bfd1f6c23883fc2a6979150c6', conversation),
    'dsh-client-ui-settings-models/lib/client.js': ('033293e5d9e6a121be4007b1b95bfd39161fc21bfc2a83722777203b05326bcd', models),
    'dsh-client-ui-settings-general/lib/index.js': ('b91129388489ef64d7d372b3eaf1d83166135f1039406dc6ea698262471c3eaa', general),
    'dsh-agent-preset-registry/lib/index.js': ('7365e9c7ce8442bb11df4c94a0c0f152be5fb18001dc60c740d07224bb80da18', registry),
    'dsh-agent-preset-registry/lib/typert.host.js': ('53f9a2f27aae08459afc03a54fe24cf869cf44f22a2cfcc87c276562f2038520', host_face),
    'dsh-web-app/presets/standard.patch.yml': ('3006cc3780cddaa7fb0089e5854e6bbef4409cf1d425930fd835226b95660afd', standard),
}


def build(modules, branded, output):
    output = output.resolve()
    roots = [path.resolve() for path in (branded, modules) if path]
    if any(output == root or root in output.parents or output in root.parents for root in roots):
        raise ValueError("Set a separate output directory outside the baseline inputs")
    files = {}
    for name, (expected, transform) in FILES.items():
        relative = Path('@deepseek-ai') / name
        source = next((root / relative for root in roots if (root / relative).is_file()), None)
        if not source or hashlib.sha256(source.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Missing or unexpected baseline: {relative}")
        files[relative] = transform(source.read_text()).encode()
    for relative, data in files.items():
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    print(json.dumps([{'path': str(path), 'sha256': hashlib.sha256(data).hexdigest()}
                      for path, data in files.items()], indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--modules', type=Path, required=True)
    parser.add_argument('--branded', type=Path, help="Preceding Tops branding overrides for a pristine local baseline")
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    build(args.modules, args.branded, args.output)
