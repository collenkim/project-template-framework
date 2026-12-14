# Linux 설치와 운영

Debian 12 x86_64, Node.js 24.24.0, npm 11.21.3, Git 2.39.5를 기준으로 합니다. Node 24 전체 배포본에 포함된 node:sqlite를 사용합니다. Git 커밋 작성자와 전자서명 키는 서로 다른 설정입니다. 오프라인 묶음은 네트워크 연결 없이 설치할 수 있습니다.

## Git으로 받은 경우

저장소 루트에서 아래 명령을 실행합니다. npm 캐시가 비어 있으면 첫 설치에 네트워크 연결이 필요합니다.

~~~bash
npm ci
node cli.cjs init ../my-docs --kinds glossary
cd ../my-docs
node ../project-template-framework/cli.cjs validate
~~~

## 오프라인 묶음으로 시작

배포 압축을 풀고 bundle 디렉터리에서 실행합니다. 공백이 들어간 경로도 따옴표로 감쌉니다. 명령을 실행하는 사용자가 프로젝트와 Git 관리 폴더를 소유하게 합니다.

~~~bash
node verify-install.cjs
node new-project.cjs ../my-docs glossary,policy
export PATH="$PWD/.tools/node_modules/.bin:$PATH"
cd ../my-docs
git branch --show-current
project-docs validate
~~~

verify-install은 별도 임시 Git 저장소를 만들고 예시 용어 하나로 생성, 강제 검증, 첫 게시, 실제 경로 재검사를 수행합니다. 출력한 경로의 result.json을 확인합니다. my-docs는 이 시험과 분리됩니다. *.form은 빈 양식입니다. 승인할 내용만 .json 또는 .yaml로 저장하고 Git으로 추적합니다.

## 기존 프로젝트와 배포

기존 Git 저장소에는 init을 반복하지 않습니다. 설치 폴더의 명령을 PATH에 추가한 뒤 프로젝트 루트에서 실행합니다. 직접 설치하려면 bundle에서 아래 명령을 씁니다.

~~~bash
npm install --prefix .tools --offline --ignore-scripts --no-fund --no-audit ./project-template-framework-*.tgz
export PATH="$PWD/.tools/node_modules/.bin:$PATH"
~~~

승인 원본과 docs.lock을 커밋한 뒤 아래 명령을 실행합니다. 최초 게시가 아니면 none 대신 check-local의 prior.run 값을 사용합니다.

~~~bash
set -euo pipefail
project-docs validate
id=$(project-docs build | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).id')
project-docs verify --artifact "$id" --fresh
project-docs status --artifact "$id"
project-docs publish --artifact "$id" --target local --expected-publication none
project-docs check-local
~~~

- 확장 변경은 project-docs lock --preview 후 project-docs lock으로 고정합니다. 필수 사례 변경은 project-docs approve-cases --reason "승인 근거"가 추가로 필요합니다. 새 도구 설치 시 upgrade, upgrade --apply, upgrade --rollback 순서를 묶음의 docs/operations.md에서 확인합니다.
- 세 명령의 용도가 다릅니다. status는 원본·후보·증거, check-local은 게시 시점의 보관 검사와 실제 경로, recover는 강제 종료로 남은 게시 저널을 처리합니다. recover 후 check-local을 실행합니다. 첫 게시가 중단됐다면 공개 경로가 비어 있어야 합니다.
- Git의 .git/project-docs 키와 최신 확인 기록을 포함해 로컬 보관 경로를 보호합니다. 신뢰 영역이 분리된 환경에서는 PROJECT_DOCS_SIGNING_KEY와 PROJECT_DOCS_PUBLIC_KEY에 Ed25519 PEM 키의 절대 경로를 지정합니다. 개인키는 저장소·이미지·결과물에 넣지 않습니다. 다른 장비에 복제한 원본은 새 환경에서 다시 검증합니다.
- 업무 화면은 AgentBrowserRuntime v1이 필요합니다. 설치된 automation-client.cjs가 사용하는 LOCALAPPDATA/AgentBrowserRuntime/state.json 및 로컬 Playwright 연결을 제공해야 합니다. 지원 런타임이 없으면 해당 검사는 NOT_RUN입니다. Linux에 일반 Chrome만 설치한 상태에서는 화면 검사를 통과할 수 없습니다. 별도 브라우저가 없는 환경은 API·화면이 없는 프로젝트의 검사와 게시를 실행할 수 있습니다.
- Git 소유자가 다르면 먼저 현재 계정으로 새 경로에 복제하거나 팀 정책에 맞게 소유자를 정리합니다. 신뢰할 수 있는 개별 경로에 한해서만 git config --global --add safe.directory "$(pwd -P)"를 사용합니다. 모든 경로를 허용하지 않습니다.
- 원격 CI 실행에는 저장소의 .github/workflows/docs.yml과 자체 실행기가 필요합니다. 원격 작업과 실제 배포를 자동으로 생성하지 않습니다.
