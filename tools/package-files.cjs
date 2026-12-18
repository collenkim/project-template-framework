const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

// npm이 플랫폼별로 만드는 실행 래퍼와 설치 캐시는 지문 대상에서 제외한다.
function installedFiles(root) {
  const files = []
  function visit(dir) {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = dir ? dir + '/' + entry.name : entry.name
      if (file === 'node_modules/.bin') continue
      if (entry.isDirectory()) visit(file)
      else if (entry.isFile()) files.push(file)
      else throw Error('일반 파일이나 폴더만 허용 · ' + file)
    }
  }
  visit('')
  return Object.fromEntries(files.sort().map((name) => [name, hash(path.join(root, name))]))
}

function compare(expected, actual, label) {
  for (const name of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    if (
      !Object.hasOwn(expected, name) ||
      !Object.hasOwn(actual, name) ||
      expected[name] !== actual[name]
    )
      throw Error(label + ' 파일 지문 불일치 · ' + name)
  }
}
function verifyBundle(dir) {
  const expected = JSON.parse(fs.readFileSync(path.join(dir, 'SHA256.json'), 'utf8'))
  for (const [name, digest] of Object.entries(expected)) {
    let file = dir
    for (const part of name.split('/')) {
      if (!/^[\w.-]+$/.test(part) || part === '.' || part === '..')
        throw Error('배포 경로 오류 · ' + name)
      file = path.join(file, part)
      if (!fs.existsSync(file) || fs.lstatSync(file).isSymbolicLink())
        throw Error('배포 파일 확인 불가 · ' + name)
    }
    if (!fs.statSync(file).isFile() || hash(file) !== digest)
      throw Error('배포 파일 지문 불일치 · ' + name)
  }
  const packages = Object.keys(expected).filter((name) =>
    /^project-template-framework-\d+\.\d+\.\d+\.tgz$/.test(name),
  )
  if (packages.length !== 1 || !expected['files.json'])
    throw Error('공통 패키지 한 개와 files.json이 필요합니다.')
  return packages[0]
}

function verifyInstallation(lib, expected) {
  compare(expected, installedFiles(lib), '설치')
}
module.exports = { hash, installedFiles, verifyBundle, verifyInstallation }
