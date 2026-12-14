# 문서 작업 순서

모든 명령은 **docs.yaml이 있는 문서 프로젝트 루트**에서 실행합니다. 이 가이드는 도구를 내려받아 나란히 놓은 폴더에서 시작합니다. 설치된 CLI를 사용한다면 PowerShell의 `node $cli` 또는 Bash의 `node "$cli"`를 `project-docs`로 바꾸세요.

| 단계 | 명령 | 확인할 결과 |
| --- | --- | --- |
| 편집 전 상태 저장 | `baseline` | 기준선 ID |
| 영향 비교 | `impact` | `review/impact/index.html` |
| 원본 확인 | `validate` | 승인 문서 수와 검사 목록 |
| 검토본 생성 | `build` | `dist/candidates/후보ID/site/index.html` |
| 후보 검증 | `verify` | `history/실행ID/report.json`과 `index.html` |
| 최신 상태 확인 | `status` | 현재 입력과 검증 기록의 일치 여부 |
| 로컬 게시 | `publish` | `dist/local/index.html` |
| 게시 후 확인 | `check-local` | 실제 경로 재검사 결과와 게시 번호 |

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

## 저장할 파일

원본, 설정, 잠금, 결정 근거, 검사 코드와 기대값을 Git에서 관리합니다. 생성물과 검토·실행·보관 기록은 각각 `dist/`, `review/`, `history/`, `archive/` 아래에 있고 기본적으로 Git에서 제외됩니다. 보관본은 복구에 쓰이므로 게시 중인 프로젝트에서 임의로 삭제하지 마세요.
