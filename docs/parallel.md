# 두 작업을 각각 검증하고 게시하기

Node.js 24와 Git을 설치한 Windows PowerShell 또는 Linux에서 사용합니다. 명령의 `project-docs`는 설치한 CLI 경로로 바꿔도 됩니다. 예제는 커밋된 정책 문서 P에 숫자 필드 rule.days와 제목 title이 있다고 가정합니다. Git 사용자 이름과 이메일을 먼저 설정하세요.

## 어디에서 무엇을 편집하나요?

프로젝트 루트에서 두 번 시작합니다. 기존 단일 작업 명령은 그대로 쓸 수 있습니다. 별도 작업을 만들려면 매번 `--isolated`를 지정하세요.

```sh
project-docs task start --isolated --doc P --field rule.days --request "보관 일수 변경"
project-docs task start --isolated --doc P --field title --request "보관 정책 제목 변경"
project-docs task list
project-docs conflicts
```

- 각 출력에서 task가 작업 ID이고 path가 편집 위치입니다. A와 B를 각각 실제 ID로 바꿉니다. `.work/trees/A`에서는 일수만, `.work/trees/B`에서는 제목만 바꿉니다. Git의 분리된 작업 트리를 사용합니다. 기본 브랜치 master와 기존 미커밋 파일에는 손대지 않습니다.
- 첫 기준은 게시된 커밋입니다. 게시 이력이 없으면 HEAD입니다. 기존 필드의 단일 값 여러 개를 함께 지정할 수 있습니다. 배열 재정렬, 문서 이동, 확장 변경은 일반 변경 절차를 사용합니다. 독립 기대값 변경에는 [별도 승인](harness.md)이 필요합니다.
- 선행 게시가 필요하면 시작 시 `--requires A`를 붙입니다. 선행 작업이 취소되면 의존 작업을 검토하고 다시 시작합니다. 같은 필드 또는 같은 기대값 경로가 겹치면 중단합니다. 공통 소비자는 related에서 확인합니다.

작업별로 게시 승인을 요구하려면 시작 전에 [검토자 공개키와 서명 절차](harness.md#게시-전에-검토자-서명-받기)를 확인하세요. 이 경우 아래 게시 명령에는 최신 승인 파일을 가리키는 `--approval`이 필요합니다.

## 충돌 조회와 범위 보호

1.14.0부터 같은 프로젝트 루트와 `.work`를 공유하는 사용자는 작업 등록 전에 범위를 대조할 수 있습니다. 아래는 앞 예제의 작업을 만들기 전에 사용할 수 있는 별도 예시입니다.

```sh
project-docs conflicts --doc P --field rule.days --also "G#terms.확인"
project-docs task start --isolated --exclusive --owner writer --doc P --field rule.days --also "G#terms.확인" --request "보관 기간과 용어 수정"
```

조회할 때도 시작 명령과 같은 `--also`와 `--expectation`을 지정하세요. 조회는 진행 중인 작업의 등록 범위와 비교합니다. 작업 폴더를 만들거나 범위를 선점하지 않습니다. 문서·필드의 실제 존재 여부와 검사 입력 등록은 시작할 때 확인합니다.

| 결과 | 의미 |
| --- | --- |
| `overlaps` | 같은 문서 필드나 기대값 파일을 등록한 작업 ID |
| `protectedBy` | 겹친 작업 중 범위를 보호하는 작업 ID |
| `peers` | 상대 담당자, 작업 상태, 겹친 필드와 기대값 경로, 관련 문서 |
| `waiting` | 아직 게시되지 않은 직접 선행 작업 |
| `unavailable` | 직접 또는 간접 선행 작업 중 취소·보관된 작업과 담당자 |

등록 시점에 다시 대조합니다. 새 작업이나 기존 작업 중 하나라도 `--exclusive`를 사용했다면 같은 필드나 같은 기대값 파일을 포함하는 요청 전체가 `CONFLICT`로 중단됩니다. 양쪽 모두 일반 작업이면 겹친 상태로 등록할 수 있으나 통합 준비와 게시는 충돌 해결 후 가능합니다. 같은 문서의 다른 필드나 두 변경을 함께 참조하는 문서만으로는 차단하지 않습니다.

인계하면 보호 범위가 새 담당자에게 이어집니다. 게시·취소·보관으로 작업이 종료되면 보호가 풀립니다. 등록·게시·종료 처리 중 `BUSY`가 나오면 처리 종료 후 다시 조회하고 시도합니다. 이 기능은 같은 프로젝트의 독립 작업에 적용됩니다. 다른 복제본이나 파일 직접 편집에는 적용되지 않습니다.

등록 후에는 `project-docs conflicts` 또는 `task resume --task 작업ID`의 `graph`에서 선행 관계와 두 작업의 영향을 받는 문서를 확인하세요. `dashboard`를 실행하고 작업 현황에서 항목을 펼치면 충돌 작업과 관련 작업을 구분해 볼 수 있습니다.

## 한 요청이 여러 문서에 걸친 경우

위의 A와 B를 따로 시작하는 대신 아래처럼 묶을 수 있습니다. G는 terms.확인 필드가 있는 용어 문서입니다. 추가 대상은 쉼표로 구분하고 공백 없이 따옴표로 감쌉니다.

```sh
project-docs task start --isolated --doc P --field rule.days --also "P#title,G#terms.확인" --request "보관 기준과 용어를 함께 변경" --owner writer
```

출력의 targets에 있는 세 값을 모두 작업 폴더에서 수정합니다. 등록을 빠뜨린 파일이나 필드가 바뀌면 SCOPE, 지정한 필드 중 하나라도 그대로면 커밋 시 NO_CHANGE가 발생합니다. 문서 ID·종류·상태·참조 구조는 대상에 넣을 수 없습니다. 같은 필드의 중복 등록은 TARGETS로 차단합니다. 변경에 앞서 conflicts에서 fields와 overlaps를 확인합니다. 여러 선행 작업은 `--requires A,B`처럼 등록합니다. 선행 게시가 현재 게시 이력에 포함되어야 합니다.

## 담당자를 정하고 인계하기

--owner는 선택 사항입니다. 지정하면 각 세션이 실제로 맡은 이름을 설정합니다. 예제에서는 첫 세션이 writer이고 인수 세션이 reviewer입니다. 이 이름은 협업 중 잘못된 명령을 줄이는 로컬 표시입니다. 사용자 인증이나 OS 파일 권한을 제공하지 않습니다. 검증 기대값의 별도 승인 절차는 그대로 유지됩니다.

| 환경 | 첫 세션 | 인수 세션 |
| --- | --- | --- |
| PowerShell | `$env:PROJECT_DOCS_ACTOR='writer'` | `$env:PROJECT_DOCS_ACTOR='reviewer'` |
| Linux | `export PROJECT_DOCS_ACTOR=writer` | `export PROJECT_DOCS_ACTOR=reviewer` |

첫 세션에서 A를 실제 작업 ID로 바꾸고 다음 명령을 실행합니다.

```sh
project-docs scope check --task A
project-docs task transfer --task A --to reviewer --reason "세 필드 수정 후 독립 검토 요청"
```

인수 세션에서는 `project-docs task resume --task A`로 경로, 인계 사유, 변경 파일과 현재 검증 상태를 확인합니다. changedSinceTransfer가 true이면 인계 이후 변경을 먼저 검토하세요. 기존 담당자가 계속 커밋하거나 게시하면 OWNER로 중단됩니다. 검토가 끝나면 아래 절차를 이어갑니다.

## A를 먼저 게시합니다

아래 명령은 **원래 루트**에서 실행합니다. 커밋과 게시 권한은 담당자에게 확인하세요. 각 단계에서 오류가 나면 중단하고 `project-docs feedback --task A`로 근거를 확인합니다.

```sh
project-docs scope check --task A
project-docs validate --task A
project-docs impact --task A --base HEAD
project-docs task commit --task A
project-docs build --task A
project-docs verify --task A --artifact 후보ID --fresh
project-docs task finish --task A --artifact 후보ID
project-docs publish --task A --target local
project-docs check-local
```

build가 출력한 id를 후보ID에 넣습니다. finish가 READY_TO_PUBLISH를 반환해도 아직 게시 전입니다. publish는 저장한 후보와 검증 증거를 대조하고 실제 경로 검사까지 통과해야 성공합니다. 실패하면 `dist/transaction.json` 여부를 확인하고 필요하면 `project-docs recover`를 실행합니다.

## 작업 현황 읽기

```sh
project-docs dashboard
```

프로젝트 루트에서 실행하고 `review/active/index.html`을 엽니다. `build` 뒤에는 `review/index.html`의 **작업 현황**에서도 열 수 있습니다. 첫 갱신 전에는 실행 안내만 표시됩니다. 명령을 다시 실행하면 같은 폴더의 HTML과 `report.json`을 갱신합니다. 두 파일에는 요청문과 작업 경로가 있으므로 내부 검토에만 사용하세요. 정본과 게시 대상에는 포함되지 않습니다.

| 화면 상태 | 할 일 |
| --- | --- |
| 진행 중 | 작업을 펼쳐 미수정 필드와 변경 파일을 대조합니다. 커밋 후 만든 후보로 전체 검증을 통과했다면 작업을 완료합니다. |
| 충돌 | 겹친 문서 필드나 독립 기대값 파일을 확인하고 담당자끼리 적용할 변경을 정합니다. |
| 선행 대기 | 직접 선행 작업 ID를 확인하고 게시 후 통합을 준비합니다. |
| 재검증 | 기존 게시본이 바뀌었거나 통합 후보가 필요합니다. 아래의 B 작업처럼 `task prepare`로 다시 준비하세요. |
| 확인 필요 | 선행 중단이면 변경을 보존하고 선행 관계를 다시 지정해 시작합니다. 그 외에는 원본, 검증 근거, 게시 파일 또는 중단된 처리 기록을 확인합니다. |
| 게시 대기 | 검증한 후보의 필드별 전후 값과 현재 게시 기준을 대조합니다. 승인 후에만 선택한 작업을 게시하세요. |

상단 숫자는 클릭하면 검색과 담당자 선택을 초기화하고 해당 상태만 보여 줍니다. 장기 미완료는 다른 상태와 중복될 수 있습니다. 종료한 작업은 상태 목록에서 ‘종료된 작업’을 선택하세요. 작업 상세의 복사 버튼은 명령을 실행하지 않습니다. 담당자가 있는 작업은 실행 전에 `PROJECT_DOCS_ACTOR`를 확인하세요.

**게시 기록**은 게시 당시 사유와 필드 변경을, **결정 관리**는 현재 프로젝트의 결정 파일을 보여 줍니다. **검사 실패**는 루트에 남은 미해결 검사를 모읍니다. 격리 작업의 검증 상태는 각 작업 상세에서 확인하세요. **저장 공간**은 갱신 직전의 사용량과 보관 기준입니다.

화면을 새로 열어도 원본 대조는 실행되지 않습니다. `dashboard`를 다시 실행하고 새로고침하세요. ‘파일 일치’는 보관본과 게시 경로 파일을 대조한 결과입니다. 실제 게시 경로의 동작은 `project-docs check-local`로 확인하세요. 갱신 중 작업이나 게시 기준이 바뀌어 `RACE`가 발생하면 이전 화면을 현재 결과로 사용하지 말고 다시 실행하세요.

## B를 이어서 게시합니다

B도 같은 순서로 finish까지 진행합니다. 이미 A가 게시됐다면 finish가 A의 게시 커밋에 B의 필드만 반영한 별도 작업 트리에서 영향 분석·생성·전체 검증을 다시 수행합니다. B의 finish 뒤 A가 먼저 게시됐다면 RACE가 발생합니다. 이때 다음처럼 다시 준비합니다.

```sh
project-docs task status --task B
project-docs task prepare --task B
project-docs publish --task B --target local
project-docs dashboard
```

같은 필드의 기존 값이 달라진 경우 CONFLICT에서 멈춥니다. 이전 작업을 임의로 덮어쓰지 마세요. 작업 중단 후 `task resume --task B`로 확인합니다. `task cancel --task B`는 변경이 남은 폴더를 보존합니다. `task list`의 cleanup을 확인하세요.

## 게시한 작업을 master에 반영합니다

publish는 로컬 문서를 교체합니다. Git 브랜치 반영은 별도 단계입니다. B가 현재 게시된 작업이라면 다음 명령으로 반영할 커밋과 변경 경로를 확인합니다.

```sh
project-docs task sync --task B --preview
project-docs task sync --task B --apply
```

--apply는 게시 경로를 잠그고 실제 게시 파일과 화면을 다시 검사한 뒤 master가 게시 커밋의 조상일 때만 빨리 감기 방식으로 반영합니다. 이미 반영했으면 applied가 false입니다. 미커밋 편집이나 미추적 파일이 있으면 DIRTY, 이전 게시 작업이면 NOT_CURRENT, 이력이 갈라졌으면 DIVERGED로 중단합니다. 이전 작업을 되돌리거나 새 병합 커밋을 만들지 않습니다. 자동 푸시는 없습니다.

1.6.0에서 전환할 때는 기존 작업을 그 버전에서 마무리하고 [버전 갱신](operations.md)을 수행합니다. 잠금 변경을 커밋한 뒤 새 버전으로 일반 후보를 검증·게시하고 독립 작업을 시작하세요. 기존 프로젝트의 AI 지침은 자동으로 바뀌지 않습니다.

## 무엇이 남나요?

| 위치 | 내용 |
| --- | --- |
| dist/local | 실제로 게시된 문서. 후보는 dist/candidates에 별도 보관 |
| .work/tasks 및 .work/trees | 서명한 작업 상태와 진행 중 원본. 통합 검증은 .work/integration 사용 |
| history/tasks 및 history/publications | 날짜, 요청, 변경 필드, 커밋, 게시 ID, 조건별 결과와 증거 지문. 게시한 독립 작업의 깨끗한 작업 트리와 내부 상세 실행 파일은 정리 |
| history/local-latest | 최근 성공한 실제 경로 확인. 실패는 실행 ID별로 보존 |
| archive/releases 및 archive/runtimes | 재검사용 입력과 내용 지문별 공통 실행 환경 |
| decisions | Git으로 관리하는 결정 근거. decisions 명령의 날짜는 명시된 date 또는 해당 파일의 마지막 커밋 시각 |
| review/active/index.html | dashboard를 실행한 시점의 현황. 실시간 판정은 status와 check-local 사용 |

## 미완료 작업 관리

1.6.0부터 마지막 CLI 상태 갱신 후 일정 기간이 지난 작업을 조회할 수 있습니다. 편집기에서 저장한 시각은 별도입니다. dashboard의 장기 미완료 기준은 기본 14일입니다. 목록은 확인용이며 시간이 지나도 자동으로 취소하지 않습니다.

```sh
project-docs task list --idle-days 14
project-docs task status --task A
project-docs task archive --task A --reason "다음 분기에 재검토"
```

A를 실제 작업 ID로 바꿉니다. 보관 전에 편집 내용과 승인 상태를 확인하고 필요한 변경만 task commit으로 커밋하세요. 미커밋 편집이나 진행 중인 의존 작업이 있으면 보관이 거절됩니다. 보관이 끝나면 ARCHIVED로 표시되고 Git 참조와 사유가 남습니다. 이후 확인할 때는 출력된 archived.ref를 사용합니다.

```sh
git show refs/project-docs/tasks/A
```

보관은 작업을 종료합니다. 나중에 적용하려면 최신 게시 기준에서 새 작업을 시작해 변경을 검토하고 다시 검증하세요. 미완료 상태로 계속 편집하려면 보관하지 않고 task resume을 사용합니다. 기존 task cancel은 미커밋 파일을 남겨 둡니다.

## 게시 결정과 실패 기록

```sh
project-docs publish --task A --target local --reason "보관 기간 검토 결과 반영"
project-docs decisions --published
project-docs failures
project-docs resolve-failure --run 실행ID --reason "수정 후 통과한 검증 ID와 검토 근거"
```

게시 시각·커밋·변경 사유·채택된 결정 근거를 서명한 게시 요약에서 조회합니다. 독립 작업은 해당 문서와 관련된 채택 결정, 요청, 필드, 전후 값도 기록합니다. --reason을 생략하면 작업 요청 또는 커밋 제목을 사용합니다. 일반 게시는 해당 후보에 포함된 채택 결정 전체를 표시합니다. 미결정은 자동 채택하지 않습니다. 원본의 결정 상태는 기존 decisions 명령을 사용합니다.

실패는 자동 해결하지 않습니다. 원인과 후속 검증 결과를 확인한 뒤 해당 실행 ID에 해결 사유를 기록하세요. 이 명령은 검사 판정과 게시 자격을 바꾸지 않습니다. 상세 자료가 만료돼도 실패 ID·검사 오류·해결 사유는 남습니다.

## 용량과 정리

```sh
project-docs storage
project-docs history
project-docs decisions
project-docs cleanup --preview
project-docs cleanup --apply
```

docs.yaml의 선택 설정입니다. 초기화 파일이 JSON 형태라면 같은 구조의 속성으로 추가하세요.

```yaml
storage:
  cleanup: {enabled: true, after_publish: true}
  retention: {previous_releases: 1, cache_days: 7, candidate_days: 30, resolved_failure_days: 14, idle_days: 14, closed_task_days: 30}
  limits: {cache_mb: 200, warning_mb: 500, total_mb: 1024}
```

- 게시가 끝나면 기본적으로 현재판과 직전 한 판을 보호합니다. 이전판은 최소 한 개입니다. 보존 범위를 벗어난 게시의 상세 보고서, 사본, 더 이상 참조하지 않는 공통 실행 환경을 정리합니다. 서명한 게시 요약과 Git 이력은 유지합니다.
- 1.6.0에서 등록한 미게시 후보는 마지막 생성 또는 검사 후 기본 30일, 해결 처리한 실패 자료는 해결일로부터 14일이 지나면 정리 대상입니다. 최신 후보, 진행 작업, 미해결 실패, 다른 검증이 재사용한 원 증거, 변경·미등록 자료는 보호합니다. 연결된 보호 조건이 있으면 기간이 지나도 유지합니다.
- cache_mb는 캐시 포인터와 대응하는 검사 증거 파일을 합한 값입니다. total_mb는 storage에 표시되는 6개 영역의 정리 목표입니다. 단위는 MiB이며 .git은 제외합니다. 전체 목표를 초과하면 캐시와 참조 없는 성공 검사부터 정리합니다. 보호 자료를 강제로 지우지 않으므로 정리 후에도 초과할 수 있습니다. cleanup --preview에서 bytes는 예상 정리량, remainingExcess는 정리 후 예상 초과량입니다. 실제 결과는 storage로 다시 확인하세요.
- 자동 정리를 끄면 명시적인 --apply만 정리합니다. 정리 도중 중단되면 --apply로 미완료 이동부터 처리합니다. 정리 경고는 게시 성공과 별도로 확인하세요.

1.4 계열의 서명된 자료는 그대로 둡니다. `migrate --preview`로 이전 목록을 확인하고 `migrate --apply`로 등록합니다. 게시 ID와 잠금이 유지될 때 `migrate --rollback`으로 등록을 취소합니다. 이 과정은 이전 자료를 삭제하거나 변환하지 않습니다. [도구와 잠금 갱신](operations.md)은 별도로 진행합니다. 이전판에서 사용하던 미완료 작업은 해당 버전에서 마무리한 후 전환하세요.

## 종료 작업과 Git 참조 정리

1.10.0부터 프로젝트 루트에서 다음 순서로 실행합니다. 게시 후 자동 정리는 `compact`를 실행하지 않습니다. 1.10.0 이전 버전으로 돌아갈 계획이 있으면 정리를 미루세요. 이전 CLI는 요약 연결을 읽지 못합니다.

```sh
project-docs storage
project-docs compact --preview
# items와 protectedItems를 검토한 뒤 실행
project-docs compact --apply
project-docs storage
project-docs task list
project-docs decisions --published
```

- `storage`의 `git.bytes`는 .git 내부 파일 크기의 합입니다. 공간 목표와 별도로 표시합니다. `taskRefs`와 `publicationRefs`는 도구가 관리하는 Git 참조 개수입니다. 연결된 작업 트리처럼 .git이 별도 디렉터리가 아닌 곳에서는 Git 용량을 NOT_RUN으로 표시합니다.
- `storage.retention.closed_task_days`는 종료 기록 최종 갱신 후 보존 일수입니다. 기본 30일이며 0이면 바로 검토할 수 있습니다. 진행 중인 작업과 그 선행 작업, 수동 보관, 작업 트리에 변경이 남은 경우, 현재·복구용 게시, Git이 추적하는 기록은 보존합니다. 게시 이력 연결을 확인하지 못하면 게시된 작업은 정리하지 않습니다.
- `items`의 `bytes`는 .work에 중복 저장한 작업 기록에서 줄어드는 바이트 수입니다. 서명을 대조한 뒤 .work에는 작업 ID·상태·갱신일·요약 지문과 서명을 남깁니다. `history/tasks/작업ID/summary.json`은 조회와 후속 작업에 계속 필요합니다. 이 파일과 게시 결정, 실패 기록을 지우지 마세요.
- 각 항목의 `remove`에는 삭제할 참조만 나옵니다. 기록과 커밋이 일치하고 master에 포함된 작업·게시 참조만 제거합니다. `protectedItems`에는 보존 이유가 나옵니다. 같은 작업이라도 중복 기록은 정리하고 미병합 참조는 보존할 수 있습니다. Git 객체와 브랜치는 그대로 유지되므로 .git 용량이 즉시 줄어들지는 않습니다.
- 적용 시 대상을 다시 계산합니다. 중단된 게시나 일반 정리를 먼저 복구하세요. 요약 연결은 작업별로 교체하고, 참조는 master와 대상 커밋을 재확인하며 한 번에 처리합니다. `REF_CONFLICT`가 발생하면 완료된 요약 연결은 유지됩니다. 다른 Git 작업이 끝난 뒤 미리보기부터 반복하세요. 서명이나 지문이 다르면 정리를 중단하고 해당 프로젝트의 정상 백업과 대조하세요.
