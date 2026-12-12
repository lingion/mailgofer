// /api/send 参数校验与错误信封回归锁(不触网:全部用例在到达 Resend fetch 之前返回)。
// 已知半成品: 前端页 x-api-key 硬编码 '<YOUR_API_TOKEN_HERE>' 占位,页面表单永远 401。
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db); // 无 RESEND_API_KEY
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

t('malformed JSON → 400 invalid_json', async () => {
  const r = await call(env, 'POST', '/api/send', '{oops');
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'invalid_json');
});

t('missing to/subject → 400 missing_to_or_subject', async () => {
  const r = await call(env, 'POST', '/api/send', { text: 'x' });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'missing_to_or_subject');
});

t('missing body → 400 missing_body', async () => {
  const r = await call(env, 'POST', '/api/send', { to: 'a@b.c', subject: 's' });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'missing_body');
});

t('from outside allowed root → 400 from_domain_not_allowed', async () => {
  const r = await call(env, 'POST', '/api/send', { to: 'a@b.c', subject: 's', text: 'x', from: 'evil@other-domain.com' });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'from_domain_not_allowed');
  assert.equal(r.json.data.allowed_root, 'qdp.qzz.io');
});

t('valid request without RESEND_API_KEY → 500 send_not_configured_no_resend_key', async () => {
  const r = await call(env, 'POST', '/api/send', { to: 'a@b.c', subject: 's', text: 'x' });
  assert.equal(r.status, 500);
  assert.equal(r.json.error, 'send_not_configured_no_resend_key');
});

t('frontend page must not ship a hardcoded placeholder api key [BUG REPRO]', async () => {
  const r = await call(env, 'GET', '/', undefined, { 'x-api-key': '' });
  assert.equal(r.status, 200);
  assert.ok(!r.text.includes('<YOUR_API_TOKEN_HERE>'),
    'frontend ships placeholder token — form can never authenticate');
  assert.ok(r.text.includes("id=\"apiKey\""), 'frontend must offer an api key input');
});

await run(cases);