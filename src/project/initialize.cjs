const {
  fs,
  p,
  sha,
  ok,
  read,
  json,
  exists,
  write,
  hashes,
  tool,
  git,
} = require('../shared/base.cjs')
function init(dir, opt) {
  ok(typeof dir === 'string', 'DESTINATION', 'init', '새 프로젝트 폴더', '없음')
  const name = p.basename(p.resolve(dir)).replace(/-docs$/, '')
  ok(/^[a-z][\w-]*$/.test(name), 'NAME', dir, '영문 소문자로 시작', name)
  const root = opt.template
    ? p.resolve(opt.template)
    : p.resolve(__dirname, '../../templates/default')
  ok(
    exists(root + '/forms.json') && exists(root + '/package.json'),
    'TEMPLATE',
    root,
    'forms.json 및 package.json',
    '시작 양식 누락',
  )
  const pkg = json(root + '/package.json'),
    forms = json(root + '/forms.json'),
    profiles = require('../../schema.json').profiles
  if (opt.profile)
    ok(Object.hasOwn(profiles, opt.profile), 'PROFILE', 'init', Object.keys(profiles), opt.profile)
  const selected = opt.profile ? profiles[opt.profile] : (opt.kinds ?? 'glossary,policy').split(',')
  const kinds =
    selected.includes('*') && opt.profile
      ? Object.keys(forms)
      : [...new Set(selected.map((k) => k.trim()))]
  const caseReviewer = opt['signed-cases']
    ? require('../harness/review.cjs').reviewerKey('--signed-cases')
    : undefined
  ok(
    pkg.name === 'project-docs-template' && pkg.version.startsWith('1.'),
    'TEMPLATE',
    root,
    '호환 양식',
    pkg.version,
  )
  kinds.forEach((k) =>
    ok(/^[a-z][a-z0-9-]*$/.test(k) && Object.hasOwn(forms, k), 'KIND', k, '선택 가능한 유형', k),
  )
  const kit = ['ignore', 'attributes', 'start.md', 'pull.md', 'ci.yml']
  if (opt.harness) kit.push('agent.md', 'rules.md')
  for (const file of kit) ok(exists(root + '/kit/' + file), 'TEMPLATE', root, file, '누락')
  fs.mkdirSync(dir, { recursive: true })
  process.chdir(dir)
  ok(!fs.readdirSync('.').some((f) => f !== '.git'), 'EXISTS', dir, '빈 디렉터리', '기존 파일 보존')
  for (const [s, f] of Object.entries({
    ignore: '.gitignore',
    attributes: '.gitattributes',
    'start.md': 'README.md',
    'pull.md': '.github/pull_request_template.md',
    'ci.yml': '.github/workflows/docs.yml',
  }))
    write(f, read(root + '/kit/' + s))
  if (opt.harness) {
    for (const name of ['AGENTS.md', 'CLAUDE.md']) write(name, read(root + '/kit/agent.md'))
    write('.harness/rules.md', read(root + '/kit/rules.md'))
  }
  for (const k of kinds)
    write('src/' + k + '/blank.form', {
      id: '',
      kind: k,
      title: '',
      status: 'draft',
      refs: [],
      ...(opt.profile ? { owner: '', domain: '', purpose: '' } : {}),
      ...forms[k],
    })
  for (const d of ['decisions', 'extensions', 'tests']) write(d + '/.gitkeep', '')
  for (const d of ['dist', 'history', 'archive', 'review']) fs.mkdirSync(d, { recursive: true })
  write('docs.yaml', {
    project: name,
    locale: 'ko-KR',
    source: 'src',
    kinds,
    extensions: [],
    ...(opt.profile ? { profile: opt.profile } : {}),
    tasks: [],
    ...(opt.harness ? { harness: true } : {}),
  })
  write('docs.lock', {
    template: {
      origin: pkg.name,
      source: opt.template ? 'custom' : 'bundled',
      version: pkg.version,
      hash: sha([read(root + '/forms.json'), hashes(root + '/kit')]),
    },
    tool: tool(),
    ...(opt.profile ? { profile: opt.profile } : {}),
    caseReviewer,
    requirements: [],
    extensions: [],
  })
  if (!exists('.git')) git('init', '-b', 'master')
  return { project: name, kinds, root: process.cwd() }
}
module.exports = { init }
