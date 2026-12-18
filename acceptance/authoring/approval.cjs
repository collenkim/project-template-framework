module.exports = {
  profile: 'integrated',
  owner: '문서관리팀',
  docs: {
    Goal: {
      kind: 'requirement',
      title: '문서 결재',
      purpose: '기안자와 검토자의 책임을 구분한다',
      sections: {
        대상: '기안자와 검토자',
        범위: '상신, 승인, 반려와 수정 후 재상신',
        '완료 조건':
          '자기 결재와 무권한 결재를 거절한다. 반려된 문서를 수정하면 이전 판의 처리 기록이 유지된다.',
      },
    },
    Access: {
      kind: 'permission',
      title: '결재 역할',
      purpose: '상신 및 결재 권한을 역할에 배정한다',
      resources: { documents: ['submit', 'decide'] },
      permissions: {
        submit: { resource: 'documents', action: 'submit' },
        decide: { resource: 'documents', action: 'decide' },
      },
      roles: { writer: { permissions: ['submit'] }, reviewer: { permissions: ['decide'] } },
      users: { author: ['writer', 'reviewer'], peer: ['reviewer'], guest: [] },
    },
    Policy: {
      kind: 'policy',
      title: '자기 결재 금지',
      purpose: '두 역할을 겸임해도 본인 문서는 승인할 수 없다',
      refs: ['Goal'],
      rule: { allowSelfApproval: false },
    },
    History: {
      kind: 'entity',
      title: '버전별 결재 기록',
      purpose: '상신과 처리 결과를 문서 버전별로 누적한다',
      fields: {
        revision: { type: 'integer', minimum: 1, required: true },
        actor: { type: 'string', required: true },
        event: { type: 'string', required: true, stored: ['submitted', 'rejected', 'approved'] },
      },
    },
    Flow: {
      kind: 'flow',
      title: '결재 및 재상신',
      purpose: '권한 거절과 반려를 구분하고 수정한 문서를 재상신한다',
      refs: ['Policy', 'Access', 'History'],
      start: 'submit',
      nodes: {
        submit: '상신',
        check: '검토자 및 본인 여부 확인',
        denied: '권한 거절',
        decide: '결재',
        revise: '반려 후 수정',
        done: '승인 완료',
      },
      transitions: {
        submit: ['check'],
        check: ['denied', 'decide'],
        decide: ['revise', 'done'],
        revise: ['submit'],
      },
    },
    Scenario: {
      kind: 'scenario',
      title: '권한 분리와 이력 보존',
      purpose: '역할 겸임과 수정 이력을 검증한다',
      sections: {
        업무: '문서 검토',
        단계: '상신 후 다른 검토자가 반려하고 수정본을 승인한다.',
        조건: '본인과 무권한 사용자는 결재할 수 없다. 허용된 상신과 처리만 문서 버전별로 기록한다.',
      },
    },
  },
  grants: { author: ['decide', 'submit'], peer: ['decide'], guest: [] },
  task: 'Review',
  branches: {
    'check->denied': ['access/self', 'access/guest'],
    'check->decide': ['access/peer'],
    'decide->revise': ['history/reject'],
    'decide->done': ['history/resubmit'],
  },
  conditions: [
    {
      id: 'access',
      refs: ['Access#roles.reviewer'],
      trace: { requirement: 'Goal', policy: 'Policy#rule.allowSelfApproval' },
      expected: { self: false, guest: false, peer: true },
    },
    {
      id: 'history',
      trace: { field: 'History#fields.event' },
      refs: ['History#fields.actor', 'History#fields.revision', 'Access#permissions.submit'],
      expected: {
        reject: ['1:author:submitted', '1:peer:rejected'],
        resubmit: [
          '1:author:submitted',
          '1:peer:rejected',
          '2:author:submitted',
          '2:peer:approved',
        ],
        closed: false,
      },
    },
  ],
  mutation: { field: 'allowSelfApproval', value: true, condition: 'access', test: 'self' },
  brokenLinks: [
    [
      'Policy',
      'TRACE_REQUIREMENT',
      (d) => {
        d.refs = [{ to: 'Goal', mode: 'link' }]
      },
    ],
    [
      'Flow',
      'TRACE_POLICY',
      (d) => {
        d.refs = d.refs.filter((id) => id !== 'Policy')
      },
    ],
  ],
}
