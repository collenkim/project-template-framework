module.exports = {
  profile: 'api',
  owner: '재고관리팀',
  docs: {
    Service: {
      kind: 'service',
      title: '재고 서비스',
      purpose: '재고 변경 책임을 한 서비스에 둔다',
      sections: {
        책임: '출고 요청의 수량을 검사하고 성공한 요청만 반영한다.',
        '소유 데이터': '품목별 잔량과 처리한 요청 ID',
      },
    },
    Policy: {
      kind: 'policy',
      title: '출고 후 최소 재고',
      purpose: '출고가 끝난 후의 잔량 하한을 정한다',
      rule: { minimumStock: 0 },
    },
    Access: {
      kind: 'permission',
      title: '출고 권한',
      purpose: '담당자만 출고를 요청할 수 있다',
      resources: { stock: ['ship'] },
      permissions: { ship: { resource: 'stock', action: 'ship' } },
      roles: { operator: { permissions: ['ship'] } },
      users: { sam: ['operator'] },
    },
    Stock: {
      kind: 'entity',
      title: '품목별 잔량',
      purpose: '품목과 출고 후 수량을 기록한다',
      service: 'Service',
      fields: {
        sku: { type: 'string', required: true },
        balance: { type: 'integer', required: true, minimum: 0 },
      },
    },
    Api: {
      kind: 'api-docs',
      title: '출고 요청',
      purpose: '요청 ID와 출고 수량을 받아 처리 결과를 반환한다',
      provider: 'Service',
      operations: {
        ship: {
          method: 'POST',
          path: '/stock/{sku}/shipments',
          pathParams: ['sku'],
          permission: 'Access#permissions.ship',
          policy: 'Policy',
          request: { requestId: 'string', quantity: { type: 'integer', minimum: 1 } },
          requestExample: { requestId: 'out-1', quantity: 3 },
          bindings: {
            balance: {
              field: 'Stock#fields.balance',
              type: 'integer',
              source: 'computed',
              policy: 'Policy',
            },
          },
          responses: {
            200: { balance: 'integer' },
            400: { error: 'string' },
            409: { error: 'string' },
          },
          examples: {
            200: { balance: 2 },
            400: { error: 'INVALID_QUANTITY' },
            409: { error: 'INSUFFICIENT' },
          },
        },
      },
    },
    Flow: {
      kind: 'flow',
      title: '출고 판정',
      purpose: '잘못된 수량을 거절하고 동일한 요청은 한 번만 처리한다',
      start: 'receive',
      nodes: {
        receive: { operation: 'Api#operations.ship', permission: 'Access#permissions.ship' },
        invalid: '수량 오류',
        duplicate: '이전 결과 반환',
        check: '차감 후 잔량 확인',
        short: '재고 부족',
        done: '차감 완료',
      },
      transitions: { receive: ['invalid', 'duplicate', 'check'], check: ['short', 'done'] },
    },
    Scenario: {
      kind: 'scenario',
      title: '출고 수량과 재처리',
      purpose: '요청 전후의 잔량과 응답을 비교한다',
      sections: {
        업무: '단일 품목 출고',
        단계: '초기 수량 5에서 요청을 처리하고 같은 요청을 재전송한다.',
        조건: '수량은 양의 정수이며 전량 출고는 허용한다. 부족하거나 잘못된 요청은 잔량을 바꾸지 않는다.',
      },
    },
  },
  grants: { sam: ['ship'] },
  task: 'Ship',
  branches: {
    'receive->invalid': ['result/zero', 'result/fraction'],
    'receive->duplicate': ['result/retry'],
    'receive->check': ['result/normal'],
    'check->short': ['result/short'],
    'check->done': ['result/all', 'result/normal'],
  },
  conditions: [
    {
      id: 'contract',
      level: 'contract',
      refs: ['Stock#fields.sku'],
      trace: { operation: 'Api#operations.ship', node: 'Flow#nodes.receive' },
      expected: {
        route: 'POST /stock/{sku}/shipments',
        codes: ['200', '400', '409'],
        quantity: 'integer',
        sku: ['string', true, true],
        example: 2,
      },
    },
    {
      id: 'result',
      trace: {
        policy: 'Policy#rule.minimumStock',
        field: 'Stock#fields.balance',
        operation: 'Api#operations.ship',
        node: 'Flow#nodes.receive',
      },
      refs: ['Api#operations.ship.requestExample'],
      expected: {
        normal: [200, 2],
        retry: [200, 2],
        all: [200, 0],
        short: [409, 5],
        zero: [400, 5],
        fraction: [400, 5],
      },
    },
  ],
  mutation: { field: 'minimumStock', value: 1, condition: 'result', test: 'all' },
  brokenLinks: [
    [
      'Api',
      'TRACE_FIELD',
      (d) => {
        delete d.operations.ship.bindings
      },
    ],
    [
      'Flow',
      'TRACE_NODE',
      (d) => {
        d.nodes.receive = '수동 처리'
      },
    ],
    [
      'Api',
      'BINDING_TYPE',
      (d) => {
        d.operations.ship.responses[200].balance = 'string'
        d.operations.ship.examples[200].balance = '2'
      },
    ],
  ],
}

// 브라우저를 사용할 때만 같은 출고 계약에 요구사항과 예시 화면을 연결한다.
module.exports.includeScreen = function () {
  this.profile = 'integrated'
  this.docs.Goal = {
    kind: 'requirement',
    title: '출고 결과 확인',
    purpose: '처리 후 남은 수량을 즉시 확인한다',
    sections: {
      대상: '출고 담당자',
      범위: '단일 품목 출고',
      '완료 조건': '출고 동작을 실행하면 응답의 잔량이 표시된다.',
    },
  }
  this.docs.Policy.refs = ['Goal']
  this.docs.Shipment = {
    kind: 'view',
    title: '출고 결과 예시',
    purpose: '출고 후 잔량의 표시 방식을 확인한다',
    layout: 'detail',
    uses: [],
    actions: { ship: { operation: 'Api#operations.ship', permission: 'Access#permissions.ship' } },
  }
  this.conditions.push({
    id: 'display',
    level: 'screen',
    check: 'display',
    trace: {
      requirement: 'Goal',
      policy: 'Policy#rule.minimumStock',
      field: 'Stock#fields.balance',
      operation: 'Api#operations.ship',
      node: 'Flow#nodes.receive',
      action: 'Shipment#actions.ship',
    },
    expected: { ship: ['3개 출고 예시', false, '잔량 2개'] },
  })
  this.branches['check->done'].push('display/ship')
  this.brokenLinks.push([
    'Shipment',
    'TRACE_ACTION',
    (d) => {
      delete d.actions.ship.operation
    },
  ])
}
