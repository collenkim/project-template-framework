// 게시 시점의 검사 프로그램과 원본은 공개 경로 밖에 보관한다.
const { fs, p, cp, sha, safe, ok, exists, hashes, json } = require('../shared/base.cjs')
const { inspect } = require('../generation/site.cjs')
const trust = require('../shared/trust.cjs')
const target = 'dist/local'
const folder = (run) => safe('archive/releases/' + run)
function freeze(run, a, root = p.resolve(__dirname, '../..'), sourceRoot = '.', extra = {}) {
  const dir = folder(run),
    payload = dir + '/payload',
    lib = safe('archive/runtimes/' + sha([a.lock.tool.hash, a.lock.tool.dependencies]))
  ok(!exists(dir), 'RELEASE_EXISTS', dir, '새 실행 경로', run)
  const pinned = a.lock.tool
  if (!exists(lib)) {
    const temp = lib + '-' + run
    for (const [file, digest] of Object.entries(pinned.parts)) {
      const source = p.join(root, safe(file))
      ok(sha(fs.readFileSync(source)) === digest, 'TOOL_HASH', file, digest, '변경')
      fs.cpSync(source, temp + '/' + file)
    }
    const dep = p.dirname(require.resolve('yaml/package.json', { paths: [root] }))
    ok(
      sha(hashes(dep)) === pinned.dependencies,
      'DEPENDENCY_HASH',
      dep,
      pinned.dependencies,
      '변경',
    )
    fs.cpSync(dep, temp + '/node_modules/yaml', { recursive: true })
    fs.renameSync(temp, lib)
  }
  const runtime = hashes(lib)
  for (const [file, digest] of Object.entries(pinned.parts))
    ok(runtime[file] === digest, 'TOOL_HASH', file, digest, runtime[file])
  ok(
    sha(hashes(lib + '/node_modules/yaml')) === pinned.dependencies,
    'DEPENDENCY_HASH',
    lib,
    '일치',
    '변경',
  )
  for (const [file, hash] of Object.entries(a.paths)) {
    const source = p.join(sourceRoot, safe(file))
    ok(sha(fs.readFileSync(source)) === hash, 'STALE', file, hash, '변경')
    fs.cpSync(source, payload + '/' + file)
  }
  const bundle = sha(hashes(payload))
  const metadata = {
    run,
    ...extra,
    commit: a.commit,
    runtime: lib,
    runtimeHash: sha(runtime),
    artifact: sha(a).slice(0, 24),
    hash: sha(a.files),
    bundle,
    version: pinned.version,
    node: process.version,
  }
  trust.save(dir + '/manifest.json', 'snapshot/' + run, { metadata, manifest: a })
  return metadata
}
function unpack(metadata) {
  const dir = folder(metadata.run)
  const snap = trust.load(dir + '/manifest.json', 'snapshot/' + metadata.run)
  ok(sha(snap.metadata) === sha(metadata), 'SNAPSHOT', dir, snap.metadata, metadata)
  const payload = dir + '/payload'
  ok(
    sha(hashes(payload)) === metadata.bundle,
    'SNAPSHOT_HASH',
    dir,
    metadata.bundle,
    '검사 환경 변조',
  )
  if (metadata.runtime)
    ok(
      sha(hashes(safe(metadata.runtime))) === metadata.runtimeHash,
      'SNAPSHOT_HASH',
      metadata.runtime,
      '보관 도구',
      '불일치',
    )
  return { payload, manifest: snap.manifest }
}
// 별도 Node 프로세스를 사용하여 현재 작업 트리의 모듈 캐시와 확장을 사용하지 않는다.
function handoff(metadata, run) {
  const { payload, manifest } = unpack(metadata)
  inspect(safe(target), manifest)
  const cwd = safe('.cache/temporary/replay-' + run)
  ok(!exists(cwd), 'REPLAY_EXISTS', cwd, '새 검사 경로', '사용 중')
  try {
    fs.cpSync(payload, cwd, { recursive: true })
    ok(sha(hashes(cwd)) === metadata.bundle, 'SNAPSHOT_HASH', cwd, metadata.bundle, '복사 오류')
    if (metadata.runtime) fs.cpSync(metadata.runtime, cwd + '/runtime', { recursive: true })
    trust.atomic(cwd + '/manifest.json', manifest)
    const child = cp.spawnSync(
      process.execPath,
      [p.join(__dirname, 'replay.cjs'), p.resolve(target), run],
      {
        cwd,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 180000,
        env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
      },
    )
    const result = exists(cwd + '/result.json')
      ? json(cwd + '/result.json')
      : { status: 'FAIL', message: child.error?.message || child.stderr }
    ok(
      child.status === 0 && result.status === 'PASS',
      result.code || 'HANDOFF',
      cwd,
      '실제 경로 검사 성공',
      result.message,
    )
    inspect(target, manifest)
    return {
      ...result,
      version: metadata.version,
      originalNode: metadata.node,
      currentNode: process.version,
      temporary: true,
      release: metadata.run,
    }
  } finally {
    if (exists(cwd)) fs.rmSync(safe(cwd), { recursive: true, force: true })
  }
}
module.exports = { target, freeze, unpack, handoff }
