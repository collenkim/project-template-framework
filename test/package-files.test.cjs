const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  hash,
  installedFiles,
  verifyBundle,
  verifyInstallation,
} = require('../tools/package-files.cjs')

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offline-files-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  function write(name, data) {
    const file = path.join(dir, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, data)
    return hash(file)
  }
  return { dir, write }
}

test('배포 파일 변경, 잘못된 경로, 여러 버전 혼입과 지문 목록 누락을 설치 전에 거절한다', (t) => {
  const { dir, write } = fixture(t)
  const tgz = 'project-template-framework-1.0.0.tgz'
  const files = { [tgz]: write(tgz, 'package'), 'files.json': write('files.json', '{}') }
  const save = (entries) => write('SHA256.json', JSON.stringify(entries))
  save(files)
  assert.equal(verifyBundle(dir), tgz)
  save({ ...files, '../outside': files[tgz] })
  assert.throws(() => verifyBundle(dir), /배포 경로 오류/)
  save({
    ...files,
    'project-template-framework-2.0.0.tgz': write('project-template-framework-2.0.0.tgz', 'next'),
  })
  assert.throws(() => verifyBundle(dir), /패키지 한 개/)
  save({ [tgz]: files[tgz] })
  assert.throws(() => verifyBundle(dir), /files.json/)
  save(files)
  write(tgz, 'changed')
  assert.throws(() => verifyBundle(dir), /배포 파일 지문 불일치/)
})

test('설치된 도구와 의존성의 변경·누락·추가를 검출하고 플랫폼별 npm 래퍼는 제외한다', (t) => {
  const { dir, write } = fixture(t)
  const expected = {
    'cli.cjs': write('cli.cjs', 'cli'),
    'node_modules/yaml/index.js': write('node_modules/yaml/index.js', 'dependency'),
  }
  write('node_modules/.bin/yaml.cmd', 'platform')
  assert.deepEqual(installedFiles(dir), expected)
  verifyInstallation(dir, expected)
  assert.throws(() => verifyInstallation(dir, { ...expected, 'missing.cjs': '0' }), /missing.cjs/)
  write('node_modules/yaml/index.js', 'changed')
  assert.throws(() => verifyInstallation(dir, expected), /yaml\/index.js/)
  write('node_modules/yaml/index.js', 'dependency')
  write('extra.cjs', 'extra')
  assert.throws(() => verifyInstallation(dir, expected), /extra.cjs/)
})
