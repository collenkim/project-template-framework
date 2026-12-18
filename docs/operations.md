# 운영과 문제 해결

## 무엇을 확인할지 선택하기

| 질문 | 명령 |
| --- | --- |
| 지금 원본이 유효한가? | `project-docs validate` |
| 검증할 때와 지금의 원본이 같은가? | `project-docs status --artifact 후보ID` |
| 실제 게시 파일과 동작이 정상인가? | `project-docs check-local` |
| 중단된 게시 처리가 남았는가? | `project-docs recover` |

## 도구 버전 갱신

1. 이전 도구를 보관하고 새 버전을 별도 경로에 설치합니다. 기존 프로젝트에서 새 CLI로 `project-docs upgrade`를 실행해 docs.lock의 before와 after를 확인합니다. 여기서 중단하면 파일을 변경하지 않습니다.
2. 적용하려면 `project-docs upgrade --apply`를 실행합니다. 충돌이 있다면 먼저 해당 파일의 변경을 정리합니다. 기존 원본과 초기화 양식은 덮어쓰지 않습니다.
3. validate와 build를 확인한 뒤 잠금 변경을 커밋합니다. 커밋한 상태에서 후보를 다시 생성·검증합니다.
4. 취소할 때는 `project-docs upgrade --rollback`을 실행하고 이전 도구로 돌아가 validate와 build를 실행합니다. 이력은 archive/locks에 있습니다.

1.2.0에서 서명한 게시본은 이전 폴더 구조에서도 재검사할 수 있습니다. 서명이 없는 더 오래된 게시본을 가져오려면 원본을 바꾸기 전에 `project-docs adopt-local --tool 이전설치/node_modules/project-template-framework`를 실행합니다. 이전 도구의 검증을 통과해야 합니다.

## 확장과 조건 변경

도구 1.13.0, 스키마 1.2.0, 기본 양식 1.6.0을 기준으로 합니다. 구형 사례 잠금은 기존 업무·단계·조건·사례가 일치하고 docs.yaml, extensions, tests가 커밋된 상태에서 upgrade로 이전합니다. 변환된 근거와 검사 지문은 적용 전에 검토합니다. 구형 1.0~1.4 양식에서 프로필 없이 작성한 흐름에 시작과 전이가 모두 없으면 경고합니다. 새 양식과 프로필에서는 두 항목이 필수입니다. 프로필을 선택한 프로젝트는 잠금과 같은 프로필을 유지해야 합니다.

| 목적 | 확인 | 적용 | 마지막 적용 취소 |
| --- | --- | --- | --- |
| 확장 지문 | lock --preview | lock | lock --rollback |
| 조건과 사례 | approve-cases --preview | approve-cases --reason "승인 근거" 또는 --approval 승인.json | approve-cases --rollback |

표의 명령 앞에 `project-docs`를 붙입니다. 일반 lock으로 필수 사례 삭제가 승인되지는 않습니다. 두 가지를 함께 바꿨다면 확장부터 고정한 뒤 사례를 승인합니다.

승인 대상은 업무·단계·조건·사례, 근거 경로, 시나리오와 흐름 ID, 분기 매핑, 검증 수준, 기대값, 적용 여부와 제외 사유, 담당 검사 명세와 진입 파일의 지문입니다. 참조 문서의 내용이나 별도 입력 파일은 후보 지문에 포함되므로 변경 후 새로 검증합니다. 잠금 취소는 가장 최근에 적용한 명령부터 진행하며 원본 파일은 따로 복원합니다.

## 검증 기준에 검토자 서명 적용하기

1. 검토자가 관리하는 Ed25519 공개키 PEM 파일의 절대 경로를 `PROJECT_DOCS_REVIEW_PUBLIC_KEY`에 설정합니다. `project-docs init ../team-docs --profile integrated --signed-cases`로 공개키를 잠금에 기록합니다. 개인키는 검토자만 접근하는 별도 경로에 둡니다. Git에서 잠금과 승인 정책 변경을 보호합니다.
2. 변경자가 `project-docs approve-cases --preview`의 JSON 출력을 UTF-8 요청 파일로 저장합니다. 검토자는 Git 차이, 이전 잠금, 프로젝트, 근거·예외와 기대값, 실제 검사 코드가 요청과 일치하는지 확인합니다.
3. 검토자는 별도 환경에서 `node tools/sign-review.cjs 요청.json 개인키.pem "검토 근거" 승인.json`을 실행합니다. 오프라인 배포본은 루트의 sign-review.cjs를 사용합니다.
4. 변경자가 `project-docs approve-cases --approval 승인.json`을 실행한 뒤 validate, build와 검증을 진행합니다. 기준을 다시 바꾸면 새 서명이 필요합니다. 서명을 선택하지 않은 프로젝트의 사유 기록은 검토자 신원을 인증하지 않습니다. 작업별 게시 승인 절차는 [별도 안내](harness.md#게시-전에-검토자-서명-받기)를 따릅니다.

## 검증 공백과 근거 확인

| 확인 대상 | 의미와 조치 |
| --- | --- |
| traceability.targets | 요구사항, 정책의 최상위 속성, 저장 필드, API 호출, 화면 동작별로 직접 참조한 업무/단계/조건을 표시합니다. |
| traceability.uncovered | 직접 참조한 조건이 없는 항목입니다. 필요한 조건에 해당 경로를 추가하거나 범위 제외의 근거를 남깁니다. 목록 자체는 게시 차단 조건이 아닙니다. |
| traceability.traces | 조건별 설계 경로, 검사, 수준, 사례, 상태와 증거를 확인합니다. 제외도 경로를 유지하므로 실행 여부는 status로 구분합니다. |
| UNLINKED_REQUIREMENT | 프로필에 업무가 있을 때 승인된 요구사항이 업무에서 완전히 분리되면 생성이 차단됩니다. |
| REQUIREMENT_UNTESTED | 요구사항을 직접 참조하는 조건이 없습니다. 간접 연결만 있거나 아직 업무를 작성하지 않은 경우의 경고입니다. |
| TRACE_ 계열, CONDITION_CHECK | 오류 위치에서 흐름·필드·호출·화면 연결을 대조하고 검사 등록과 담당 화면을 확인합니다. |
| BINDING_ 계열 | 저장 필드의 자료형, 범위, 생성·조회 허용값과 요청·응답 예시를 확인합니다. |

1.11.0의 기존 refs를 유지할 수 있습니다. 새로 trace를 지정하거나 변경할 때는 같은 문서 ID를 사용해도 검증 기준을 다시 승인합니다.

`validate`의 traceability.documents는 조건·시나리오·흐름에 직접 연결된 문서를 DIRECT, 그 문서가 값으로 참조하는 문서를 SHARED, 나머지를 UNLINKED로 표시합니다. 전체 문서 중 업무 사례에 연결할 범위는 팀에서 결정합니다. 검증 전 DEFINED는 등록된 조건입니다. 검증 후 history의 report.json에서 tasks의 분기별 사례, byLevel의 수준별 집계, gaps의 누락, conditions의 기대값·관찰값과 실행 위치를 대조합니다. provenance에는 원본·도구·승인 지문, 부분 또는 전체 범위와 실행·재사용 목록이 있습니다. 제외는 NOT_APPLICABLE로 구분합니다.

## 게시 실패와 복구

게시 직전과 교체 전후에 이전 게시 번호를 대조합니다. 교체 직후 실제 경로의 파일·링크·화면을 다시 검사합니다. 이때 실패하면 직전 경로를 복구합니다. 최초 게시라면 실패한 후보의 노출을 해제합니다.

프로세스가 강제 종료됐다면 먼저 `project-docs recover`를 실행합니다. 상태 기록 전에는 이전 게시본을 복구하고 기록을 마친 게시본은 다시 확인합니다. 이후 `project-docs check-local`로 실제 경로를 확인합니다. 최초 게시가 중단됐다면 공개 경로가 없을 수 있습니다. 저널과 archive/releases를 수동 삭제하지 마세요.

보관본에는 CLI, YAML 라이브러리, 프로젝트 입력, 검사 코드와 기대값이 들어갑니다. Node와 AgentBrowserRuntime은 현재 장비의 설치본을 사용합니다. 기본 서명 키와 최신 검증 기록은 Git 관리 경로의 project-docs에 둡니다. 키와 증거 모두에 쓰기 권한이 있는 사용자는 이 신뢰 경계 안에 있습니다. 별도 승인 환경이라면 PROJECT_DOCS_SIGNING_KEY와 PROJECT_DOCS_PUBLIC_KEY에 관리하는 Ed25519 PEM 파일의 절대 경로를 설정합니다. 개인키를 Git에 커밋하지 마세요.

## 오류별 조치

| 코드 | 확인할 내용 |
| --- | --- |
| EXISTS | 새 빈 폴더를 지정합니다. 기존 프로젝트에서는 init을 생략합니다. |
| REF, FIELD, TYPE | 참조 ID, 필드 경로, 자료형을 원본에서 확인합니다. |
| LOCK, CASE_APPROVAL | 도구 버전·확장 지문·필수 사례 중 무엇이 변경됐는지 확인한 뒤 위 절차로 처리합니다. |
| DIRTY, STALE | 작업 내용을 검토·커밋한 후 새 후보를 만들어 검증합니다. |
| UNVERIFIED, REPORT, EVIDENCE | 해당 후보의 전체 검증 기록을 확인하고 원인을 해결한 후 verify --fresh를 실행합니다. |
| BUSY, RACE | 다른 게시가 끝난 뒤 check-local로 현재 게시 번호를 다시 확인합니다. |
| RECOVERY_REQUIRED | recover를 먼저 실행합니다. |
| BROWSER_UNAVAILABLE | 설치된 AgentBrowserRuntime의 준비 상태를 확인합니다. 해당 검사는 NOT_RUN입니다. |
| SIGNATURE, REPLAY, SNAPSHOT_HASH | 서명 키·증거·보관본 출처를 먼저 확인합니다. 손상된 결과를 승인하지 않습니다. |
