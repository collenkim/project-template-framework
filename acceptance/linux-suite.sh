#!/usr/bin/env bash
set -euo pipefail
# 읽기 전용 입력에서 설치한다. 예제 원본은 master의 git archive 두 개다.
base=$(mktemp -d)
cd "$base"
cp -r /input/bundle ./bundle
node bundle/verify-install.cjs
cp -r bundle/.tools/node_modules/project-template-framework source
cp -r /input/test /input/acceptance source/
mkdir -p source/tools
cp bundle/sign-review.cjs bundle/package-files.cjs source/tools/
cd source
node --version
git --version
npm --version
npm test
node acceptance/run.cjs --bundle "$base/bundle" --orders /input/orders.tar --observations /input/observations.tar --output "$base" || result=$?
for report in "$base"/docs-accept-*/results; do
  test -f "$report/summary.json" || continue
  cat "$report/summary.json"
  if [ -d /evidence ]; then
    cp "$report/summary.json" /evidence/
    if [ -d "$report/evidence" ]; then cp -r "$report/evidence" /evidence/; fi
  fi
done
exit "${result:-0}"
