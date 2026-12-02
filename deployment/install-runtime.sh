#!/bin/sh
# Run on EM20-DK as root. Pinned versions; no system Node replacement.
set -eu
BASE=/opt/em20-dsh
NODE_VERSION=v24.21.0
DSH_VERSION=0.2.2-rc.1
mkdir -p "$BASE/downloads" "$BASE/app" "$BASE/home" "$BASE/workspace" "$BASE/bin"
cd "$BASE/downloads"
curl -fL --retry 2 -O "https://unofficial-builds.nodejs.org/download/release/$NODE_VERSION/node-$NODE_VERSION-linux-riscv64.tar.xz"
curl -fsSL -o SHASUMS256.txt "https://unofficial-builds.nodejs.org/download/release/$NODE_VERSION/SHASUMS256.txt"
grep " node-$NODE_VERSION-linux-riscv64.tar.xz$" SHASUMS256.txt | sha256sum -c -
tar --no-same-owner -xJf "node-$NODE_VERSION-linux-riscv64.tar.xz" -C "$BASE"
# Pin the tested release: v24.22.x riscv64 builds regress (upstream issue 253).
cat > "$BASE/bin/node" <<'EOF'
#!/bin/sh
exec /opt/em20-dsh/node-v24.21.0-linux-riscv64/bin/node "$@"
EOF
chmod 755 "$BASE/bin/node"
export PATH="$BASE/bin:$BASE/node-$NODE_VERSION-linux-riscv64/bin:$PATH"
node -p 'process.version + " " + process.arch'
cd "$BASE/app"
if [ "${DSH_SKIP_NPM:-0}" = 1 ]; then
  exit 0
fi
npm init -y
# Mirror is used because the board cannot reach registry.npmjs.org directly.
npm install --ignore-scripts --no-audit --no-fund --save-exact \
  --registry=https://registry.npmmirror.com "@deepseek-ai/dsh@$DSH_VERSION"
