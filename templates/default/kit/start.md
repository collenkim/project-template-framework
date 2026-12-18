# 설계 문서 프로젝트

명령은 `docs.yaml`이 있는 폴더에서 실행합니다. 소스에서 직접 실행할 때는 `project-docs`를 `node ../project-template-framework/cli.cjs`로 바꿉니다.

## 첫 문서와 공동 작성

1. `docs.yaml`의 `kinds`에서 사용할 유형을 찾습니다. `src/유형/blank.form`을 같은 폴더의 새 JSON이나 YAML 파일로 복사합니다. 양식 자체는 빌드 대상에서 빠집니다.
2. `id`, `kind`, `title`, `status`, `refs`를 작성합니다. 프로필을 선택한 프로젝트는 `domain`에 업무 영역, `owner`에 관리 팀이나 담당자, `purpose`에 이 문서로 결정할 내용을 적습니다. 한 사실은 한 곳에 정의하고 다른 문서는 `refs: [Limit#rule.days]`처럼 연결합니다.
3. `draft`에서 시작해 검토를 요청할 때 `in_review`, 반려 시 `rejected`, 합의 후 `approved`를 씁니다. 비승인 문서는 게시에서 빠집니다. 빈 문단과 미작성 표시는 초안에서 경고하고 승인본에서 차단합니다. 파싱 오류, 중복 ID, 잘못된 상태는 초안에서도 고칩니다. 상태 변경은 작성팀이 관리합니다.
4. `project-docs validate`로 파일과 필드 위치를 확인하고 `project-docs build` 결과의 `dir/site/index.html`을 엽니다. 원본만 수정합니다. 변경 전 `project-docs context --doc 문서ID`, 검토 때 `project-docs impact --base HEAD`로 소비 문서와 검사 범위를 확인합니다.

문서와 결정 ID는 프로젝트 안에서 고유해야 합니다. 단계와 조건 ID는 업무 안에서, 사례 ID는 조건 안에서 고유하게 둡니다. 영문자로 시작하고 영숫자, 밑줄, 붙임표를 사용합니다. 파일을 옮겨도 ID는 유지합니다. 업무가 겹치면 담당자별 브랜치에서 작업하고 병합 후 다시 검증합니다. 보류 항목은 `decisions`의 `pending`에 관련 문서 `related`와 사유 `reason`을 남기고, 채택한 때만 `adopted`와 근거 `basis`를 씁니다.

## 유형 선택

| 프로필 | 주로 작성할 내용 |
| --- | --- |
| basic | 개요, 용어, 요구사항, 정책, 업무 흐름, 검증 시나리오, 인계 |
| api | 서비스 책임, 데이터, 정책, 권한, API, 코드·오류, 연동, 흐름과 시나리오 |
| frontend | 메뉴와 경로, 화면, 공통 UI, 권한, API, 흐름과 시나리오 |
| infrastructure | 구조, 구성요소와 연결, 환경, 서비스, 연동, 인계 |
| integrated | 기술 환경을 포함한 전체 22종에서 필요한 문서 선택 |

프로필은 시작 양식과 승인 기준을 정합니다. 필요한 유형만 실제 문서로 만듭니다. `sections` 양식의 각 제목 아래에 검토자가 확인할 구체적인 문장을 적습니다. 미적용 항목은 사유를 설명합니다. `glossary.terms`, `code.values`, `error.errors`에는 이름별 의미를, `policy.rule`에는 판단값을, `entity.fields`에는 필드별 `type`과 `required`를 둡니다. 민감한 값과 실제 사용자 정보는 예시에 넣지 않습니다.

## 승인된 시나리오를 검증하는 예제

`basic` 또는 `integrated`로 시작한 빈 프로젝트에서 아래 경로에 파일을 만듭니다. 여기서는 보관 기한의 마지막 날과 다음 날을 각각 확인합니다.

정책에 프로젝트 고유 속성이 필요하면 먼저 이름과 의미를 검토합니다. 아래 예제의 `days`는 기본 속성이고 `includeLastDay`는 이 프로젝트에만 쓰는 속성입니다. `docs.yaml` 최상위의 `ruleFields`에 고유 속성을 등록합니다. 초기 JSON 형식을 유지한다면 `"ruleFields": ["includeLastDay"]`를 `"tasks"`와 같은 깊이에 추가합니다. 중첩 속성은 `["window", "window.offset"]`처럼 상위 키와 하위 경로를 모두 적습니다.

초안에서 경고가 없어도 승인본 검사는 별도로 실행합니다. `RESPONSIBILITY` 오류의 위치가 `문서ID.rule.속성`이면 먼저 철자와 해당 값이 정책에 속하는지 확인합니다. 실제로 필요한 속성만 등록하고 자료형과 업무 규칙은 프로젝트 검사에서 확인합니다.

**src/policy/limit.yaml**

```yaml
id: Limit
kind: policy
title: 보관 기한
domain: records
owner: operations
purpose: 열람을 허용할 마지막 경과 일수를 정한다
status: approved
refs: []
rule: {days: 3, includeLastDay: true}
```

**src/flow/access.yaml**

```yaml
id: AccessFlow
kind: flow
title: 열람 판단
domain: records
owner: operations
purpose: 기한 안팎의 처리 결과를 구분한다
status: approved
refs: [Limit]
start: check
nodes: {check: 기한 판단, allow: 열람, deny: 거절}
transitions: {check: [allow, deny]}
```

**src/scenario/access.yaml**

```yaml
id: AccessCase
kind: scenario
title: 기한 경계 확인
domain: records
owner: quality
purpose: 마지막 허용일과 첫 거절일을 검증한다
status: approved
refs: []
sections:
  업무: 보관 기록 열람
  단계: 경과 일수를 보관 기한과 비교한다
  조건: 기한 당일은 허용하고 다음 날은 거절한다
```

**docs.yaml**

기존 파일에 아래 세 항목을 병합합니다. 초기 파일이 JSON이면 같은 구조의 JSON으로 작성하거나 전체 파일을 YAML로 변환합니다. 프로젝트 이름, 프로필, 유형 목록과 기존 속성·업무·확장은 유지합니다.

```yaml
ruleFields: [includeLastDay]
extensions: [./extensions/records]
tasks:
  - id: Read
    scenario: AccessCase
    flow: AccessFlow
    branches:
      check->allow: [limit/last]
      check->deny: [limit/next]
    steps:
      - id: Decide
        conditions:
          - id: limit
            check: boundary
            level: model
            trace: {policy: Limit#rule.days}
            refs: [Limit#rule.includeLastDay]
            cases: [last, next]
            expected: {last: true, next: false}
```

**extensions/records/manifest.json**

```json
{
  "id": "records",
  "version": "1.0.0",
  "compatible": "1.x",
  "schemas": {},
  "checks": {
    "boundary": {
      "script": "tests/boundary.cjs",
      "args": [],
      "inputs": ["src/policy"],
      "output": "boundary",
      "after": ["structure"]
    }
  }
}
```

**extensions/records/index.cjs**

```js
module.exports = {}
```

**tests/boundary.cjs**

```js
module.exports = ({ manifest, confirm }) => {
  const rule = manifest.docs.Limit.rule
  if (typeof rule.includeLastDay !== 'boolean') throw Error('includeLastDay에 참 또는 거짓을 지정하세요.')
  const allows = days => days < rule.days || (days === rule.days && rule.includeLastDay)
  confirm('Read/Decide/limit', 'last', true, allows(3))
  confirm('Read/Decide/limit', 'next', false, allows(4))
  return { status: 'PASS', observed: { last: allows(3), next: allows(4) } }
}
```

각 분기점에서 나가는 경로를 `출발->도착`으로 기록하고 `조건/사례`를 연결합니다. 같은 분기점의 다른 경로에는 서로 다른 사례가 필요합니다. `confirm`은 업무/단계/조건, 사례, 독립적으로 정한 기대값, 실제 관찰값을 받습니다. 경로가 실제로 실행됐는지는 검토자가 검사 코드와 증거를 함께 확인합니다.

### 문서 사이의 연결을 검사할 때

조건의 `trace`에는 함께 확인해야 하는 항목을 적습니다. 위의 예제에서 `AccessFlow`는 `refs: [Limit]`으로 정책 원본을 사용합니다. 이 연결을 지우면 `TRACE_POLICY` 오류가 발생합니다. 추가 근거는 조건의 `refs`에 적고, 이미 `trace`에 넣은 경로는 반복할 필요가 없습니다.

| trace 항목 | 연결 예시 | 확인하는 내용 |
| --- | --- | --- |
| requirement | Goal | 정책이 요구사항을 원본으로 참조하는지 확인합니다. 정책이 없으면 데이터, API, 흐름 순으로 처음 지정한 문서의 refs에서 찾습니다. |
| policy | Rule#rule.days | 호출이나 연결한 저장 필드의 정책을 확인합니다. 호출이 없으면 업무 흐름에서 확인합니다. |
| field | Record#fields.days | 해당 호출의 bindings에 있는 저장 필드와 대조합니다. 호출이 없으면 흐름의 refs에서 확인합니다. |
| operation | Records#operations.save | 업무 흐름의 단계가 이 호출을 사용하는지 확인합니다. |
| node | SaveFlow#nodes.submit | operation을 호출하는 단계를 지정합니다. |
| action | Edit#actions.save | 화면 동작이 같은 operation을 사용하는지 확인합니다. |

이 표는 연결할 때 사용하는 경로 예시입니다. 실제 업무에 필요한 항목만 선택합니다. 탐색 전용 `mode: link`는 원본 연결에 포함되지 않습니다. 프로필에서 `screen` 수준으로 검사하려면 해당 화면을 근거에 넣고 담당 검사에 `handoff: true`와 `documents` 화면 목록을 등록합니다.

`validate`와 검증 보고서의 `traceability.targets`에서 각 항목을 담당하는 조건을 찾습니다. 직접 근거가 빠졌으면 `uncovered`, 해당 조건의 검사와 실행 상태는 `traces`에서 확인합니다. 문서 전체를 참조해도 개별 필드나 호출을 모두 검증한 것으로 집계하지 않습니다. 연결이나 검증 범위를 변경한 뒤에는 승인 미리보기를 다시 검토합니다.

`level`은 document, contract(기본), model, screen, integration 중 검사가 입증하는 범위를 고릅니다. 이 예제는 정책 모델을 계산합니다. 화면 실행이나 외부 연동까지 검증했다는 의미는 없습니다. 제외할 때는 `applicability: excluded`와 `exclusionReason`을 작성하고 근거와 사례를 유지합니다. 제외 조건에는 단언을 실행하지 않습니다.

## 검토와 게시

확장과 검사 파일은 신뢰할 수 있는 코드인지 먼저 확인합니다. 확장을 추가하거나 수정한 경우에만 첫 두 명령을 사용합니다. 위 예제를 처음 등록할 때 다음 순서로 진행합니다.

```sh
project-docs lock --preview
project-docs lock
project-docs approve-cases --preview
```

미리보기에서 업무, 근거, 분기, 검사 지문과 기대값을 검토합니다. 사유 방식이면 `project-docs approve-cases --reason "기한 경계 두 사례 검토"`를 실행합니다. `--signed-cases`로 초기화했다면 미리보기 JSON을 검토자에게 전달하고 돌려받은 서명으로 `project-docs approve-cases --approval 승인.json`을 실행합니다. 검토자는 별도 환경에서 `node sign-review.cjs 요청.json 개인키.pem "검토 사유" 승인.json`을 사용합니다. 개인키는 프로젝트 밖에 보관합니다.

`project-docs validate`에서 `traceability`의 연결, 검증 공백, 경고를 확인합니다. `DEFINED`는 검사 등록, `UNLINKED`는 미연결입니다. 확인 후 팀 절차에 따라 원본과 잠금을 커밋합니다. 새로 빌드하여 출력된 `id`로 아래 후보ID를 바꿉니다. 각 명령이 성공하면 다음으로 진행합니다.

```sh
project-docs build
project-docs verify --artifact 후보ID --fresh
project-docs publish --artifact 후보ID --target local
project-docs check-local
```

`project-docs dashboard`를 실행하고 `review/index.html`을 엽니다. 미작성·미연결·미검증·승인 대기 중 하나를 선택하고 담당자나 필드명으로 좁힙니다. 목록을 누르면 원본 경로, 연결 근거, 사례별 기대값과 관찰값을 볼 수 있습니다. 원본이나 작업 상태를 바꿨다면 같은 명령을 실행하고 새로고침합니다.

`history/실행ID/report.json`에서 세부 실행 기록을 확인합니다. `NOT_RUN`은 미실행, `NOT_APPLICABLE`은 승인된 제외입니다. 부분 검증은 게시할 수 없습니다. 게시 결과는 `dist/local/index.html`에서 확인합니다. 중단된 게시는 `project-docs recover`로 점검합니다.

## 역할 기반 권한과 API

`api` 또는 `integrated`에서 아래 두 문서를 함께 사용할 수 있습니다. 권한은 리소스와 동작의 조합입니다. 역할에는 권한과 선택적인 상위 역할을 등록합니다. 사용자는 여러 역할을 가질 수 있으며 역할이 없으면 부여되는 권한도 없습니다. 사용자 배정은 생략할 수 있습니다.

**src/permission/access.yaml**

```yaml
id: Access
kind: permission
title: 기록 열람 권한
domain: records
owner: operations
purpose: 역할별 허용 동작을 정한다
status: approved
refs: []
resources: {records: [read, write]}
permissions:
  view: {resource: records, action: read}
  edit: {resource: records, action: write}
roles:
  reader: {permissions: [view]}
  editor: {permissions: [edit], inherits: [reader]}
users: {sample: [editor], guest: []}
```

**src/api-docs/records.yaml**

```yaml
id: Records
kind: api-docs
title: 기록 한 건 조회
domain: records
owner: api
purpose: 조회 권한과 응답 자료형을 명시한다
status: approved
refs: []
operations:
  getRecord:
    method: GET
    path: /records/{id}
    pathParams: [id]
    permission: Access#permissions.view
    request: {}
    responses:
      "200": {name: string}
      "404": {message: string}
    examples:
      "200": {name: sample}
      "404": {message: 기록 없음}
```

공개 호출만 `public: true`로 표시합니다. 입력이 있으면 `requestExample`을 추가합니다. 흐름 단계나 화면 동작에 `operation: Records#operations.getRecord`를 지정하면 권한도 같은 값으로 연결합니다. 게시한 권한 문서의 `generated.grants`에서 상속 결과를 확인합니다. 실제 서비스의 접근 제어는 별도 실행 검사에서 확인합니다.

저장 데이터가 있다면 `entity`의 `service`와 API의 `provider`에 서비스 문서 ID를 적습니다. 저장 필드는 `fields: {name: {type: string, required: true}}`처럼 정의합니다. 호출의 `bindings`에서 요청으로 받는 값은 `source: input`, 계산하는 값은 `source: computed`와 근거 `policy`를 사용합니다. 각각 `field: Record#fields.name`처럼 실제 저장 필드를 연결합니다. 서버가 계산하는 값은 요청 예시에서 제외합니다.

## 인프라

`infrastructure` 또는 `integrated`에서 구성요소와 역할을 적습니다. 단일 구성이면 `connections: []`를 사용합니다. 연결이 있으면 양 끝과 통신 방식을 쓰고, 포트를 명시할 때만 1부터 65535까지의 정수를 사용합니다.

**src/infrastructure/system.yaml**

```yaml
id: System
kind: infrastructure
title: 문서 열람 환경
domain: operations
owner: infrastructure
purpose: 열람에 필요한 구성과 연결 범위를 명시한다
status: approved
refs: []
sections:
  목적: 승인 문서 열람
  범위: 열람 요청부터 원본 조회까지
  환경: 시험
components:
  viewer: {purpose: 요청 처리}
  store: {purpose: 문서 보관}
connections:
  - {from: viewer, to: store, protocol: HTTPS, port: 443}
```

프로젝트에 필요한 경우에만 네트워크 경계, 저장소, 접근 정책, 배포와 복구, 관측 방법을 문단으로 더합니다. 환경 변수는 이름과 필수 여부만 적습니다.
