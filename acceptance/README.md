# 로컬 인수 작업
이 경로는 도구 배포 패키지에서 제외됩니다. 로컬 검증에서만 두 예제 원본이 필요합니다. 예제 원격을 구성하지 않습니다.
- 최초 실험은 master에 30분 정책을 작성한 상태에서 node acceptance/demo.cjs 로 진행했습니다. 이 명령은 예제 저장소의 커밋과 브랜치를 생성하므로 기존 결과에 반복 실행하지 않습니다.
- 현재 작업 공간에서는 npm.cmd run test:acceptance 로 격리 사본 시험을 다시 실행합니다. 각 파일은 독립 Node 프로세스에서 실행하고 project-docs-local/v1.3.0/lab의 새 경로만 사용합니다. 사례 로그는 project-docs-local/v1.3.0/evidence에 누적됩니다.
- contracts는 문서·참조·입력 분리, operations는 증거·게시·복구, race는 선행 버전 대조, version은 별도 패키지, handoff와 supplement는 관리 화면·경계·조건 연결, isolated는 개발 경로 차단 및 단언 삭제를 확인합니다. 의도한 오류 코드가 없으면 시험에 실패합니다.
- 일반 사용자는 이 검증 환경을 설치할 필요가 없습니다. 배포본 new-project.cjs 로 프로젝트별 빈 Git 원본을 만들고 선택한 프로젝트의 검사만 실행합니다.

## 1.3.0 검증
- resilience.cjs는 독립 사본에서 PREPARED, BACKED_UP, EXPOSED, CHECKED와 상태 기록 직후를 각각 중단합니다. 서명·해시 동시 변조와 이전 성공 기록 재사용도 검사합니다. 실제 저장소의 게시 경로에서 결함을 주입하지 않습니다.
- linux.sh에는 /input/bundle과 git archive로 만든 /input/orders.tar 및 /input/observations.tar를 읽기 전용으로 제공합니다. Linux 컨테이너에서 설치된 AgentBrowserRuntime의 automation-client.cjs와 playwright-core를 읽기 전용으로 사용합니다. 실행마다 별도 브라우저 문맥을 엽니다.
- linux-recovery.sh는 외부 통신이 없는 일회용 컨테이너에서 /input/release.tar.gz만으로 새 프로젝트를 생성하고 시험용 자식 프로세스를 SIGKILL로 중단해 복구합니다. 원격 환경에 실행하지 않습니다.
- 인수 결과는 당시 실행의 기록입니다. 개별 패키지 배포본은 예제 없이 node verify-install.cjs로 독립 설치를 확인합니다.
