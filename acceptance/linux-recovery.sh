#!/usr/bin/env bash
set -euo pipefail
root=$(mktemp -d)
cd "$root"
tar -xzf /input/release.tar.gz
node bundle/verify-install.cjs
node bundle/new-project.cjs sample-docs glossary
export PATH="$root/bundle/.tools/node_modules/.bin:$PATH"
cd sample-docs
git config user.email test@example.invalid
git config user.name 'Local test'
for title in first second
do
  printf '{"id":"G","title":"%s","kind":"glossary","status":"approved","refs":[],"terms":{"example":"확인"}}' "$title" > src/glossary/sample.json
  git add .
  git commit -qm "$title"
  id=$(project-docs build | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).id')
  project-docs verify --artifact "$id" --fresh
  if [ "$title" = first ]; then
    project-docs publish --target local --artifact "$id"
    sha256sum dist/local/index.html > "$root/first.sha256"
  fi
done
cat > "$root/exit.cjs" <<'JS'
const fs=require('node:fs'),rename=fs.renameSync
fs.renameSync=(a,b)=>{
 const v=rename(a,b)
 if(b==='dist/local')process.kill(process.pid,'SIGKILL')
 return v
}
JS
set +e
NODE_OPTIONS="--require=$root/exit.cjs" project-docs publish --target local --artifact "$id"
rc=$?
set -e
echo "forced_exit=$rc"
test "$rc" -eq 137
test -f dist/transaction.json
project-docs recover
sha256sum -c "$root/first.sha256"
project-docs check-local
project-docs publish --target local --artifact "$id"
project-docs check-local
echo LINUX_RECOVERY_PASS
