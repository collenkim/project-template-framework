const { parseArgs } = require('node:util')
const { ok } = require('../shared/base.cjs')
const definitions = {
  capabilities: '',
  init: 'kinds template harness profile signed-cases',
  validate: '',
  build: 'affected from',
  baseline: '',
  impact: 'base baseline',
  verify: 'artifact fresh scenario affected base baseline preview allow-full',
  preview: 'artifact',
  status: 'artifact trace',
  consume: 'artifact consumer doc field',
  consumers: 'consumer doc field artifact',
  publish: 'artifact target expected-publication reason approval',
  'check-local': '',
  recover: '',
  lock: 'preview rollback',
  'approve-cases': 'reason rollback preview approval',
  upgrade: 'apply rollback',
  'adopt-local': 'tool',
  context: 'doc',
  task: 'doc field request artifact approval expectation require-approval isolated exclusive requires reason idle-days also owner to preview apply',
  scope: '',
  feedback: '',
  handoff: '',
}
Object.assign(definitions, {
  conflicts: 'doc field also expectation',
  storage: '',
  cleanup: 'preview apply',
  compact: 'preview apply',
  dashboard: '',
  history: '',
  decisions: 'published',
  failures: '',
  'resolve-failure': 'run reason',
  migrate: 'preview apply rollback',
})
for (const name of [
  'task',
  'scope',
  'build',
  'baseline',
  'impact',
  'verify',
  'validate',
  'status',
  'feedback',
  'handoff',
  'publish',
])
  definitions[name] += ' task'
const groups = [
  [
    '독립 작업과 보관',
    [
      [
        'task',
        'start --isolated --doc 문서ID --field 필드 --request 요청 [--also 문서ID#필드,...] [--expectation 파일] [--exclusive] [--requires 작업ID,...] [--owner 담당자] [--require-approval]',
        '별도 Git 작업 트리 생성',
      ],
      ['task', 'transfer --task 작업ID --to 담당자 --reason 인계사유', '작업 담당자 변경'],
      ['task', 'sync --task 작업ID --preview | --apply', '현재 게시 커밋을 master에 반영'],
      ['task', 'list [--idle-days 일수]', '작업 목록'],
      [
        'task',
        'commit | prepare | status | resume | cancel --task 작업ID',
        '작업별 처리 (build·verify·scope 등에도 --task 사용)',
      ],
      ['task', 'archive --task 작업ID --reason 보관사유', '커밋된 작업을 Git 참조로 보관'],
      ['failures', '', '검사 실패 및 해결 기록'],
      ['resolve-failure', '--run 실행ID --reason 해결근거', '해결 후 보존 기간 시작'],
      ['task', 'publication-review --task 작업ID', '게시 후보 서명 요청 출력'],
      [
        'publish',
        '--task 작업ID --target local [--reason 변경사유 | --approval 승인.json]',
        '선택한 작업 게시',
      ],
      [
        'conflicts',
        '[--doc 문서ID --field 필드 [--also 문서ID#필드,...] [--expectation 파일]]',
        '등록된 작업 간 충돌과 선행 관계 또는 시작 전 범위 대조',
      ],
      ['dashboard', '', '문서 검증·승인 대기·작업·충돌·저장 공간 대조 및 관리 화면 갱신'],
      ['history', '', '게시 이력'],
      ['decisions', '[--published]', '결정 기록'],
      ['storage', '', '용량과 정책'],
      ['cleanup', '--preview | --apply', '정리 계획 또는 실행'],
      ['compact', '--preview | --apply', '종료 작업의 중복 기록과 Git 참조 정리'],
      ['migrate', '--preview | --apply | --rollback', '이전 보관 자료 등록 또는 취소'],
    ],
  ],

  [
    '처음 시작',
    [
      [
        'init',
        '새폴더 [--profile basic|api|frontend|infrastructure|integrated | --kinds 유형목록] [--template 양식경로] [--harness] [--signed-cases]',
        '빈 Git 프로젝트 만들기',
      ],
      ['validate', '', '원본과 참조 확인'],
      ['build', '[--affected --from 기준후보ID]', '검토할 후보 만들기'],
    ],
  ],
  [
    '변경 검토',
    [
      ['baseline', '', '편집 전 기준선 저장'],
      ['impact', '--base 브랜치 | --baseline 기준선ID', '변경과 영향 경로 비교'],
      [
        'verify',
        '--artifact 후보ID [--preview] [--fresh] [--scenario 검사ID [--allow-full]] [--affected] [--base 브랜치 | --baseline 기준선ID]',
        '지정한 후보 검사',
      ],
      ['preview', '--artifact 후보ID', '미리보기 시작'],
      ['capabilities', '', '문서 필드 소비 이력의 지원 응답 버전 확인'],
      ['status', '--artifact 후보ID [--trace]', '원본과 검증 기록 대조'],
      ['consume', '--artifact 후보ID --consumer 프로젝트ID --doc 문서ID --field 필드경로', '검증된 필드 전달과 사용 이력 기록'],
      ['consumers', '[--doc 문서ID [--field 필드경로]] [--consumer 프로젝트ID] [--artifact 후보ID]', '필드별 소비 이력과 현재 영향 확인'],
    ],
  ],
  [
    '로컬 게시',
    [
      [
        'publish',
        '--artifact 후보ID --target local [--reason 변경사유] [--expected-publication 게시ID|none]',
        '검증한 후보 게시',
      ],
      ['check-local', '', '게시 경로 재검사'],
      ['recover', '', '중단된 게시 복구'],
    ],
  ],
  [
    '작업 통제',
    [
      ['context', '--doc 문서ID', '관련 원본과 검사 조회'],
      [
        'task',
        'start --doc 문서ID --field 필드경로 --request 요청 [--expectation tests/기대값.json]',
        '기준선과 변경 범위 고정',
      ],
      [
        'task',
        'status | cancel | resume | review | authorize --approval 파일 | finish --artifact 후보ID',
        '진행 확인·재개·승인·완료',
      ],
      ['scope', 'check', '허용 경로와 변경 대조'],
      ['feedback', '', '실패 근거와 다음 작업'],
      ['handoff', '', '작업 인계 보고서 작성'],
    ],
  ],
  [
    '유지 관리',
    [
      ['lock', '[--preview | --rollback]', '확장 지문 갱신'],
      [
        'approve-cases',
        '--preview | --reason 근거 | --approval 서명파일 | --rollback',
        '검증 기준 변경 검토·승인 또는 취소',
      ],
      ['upgrade', '[--apply | --rollback]', '도구 변경 비교, 적용 또는 취소'],
      ['adopt-local', '--tool 이전설치경로', '서명이 없는 이전 게시본 가져오기'],
    ],
  ],
]
function help() {
  return [
    'project-docs · 설계 원본 관리',
    '사용법  project-docs 명령 [옵션]',
    ...groups.flatMap(([title, rows]) => [
      '',
      '■ ' + title,
      ...rows.map(
        ([name, args, label]) =>
          '  ' + label + '\n    project-docs ' + name + (args ? ' ' + args : ''),
      ),
    ]),
  ].join('\n')
}
function parse(args) {
  const [cmd, ...rest] = args
  if (!cmd || ['help', '--help', '-h'].includes(cmd) || rest.includes('--help'))
    return { cmd: 'help' }
  const spec = groups.flatMap((g) => g[1]).find((s) => s[0] === cmd)
  ok(spec, 'COMMAND', '명령', 'project-docs help', cmd)
  const flags = new Set([
    'published',
    'fresh',
    'allow-full',
    'trace',
    'affected',
    'preview',
    'rollback',
    'apply',
    'harness',
    'isolated',
    'exclusive',
    'require-approval',
    'signed-cases',
  ])
  const options = Object.fromEntries(
    definitions[cmd]
      .split(' ')
      .filter(Boolean)
      .map((key) => [key, { type: flags.has(key) ? 'boolean' : 'string' }]),
  )
  let parsed
  try {
    parsed = parseArgs({ args: rest, allowPositionals: true, options })
  } catch (e) {
    ok(false, 'ARGUMENT', cmd, spec[1], rest)
  }
  const { values: opt, positionals } = parsed
  for (const [k, v] of Object.entries(opt))
    ok(v === true || v.trim().length > 0, 'ARGUMENT', cmd, k, '빈 값')
  const action = positionals[0]
  ok(
    positionals.length === (['init', 'scope', 'task'].includes(cmd) ? 1 : 0),
    'ARGUMENT',
    cmd,
    spec[1],
    rest,
  )
  if (cmd === 'publish' && opt.approval)
    ok(
      opt.task && !opt.reason,
      'ARGUMENT',
      cmd,
      '--task 및 서명된 사유만 허용',
      '작업 누락 또는 별도 사유',
    )
  if (cmd === 'scope') ok(action === 'check', 'ARGUMENT', cmd, 'check', action)
  if (cmd === 'conflicts' && Object.keys(opt).length)
    ok(opt.doc && opt.field, 'ARGUMENT', cmd, '--doc 문서ID --field 필드', rest)
  if (cmd === 'task') {
    const choices = {
      start: ['doc', 'field', 'request'],
      list: [],
      sync: ['task'],
      transfer: ['task', 'to', 'reason'],
      archive: ['task', 'reason'],
      prepare: ['task'],
      'publication-review': ['task'],
      commit: ['task'],
      status: [],
      cancel: [],
      resume: [],
      review: [],
      authorize: ['approval'],
      finish: ['artifact'],
    }
    ok(
      Object.hasOwn(choices, action) &&
        choices[action].every((k) => opt[k]?.trim()) &&
        Object.keys(opt).every(
          (k) =>
            choices[action].includes(k) ||
            (action === 'list' && k === 'idle-days') ||
            (action === 'sync' && ['preview', 'apply'].includes(k)) ||
            (action === 'start' &&
              (['expectation', 'also', 'isolated'].includes(k) ||
                (['requires', 'owner', 'require-approval', 'exclusive'].includes(k) &&
                  opt.isolated))) ||
            (k === 'task' && !['start', 'list'].includes(action)),
        ),
      'ARGUMENT',
      cmd,
      Object.keys(choices),
      action,
    )
    if (opt['idle-days'] !== undefined)
      ok(/^\d{1,6}$/.test(opt['idle-days']), 'ARGUMENT', cmd, '일수', opt['idle-days'])
    if (action === 'sync')
      ok(opt.apply || opt.preview, 'ARGUMENT', 'task sync', '--preview 또는 --apply', '누락')
    opt.action = action
  }
  if (cmd === 'compact')
    ok(opt.apply || opt.preview, 'ARGUMENT', cmd, '--preview 또는 --apply', '누락')
  if (cmd === 'context') ok(opt.doc, 'ARGUMENT', cmd, '--doc 문서ID', '누락')
  if (cmd === 'consume' || cmd === 'consumers') {
    if (cmd === 'consume')
      ok(opt.artifact && opt.doc && opt.field && opt.consumer, 'ARGUMENT', cmd, spec[1], rest)
    if (opt.consumer)
      ok(/^[\p{L}\d][\p{L}\d_.-]{0,127}$/u.test(opt.consumer), 'ARGUMENT', cmd, '소비 프로젝트 ID', opt.consumer)
    if (opt.doc) ok(/^[A-Za-z][\w-]*$/.test(opt.doc), 'ARGUMENT', cmd, '문서 ID', opt.doc)
    if (opt.field)
      ok(opt.doc && /^[^#.]+(?:\.[^#.]+)*$/.test(opt.field), 'ARGUMENT', cmd, '문서 ID와 필드 경로', opt.field)
    if (opt.artifact)
      ok(/^[a-f0-9]{24}$/.test(opt.artifact), 'ARTIFACT', cmd, '후보 ID', opt.artifact)
  }
  for (const pair of [
    ['profile', 'kinds'],
    ['preview', 'reason'],
    ['approval', 'reason'],
    ['approval', 'rollback'],
    ['approval', 'preview'],
    ['base', 'baseline'],
    ['preview', 'rollback'],
    ['preview', 'apply'],
    ...(cmd === 'publish' ? [['task', 'artifact']] : []),
    ['apply', 'rollback'],
    ['reason', 'rollback'],
  ]) {
    ok(!pair.every((key) => Object.hasOwn(opt, key)), 'ARGUMENT', cmd, '둘 중 하나', pair)
  }
  if (['verify', 'preview', 'status', 'publish'].includes(cmd) && !(cmd === 'publish' && opt.task))
    ok(opt.artifact, 'ARTIFACT', cmd, '--artifact 후보ID', '없음')
  if (opt['allow-full'])
    ok(opt.scenario && !opt.affected, 'ARGUMENT', cmd, '--scenario 단독 지정 시 사용', opt)
  if (cmd === 'build')
    ok(!!opt.affected === !!opt.from, 'ARGUMENT', cmd, '--affected와 --from 함께 사용', opt)
  else if (cmd === 'impact' || opt.affected)
    ok(opt.base || opt.baseline, 'BASE', cmd, '--base 또는 --baseline', '없음')
  else if (cmd === 'verify' && (opt.base || opt.baseline))
    ok(false, 'ARGUMENT', cmd, '기준선 사용 시 --affected 필요', opt)
  return { cmd, opt, destination: positionals[0] }
}
module.exports = { help, parse }
