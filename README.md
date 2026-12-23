# project-template-framework

Git으로 관리하는 설계 문서를 HTML로 만들고, 변경 영향을 확인한 뒤 검증한 결과를 로컬에 게시하는 도구입니다. 실행 명령은 `project-docs`입니다.

**이 저장소 하나로 시작합니다.** 빈 양식은 `templates/default/`에 있습니다. 생성한 문서 프로젝트는 독립된 Git 저장소이며, 예제 데이터는 들어가지 않습니다.

| 하고 싶은 일 | 시작할 곳 |
| --- | --- |
| 처음 내려받아 HTML 한 장 만들기 | [빠른 시작](#빠른-시작) |
| 팀별 양식, 분기 검사, 역할과 권한, 인프라 작성 예제 | [새 프로젝트에 복사되는 안내서](templates/default/kit/start.md) |
| AI와 함께 원본 수정·검토·인계 | [하네스 사용법](docs/harness.md) |
| 기존 프로젝트 편집·검증·게시 | [작업 순서와 CLI 사용법](docs/usage.md) |
| 문서 유형 선택·참조 연결·확장 등록 | [원본 작성법](docs/authoring.md) |
| 잠금 변경·오류 해결·게시 복구 | [운영 가이드](docs/operations.md) |
| Linux 설치·검증 | [Linux 가이드](tools/LINUX.md) |
| 프레임워크 개발·오프라인 배포본 만들기 | [개발 가이드](docs/development.md) |

오프라인 ZIP을 받았다면 압축을 푼 뒤 `bundle`에서 `node verify-install.cjs`를 실행하고 묶음의 README를 따르세요. 소스에서 ZIP을 만들 때는 [개발 가이드](docs/development.md)를 참고하세요.

## 공동 작성용 프로젝트 만들기

Node.js 24 이상과 의존성 설치를 마치면 다음 명령으로 시작할 수 있습니다.

```sh
node cli.cjs init ../team-docs --profile integrated
```

1.11.0부터 `basic`, `api`, `frontend`, `infrastructure`, `integrated` 중 하나를 선택할 수 있습니다. 22개 유형 중 필요한 원본만 작성합니다. 생성된 README에는 실제로 실행할 수 있는 문서·검사 예제가 있습니다. 프로필은 담당자와 목적, 필수 문단, 호출 권한과 예시, 시나리오별 검증 기준을 검사합니다. 특정 유형만 선택하는 `--kinds` 사용법은 아래에 있습니다.

검증 기준 변경에 독립 검토자 서명이 필요하면 초기화 시 [검토자 공개키를 설정하고 `--signed-cases`](docs/operations.md#검증-기준에-검토자-서명-적용하기)를 추가합니다.

1.12.0부터 조건의 [trace로 요구사항부터 화면 동작까지 연결](docs/authoring.md#조건별-설계-연결)할 수 있습니다. `project-docs validate`의 `traceability.uncovered`에서 직접 검사 근거가 없는 항목을 확인하고, 검증 후에는 `history/실행ID/report.json`의 `traceability.traces`에서 조건별 사례와 실행 증거를 확인합니다.

1.13.0부터 `project-docs dashboard` 실행 후 [검증 현황](docs/usage.md#검증-현황) 화면인 `review/index.html`을 열면 미작성·미연결·미검증·승인 대기를 담당자별로 확인할 수 있습니다. 원본 파일과 검증 사례를 보고 작업을 이어가려면 항목을 선택하세요.

1.15.0부터 [부분 생성과 검사](docs/usage.md#부분-생성과-검사)가 전체 범위로 확대되면 실행 전에 중단합니다. 기존 화면은 단일 동작에도 `data-doc-action`을 지정하세요. [화면 검증 설정](docs/authoring.md#화면-검증-설정)에서 PC 필수 폭과 가상 데이터 검사를 선택할 수 있습니다.

## 빠른 시작

### 1. 준비하기

Windows PowerShell 또는 Linux 터미널에서 Node.js 24, npm 11, Git 2.39 이상을 준비합니다. 처음 `npm ci`를 실행할 때 npm 캐시가 비어 있으면 인터넷 연결이 필요합니다. 오프라인 묶음을 받았다면 압축 안의 `README.md`부터 따라 하세요.

```sh
node --version
npm --version
git --version
```

### 2. 빈 문서 프로젝트 만들기

내려받은 **`project-template-framework` 폴더 안**에서 실행합니다. 이미 설치했다면 `npm ci`는 생략합니다.

```sh
npm ci
node cli.cjs init ../team-docs --kinds glossary,policy
cd ../team-docs
```

Windows에서 PowerShell이 npm 스크립트를 차단하면 `npm.cmd ci`를 사용하세요. 프로젝트 폴더명은 영문 소문자로 시작합니다. `team-docs`를 원하는 이름으로 바꿨다면 아래 경로에도 같은 이름을 사용하세요.

이제 두 폴더가 나란히 있습니다. 앞으로 문서를 편집할 위치는 **`team-docs/src/`**입니다.

```text
작업 공간/
├── project-template-framework/    도구와 기본 양식
└── team-docs/                     새 Git 저장소 (master)
    ├── docs.yaml                  사용할 문서 유형과 확장
    ├── docs.lock                  도구·양식·확장 버전과 지문
    ├── src/glossary/              용어 원본
    └── src/policy/                정책 원본
```

### 3. 첫 문서 작성하기

`team-docs/src/glossary/team.yaml` 파일을 만들고 아래 내용을 UTF-8로 저장합니다. `blank.form`은 다음 문서를 만들 때 참고하는 빈 양식입니다.

```yaml
id: TERM-TEAM
kind: glossary
title: 팀 용어
status: approved
refs: []
terms:
  담당자: 업무를 맡아 처리하는 사람
```

### 4. HTML 확인하기

**`team-docs` 안**에서 다음 두 명령을 실행합니다.

```sh
node ../project-template-framework/cli.cjs validate
node ../project-template-framework/cli.cjs build
```

첫 번째 명령은 `status`가 `PASS`, `count`가 `1`이면 성공입니다. 두 번째 명령은 후보 번호 `id`와 폴더 `dir`을 출력합니다.

**출력된 `dir` 아래의 `site/index.html`을 브라우저로 열고 ‘담당자’를 검색하세요.** ‘팀 용어’가 보이면 첫 문서가 완성됐습니다. 여기까지는 로컬 검토 단계입니다.

## AI와 함께 작업하기

1.4.0부터 초기화할 때 `--harness`를 추가하면 Codex와 Claude Code가 같은 작업 지침을 읽습니다. 위의 빠른 시작에서 init 명령만 다음으로 바꾸세요.

```sh
node cli.cjs init ../team-docs --kinds glossary,policy --harness
```

이미 만든 프로젝트에는 init을 다시 실행하지 마세요. 첫 문서를 커밋한 뒤 [작업 시작·검토·완료](docs/harness.md) 절차로 변경 범위와 검사 결과를 관리할 수 있습니다. CLI는 AI를 직접 호출하지 않습니다.

## 두 작업을 병행하고 게시 후 정리하기

1.14.0부터 같은 프로젝트에서 `project-docs conflicts --doc P --field rule.days`로 편집할 범위를 먼저 대조할 수 있습니다. 작업 종료까지 중복 등록을 막으려면 `task start --isolated`에 `--exclusive`를 붙입니다. [충돌 조회와 범위 보호](docs/parallel.md#충돌-조회와-범위-보호)에서 적용 범위와 인계 방법을 확인하세요.

1.5.0에서는 `task start --isolated`로 작업별 편집 폴더를 만듭니다. **반환된 path 안에서만 편집**하고 명령은 원래 프로젝트에서 실행하세요. `task list`로 미완료 작업을 찾고, `dashboard`로 현황을 저장합니다. 최종 게시는 별도 명령입니다. 게시가 성공해도 현재 브랜치와 편집 중인 파일은 그대로 유지됩니다.

게시 후 기본적으로 현재판과 직전판을 보존합니다. `project-docs storage`로 용량을, `project-docs cleanup --preview`로 정리 대상과 보호 이유를 확인합니다. [두 작업을 순서대로 게시하는 방법과 보관 기준](docs/parallel.md)을 참고하세요.

1.6.0부터 `project-docs task list --idle-days 14`로 장기 미완료 작업을, `project-docs decisions --published`로 게시 당시의 변경 사유와 채택 근거를 확인합니다. `project-docs failures`로 미해결 검사도 확인하세요. 보관 기간과 용량 목표를 초과해도 진행 중인 작업과 미해결 실패 자료는 유지됩니다.

1.7.0에서는 한 작업에 여러 문서와 필드를 묶을 수 있습니다. `--also "P#title,G#terms.확인"`으로 추가 범위를 지정하고, 작업을 넘길 때는 `task transfer`로 담당자와 사유를 기록합니다. 게시 후 `task sync --task 작업ID --preview`로 master에 반영할 파일을 확인하세요. [여러 필드 변경과 인계 예제](docs/parallel.md)를 참고하세요.

1.9.0부터 독립 작업에 검토자 서명을 요구할 수 있습니다. `task start --isolated --require-approval`로 시작한 작업은 담당자, 게시 기준, 검증한 후보와 실행 기록에 맞는 서명을 확인합니다. [게시 승인 방법](docs/harness.md#게시-전에-검토자-서명-받기)을 참고하세요.

Git 용량은 `project-docs storage`의 `git`에서 따로 확인합니다. 1.10.0부터 `project-docs compact --preview`로 종료 후 기본 30일이 지난 작업의 중복 기록과 `master`에 반영된 Git 참조를 확인합니다. [보호 범위와 적용 순서](docs/parallel.md#종료-작업과-git-참조-정리)를 확인한 뒤 필요할 때만 `--apply`를 사용하세요.

## 작업 현황과 게시본 확인

프로젝트 루트에서 `project-docs dashboard`를 실행한 뒤 **`review/active/index.html`**을 여세요. 1.8.0부터 작업·문서·담당자로 검색하고 작업을 펼쳐 변경 범위와 다음 명령을 볼 수 있습니다. 상단 메뉴에서 게시 기록, 결정, 미해결 검사와 저장 공간을 확인합니다.

화면은 명령 실행 시점의 기록입니다. 다른 작업이 먼저 게시됐다면 명령을 다시 실행하고 화면을 새로고침하세요. [상태별 대응과 재검증 절차](docs/parallel.md#작업-현황-읽기)를 참고하세요.

## 다음 작업

- [최초 커밋부터 실제 게시까지](docs/usage.md)에서 Windows 또는 Linux 명령을 선택하세요.
- [문서 유형 표](docs/authoring.md)에서 API, Flow, View 등 필요한 유형만 추가하세요.
- 기존 프로젝트는 해당 폴더에서 사용합니다. `init`은 빈 폴더를 만들 때 한 번만 실행합니다.
- 전역 설치 없이 위 예시의 경로로 계속 실행해도 됩니다. `project-docs` 명령을 설치했다면 `node ../project-template-framework/cli.cjs` 부분을 `project-docs`로 바꾸면 됩니다.

## 자주 막히는 부분

| 증상 | 먼저 확인할 내용 |
| --- | --- |
| `docs.yaml`을 찾지 못함 | 현재 폴더가 `team-docs`인지 확인합니다. |
| `count`가 0 | 파일 확장자가 `.yaml`, `.json`, `.md` 중 하나이고 상태가 `approved`인지 확인합니다. |
| `LOCK` 오류 | 설치된 버전과 `docs.lock`을 비교합니다. [버전 갱신](docs/operations.md)을 참고하세요. |
| `DIRTY` 오류 | 원본과 설정을 커밋한 다음 후보를 다시 만들고 검증합니다. |

화면 동작 검사에는 설치된 AgentBrowserRuntime이 필요합니다. 위 용어 문서 예제는 브라우저 자동화 없이 실행할 수 있습니다.
