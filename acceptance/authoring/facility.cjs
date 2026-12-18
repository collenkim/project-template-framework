module.exports = {
  profile: 'integrated',
  owner: '시설운영팀',
  docs: {
    Goal: {
      kind: 'requirement',
      title: '회의실 예약',
      purpose: '중복 예약과 무권한 요청을 막는다',
      sections: {
        대상: '회의실 이용자',
        범위: '같은 날짜의 분 단위 예약과 취소',
        '완료 조건':
          '권한이 있는 이용자만 빈 시간대를 예약하며 기존 예약이 끝나는 시각부터 다시 사용할 수 있다.',
      },
    },
    Policy: {
      kind: 'policy',
      title: '예약 시간 경계',
      purpose: '종료 시각을 점유 구간에서 제외한다',
      refs: ['Goal'],
      rule: { endExclusive: true },
    },
    Access: {
      kind: 'permission',
      title: '예약 권한',
      purpose: '예약자와 조회자의 동작을 구분한다',
      resources: { rooms: ['reserve', 'read'] },
      permissions: {
        book: { resource: 'rooms', action: 'reserve' },
        view: { resource: 'rooms', action: 'read' },
      },
      roles: { member: { permissions: ['book', 'view'] }, visitor: { permissions: ['view'] } },
      users: { sam: ['member'], guest: ['visitor'] },
    },
    Booking: {
      kind: 'entity',
      title: '예약 상태와 시간',
      purpose: '예약과 취소에 필요한 필드를 정한다',
      fields: {
        room: { type: 'string', required: true },
        start: { type: 'integer', required: true, minimum: 0, maximum: 1439 },
        end: { type: 'integer', required: true, minimum: 1, maximum: 1440 },
        state: { type: 'string', required: true, stored: ['reserved', 'cancelled'] },
      },
    },
    Flow: {
      kind: 'flow',
      title: '회의실 예약 처리',
      purpose: '권한과 시간 검사를 통과한 예약만 확정한다',
      refs: ['Policy', 'Access#permissions.book', 'Booking'],
      start: 'access',
      nodes: {
        access: '예약 권한 확인',
        slot: '시설과 시간 비교',
        denied: '권한 거절',
        conflict: '중복 거절',
        invalid: '잘못된 구간',
        reserved: '예약 확정',
      },
      transitions: { access: ['denied', 'slot'], slot: ['conflict', 'invalid', 'reserved'] },
    },
    Scenario: {
      kind: 'scenario',
      title: '예약 가능 시간 검증',
      purpose: '거절 사유와 확정 경계를 확인한다',
      sections: {
        업무: '회의실 예약',
        단계: '09시부터 10시까지의 예약에 새 요청을 대조한다.',
        조건: '권한 없음, 시간 중첩, 길이 0은 거절한다. 다른 방, 취소된 예약, 인접 구간은 허용한다.',
      },
    },
  },
  grants: { sam: ['book', 'view'], guest: ['view'] },
  task: 'Reserve',
  branches: {
    'access->denied': ['permission/visitor'],
    'access->slot': ['permission/member'],
    'slot->conflict': ['slot/overlap', 'slot/duplicate'],
    'slot->invalid': ['slot/empty'],
    'slot->reserved': ['slot/adjacent', 'slot/otherRoom', 'slot/cancelled'],
  },
  conditions: [
    {
      id: 'permission',
      refs: ['Access#permissions.book', 'Access#roles.member'],
      expected: { visitor: false, member: true },
    },
    {
      id: 'slot',
      trace: {
        requirement: 'Goal',
        policy: 'Policy#rule.endExclusive',
        field: 'Booking#fields.state',
      },
      refs: ['Booking#fields.room', 'Booking#fields.start.minimum', 'Booking#fields.end.maximum'],
      expected: {
        overlap: 'conflict',
        duplicate: 'conflict',
        empty: 'invalid',
        adjacent: 'reserved',
        otherRoom: 'reserved',
        cancelled: 'reserved',
      },
    },
  ],
  mutation: { field: 'endExclusive', value: false, condition: 'slot', test: 'adjacent' },
  brokenLinks: [
    [
      'Policy',
      'TRACE_REQUIREMENT',
      (d) => {
        d.refs = []
      },
    ],
    [
      'Flow',
      'TRACE_FIELD',
      (d) => {
        d.refs = d.refs.filter((id) => id !== 'Booking')
      },
    ],
  ],
}
