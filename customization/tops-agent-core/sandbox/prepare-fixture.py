"""Extend only the private sandbox QA fixture with explicit tool-call probes."""
from pathlib import Path

path = Path('/opt/tops-agent/sandbox-evaluation/qa/model.py')
text = path.read_text()
anchor = '        call_tool = bool(probe)'
replacement = '''        cases_file = base/'sandbox-cases.json'
        cases = json.loads(cases_file.read_text()) if cases_file.exists() else {}
        for marker, selected in cases.items():
            if marker in last and '"tool_result"' not in last and selected[0] in tools:
                probe = tuple(selected)
                break
        call_tool = bool(probe)'''
if 'sandbox_probe_result' not in text:
    if text.count(anchor) != 1:
        raise RuntimeError('Unexpected QA fixture')
    text = text.replace(anchor, replacement)
    text = text.replace("            'log_in_body':", "            'sandbox_probe_result': last if cases and '\"tool_result\"' in last else None,\n            'log_in_body':")
    path.write_text(text)
