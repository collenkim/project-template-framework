const { ok, sha } = require('../shared/base.cjs')
const { verifyReview } = require('../harness/review.cjs')

// 재시도마다 바뀌는 오류 기록과 갱신 시각은 제외한다. 인계 뒤에는 새 검토를 받는다.
function request(t) {
  ok(t.publishKey, 'REVIEW_KEY', t.id, '게시 승인 대상으로 시작한 작업', '검토자 미지정')
  const a = t.ready
  const message = {
    purpose: 'project-docs/publication/v1',
    target: 'local',
    project: t.project,
    task: t.id,
    request: t.request,
    owner: t.owner,
    transfers: t.transfers?.length || 0,
    reviewer: sha(t.publishKey),
    base: t.base,
    prior: a.prior,
    initialHead: a.initialHead,
    commit: a.commit,
    artifact: a.artifact,
    run: a.verification,
    fields: a.delta,
  }
  return { ...message, digest: sha(message) }
}
function authorize(t, opt) {
  if (!t.publishKey && !opt.approval) return
  const message = request(t)
  ok(opt.approval, 'PUBLICATION_APPROVAL_REQUIRED', t.id, '검토자 서명 파일', '누락')
  const { reason, signature } = verifyReview(t.publishKey, message, opt.approval)
  return { reviewer: message.reviewer, digest: message.digest, reason, signature }
}
module.exports = { request, authorize }
