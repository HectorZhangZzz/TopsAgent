#!/bin/sh
set -eu
umask 077
qa=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
release=$(dirname -- "$qa")
cd "$qa/workspace"
test -n "$qa" && test -f "$qa/model.py"
printf 'TOPS_EA6530_FIXTURE\n' > probe.txt
export PATH="/opt/em20-dsh/bin:/opt/em20-dsh/node-v24.21.0-linux-riscv64/bin:$PATH"
export DSH_HOME="$qa/home" DSH_TELEMETRY_DISABLED=1
mkdir -p "$DSH_HOME"
# Only this fixture owns these ephemeral observation files.
: > "$qa/requests.jsonl"
rm -f "$qa/model.port"
nohup python3 "$qa/model.py" </dev/null > "$qa/model.log" 2>&1 &
echo "$!" > "$qa/model.pid"
for attempt in $(seq 1 30); do test ! -s "$qa/model.port" || break; sleep .2; done
model_port=$(cat "$qa/model.port")
cat > "$qa/model.patch.yml" <<EOF
- id: llm-deepseek
  config:
    baseURL: http://127.0.0.1:$model_port
    thinking: disabled
    models:
      - id: tops-qa
        inputModalities: [text]
- id: agent-default-model
  config:
    provider: deepseek-official
    model: tops-qa
EOF
export DEEPSEEK_API_KEY=tops-local-fixture
nohup /opt/em20-dsh/bin/node --report-exclude-network --expose-internals "$release/app/node_modules/@deepseek-ai/dsh/lib/bin.js" --profile web --patch "$release/tops-authenticated.patch.yml" --patch "$qa/model.patch.yml" --no-open --host 127.0.0.1 --port 3187 </dev/null > "$qa/web.log" 2>&1 &
echo "$!" > "$qa/web.pid"
