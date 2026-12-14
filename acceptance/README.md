# 로컬 인수 작업
이 경로는 도구 배포 패키지에서 제외됩니다. 로컬 검증에서만 두 예제 원본이 필요합니다. 예제 원격을 구성하지 않습니다.
- 최초 실험은 master에 30분 정책을 작성한 상태에서 node acceptance/demo.cjs 로 진행했습니다. 이 명령은 예제 저장소의 커밋과 브랜치를 생성하므로 기존 결과에 반복 실행하지 않습니다.
- 현재 작업 공간에서는 npm.cmd test 로 격리 사본 시험을 다시 실행합니다. 각 파일은 독립 Node 프로세스에서 실행하고 project-docs-local/lab의 새 경로만 사용합니다. 사례 로그는 project-docs-local/evidence에 누적됩니다.
- contracts는 문서·참조·입력 분리, operations는 증거·게시·복구, race는 선행 버전 대조, version은 별도 패키지, handoff와 supplement는 관리 화면·경계·조건 연결, isolated는 개발 경로 차단 및 단언 삭제를 확인합니다. 의도한 오류 코드가 없으면 시험에 실패합니다.
- 일반 사용자는 이 검증 환경을 설치할 필요가 없습니다. 배포본 new-project.cjs 로 프로젝트별 빈 Git 원본을 만들고 선택한 프로젝트의 검사만 실행합니다.
