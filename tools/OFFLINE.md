# project-template-framework 오프라인 시작

Node.js 24, npm 11, Git 2.39 이상이 필요합니다. 압축을 풀고 **bundle** 폴더에서 시작합니다. 기본 양식과 YAML 의존성은 공통 패키지 안에 있습니다.

## 1. 설치 환경 확인

```sh
node verify-install.cjs
```

별도 임시 Git 저장소에서 설치, 생성, 검증, 게시와 재검사를 수행합니다. 출력이 PASS인지 확인합니다.

## 2. 새 프로젝트 생성

```sh
node new-project.cjs ../team-docs glossary,policy
```

공동 작성용 양식으로 시작하려면 위 명령 대신 `node new-project.cjs ../team-docs --profile integrated`를 실행합니다. basic, api, frontend, infrastructure도 선택할 수 있습니다. 검토자 공개키를 PROJECT_DOCS_REVIEW_PUBLIC_KEY에 절대 경로로 설정하면 초기화 명령에 `--signed-cases`를 추가할 수 있습니다. 생성된 README에 작성부터 검증, 게시까지의 예제가 있습니다.

Windows PowerShell에서는 아래 명령으로 현재 터미널에서 CLI를 활성화합니다.

```powershell
$env:Path = "$PWD\.tools\node_modules\.bin;$env:Path"
cd ../team-docs
project-docs.cmd validate
```

Linux에서는 다음과 같이 실행합니다.

```bash
export PATH="$PWD/.tools/node_modules/.bin:$PATH"
cd ../team-docs
project-docs validate
```

## 3. 첫 문서와 결과 확인

src/glossary/team.yaml에 아래 내용을 저장합니다.

```yaml
id: TERM-TEAM
kind: glossary
title: 팀 용어
status: approved
refs: []
terms:
  담당자: 업무를 맡아 처리하는 사람
```

project-docs validate에서 count가 1인지 확인합니다. project-docs build를 실행하고 출력된 dir 폴더 아래 site/index.html을 엽니다.

[작업 순서](docs/usage.md) · [원본 작성](docs/authoring.md) · [게시와 복구](docs/operations.md) · [Linux 설치](LINUX.md)

[AI 작업 지침과 승인 절차](docs/harness.md) · 새 프로젝트 생성 명령 끝에 --harness를 추가하면 공통 지침을 함께 설치합니다.

여러 작업을 병행하거나 게시 후 용량을 관리할 때는 [작업 분리와 보관](docs/parallel.md)을 참고하세요.
