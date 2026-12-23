# 문서 작업 순서

모든 명령은 **docs.yaml이 있는 문서 프로젝트 루트**에서 실행합니다. 이 가이드는 도구를 내려받아 나란히 놓은 폴더에서 시작합니다. 설치된 CLI를 사용한다면 PowerShell의 `node $cli` 또는 Bash의 `node "$cli"`를 `project-docs`로 바꾸세요.

| 단계 | 명령 | 확인할 결과 |
| --- | --- | --- |
| 편집 전 상태 저장 | `baseline` | 기준선 ID |
| 영향 비교 | `impact` | `review/impact/index.html` |
| 원본 확인 | `validate` | 승인 문서 수와 검사 목록 |
| 검토본 생성 | `build` | `dist/candidates/후보ID/site/index.html` |
| 후보 검증 | `verify` | `history/실행ID/report.json`과 `index.html` |
| 검증 현황과 병행 작업 갱신 | `dashboard` | `review/index.html`과 `review/active/index.html` |
| 최신 상태 확인 | `status` | 현재 입력과 검증 기록의 일치 여부 |
| 로컬 게시 | `publish` | `dist/local/index.html` |
| 게시 후 확인 | `check-local` | 실제 경로 재검사 결과와 게시 번호 |

## 검증 현황

프로젝트에서 `project-docs dashboard`를 실행하고 `review/index.html`을 엽니다. 상단 카드를 선택하고 담당자, 문서 ID, 필드 경로, 검사명이나 사례명으로 목록을 좁힙니다. 항목을 선택하면 원본 경로와 관련 문서, 검사별 실행 방식, 사례별 기대값과 관찰값이 표시됩니다. 실행 기록에서 세부 증거를 확인하세요.

| 표시 | 집계 기준 | 다음 작업 |
| --- | --- | --- |
| 미작성 | 초안·반려 문서, 필수 내용이 빠진 검토 문서, 원본 작성 오류 | 상세에 나온 필드나 문단을 보완하고 `validate` 실행 |
| 미연결 | 업무와 연결되지 않았거나 직접 검사 근거가 빠진 문서, 잘못된 참조 | 누락 경로와 조건의 `refs`, `trace` 확인 |
| 미검증 | 통과하지 않은 필수 조건과 독립 검사 | 실패·선행 실패·미실행을 구분하고 원본 수정 후 빌드와 전체 검증 실행 |
| 승인 대기 | 검토 중 문서, 미결정 항목, 검증 기준 승인 요청, 게시 준비가 끝난 작업 | 근거와 담당자를 확인하고 해당 검토 절차 진행 |

카드 숫자는 목록 항목 수입니다. 한 문서에 작성 보완과 승인 대기가 함께 있을 수 있습니다. 같은 문서에 빠진 직접 근거는 한 항목에 모읍니다. 필수 조건 통과 비율은 승인된 적용 제외와 독립 검사를 뺀 값입니다. 원본 오류로 집계할 수 없으면 집계 보류로 표시합니다.

`build`와 `verify`도 화면을 갱신합니다. 게시 대기 작업까지 반영하려면 `dashboard`를 실행하고 브라우저를 새로고침하세요. 갱신은 검증·승인·게시를 실행하지 않습니다. 화면은 내부 검토용이며 `review/report.json`의 `검증현황`에서 같은 목록을 읽을 수 있습니다.

마지막 후보의 최신 실행이 부분 검증이면 범위 밖 항목은 미실행으로 남습니다. 갱신 시 원본·커밋·후보 파일이나 실행 근거가 일치하지 않으면 이전 통과 결과를 집계에서 뺍니다. 게시 전에는 `project-docs status --artifact 후보ID`로 전체 검증 자격을 확인합니다.

## 첫 게시

Git 작성자 이름과 이메일을 설정한 상태에서 진행합니다. 먼저 `git status --short`로 파일을 검토합니다. 아래 커밋 예시는 새 프로젝트의 첫 커밋에 사용합니다.

```sh
git status --short
git add README.md .gitignore .gitattributes .github docs.yaml docs.lock src decisions extensions tests
git commit -m "첫 설계 원본 등록"
```

### Windows PowerShell

```powershell
$cli = "../project-template-framework/cli.cjs"
node $cli validate
if ($LASTEXITCODE) { throw "원본 검사 실패" }
$a = node $cli build | ConvertFrom-Json
if ($LASTEXITCODE -or !$a.id) { throw "후보 생성 실패" }
node $cli verify --artifact $a.id --fresh
if ($LASTEXITCODE) { throw "후보 검증 실패" }
node $cli publish --artifact $a.id --target local --expected-publication none
if ($LASTEXITCODE) { throw "게시 실패" }
node $cli check-local
```

### Linux Bash

```bash
set -euo pipefail
cli=../project-template-framework/cli.cjs
node "$cli" validate
id=$(node "$cli" build | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).id')
node "$cli" verify --artifact "$id" --fresh
node "$cli" publish --artifact "$id" --target local --expected-publication none
node "$cli" check-local
```

두 환경 모두 마지막 결과가 `PASS`이면 `dist/local/index.html`을 엽니다. 다음 게시에는 `none`을 `check-local` 결과의 `prior.run` 값으로 바꿉니다. 검토 중 다른 실행이 먼저 게시하면 `RACE`로 중단합니다.

## 기존 프로젝트 변경

1. 작업 브랜치를 만들고 편집 직전의 상태가 필요하면 `project-docs baseline`을 실행해 ID를 기록합니다.
2. 원본을 수정합니다. `project-docs impact --base master`는 Git 공통 조상부터 비교합니다. 저장한 작업 상태와 비교하려면 `project-docs impact --baseline 기준선ID`를 씁니다.
3. `project-docs validate`와 `project-docs build`를 실행하고 `review/index.html`에서 업무·미결정 항목과 출처를 확인합니다.
4. 아래 명령에서 **후보ID**를 build가 출력한 id로 바꿉니다. 미리보기는 Ctrl+C로 종료합니다.

```sh
project-docs verify --artifact 후보ID --scenario links
project-docs verify --artifact 후보ID --affected --base master
project-docs preview --artifact 후보ID
```

5. 변경 파일을 검토하고 커밋합니다. 새 커밋에서 후보를 다시 생성하고 전체 검증과 게시를 진행합니다.

부분 검사 성공은 게시 자격을 주지 않습니다. 전체 `verify`는 일치하는 성공 증거를 재사용할 수 있고, `--fresh`는 다시 실행합니다. `publish`는 후보를 재생성하거나 증거를 보충하지 않습니다.

## 부분 생성과 검사

`project-docs verify --artifact 후보ID --scenario 검사ID --preview`로 먼저 범위를 확인합니다. `requested`는 요청한 검사, `selection`은 실제 선택 이유, `fullSelection`은 활성 검사 전체가 포함되는지, `reasons`는 실행을 보류할 이유입니다. 미리보기는 검사를 시작하거나 검증 기록을 교체하지 않습니다.

검사 하나에 필수·선행 검사를 더해 여러 활성 검사 전체가 선택되면 실행을 보류합니다. 전체 실행이 허용된 경우에만 같은 `--scenario` 명령에서 `--preview`를 빼고 `--allow-full`을 지정합니다. 이때도 `scope`는 partial이며 `grantsPublication`은 false입니다. `--affected`와 `--allow-full`은 함께 사용할 수 없습니다.

편집 전의 `build` 결과에서 **기준후보ID**를, 같은 상태의 `baseline` 결과에서 **기준선ID**를 기록합니다. 후보는 이전 산출물을 제공하고 기준선은 변경 전 원본과 출력 지문을 제공합니다. 편집 후 다음 명령을 사용합니다.

```sh
project-docs impact --baseline 기준선ID
project-docs build --affected --from 기준후보ID
project-docs verify --artifact 새후보ID --affected --baseline 기준선ID
```

- `impact`의 `fullGeneration`과 `fullVerification`에서 생성과 검사가 각각 전체 범위인지 확인합니다. `selected`에는 검토 필수 검사와 선행 검사도 포함됩니다.
- 부분 생성은 영향이 없는 문서의 파일 지문을 확인하고 기존 내용을 새 후보에 복사합니다. 변경된 문서와 소비 문서, 공통 색인은 다시 만듭니다. 보존할 문서가 없으면 중단합니다.
- 기준선 불일치, 미등록 입력, 공통 설정 변경 등으로 범위를 확정할 수 없거나 해당 단계가 전체로 확대되면 `BLOCKED`로 종료합니다. `actual`과 `review/impact/index.html`에서 이유를 확인합니다. 검사 하나를 지정하려면 `verify --artifact 새후보ID --scenario 검사ID`를 사용합니다. 전체 작업이 허용된 경우에만 일반 `build` 또는 `verify --artifact 새후보ID`를 사용합니다.
- 새 실행을 시작하면 같은 입력의 이전 성공 캐시를 지웁니다. 필수 단언을 모두 확인한 성공만 다시 저장합니다. 부분 검사에서 실패한 후보도 이전 게시 자격을 잃습니다. 수정 후 게시하려면 새 전체 검증이 필요합니다.

### 중단된 후보와 검증 근거 확인

같은 후보의 검사와 게시는 동시에 진행할 수 없습니다. `status --artifact 후보ID`의 `activity`에서 마지막 완료(`last`), 진행 중(`active`), 중단(`interrupted`)을 구분합니다. 미완료 기록이 있으면 이전 전체 성공으로 게시할 수 없습니다. 부분 성공만으로는 보류를 해제하지 않습니다. 전체 검증 권한을 확인하고 같은 후보를 전체 검증하면 중단 전 캐시를 사용하지 않습니다.

전체 검증이 유효한 후보는 `project-docs status --artifact 후보ID --trace`로 근거를 조회합니다. 예를 들어 `traceability.targets["ORDERS#operations.cancel"]`의 조건을 `traces[].condition`과 연결하면 참조 필드, 검사, 시험 사례, 증거 경로가 나옵니다. 빈 배열은 직접 확인한 조건이 없다는 뜻입니다.

소비 프로젝트에서는 읽은 문서 ID와 필드, `sourceCommit`, 후보 `artifact`, 검증 `run`을 함께 기록합니다. `publication`은 현재 로컬 게시 기록이며 게시 전에는 null입니다. `publication.matches`가 true일 때만 `publication.run`을 이 검증의 게시 ID로 기록합니다. 원본 커밋이 없으면 커밋을 특정한 인계를 보류합니다. 실제 게시 경로 확인은 별도로 수행합니다.

### 소비 프로젝트에서 필드 읽기

`project-docs capabilities`로 문서 프로젝트를 열기 전에 지원 버전을 확인할 수 있습니다. 응답은 `project-docs.capabilities` 형식 1이며 `commands.consumers.responseVersions`에 1이 포함됩니다. `consumers` 결과의 `schema`는 `project-docs.consumers`, `schemaVersion`은 1입니다.

이전 계획이 소비한 값을 확인할 때는 `consumers`의 `history`에서 **해당 계획이 사용한 전달 ID**(`run`)를 찾으세요. 더 최근에 같은 필드를 다시 읽으면 이전 기록은 `latest: false`가 됩니다. 그 기록의 `state`를 확인해야 이전 계획의 영향을 알 수 있습니다. 후보 필터로 필요한 이력이 빠지면 필터를 빼고 조회하세요.

소비 도구가 원본 저장소에서 다음 명령을 실행해 반환한 JSON의 `value`를 사용하고 `record.run`을 작업 기록에 남깁니다. `--consumer`는 호출자가 지정하는 고정 프로젝트 ID입니다.

```sh
project-docs consume --consumer orders --artifact 후보ID --doc Limit --field rule.days
project-docs consumers --doc Limit --field rule.days
project-docs consumers --consumer orders --artifact 후보ID
```

현재 커밋과 검증 입력이 일치하고 유효한 전체 검증을 거친 후보의 승인 필드만 전달합니다. 전달할 때마다 `history/consumption/`에 서명된 기록을 저장합니다. 원본 파일과 값의 해시, 원본 커밋, 검증 실행 ID, 일치하는 게시 ID, 해당 필드 또는 하위 경로를 직접 가리키는 조건과 단언 ID·판정·해시를 남깁니다. `publication: null`은 해당 검증에 연결된 현재 게시가 없다는 뜻입니다. `direct: []`이면 직접 검증 근거가 없습니다.

`consumers`는 현재 승인 필드와 전달 당시 값의 일치 여부를 SAME·CHANGED·REMOVED로 표시합니다. `affectedConsumers`에는 각 프로젝트가 필드별로 마지막에 읽은 값이 바뀌거나 사라진 경우만 넣습니다. 이전 버전도 `history`로 조회할 수 있습니다. 편집 오류로 원본을 판단할 수 없으면 UNKNOWN과 NOT_RUN을 반환합니다.

`impact.fields`는 조회 범위에 포함된 최신 기록만 소비 프로젝트와 필드별로 보여 줍니다. `run`으로 전달 이력을 찾고 `guidance`에서 다음 조치를 확인합니다. `previousConditions`는 전달 당시의 직접 검증 조건입니다. 현재 검증 결과는 새로 확인해야 합니다.

| `impact.decision` | 판단 방법 |
|---|---|
| REVERIFY | `reverify: true`인 필드가 바뀌거나 사라졌습니다. 변경 시 새 값을 받아 관련 테스트를 실행하고, 삭제 시 대체 또는 사용 중단을 먼저 결정합니다. |
| UNCHANGED | 조회한 최신 필드의 값이 모두 같습니다. |
| INCOMPLETE | `reverify: null`인 필드의 원본을 확인할 수 없습니다. 확인된 변경은 계속 표시합니다. |
| NO_CURRENT_RECORD | 일치하는 이력이 없거나 과거 후보만 조회했습니다. 최신 소비 여부를 확인하려면 `--artifact` 없이 다시 조회합니다. |

이력은 이 명령으로 전달한 사실을 보여 줍니다. 파일을 직접 읽은 경우, 소비자의 실제 배포 여부, 소비 프로젝트 ID의 소유권은 확인하지 않습니다. 다른 환경으로 이전할 때는 이력과 서명 검증에 필요한 키를 기존 보관 정책에 따라 관리하세요.

## 저장할 파일

원본, 설정, 잠금, 결정 근거, 검사 코드와 기대값을 Git에서 관리합니다. 생성물과 검토·실행·보관 기록은 각각 `dist/`, `review/`, `history/`, `archive/` 아래에 있고 기본적으로 Git에서 제외됩니다. 보관본은 복구에 쓰이므로 게시 중인 프로젝트에서 임의로 삭제하지 마세요.
