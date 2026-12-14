#!/usr/bin/env bash
set -euo pipefail
# 호스트에서 서명 키와 기록을 내보내지 않는다. 입력은 git archive와 로컬 배포 묶음이다.
root=$(mktemp -d)
cp -r /input/bundle "$root/kit"
cd "$root/kit"
node verify-install.cjs
export PATH="$root/kit/.tools/node_modules/.bin:$PATH"
export NODE_PATH=''
node --version
git --version
npm --version
for project in observations orders
do
  echo "프로젝트 $project"
  mkdir "$root/$project"
  cd "$root/$project"
  tar -xf "/input/$project.tar"
  git init -q -b master
  git add .
  git -c user.name="Local test" -c user.email=test@example.invalid commit -qm "독립 검증"
  project-docs validate
  project-docs build > /tmp/candidate.json
  id=$(node -p "require('/tmp/candidate.json').id")
  project-docs verify --artifact "$id" --fresh
  project-docs status --artifact "$id"
  project-docs publish --artifact "$id" --target local --expected-publication none
  project-docs check-local
  cp dist/local/index.html /tmp/index-good
  printf '<a href="lost.html">끊어진 링크</a>' >> dist/local/index.html
  if project-docs check-local >/tmp/fault.json; then exit 10; fi
  grep 'BROKEN_LINK' /tmp/fault.json
  cp /tmp/index-good dist/local/index.html
  project-docs check-local
  node -e "const fs=require('fs'),s=require('./dist/published.json'); const v=require('./history/'+s.run+'/report.json');console.log(JSON.stringify({project:process.cwd(),hash:s.hash,version:s.version,browser:v.handoff.rows.desktop?.browser}))"
done
echo 'LINUX_PASS'
