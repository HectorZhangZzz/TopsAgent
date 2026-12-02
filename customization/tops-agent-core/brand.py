"""Rebrand user-facing diagnostics in the pinned Web build. Keep API identifiers intact."""
import json
import re
import sys
from pathlib import Path

modules = Path(sys.argv[1])
scope = modules / '@deepseek-ai'
assert json.loads((scope / 'dsh/package.json').read_text())['version'] == '0.2.2-rc.1'
# Product copy is localized in eight dictionaries. Select the dictionary key so
# storage keys, model provider IDs and module imports keep their existing ABI.
session_errors = [
    '该会话正在另一个 Tops Agent 实例中使用。请关闭占用该会话的实例后重试。',
    'Another Tops Agent instance is using this conversation. Close that instance and try again.',
    '別の Tops Agent がこの会話を使用しています。そのインスタンスを閉じて再試行してください。',
    'Otra instancia de Tops Agent está usando esta conversación. Ciérrala y vuelve a intentarlo.',
    'Une autre instance de Tops Agent utilise cette conversation. Fermez-la et réessayez.',
    'Eine andere Tops Agent-Instanz verwendet diese Unterhaltung. Schließe sie und versuche es erneut.',
    'Этот разговор открыт в другом экземпляре Tops Agent. Закройте его и повторите попытку.',
    'Outra instância do Tops Agent está usando esta conversa. Feche-a e tente novamente.',
]
local_storage = ['当前浏览器的网站存储', 'This browser’s site storage', 'このブラウザーのサイトストレージ',
                 'Almacenamiento del sitio en este navegador', 'Stockage du site dans ce navigateur',
                 'Websitespeicher dieses Browsers', 'Хранилище сайта в этом браузере', 'Armazenamento do site neste navegador']
def transform(package, key, replacements=None, fallback=None):
    file = scope / ('dsh-client-' + package) / 'lib/client.js'
    source = file.read_text()
    pattern = re.compile(r'^(\s*"?'+re.escape(key)+r'"?: )("(?:\\.|[^"\\])*")', re.MULTILINE)
    matches = list(pattern.finditer(source))
    assert len(matches) == 8, (package, key, len(matches))
    values = []
    for index, match in enumerate(matches):
        old = json.loads(match[2])
        if replacements is not None:
            # Detect an upstream locale reorder rather than translating into the wrong locale.
            language = re.findall(r'const (\w+) = \{', source[:match.start()])[-1]
            expected = ['zh','en','ja','es','fr','de','ru','pt'][index]
            assert language == expected, (package, language, expected)
            values.append(replacements[index])
        else:
            values.append(old.replace('DeepSeek Harness','Tops Agent').replace('DSH','Tops Agent'))
    for match, new in zip(reversed(matches), reversed(values)):
        source = source[:match.start(2)] + json.dumps(new, ensure_ascii=False) + source[match.end(2):]
    if fallback:
        old, new = fallback
        assert source.count(old) == 1
        source = source.replace(old, new)
    write_atomic(file, source)

def write_atomic(file, text):
    temporary = file.with_suffix('.tops-tmp')
    temporary.write_text(text)
    temporary.chmod(file.stat().st_mode & 0o777)
    temporary.replace(file)

for pkg in ['ui-conversation','ui-model-selection']:
    transform(pkg, 'error.sessionInUse', session_errors)
transform('ui-chat', 'message.failure.interrupted', fallback=(
    'message: "The DSH process exited before this turn finished."',
    'message: "Tops Agent exited before this turn finished."'))
transform('locale','brand.localBuild')
transform('ui-sidebar-browser','error.application-origin')
transform('ui-sidebar-documentpreview','unavailable')
transform('ui-shortcuts','web-document',local_storage)
provider = scope / 'dsh-llm-deepseek/lib/index.js'
text = provider.read_text()
for old,new in [
    ('declares no input modality DeepSeek Harness supports','declares no input modality supported by this runtime'),
    ('requires DeepSeek Harness ${refusal.requiredVersion} or later','requires runtime ${refusal.requiredVersion} or later'),
    ('is not supported by DeepSeek Harness; current version','is not supported by this runtime; current version'),
]:
    assert text.count(old) == 1
    text = text.replace(old,new)
write_atomic(provider,text)

coding_help = ['显示执行记录和本轮代码差异。','Show the execution log and code changes for this turn.',
               '実行記録とこのターンのコード差分を表示します。','Muestra el registro de ejecución y los cambios de código de este turno.',
               'Affiche le journal d’exécution et les modifications de code de ce tour.',
               'Zeigt das Ausführungsprotokoll und die Codeänderungen dieses Durchlaufs.',
               'Показывает журнал выполнения и изменения кода за этот ход.',
               'Mostra o registro de execução e as alterações de código desta rodada.']
transform('ui-settings-general','developerTools.description',coding_help,(
    't("general.currentVersion", { version: "0.2.2-rc.1" })',
    't("general.currentVersion", { version: "Tops Agent · 2026.11.24" })'))
web=scope/'dsh-web-app/lib/index.js'
source=web.read_text()
old='Advertised URL of the DeepSeek Harness Web GUI serving this session.'
assert source.count(old)==1
write_atomic(web,source.replace(old,'URL of the Tops Agent interface serving this session.'))
