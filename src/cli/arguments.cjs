const { parseArgs } = require('node:util')
const { ok } = require('../shared/base.cjs')
const groups = [
  [
    '처음 시작',
    [
      ['init', '새폴더 [--kinds glossary,policy] [--template 양식경로]', '빈 Git 프로젝트 만들기'],
      ['validate', '', '원본과 참조 확인'],
      ['build', '', '검토할 후보 만들기'],
    ],
  ],
  [
    '변경 검토',
    [
      ['baseline', '', '편집 전 기준선 저장'],
      ['impact', '--base 브랜치 | --baseline 기준선ID', '변경과 영향 경로 비교'],
      [
        'verify',
        '--artifact 후보ID [--fresh] [--scenario 검사ID] [--affected] [--base 브랜치 | --baseline 기준선ID]',
        '지정한 후보 검사',
      ],
      ['preview', '--artifact 후보ID', '미리보기 시작'],
      ['status', '--artifact 후보ID', '원본과 검증 기록 대조'],
    ],
  ],
  [
    '로컬 게시',
    [
      [
        'publish',
        '--artifact 후보ID --target local [--expected-publication 게시ID|none]',
        '검증한 후보 게시',
      ],
      ['check-local', '', '게시 경로 재검사'],
      ['recover', '', '중단된 게시 복구'],
    ],
  ],
  [
    '유지 관리',
    [
      ['lock', '[--preview | --rollback]', '확장 지문 갱신'],
      ['approve-cases', '--reason 근거 | --rollback', '필수 사례 변경 승인 또는 취소'],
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
  const flags = new Set(['fresh', 'affected', 'preview', 'rollback', 'apply'])
  const options = Object.fromEntries(
    [...spec[1].matchAll(/--([a-z-]+)/g)].map(([, key]) => [
      key,
      { type: flags.has(key) ? 'boolean' : 'string' },
    ]),
  )
  let parsed
  try {
    parsed = parseArgs({ args: rest, allowPositionals: true, options })
  } catch (e) {
    ok(false, 'ARGUMENT', cmd, spec[1], rest)
  }
  const { values: opt, positionals } = parsed
  ok(positionals.length === (cmd === 'init' ? 1 : 0), 'ARGUMENT', cmd, spec[1], rest)
  for (const pair of [
    ['base', 'baseline'],
    ['preview', 'rollback'],
    ['apply', 'rollback'],
    ['reason', 'rollback'],
  ]) {
    ok(!pair.every((key) => Object.hasOwn(opt, key)), 'ARGUMENT', cmd, '둘 중 하나', pair)
  }
  if (spec[1].startsWith('--artifact'))
    ok(opt.artifact, 'ARTIFACT', cmd, '--artifact 후보ID', '없음')
  if (cmd === 'impact' || opt.affected)
    ok(opt.base || opt.baseline, 'BASE', cmd, '--base 또는 --baseline', '없음')
  return { cmd, opt, destination: positionals[0] }
}
module.exports = { help, parse }
