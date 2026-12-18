# project-template-framework 오프라인 시작

Node.js 24, npm 11, Git 2.39 이상이 필요합니다. Windows에서는 `Get-FileHash .\파일명.zip -Algorithm SHA256`, Linux에서는 `sha256sum -c 파일명.zip.sha256`으로 배포자가 전달한 SHA-256과 대조하세요. 파일명은 받은 ZIP 이름으로 바꿉니다. 압축을 풀고 **bundle** 폴더에서 시작합니다. 기본 양식과 YAML 의존성은 공통 패키지 안에 있습니다.

## 1. 설치 환경 확인

```sh
node verify-install.cjs
```

설치 전에 배포 파일을 `SHA256.json`과 대조하고 설치한 도구·양식·의존성을 `files.json`과 대조합니다. 별도 임시 폴더에서 5개 프로필의 양식을 확인하고 용어 예제의 생성, 검증, 현황 갱신, 로컬 게시와 재검사를 수행합니다. 출력이 PASS인지 확인합니다. 파일 지문이 다르면 기존 폴더를 보존하고 새 경로에 원본 ZIP을 다시 풀어 확인하세요.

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

위의 `glossary,policy` 또는 `integrated` 예제에서는 `src/glossary/team.yaml`에 아래 내용을 저장합니다. 다른 프로필을 선택했다면 생성된 README에서 사용할 수 있는 문서 유형을 확인하세요.

```yaml
id: TERM-TEAM
kind: glossary
title: 팀 용어
domain: 운영
owner: 운영팀
purpose: 팀에서 사용하는 담당자 용어의 뜻을 통일한다
status: approved
refs: []
terms:
  담당자: 업무를 맡아 처리하는 사람
```

`project-docs validate`에서 count가 1인지 확인합니다. `project-docs build`를 실행하고 출력된 dir 폴더 아래 site/index.html을 엽니다. `project-docs dashboard`를 실행하면 `review/index.html`에서 검증 현황을 볼 수 있습니다. Windows에서 스크립트 실행이 제한되면 `project-docs.cmd`를 사용하세요.

[작업 순서](docs/usage.md) · [원본 작성](docs/authoring.md) · [게시와 복구](docs/operations.md) · [Linux 설치](LINUX.md)

[AI 작업 지침과 승인 절차](docs/harness.md) · 새 프로젝트 생성 명령 끝에 --harness를 추가하면 공통 지침을 함께 설치합니다.

여러 작업을 병행하거나 게시 후 용량을 관리할 때는 [작업 분리와 보관](docs/parallel.md)을 참고하세요.
