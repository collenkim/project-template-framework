# 설계 문서 프로젝트

이 폴더에서 설계 원본을 작성합니다. 명령은 docs.yaml과 같은 위치에서 실행합니다.

## 처음 문서를 만들 때

1. docs.yaml의 kinds에서 활성 유형을 확인합니다.
2. src 아래 해당 유형의 blank.form을 복사해 .json 또는 .yaml로 저장합니다. ID, 제목, 유형별 내용을 작성하고 승인된 문서만 status를 approved로 설정합니다.
3. 아래 두 명령을 실행하고 build 결과의 dir 아래 site/index.html을 엽니다.

```sh
project-docs validate
project-docs build
```

도구를 소스에서 직접 실행하면 project-docs 대신 `node ../project-template-framework/cli.cjs`를 사용합니다.

## 변경을 게시할 때

커밋을 먼저 완료합니다. 새로 build하고 출력된 id로 아래 후보ID를 바꿉니다. 각 명령이 성공하면 다음으로 진행합니다.

```sh
project-docs verify --artifact 후보ID --fresh
project-docs publish --artifact 후보ID --target local
project-docs check-local
```

게시 문서는 dist/local/index.html, 검토 자료는 review/index.html, 검사 기록은 history에 있습니다. 중단된 게시 작업은 project-docs recover로 확인합니다.

## 확장을 바꿀 때

프로젝트 전용 코드는 extensions, 독립 검사와 기대값은 tests, 보류 및 채택 근거는 decisions에 둡니다. 확장 지문은 lock --preview로 확인한 뒤 lock으로 고정합니다. 필수 사례 목록 변경에는 approve-cases --reason "승인 근거"가 필요합니다.
