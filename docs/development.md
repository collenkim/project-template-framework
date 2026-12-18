# 프레임워크 개발

프로젝트 루트에서 Node.js 24와 npm 11을 사용합니다. Git 저장소를 복제한 뒤 의존성을 설치하고 자체 검사를 실행합니다.

```sh
npm ci
npm test
npm run bundle
```

npm test는 임시 프로젝트와 README의 첫 문서 예시로 실행합니다. 형제 저장소나 실행 중인 업무 서버가 필요하지 않습니다. 배포본을 만들려면 `npm run bundle`을 실행하세요. 설치된 코드·양식·안내서를 원본과 대조하고 별도 폴더에서 오프라인 설치 검사를 실행합니다. 검사를 통과하면 `artifacts`에 `project-template-framework-버전.zip`과 `.zip.sha256`을 만들고 `artifacts/latest.json`에 묶음 폴더, ZIP 이름과 지문을 기록합니다. 같은 이름의 결과물이 있으면 새 이름을 사용합니다. 생성된 ZIP과 지문을 전달하세요. ZIP에는 `bundle/` 아래에 설치 도구, npm 패키지, 안내서와 파일별 지문만 들어갑니다.

설치 후에는 `files.json`으로 도구와 포함된 YAML 의존성을 대조합니다. 운영체제에 따라 npm이 만드는 `node_modules/.bin` 실행 래퍼는 비교에서 제외합니다. 프레임워크의 버전은 package.json과 npm-shrinkwrap.json에서 함께 관리합니다.

## 코드 위치

`test/standards.test.cjs`가 새 프로젝트 안내서의 예제를 실제 파일로 작성하고 임시 저장소의 검증과 로컬 게시까지 확인합니다. 유형이나 필수 문단을 바꾸면 schema.json, templates/default/forms.json, kit/start.md와 관련 검사를 함께 확인하세요.

| 경로 | 수정할 내용 |
| --- | --- |
| cli.cjs, src/cli | 실행 진입점, 인자·도움말, 명령 처리 |
| src/project/quality.cjs, relations.cjs | 문서별 내용 검사, 권한 상속과 문서 간 연결 |
| src/project/conditions.cjs, design.cjs, traceability.cjs | 검증 기준 지문, 조건별 설계 연결 검사, 업무별 분기와 누락 사례 집계 |
| src/harness | 작업 문맥, 허용 범위, 독립 검토, 오류 안내와 인계 |
| src/tasks/coordination.cjs, manage.cjs, store.cjs | 독립 작업 간 충돌과 선행 관계, 보호 범위, 등록·게시·종료 잠금 |
| src/project | 초기화, 잠금, 원본 등록, 참조 검사 |
| src/generation | 영향 분석, 공통 레이아웃, HTML과 후보 생성 |
| src/verification | 검사 선택, 실행과 재사용, 단언 검증 |
| src/storage/review.cjs, src/generation/review.cjs, ui/review.* | 후보와 실행 증거 대조, 검증 현황 집계와 상세 화면 |
| src/publishing | 게시 잠금, 보관, 실제 경로 재검사와 복구 |
| src/shared | 파일·Git 처리, 지문과 서명 |
| templates/default | 최초 생성에 복사할 양식, Git 제외 규칙, CI와 PR 양식 |
| ui, schema.json | 공통 화면 자산과 유형별 필수 키 |
| tools | 오프라인 묶음 생성과 설치 확인 |
| test | 저장소 단독으로 실행할 검사 |
| acceptance | 두 별도 업무 예제를 사용하는 선택 인수 시험 |

새 프로젝트는 내장 양식의 버전과 지문을 docs.lock에 고정합니다. 별도 양식을 사용하려면 package.json, forms.json, kit 폴더를 포함한 경로를 init의 --template 옵션에 지정합니다. 기존 프로젝트는 최초 양식을 다시 설치하지 않습니다. 보관본 검사 시 이전 평면 디렉터리와 현재 src 디렉터리를 모두 읽습니다.

추가 인수 시험은 [인수 환경 안내](../acceptance/README.md)에 따라 별도 예제의 master 원본을 사용합니다. 실행 시 새 사본에서 패키지와 기준선을 준비합니다. 일반 프로젝트의 설치와 검증에는 필요하지 않습니다.
