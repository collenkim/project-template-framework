# 로컬 인수 시험

일반 설치와 문서 작업에는 예제 저장소가 필요하지 않습니다. 프레임워크 개발자가 전체 인수 시험을 실행할 때만 로컬 주문·관측 예제를 준비합니다. 실행기는 기존 작업 폴더와 게시 경로를 수정하지 않습니다.

## 1. 준비

- Node.js 24, npm 11, Git 2.39 이상, tar, AgentBrowserRuntime의 Linux Chromium 연결이 필요합니다. Windows에서도 설치된 automation-client.cjs로 연결합니다.
- 주문 예제의 master에는 30분 정책과 독립 30분 기대값이, 관측 예제의 master에는 정상 집계와 정정 보류 원본이 있어야 합니다. 수정 중인 작업 트리와 현재 체크아웃 브랜치를 읽지 않고 지정한 저장소의 master에서 git archive를 만듭니다.
- 프레임워크 루트에서 다음 순서로 실행합니다. Windows에서 npm 실행이 제한되면 npm.cmd를 사용합니다.

~~~sh
npm ci
npm test
npm run bundle
npm run test:acceptance -- --orders ../orders-docs --observations ../observations-docs --output ../project-docs-local/v1.8.1
~~~

예제 경로를 생략하면 위와 같은 형제 폴더를 찾습니다. --output을 생략하면 OS 임시 폴더를 사용합니다. 설치할 묶음은 artifacts/latest.json이 가리키는 최신 로컬 생성본입니다. 따로 받은 묶음은 --bundle 경로를 지정합니다. 예제 디렉터리 대신 신뢰할 수 있는 git archive의 .tar 경로를 넘길 수도 있습니다.

## 2. 실행과 판정

각 실행은 docs-accept-로 시작하는 새 폴더 안에서만 자료를 준비합니다. 원본을 새 Git 저장소로 만들고 패키지를 오프라인으로 설치한 다음 잠금 버전을 맞춥니다. 기존 demo.json이나 별도 템플릿 설치는 필요 없습니다. 필수 입력과 도구가 빠졌거나, 예상한 실패 원인과 실제 원인이 다르면 비정상 종료합니다. 준비 단계 오류는 결함 검출 성공으로 집계하지 않습니다.

| 경로 | 확인할 내용 |
| --- | --- |
| results/summary.json | 단계·R01~R16별 결과, 사례 수, 패키지 SHA-256 |
| results/evidence/R번호/cases.json | 작업 위치·명령·예상값·종료 코드·관찰값과 개별 증거 링크 |
| results/demo.json, results/impact.json | 시연 후보·커밋·게시 번호와 소비 경로 |
| orders-docs, observations-docs | 이 실행에서 생성한 Git 사본과 실제 dist/local 경로 |
| results/lab | 결함 주입·다음 버전 설치·경합 전용 사본 |

1.8.1부터 오류 주입은 비정상 종료와 함께 오류 식별자, 상태 또는 조건별 미확인 사유를 정확하게 대조합니다. 강제 종료 시험은 중단 지점과 실제 기록 경로도 대조합니다. R13의 미연결 사례는 검사 코드의 `ASSERTION_ID`와 업무 조건의 `NOT_RUN` 및 미연결 사유를 각각 확인합니다. 각 사례의 `sha256`은 해당 증거 파일의 지문이며, 요약에 있는 항목별 `sha256`은 `cases.json`의 지문입니다. 최종 판정 전에 파일 누락과 지문 불일치를 검사합니다. 인수 기록은 로컬 대조용이며 별도로 서명하지 않습니다.

R01은 개발 원본을 읽을 수 없는 Node 권한 모드에서 초기화, 검증, 빌드를 실행합니다. 이 모드에서는 Node가 `fsync`를 막으므로 파일을 배타적으로 생성하고 닫은 뒤 내용을 대조합니다. 지원하는 OS에서는 `O_SYNC`도 사용합니다. Windows의 제한 모드에서 재읽기는 전원 차단 시 영속성까지 보장하지 않습니다. 일반 실행은 기존의 `flush: true`를 유지합니다.

인수 스크립트는 실행기 내부 단계입니다. demo.cjs 등을 원본 저장소에 직접 실행하지 않습니다. 임시 사본의 Git 관리 폴더에는 시험용 서명키가 있으므로 결과 전달 시 폴더 전체를 외부에 공유하지 않습니다.

## 3. Linux 컨테이너

실행 가능한 Node 24 Linux 환경에서 위 명령으로 실행하거나 acceptance/linux-suite.sh를 사용합니다. 스크립트의 입력은 읽기 전용 /input/bundle, /input/orders.tar, /input/observations.tar, /input/test, /input/acceptance입니다. 각 tar는 master에서 git archive --format=tar로 만듭니다. 설치된 AgentBrowserRuntime의 상태 파일, automation-client.cjs, playwright-core와 로컬 연결을 제공합니다. 브라우저가 필요한 경우 실제 Linux Chromium만 사용합니다. 쓰기 가능한 /evidence를 제공하면 요약과 사례를 복사합니다.

네트워크가 없는 별도 검증은 일회용 컨테이너에서 /input/release.tar.gz를 읽기 전용으로 제공하고 acceptance/linux-recovery.sh를 실행합니다. 이 시험은 자체 생성한 자식 프로세스를 게시 직후 강제로 중단한 뒤 복구와 재게시를 확인합니다.

## 4. 하네스 검사의 범위

npm test가 H01~H07의 로컬 계약과 회귀 시험을 실행합니다. H01은 두 지침 파일과 공통 규칙의 연결 및 작업 문맥을 비교합니다. 실제 모델별 행동은 별도 시연입니다. 같은 초기 커밋에서 독립 복제본 두 개를 준비하고, 각 도구에 docs/harness.md의 동일 요청을 전달합니다. 출력 문장 대신 원본 ID, 실제 Git diff, 금지 경로, 선택 검사 ID와 미완료 판정을 비교합니다. 모델을 호출하지 않았다면 행동 비교 결과는 NOT_RUN입니다.

## 두 작업과 관리 화면 검증

저장소 루트에서 다음 명령을 실행합니다. 출력 경로에는 매번 새 가상 도서관 프로젝트가 생성됩니다. 배포 패키지를 검사할 때는 `--cli`에 설치된 `node_modules/project-template-framework/cli.cjs` 경로를 넣으세요.

```sh
node acceptance/dashboard.cjs --cli ./cli.cjs --out .cache/dashboard
```

- AI 호출 없이 고정한 대출 기간과 용어 변경을 각각 격리 작업에 적용합니다. 첫 게시, 다른 작업의 재검증, 통합 게시와 master 반영을 확인합니다. 이후 검색과 상태 필터 확인용 작업 5개를 미게시 상태로 둡니다.
- Windows는 기본 AgentBrowserRuntime 상태 파일을 읽습니다. Linux에서는 `AGENT_BROWSER_STATE`에 설치된 런타임의 상태 파일 경로를 지정합니다. 1440·1100·1024·1280px에서 넘침을 확인하고 필터 조합, 상세, 메뉴, 실제 게시 경로의 두 문서를 검사합니다.
- `trial-*/run.json`에 명령과 종료 코드, 단계별 작업 상태와 브라우저 결과가 남습니다. 화면은 `dashboard.png`와 `library-docs/review/active/index.html`에서 확인합니다.
- 선택 인자 `--sessions`에는 사전 승인된 가상 응답 기록 JSON만 넣습니다. 최상위의 status가 PASS이고 overlap이 true여야 합니다. sessions 배열은 claude와 codex 순으로 name, start·end(밀리초), code(0), status(PASS), patch를 포함합니다. 시간 구간의 중첩과 스크립트의 fixtures에 명시한 필드 및 전후 값 일치를 확인합니다. 실행기에서 AI를 새로 호출하거나 호출 출처를 인증하지 않습니다. 이 옵션이 없으면 AI 단계는 NOT_RUN입니다.

## AI 직접 편집과 게시 승인 검증

프레임워크 루트에서 아래 첫 명령으로 외부 호출 없이 절차를 재현합니다. 두 번째 명령은 실제 Claude Code와 Codex를 호출합니다. 두 CLI가 설치되고 로그인된 환경에서 가상 자료 전송과 사용량 발생을 승인한 경우에만 실행하세요. 일반 테스트, 빌드, 게시에서는 자동으로 호출하지 않습니다.

```sh
node acceptance/direct-edit.cjs --out ../project-docs-local/v1.9.0
node acceptance/direct-edit.cjs --out ../project-docs-local/v1.9.0 --live
```

- 매번 새로운 `edit-*/museum-docs`에서 작업합니다. `--cli`를 지정하면 설치된 패키지의 cli.cjs를 사용합니다. 작업 지침과 가상 원본을 입력으로 주고 각 세션은 별도 Git 작업 트리에서 파일 하나를 직접 수정합니다. Claude Code는 Read와 Edit만 사용하고 Codex는 작업 공간 쓰기 샌드박스의 자동 승인 검토 옵션을 사용합니다.
- 가상 작성자의 제목 누락을 검출한 뒤 Claude Code에 인계하고, Codex에는 용어 수정을 맡깁니다. 제출된 문구 대신 실제 파일 전후 값, Git 변경 목록, 커밋 보존, 실행 시간 중첩을 확인합니다. 종료 코드가 0이어도 직접 편집 근거가 없으면 통과하지 않습니다.
- 범위 위반과 동일 필드 충돌은 별도 시험 작업에서 주입합니다. 검증, 시험용 서명, 게시와 Git 반영은 실행기가 담당합니다. 시험 키는 프로세스 메모리에서 생성합니다. 실제 검토자와 작업자의 계정 분리를 시험하지 않습니다.
- `edit-*/run.json`에서 실행 방식과 작업별 변경 지문, 명령, 기대 오류, 실제 종료 코드, 게시 ID를 확인합니다. `--live`가 없는 모의 편집 결과는 실제 AI 검증에 사용할 수 없습니다.
