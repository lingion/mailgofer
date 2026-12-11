// RED: 参数校验与错误信封三处缺陷:
// 1) ttl_hours=1e308 → Date 溢出 → toISOString RangeError → 500
// 2) 500 信封带 stack 泄露内部实现
// 3) createMailbox 非法 JSON 被吞成 {} → 报 constraint_required 而非 invalid_json
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db);
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

t('create with ttl_hours=1e308 → 400 invalid_ttl, not 500 [BUG REPRO]', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', { name: 'bigttl01', ttl_hours: 1e308 });
  assert.equal(r.status, 400, `expected 400, got ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
  assert.equal(r.json.error, 'invalid_ttl');
});

t('create with ttl_minutes=NaN string → 400 invalid_ttl', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', { name: 'nanttl01', ttl_minutes: 'abc' });
  assert.equal(r.status, 400, `got ${r.status}: ${JSON.stringify(r.json).slice(0, 200)}`);
  assert.equal(r.json.error, 'invalid_ttl');
});

t('create with ttl_hours beyond 100 years → 400 invalid_ttl', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', { name: 'hugettl1', ttl_hours: 24 * 365 * 200 });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'invalid_ttl');
});

t('refresh with overflowing ttl → 400 invalid_ttl, not 500', async () => {
  await call(env, 'POST', '/api/mailboxes', { name: 'refresh9', ttl_hours: 1 });
  const r = await call(env, 'POST', '/api/mailboxes/refresh9@mail.qdp.qzz.io/refresh', { ttl_hours: 1e308 });
  assert.equal(r.status, 400, `got ${r.status}`);
  assert.equal(r.json.error, 'invalid_ttl');
});

t('500 envelope must not leak stack [BUG REPRO]', async () => {
  const brokenEnv = { ...env, DB: { prepare() { throw new Error('boom'); } } };
  const r = await call(brokenEnv, 'GET', '/api/stats');
  assert.equal(r.status, 500);
  assert.equal(r.json.success, false);
  assert.equal(r.json.error, 'internal_error');
  assert.ok(!('stack' in r.json), `stack leaked: ${JSON.stringify(r.json).slice(0, 150)}`);
  assert.ok(!JSON.stringify(r.json).includes('boom'), 'raw error message must not leak');
});

t('create with malformed JSON body → 400 invalid_json [BUG REPRO]', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', '{not json');
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'invalid_json', `got ${r.json.error}`);
});

t('create with JSON array body → 400 invalid_json', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', '[1,2]');
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'invalid_json');
});

t('create with no body at all → 400 (constraint_required, empty-object semantics kept)', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', undefined);
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'constraint_required');
});

t('valid boundary ttl still works: ttl_hours=876000 (100y) → 201', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', { name: 'edge100y', ttl_hours: 24 * 365 * 100 });
  assert.equal(r.status, 201, JSON.stringify(r.json).slice(0, 200));
});

await run(cases);