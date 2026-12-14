# project-template-framework

프로젝트마다 내려받은 빈 양식을 사용하고 Git에서 승인한 원본만 정적 HTML로 만듭니다. 별도 웹 서버나 계정, AI 호출은 필요 없습니다. 주문과 관측 예제는 공통 패키지 밖의 로컬 검사 자료입니다.

## 설치와 시작
검사 환경은 Windows x64 PowerShell과 Debian 12 x86_64, Node.js 24.19 또는 24.24, npm 11, Git 2.39 이상입니다. 화면 시험에는 설치된 AgentBrowserRuntime v1의 automation-client.cjs와 Linux Chromium 158이 필요합니다. 최초 시스템 도구와 이 런타임은 별도 설치 대상입니다. npm 묶음에는 YAML 2.9.1과 npm-shrinkwrap.json이 들어 있습니다. 두 tgz를 같은 설치 경로에 오프라인 설치합니다. 아래는 bundle 디렉터리에서 실행합니다.

~~~powershell
$dest = Join-Path $PWD 'tools'
npm.cmd install --prefix $dest --offline --ignore-scripts --no-audit --no-fund ./project-template-framework-1.2.0.tgz ./project-docs-template-1.0.1.tgz
$env:Path = "$dest\node_modules\.bin;$env:Path"
project-docs.cmd init example-docs --kinds glossary,policy
Set-Location example-docs
git branch --show-current
project-docs.cmd validate
~~~

CLI는 Node 모듈 해석으로 project-docs-template 패키지를 찾습니다. 내려받은 양식 저장소는 init example-docs --template C:/templates/project-docs-template 로 지정할 수도 있습니다. 초기화 뒤에는 템플릿을 다시 읽지 않습니다. 초기 브랜치는 master입니다. *.form을 복사해서 실제 내용을 채우고 확장자를 yaml 또는 json 으로 바꿉니다. Markdown은 --- 로 감싼 YAML 머리말과 제목·문단·굵은 글씨를 지원합니다. HTML 원문은 이스케이프합니다.

## 입력 계약
docs.yaml의 project는 소문자로 시작하는 프로젝트 키, source는 src, kinds는 활성 유형 목록입니다. schema.json에서 유형마다 필수 키를 확인합니다. 문서는 id, kind, title, status(approved 또는 draft), refs를 갖습니다. ID는 영문자로 시작하는 영숫자·밑줄·붙임표입니다. 업무 상태는 status와 분리한 rule.state 등의 속성에 정의합니다. required에 유형별 추가 필수 필드 배열, allowed에 유형별 점 경로와 허용값 배열을 둡니다. 예를 들어 {"allowed":{"policy":{"rule.currency":["KRW"]}}} 형태입니다. glossary.terms는 용어별 정의, entity.fields는 필드별 type과 required를 갖습니다. 업무 조직·환경 등 프로젝트 값은 확장 스키마로 제한합니다. 자동 검사로 의미를 판정하지 못하는 자연어는 review에서 원문 위치를 검토합니다.

refs에는 문자열 DOC 또는 DOC#fields.name 과 같은 점 경로를 씁니다. 객체 {"to":"MODEL#fields.id","kind":"entity","type":"string","mode":"value","required":true}는 소유 유형과 필드 자료형도 확인합니다. operations.조회ID, nodes.분기ID, actions.동작ID, rule.값도 같은 방식입니다. mode link는 탐색 전용이며 상호 연결 가능합니다. required false는 대상 문서 생략을 허용합니다. Flow의 업무 재시도는 nodes 안에 둡니다. decisions의 pending 결정은 id, related, reason을 갖고 adopted는 basis와 승인 문서를 연결합니다. 미결정에 대한 필수 참조는 허용하지 않습니다.

## 프로젝트 확장
extensions/이름/manifest.json에 id, version, compatible "1.x", kinds(신규 유형별 필수 키), schemas(기존 유형별 추가 필수 키), checks를 둡니다. docs.yaml의 extensions 배열에 ./extensions/이름을 등록하고 project-docs lock 으로 검토한 지문을 고정합니다. 확장은 신뢰하는 로컬 코드만 사용합니다. index.cjs는 refs(문서)로 추가 참조를 반환하고 validate(문서,승인목록,ok)로 제약을 검사합니다. outputs(문서)는 추가 파일명 배열을 반환합니다. render(문서,직접의존,{esc,ui,ok})가 {data,html,extra}를 반환하면 generated 데이터와 안전하게 작성한 HTML 조각, 선언한 extra 파일만 합칩니다. ui({label,options,rows,dialog})에서 행은 value,text,href를 사용합니다. layout은 basic/detail/list/kanban, uses는 filter/list/input/dialog입니다. 실제 업무 예시는 프로젝트 렌더러가 구성합니다.

검사 ID마다 script(tests 아래 cjs), args, inputs, output, documents, after, parallel, environment, 선택 kind·handoff를 선언합니다. 검사는 격리된 프로세스에서 {site,dir,manifest,spec,args,ok,confirm,read,json,write,browser}를 받아 {status:"PASS",observed:{...}}를 반환합니다. ok(조건,오류ID,위치,예상,실제)로 실패를 보고합니다. dir 아래에만 증거를 작성합니다. docs.yaml tasks[].steps[].conditions[]의 id와 check, refs, cases(필수 사례 ID 배열)로 실행 결과를 연결합니다. 실제로 실행한 각 단언에서 confirm(조건ID,사례ID,기대값,관찰값)을 호출합니다. 조건 ID 목록만 반환하면 NOT_RUN입니다. view에는 실제 경로 확인용 handoff 검사가 필요합니다. 각 검사 입력은 보수적으로 전체 프로젝트 지문에 묶입니다. 신뢰할 수 없는 스크립트를 격리 실행하는 보안 경계는 제공하지 않습니다.

## 변경과 게시
~~~powershell
git add .
git commit -m "기준 원본"
$a = project-docs.cmd build | ConvertFrom-Json
project-docs.cmd verify --artifact $a.id --fresh
$b = project-docs.cmd baseline | ConvertFrom-Json
git switch -c change
# 원본 편집 후
project-docs.cmd impact --base master
project-docs.cmd impact --baseline $b.id
project-docs.cmd validate
$c = project-docs.cmd build | ConvertFrom-Json
project-docs.cmd verify --artifact $c.id --scenario links
project-docs.cmd verify --artifact $c.id --affected --base master
project-docs.cmd preview --artifact $c.id
# 미리보기 종료 후
git add .
git commit -m "검토한 변경 확정"
$d = project-docs.cmd build | ConvertFrom-Json
project-docs.cmd verify --artifact $d.id --fresh
project-docs.cmd status --artifact $d.id
project-docs.cmd publish --artifact $d.id --target local
~~~
기준선은 편집 직전의 작업 트리 보존용이고 Git 방식은 master와의 공통 조상부터 추적합니다. 기준선 복원에 실패하면 활성 검사를 모두 선택합니다. review/index.html과 review/impact/index.html에서 업무와 영향을, history/실행ID에서 당시 보고서를 봅니다. 게시 전 미커밋 파일 정리와 전체 검사가 필요합니다. preview는 루프백 읽기 전용이며 Ctrl+C로 종료합니다. 실제 게시 위치는 dist/local입니다. 교체 중 잠깐 경로가 비어 있을 수 있습니다. 실패 시 직전 보관본을 되돌리고 재확인합니다. 작업 중단 시 project-docs recover로 저널에 기록한 교체 단계를 복구합니다.

## 도구 갱신
별도 접두 경로에 1.x 새 묶음을 설치합니다. 새 CLI로 upgrade를 실행해 docs.lock의 before/after와 충돌 파일을 확인합니다. 중단은 적용 명령을 생략합니다. 작업 트리를 정리한 뒤 upgrade --apply, validate, build 순으로 확인합니다. 필요하면 upgrade --rollback을 실행하고 이전 설치 경로에서 재생성합니다. 갱신 이력은 archive/locks에 단계별로 쌓입니다. 양식이나 사용자 문서는 덮어쓰지 않습니다. 도구 자체 인수 절차는 acceptance 폴더에서 실행합니다.

## 운영 보완 1.2.0

배포 묶음의 LINUX.md와 저장소의 tools/LINUX.md에 Linux 절차가 있습니다. node verify-install.cjs로 빈 임시 저장소에서 오프라인 설치와 실제 게시 확인을 재현합니다.

1. 기존 1.0.1 게시본을 유지하면서 전환하려면 원본과 기존 docs.lock을 바꾸기 전에 새 CLI에서 project-docs adopt-local --tool 이전설치/node_modules/project-template-framework 를 실행합니다. 기존 CLI 현재성 확인과 실제 경로 재검사가 성공한 경우에만 보관 정보를 기록합니다.
2. 확장 변경은 lock --preview, lock, lock --rollback으로 관리합니다. 필수 조건과 사례 ID를 추가·삭제하면 approve-cases --reason "근거"로 별도 고정합니다. approve-cases --rollback은 직전 승인을 취소합니다. 일반 lock은 조건 목록 변경을 승인하지 않습니다. 검토자가 Git 차이와 승인 근거를 확인합니다.
3. 검증 기록과 캐시 및 게시 정보는 Ed25519 전자서명으로 확인합니다. 기본 키와 최신 검증 포인터는 로컬 Git 관리 경로의 project-docs에 둡니다. 이 키는 같은 사용자 권한을 가진 실행자를 격리하지 않습니다. 별도 승인 환경은 PROJECT_DOCS_SIGNING_KEY와 PROJECT_DOCS_PUBLIC_KEY로 외부 PEM 경로를 설정하고 쓰기 권한을 분리합니다. Git 원본과 서명이 없는 복제본에서는 전체 검증부터 실행합니다.
4. check-local 결과의 prior.run을 publish --artifact 후보ID --target local --expected-publication 게시ID로 지정합니다. 최초 값은 none입니다. 이 옵션을 생략해도 명령 시작 시 읽은 대상 ID를 잠금 획득 뒤와 교체 전후에 대조합니다. 로컬 SQLite 잠금은 프로세스 종료 시 해제됩니다.
5. 게시가 중단되면 recover를 실행합니다. 상태 기록 전에는 직전 경로를 복구하고 첫 게시의 노출을 해제합니다. 기록을 마친 게시본은 실경로를 재검사합니다. 확인 실패 시 저널을 유지합니다. archive/releases의 서명된 보관본은 해당 시점의 CLI, YAML 라이브러리, 원본·확장·검사와 기대값을 포함합니다. Node와 AgentBrowserRuntime은 현재 설치본을 사용합니다. check-local은 현재 작업 트리와 별개로 이 보관본에서 실제 경로의 링크·해시와 등록 화면을 확인합니다.
