# 원본 작성과 확장

## 무엇을 어디에 쓸까

`init --profile`로 목적별 양식을 선택하거나 `init --kinds`로 유형을 직접 고릅니다. 나중에 추가하려면 `docs.yaml`의 `kinds`에 등록한 뒤 `src/유형/`에 원본을 작성합니다. [초기화 안내서](../templates/default/kit/start.md)의 예제는 프로필 방식입니다. 아래 연결 예시는 유형 직접 선택 방식입니다. 프로필을 쓴다면 각 문서에 domain, owner, purpose를 채웁니다.

| 유형 | 직접 정의하는 내용 | 필수 속성 |
| --- | --- | --- |
| glossary | 용어별 의미 | terms |
| policy | 적용 대상과 판단 조건 | rule |
| entity | 저장 필드, 자료형과 필수 여부 | fields 아래 type, required |
| api-docs | 호출과 응답 계약 | operations의 각 항목에 method, path, request, responses |
| flow | 업무 단계, 분기와 종료 | nodes, start, transitions |
| view | 화면 구성과 사용자 동작 | layout, actions, uses 및 실제 경로 검사 |
| permission | 리소스별 동작, 권한, 역할과 상속, 선택적인 사용자 배정 | resources, permissions, roles |
| code, error | 코드별 의미, 오류별 설명 | 각각 values, errors |
| infrastructure | 구성요소의 역할과 통신 방향 | components, connections, sections |
| overview, requirement, tech | 목표와 범위, 대상과 완료 조건, 기술 환경과 버전 | sections |
| architecture, service, environment | 구성과 연결, 서비스 책임과 데이터, 환경 변수 이름과 필수 여부 | sections |
| ia, component | 메뉴와 진입 경로, 공통 UI의 입력과 동작 및 상태 | sections |
| integration, data-policy | 연동 계약과 장애 처리, 데이터 저장·보존·보호 | sections |
| scenario, handoff | 업무·단계·조건, 결과와 인계 경로 | sections |

문단의 필수 제목은 [스키마](../schema.json)의 sections와 양식에 있습니다. 프로필에서는 해당 제목을 유지하고 문단을 추가할 수 있습니다. 인프라는 목적·범위·환경만 공통 문단으로 두고, 구성요소는 ID별 purpose를 작성합니다. 연결은 from, to, protocol과 선택 포트로 표현합니다.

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
- ID는 영문자로 시작하고 영숫자·밑줄·붙임표만 사용합니다. 파일을 이동해도 ID를 유지합니다. draft, in_review, rejected의 내용 경고는 validate의 warnings에서 확인합니다. approved만 생성하며 미완성 내용과 잘못된 연결은 차단합니다. 업무 상태는 별도 속성에 씁니다.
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

docs.yaml의 tasks → steps → conditions에 id, check, cases와 근거를 선언합니다. 근거는 refs 또는 trace에 넣고 함께 사용할 수 있습니다. 프로필의 필수 조건에는 사례별 expected와 활성 확장 검사가 필요합니다. 필수 사례 확인이 빠지면 검사 함수가 성공하더라도 게시 자격이 생기지 않습니다. 등록 후에는 [잠금과 사례 승인 절차](operations.md)를 따릅니다. 확장과 검사는 신뢰한 로컬 코드만 실행하세요.

## 조건별 설계 연결

같은 업무에 속한 두 문서가 실제로 같은 호출과 저장 필드를 사용하는지 확인하려면 해당 조건에 `trace`를 작성합니다. 다음은 문서 저장 화면에서 보관 일수를 확인하는 조건 하나입니다.

```yaml
id: display
check: preview
level: screen
trace:
  requirement: Goal
  policy: Retention#rule.days
  field: Record#fields.days
  operation: Records#operations.save
  node: SaveFlow#nodes.submit
  action: Editor#actions.save
cases: [afterSave]
expected: {afterSave: 7}
```

1. Retention의 refs에서 Goal을 원본으로 참조합니다. 탐색용 link는 제외합니다. policy를 생략하면 field 소유 문서, operation 소유 문서, 업무 흐름 중 첫 번째로 지정한 문서에서 요구사항을 찾습니다.
2. save 호출의 bindings 중 하나에 `field: Record#fields.days`를 둡니다. 계산값이면 `source: computed`와 `policy: Retention`을 지정합니다. 필드에 정책이 있으면 그 정책을 우선 확인하고, 없으면 호출의 정책을 확인합니다.
3. SaveFlow의 submit 단계와 Editor의 save 동작은 모두 `operation: Records#operations.save`를 사용합니다. 같은 권한의 다른 호출을 지정해도 실패합니다. node를 생략하면 업무 흐름 안에 해당 호출이 있는지 확인합니다.
4. preview 검사에 `handoff: true`와 `documents: [Editor]`를 지정합니다. 검사에서 실제 동작 후 표시된 값을 읽어 `confirm`에 전달합니다. 후보와 게시 경로에서 모두 실행합니다.

업무에 필요한 항목만 지정합니다. node와 action을 지정할 때는 operation이 필요합니다. 호출이 없는 흐름에서는 refs로 정책과 데이터 필드를 직접 연결할 수 있습니다. 추가 근거는 조건의 refs에 둡니다. trace의 경로도 변경 영향 및 승인 검토 대상입니다.

저장 필드와 매핑한 요청값은 자료형과 명시된 수치·길이 범위, 허용 코드 및 예시를 대조합니다. 성공 응답의 같은 이름을 가진 최상위 필드도 자료형, 조회 허용 코드와 예시를 대조합니다. 별도 변환이 있다면 해당 매핑의 conversion에 근거를 남기고 실제 변환 결과는 확장 검사로 검증합니다. 응답 내부의 다른 이름이나 중첩 구조는 별도로 검증해야 합니다.

## 소유권과 참조

| 작성 위치 | 연결 규칙 |
| --- | --- |
| entity | service에 소유 서비스 ID를 둡니다. 필드의 references는 `Item#fields.id`처럼 같은 자료형을 가리킵니다. code는 코드 문서 ID이며 stored의 값이 등록돼 있어야 합니다. |
| api-docs | provider는 서비스 ID이며 호출별 재지정이 가능합니다. 프로필에서는 공개 호출에 public을 true로 표시하고, 제한 호출은 `Access#permissions.view`처럼 permission을 연결합니다. policy는 정책 ID입니다. |
| operations의 bindings | 항목별 field에 저장 필드를 연결합니다. 요청값은 input, 생성값은 generated, 저장 기본값은 default, 정책 계산은 computed와 policy, 조회는 lookup을 사용합니다. 형 변환은 conversion에 근거를 적습니다. 소유자와 제공자가 다르면 lookup과 소유자 GET 호출을 가리키는 via가 필요합니다. |
| flow의 nodes, view의 actions | 동작에 operation을 `Records#operations.getRecord`처럼 연결하면 양쪽 permission이 일치해야 합니다. policy도 연결할 수 있습니다. |
| ia의 routes | 경로별 view에 화면 ID를 둡니다. 경로와 화면의 permission은 일치해야 합니다. |

예를 들어 `bindings: {name: {source: input, field: Item#fields.name}}`은 요청의 name을 저장 필드에 대응시킵니다. 명시한 연결을 기준으로 검사하고 변경 영향을 계산합니다. 문장 속의 암묵적인 관계는 작성자가 확인하고 구조화합니다.

서비스 간 조회는 `via`에 지정한 GET의 2xx 응답에서 같은 이름의 필드를 찾습니다. 응답 이름이 다르면 `viaField`에 적습니다. 자료형은 저장 필드와 일치해야 합니다. 응답에 필드명만 나열했다면 제공자의 bindings에 같은 저장 필드를 연결합니다. 제한된 조회는 소비 호출의 permission과 대조합니다. 별도 조회 권한을 쓰면 `viaPermission`에 등록된 권한을 명시합니다. 이 검사는 설계상의 권한 참조를 확인하며 실서비스의 권한 부여 여부는 런타임에서 확인합니다.

```yaml
bindings:
  itemName:
    source: lookup
    field: Item#fields.name
    via: CatalogApi#operations.find
    viaField: name
    viaPermission: Access#permissions.read
```

## 구조 검사

- rule은 비어 있지 않은 맵입니다. schema.json의 ruleFields 외에 필요한 키는 docs.yaml 또는 확장 manifest의 ruleFields에 추가합니다. 중첩 속성은 부모와 자식 경로를 함께 등록합니다. 예를 들어 `ruleFields: [window, window.offset]`입니다. 키 소유권은 검토 대상입니다.
- operations는 비어 있지 않은 operationId 맵입니다. method는 HTTP 토큰, path는 /로 시작하는 경로, request는 필드 배열 또는 객체입니다. responses는 100~599 코드별 문자열·객체·필드 배열을 사용합니다. 선택 속성 examples는 응답 코드별 예시입니다. 필드 배열에 선언된 값이 모두 있는지 확인합니다.
- 프로필에서는 모든 응답 코드의 examples와 입력이 있는 호출의 requestExample을 작성합니다. 경로 변수 이름은 pathParams 배열에 둡니다. 같은 제공자의 메서드와 경로가 같으면 변수 이름이 달라도 중복입니다. operationId는 프로젝트에서 고유합니다.
- 예시 검사 범위는 필드 목록, 필드별 자료형, string·boolean·number·integer·null, object의 properties와 required, array의 items, nullable, enum, 최소·최대 길이와 숫자 범위입니다. 전문 형식이나 도메인 규칙은 확장 검사로 보완합니다.
- entity의 stored 목록을 기준으로 creatable·readable이 부분집합인지 검사합니다. 흐름의 시작점에서 모든 단계에 도달할 수 있고 각 단계에서 종료점으로 갈 수 있어야 합니다. 예를 들어 `start: open`, `transitions: {open: [done], done: []}`은 nodes의 open과 done을 연결합니다.
- View의 actions는 동작 ID별 맵입니다. handoff 검사의 documents에 담당 화면을 명시합니다. 단일 동작도 해당 요소에 `data-doc-action="동작ID"`를 붙입니다. 공통 ui 함수에서는 행 링크의 `action`, 팝업의 `openAction`·`closeAction`·`confirmAction`을 지정합니다. 예를 들어 저장 확정 버튼에만 `confirmAction: 'save'`를 지정하면 돌아가기 클릭은 저장 증거에 포함되지 않습니다. docs.yaml의 widths마다 실제 클릭이 있어야 하고, 결과 상태는 프로젝트 검사에서 따로 단언합니다.

## 화면 검증 설정

프로젝트의 `docs.yaml`에 필요한 규칙을 선택해 추가합니다.

```yaml
viewContract:
  pcOnly: true
  requireTrace: true
  workspaceField: workspace_id
```

`pcOnly`는 화면 폭을 1440, 1280, 1100, 1024px로 설정합니다. 기존 `widths`를 직접 지정하면 네 폭을 모두 포함하고 추가 폭은 1024px 이상이어야 합니다. 검사에서 `manifest.config.widths`를 순회해 각 폭에서 동작을 수행합니다.

`requireTrace`를 켜면 각 동작에 대해 `level: screen`인 활성 조건의 trace에 policy, field, operation, node, action이 모두 필요합니다. 해당 저장 필드를 같은 화면의 fixtures에 포함합니다. 아래는 `Record#fields.days`를 사용하는 화면 원본의 일부입니다.

```yaml
fixtures:
  - entity: Record
    values: {days: 7, workspace_id: 10}
```

`viewContract`를 설정하면 fixtures의 저장 필드 이름, 필수 여부, JSON 자료형, 범위와 조회 가능한 값을 검사합니다. references 대상 값도 같은 화면의 가상 데이터에 있어야 합니다. `workspaceField`가 정의된 Entity의 행은 같은 공간 값을 사용합니다. 화면 계산값은 저장 필드와 분리하고 계산 근거를 정책에 연결합니다.
