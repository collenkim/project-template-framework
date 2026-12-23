#!/usr/bin/env node
const { parse, help } = require('./src/cli/arguments.cjs')
const { exists, write, uid } = require('./src/shared/base.cjs')

async function main() {
  const { cmd, opt, destination } = parse(process.argv.slice(2))
  if (cmd === 'help') return help()
  if (cmd === 'capabilities') return require('./src/project/consumption.cjs').capabilities
  if (cmd === 'init') return require('./src/project/initialize.cjs').init(destination, opt)
  if (opt.task || opt.isolated || opt.action === 'list' || cmd === 'conflicts')
    return require('./src/tasks/manage.cjs').run(cmd, opt)
  if (
    [
      'failures',
      'resolve-failure',
      'storage',
      'cleanup',
      'compact',
      'dashboard',
      'history',
      'decisions',
      'migrate',
    ].includes(cmd)
  )
    return require('./src/storage/manage.cjs').run(cmd, opt)
  return require('./src/harness/workflow.cjs').dispatch(cmd, opt, () => {
    if (['lock', 'upgrade', 'approve-cases'].includes(cmd))
      return require('./src/project/setup.cjs').update(cmd, opt)
    return require('./src/cli/commands.cjs')(cmd, opt)
  })
}

main()
  .then((result) => {
    if (result !== undefined)
      console.log(typeof result === 'string' ? result : JSON.stringify(result))
  })
  .catch((e) => {
    const error = {
      status: e.code === 'BLOCKED' ? 'BLOCKED' : 'FAIL',
      code: e.code || 'ERROR',
      message: '처리 실패 · ' + e.message,
      location: e.location,
      expected: e.expected,
      actual: e.actual,
      issues: e.issues,
    }
    if (e.code === 'ENOENT' && !exists('docs.yaml'))
      error.hint = 'docs.yaml이 있는 프로젝트 폴더에서 실행하세요.'
    try {
      if (exists('docs.yaml')) write('history/' + uid() + '/error.json', error)
    } catch {
      /* 기록 실패 시에도 원래 오류를 출력한다. */
    }
    console.error(JSON.stringify(error))
    process.exitCode = 1
  })
