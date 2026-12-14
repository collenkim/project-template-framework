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

| 목적 | 확인 | 적용 | 마지막 적용 취소 |
| --- | --- | --- | --- |
| 확장 지문 | lock --preview | lock | lock --rollback |
| 필수 조건과 사례 | Git 원본 차이 검토 | approve-cases --reason "승인 근거" | approve-cases --rollback |

표의 명령 앞에 `project-docs`를 붙입니다. 일반 lock으로 필수 사례 삭제가 승인되지는 않습니다. 두 가지를 함께 바꿨다면 확장부터 고정한 뒤 사례를 승인합니다.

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
