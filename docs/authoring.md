# 원본 작성과 확장

## 무엇을 어디에 쓸까

`docs.yaml`의 `kinds` 배열은 사용하는 유형만 포함합니다. `init --kinds`에서 선택한 유형의 양식만 복사됩니다. 나중에 추가하려면 배열에 유형을 등록한 뒤 `src/유형/`에 원본을 작성합니다.

| 유형 | 직접 정의하는 내용 | 필수 속성 |
| --- | --- | --- |
| glossary | 용어별 의미 | terms |
| policy | 적용 대상과 판단 조건 | rule |
| entity | 저장 필드, 자료형과 필수 여부 | fields 아래 type, required |
| api-docs | 호출과 응답 계약 | operations의 각 항목에 method, path, request, responses |
| flow | 업무 단계, 분기와 종료 | nodes |
| view | 화면 구성과 사용자 동작 | layout, actions, uses 및 실제 경로 검사 |

추가 문서 키는 overview, tech, architecture, service, environment, ia, scenario, handoff입니다. 모두 sections에 문단을 작성합니다. IA는 메뉴와 진입 경로를, view는 화면 내부 동작을 다룹니다.

## 연결 예시

두 파일을 만들고 kinds에 entity와 policy를 넣습니다. 아래의 처리 시각은 entity 한 곳에서만 정의합니다.

**src/entity/task.yaml**

```yaml
id: ENT-TASK
kind: entity
title: 업무
status: approved
refs: []
fields:
  finished_at:
    type: timestamp
    required: false
```

**src/policy/archive.yaml**

```yaml
id: POL-ARCHIVE
kind: policy
title: 보관 기준
status: approved
refs:
  - to: ENT-TASK#fields.finished_at
    kind: entity
    type: timestamp
rule:
  start: finished_at
  days: 7
```

- 파일은 YAML, JSON 또는 YAML 머리말을 `---`로 감싼 Markdown으로 작성합니다. Markdown 본문은 제목·문단·굵은 글씨를 지원합니다.
- ID는 영문자로 시작하고 영숫자·밑줄·붙임표만 사용합니다. 파일을 이동해도 ID를 유지합니다. 문서 상태는 draft 또는 approved입니다. 업무 상태는 별도 속성에 씁니다.
- 참조는 문서 ID 또는 `ID#점.경로`입니다. kind와 type을 지정하면 문서 유형과 필드 자료형을 검사합니다. mode가 value이면 생성 의존성, link이면 탐색 전용입니다. required가 false이면 대상 문서 생략을 허용합니다. 순환 탐색과 Flow 내부 재시도는 가능합니다.
- 특정 항목을 필수로 지정할 때는 docs.yaml의 required에 유형별 키 배열을 둡니다. allowed에는 유형별 점 경로와 허용값 배열을 둡니다.
- decisions의 pending에는 id, related, reason을, adopted에는 승인된 문서 연결과 basis를 둡니다. 승인 문서가 미결정 결과를 필수 참조하면 게시할 수 없습니다.

## 확장 등록

프로젝트 루트에 `extensions/이름/manifest.json`과 `index.cjs`를 만들고 docs.yaml의 extensions에 `./extensions/이름`을 등록합니다. manifest에는 id, version, compatible 값 1.x, 신규 유형별 필수 키를 담은 kinds 또는 기존 유형별 추가 필수 키를 담은 schemas를 씁니다.

| index.cjs 함수 | 역할 |
| --- | --- |
| refs(문서) | 추가 참조 배열 반환 |
| validate(문서, 승인문서, ok) | 프로젝트 전용 규칙 검증 |
| outputs(문서) | 추가 출력 경로 배열 선언 |
| render(문서, 의존문서, 도구) | data, html, extra 반환 |

화면 유형은 basic, detail, list, kanban입니다. uses에는 filter, list, input, dialog 중 사용하는 구성만 등록합니다. 공통 ui 함수는 label, options, rows, dialog를 받고 행에 value, text, href를 사용합니다. 사용자 입력은 esc로 이스케이프합니다.

## 검사와 필수 조건

manifest의 checks에서 검사 ID별로 script, args, inputs, output, documents, after, parallel, environment를 정합니다. script는 tests 아래의 CommonJS 파일입니다. 승인한 화면이 있다면 실제 게시 경로를 확인할 handoff 검사도 등록합니다.

검사 함수는 site, dir, manifest, spec, args, ok, confirm, read, json, write, browser를 받습니다. 결과로 `{status: "PASS", observed: {...}}`를 반환하고 증거는 dir 아래에 씁니다. 조건 확인에는 `confirm(조건ID, 사례ID, 기대값, 실제값)`을 호출합니다. 기대값은 원본과 독립적으로 관리합니다.

docs.yaml의 tasks → steps → conditions에 id, check, refs, cases를 선언합니다. 필수 사례 확인이 빠지면 검사 함수가 성공하더라도 게시 자격이 생기지 않습니다. 등록 후에는 [잠금과 사례 승인 절차](operations.md)를 따릅니다. 확장과 검사는 신뢰한 로컬 코드만 실행하세요.

## 1.4.0 구조 검사

- rule은 비어 있지 않은 맵입니다. schema.json의 ruleFields 외에 필요한 키는 docs.yaml 또는 확장 manifest의 ruleFields에 추가합니다. 중첩 속성은 부모와 자식 경로를 함께 등록합니다. 예를 들어 `ruleFields: [window, window.offset]`입니다. 키 소유권은 검토 대상입니다.
- operations는 비어 있지 않은 operationId 맵입니다. method는 HTTP 토큰, path는 /로 시작하는 경로, request는 필드 배열 또는 객체입니다. responses는 100~599 코드별 문자열·객체·필드 배열을 사용합니다. 선택 속성 examples는 응답 코드별 예시입니다. 필드 배열에 선언된 값이 모두 있는지 확인합니다.
- entity의 stored 목록을 기준으로 creatable·readable이 부분집합인지 검사합니다. Flow에 start와 transitions를 함께 지정하면 시작점·전이·도달 가능성과 종료점을 검사합니다. 예를 들어 `start: open`, `transitions: {open: [done], done: []}`은 nodes의 open과 done을 연결합니다.
- View의 actions는 동작 ID별 맵입니다. handoff 검사의 documents에 담당 화면을 명시합니다. 각 동작을 수행할 요소에 `data-doc-action="동작ID"`를 붙입니다. 단일 동작의 기존 공통 화면은 .sample 안의 링크 또는 버튼 클릭도 인식합니다. docs.yaml의 widths마다 실제 클릭이 있어야 하고, 결과 상태는 프로젝트 검사에서 따로 단언합니다.
