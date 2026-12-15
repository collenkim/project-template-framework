# AI와 함께 설계 원본 수정하기

## 1. 작업 선택

하네스는 작업 시작 때 정한 원본과 실제 변경을 대조합니다. 사람이 CLI를 실행하거나 Codex와 Claude Code에 같은 명령을 요청할 수 있습니다. 모델 계정이나 네트워크 연결은 필요하지 않습니다. CLI는 모델을 호출하거나 사용자 대신 커밋하지 않습니다.

| 상황 | 방법 |
| --- | --- |
| 새 프로젝트 | `project-docs init team-docs --kinds glossary,policy --harness` |
| 기존 프로젝트 | 기존 도구의 잠금을 [갱신](operations.md)하고 문서 프로젝트에서 아래 context부터 진행 |
| AI 없이 사용 | 기존 validate, build, verify, publish 절차 사용 |

하네스 옵션은 AGENTS.md, CLAUDE.md, .harness/rules.md와 docs.yaml의 harness 설정을 추가합니다. 두 진입 파일은 같은 규칙을 참조합니다. 기존 프로젝트에서는 init을 반복하지 마세요. 필요하면 별도 빈 프로젝트에 생성해 지침 차이를 검토하고 기존 파일과 직접 병합한 뒤 docs.yaml에 `harness: true`를 추가합니다.

## 2. 첫 번째 필드 수정

여러 문서의 필드를 묶거나 담당자를 바꿀 때는 [독립 작업과 인계](parallel.md)를 참고하세요.

[원본 작성 예시](authoring.md)의 ENT-TASK와 POL-ARCHIVE를 먼저 저장하고 커밋하세요. 문서 프로젝트 루트에서 실행합니다. 첫 작업에서 검토할 대상은 POL-ARCHIVE의 rule.days 값입니다.

~~~sh
project-docs context --doc POL-ARCHIVE
project-docs task start --doc POL-ARCHIVE --field rule.days --request "보관 기간을 7일에서 14일로 변경"
~~~

context는 정본 경로와 참조·소비자, 관련 조건, 검사 및 결정 ID를 보여줍니다. start는 현재 커밋과 파일 지문, 기준선 ID를 저장합니다. 원본이 없는 작업이나 여러 문서의 구조 개편에는 일반 CLI를 사용합니다. 대상 문서와 검사 기준에 기존 변경이 있으면 먼저 작성자가 변경을 정리합니다.

**AI에 전달할 예시**

> .harness/rules.md와 task status를 읽어 주세요. 지정된 문서의 rule.days만 14로 변경하고 기존 작업은 보존하세요. scope check, validate, impact, build와 검증 결과를 보고하세요. 기대값과 검사 코드를 변경하지 마세요. 커밋과 게시는 별도 지시를 기다리세요.

편집 뒤 다음 명령을 사용합니다. 기준선ID는 start 결과의 baseline, 후보ID는 build 결과의 id로 바꿉니다.

~~~sh
project-docs scope check
project-docs validate
project-docs impact --baseline 기준선ID
project-docs build
project-docs verify --artifact 후보ID --fresh
project-docs feedback
project-docs handoff
~~~

scope는 문서를 파싱해 허용 필드 외의 값을 비교합니다. 주석·공백 변경은 Git diff로 별도 검토하세요. task 명령은 Git 작업 트리 하나당 한 번에 한 작업만 사용합니다. 진행 중에는 잠금 갱신과 게시가 차단됩니다. 자동 재시도는 수행하지 않습니다. feedback의 stop이 true이면 같은 실패의 반복을 중단합니다.

## 3. 재개와 완료

- `project-docs task status`는 현재 작업, 범위, 검사 이력, 이전 실행과 현재 입력의 일치 여부를 보여줍니다. `project-docs task resume`은 재개 전에 같은 내용을 확인합니다. STALE이면 후보부터 다시 만듭니다.
- `project-docs handoff`는 review/tasks/작업ID에 index.html과 report.json을 작성합니다. 다른 작업자가 같은 작업 트리에서 이어갈 수 있습니다. 별도 복제본에는 서명키와 실행 기록을 복사하지 말고 다시 시작합니다.
- 수정 취소 시 작성자가 시작 시점의 입력으로 복원한 뒤 `project-docs task cancel`을 실행합니다. 이 명령은 파일을 되돌리지 않습니다.
- 변경 승인 후 대상 원본만 커밋하고 새 커밋으로 build, verify --fresh를 반복합니다. `project-docs task finish --artifact 후보ID`로 완료합니다. 실제 게시는 [게시 안내](usage.md)에 따라 별도로 진행합니다.
- 보류된 정책은 결정을 기다립니다. 브라우저 사용 불가 또는 화면 관찰 누락은 NOT_RUN입니다. 업무 규칙을 추측해서 통과 처리하지 마세요.

## 4. 독립 기대값을 함께 변경하는 경우

이 절은 등록된 JSON 기대값이 있는 프로젝트에만 적용합니다. 검토자가 별도 관리하는 Ed25519 공개키의 절대 경로를 작업 시작 전 PROJECT_DOCS_REVIEW_PUBLIC_KEY에 설정합니다. 개인키는 작업자와 AI가 접근할 수 없는 곳에 둡니다.

1. task start에 `--expectation tests/expected.json`을 추가합니다. 검사 inputs에 등록된 기존 파일 한 개만 선택합니다.
2. 원본만 수정한 뒤 전체 verify --fresh를 실행합니다. 기존 기대값과 실제 판정의 불일치가 confirm 단언 실패에 기록돼야 합니다. 다른 오류나 부분 검사만으로 승인할 수 없습니다.
3. 담당자가 기대값을 별도로 수정합니다. `project-docs task review`의 JSON 출력을 UTF-8 파일로 작업 트리 밖에 저장합니다. PowerShell에서는 `project-docs.cmd task review | Set-Content -Encoding utf8 ../request.json`을 사용합니다.
4. 독립 검토자는 원본 차이와 기대값 차이, 이전 실패 보고서와 지문을 대조합니다. 승인할 때만 검토자 환경에서 `node tools/sign-review.cjs request.json reviewer.pem "변경 근거" approval.json`을 실행합니다. 배포 묶음에서는 tools/를 생략합니다.
5. 작업자는 `project-docs task authorize --approval ../approval.json`을 실행합니다. 다른 입력, 작업 또는 실패 기록의 서명은 사용할 수 없습니다. 전체 검증 후 승인된 원본과 기대값을 커밋하고 3절을 따릅니다.

## 5. 적용 경계

작업 통제는 task start로 시작한 작업에 적용됩니다. 기존 일반 프로젝트 전체에 별도 승인자를 강제하지 않습니다. 검토자의 독립성은 키 배포와 파일 권한에 의존합니다. 로컬 관리자, 도구 자체 변경, Git 관리 폴더 변경을 차단하는 보안 경계로 사용할 수 없습니다.

harness가 true이면 외부 검사 스크립트의 Node 쓰기를 해당 검사 증거 폴더로 제한하고 하위 프로세스를 허용하지 않습니다. 입력과 설치본 읽기를 허용하며 브라우저 검사에는 AgentBrowserRuntime 접근이 필요합니다. 검사 프로세스에는 지정된 실행 환경 변수만 전달합니다. 확장의 index.cjs는 주 프로세스에서 실행되고 네트워크는 OS에서 통제해야 합니다. 신뢰한 확장과 검사만 사용하며 업무 데이터와 명령 출력에 비밀을 넣지 마세요.

## 게시 전에 검토자 서명 받기

1.9.0부터 독립 작업을 만들 때 `--require-approval`을 지정할 수 있습니다. 지정한 작업은 검토자가 서명한 로컬 게시 요청이 있어야 게시됩니다. 기존 작업과 일반 게시에는 자동으로 적용되지 않습니다. 기대값 변경의 `task review`와 게시 후보의 `task publication-review`는 각각 서명을 받습니다.

**시작 전에** 검토자는 Ed25519 개인키를 별도 환경에 보관하고 PEM 공개키만 전달합니다. 작업자는 신뢰할 공개키를 확인한 후 환경 변수에 절대 경로를 지정합니다.

```powershell
$env:PROJECT_DOCS_REVIEW_PUBLIC_KEY = (Resolve-Path ../reviewer.pub).Path
$env:PROJECT_DOCS_ACTOR = 'writer'
```

```sh
export PROJECT_DOCS_REVIEW_PUBLIC_KEY="$(realpath ../reviewer.pub)"
export PROJECT_DOCS_ACTOR=writer
```

프로젝트 루트에서 작업을 시작합니다. 다음 예제는 정책 P의 rule.days가 있는 프로젝트용입니다.

```sh
project-docs task start --isolated --owner writer --require-approval --doc P --field rule.days --request "보관 기간 변경"
```

출력의 task를 아래 작업ID에 넣습니다. 지정한 경로를 편집하고 [독립 작업 절차](parallel.md)에 따라 커밋, 전체 검사, `task finish`까지 마칩니다. 관리 화면에서 게시 대기 작업을 펼치면 서명 요청 명령을 볼 수 있습니다.

```sh
project-docs task publication-review --task 작업ID > ../publication.json
```

Windows PowerShell 5.1에서는 위의 리디렉션 대신 `project-docs.cmd task publication-review --task 작업ID | Set-Content -Encoding utf8 ../publication.json`을 사용하세요.

**검토자 환경에서** 프로젝트, 작업 ID와 담당자, 필드 전후 값, 기준 게시 ID, 커밋, 후보, 검증 실행을 원본과 대조합니다. 검토자가 승인할 때만 아래 명령을 실행합니다. 오프라인 묶음에서는 `tools/`를 생략하세요. 기존 승인 파일은 덮어쓰지 않습니다.

```sh
node tools/sign-review.cjs publication.json reviewer.pem "변경 필드와 전체 검사 확인" approval.json
```

**작업자 환경에서** 받은 승인 파일을 사용합니다. 승인 사유는 게시 기록에 남습니다.

```sh
project-docs publish --task 작업ID --target local --approval ../approval.json
project-docs check-local
```

- 승인 파일이 없으면 `PUBLICATION_APPROVAL_REQUIRED`, 다른 요청의 서명이거나 사유가 바뀌면 `REVIEW_SIGNATURE`로 차단합니다.
- 다른 작업이 먼저 게시되면 `task prepare --task 작업ID`로 통합 후보를 다시 준비하세요. 인계나 재검증으로 승인 대상이 달라졌다면 최신 요청에 새 서명을 받으세요.
- 공개키는 시작할 때 고정됩니다. 프로젝트 전체에 대한 강제 접근 제어가 필요한 경우 게시 경로와 검토자 키의 OS 접근 권한을 별도로 관리하세요.
