// RED: /api/inbound 匿名可写(路由在 auth 之前);邮箱 token 从未参与鉴权。
// 目标契约: inbound 接受管理 API_TOKEN 或目标邮箱自己的 token(三通道任意);
// 其他端点仍只认管理 token;邮箱 token 不得越权访问管理端点。
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, rowByAddress, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db);
const ADDR = 'authbox1@mail.qdp.qzz.io';
let boxToken = null;
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

t('setup: create mailbox, capture its token', async () => {
  const c = await call(env, 'POST', '/api/mailboxes', { name: 'authbox1', ttl_hours: 1 });
  assert.equal(c.status, 201);
  boxToken = c.json.data.token;
  assert.ok(boxToken && boxToken.length >= 32);
});

t('anonymous inbound → 401 unauthorized [BUG REPRO]', async () => {
  const r = await call(env, 'POST', '/api/inbound',
    { to: ADDR, from: 'a@b.c', subject: 'anon', text: 'x' },
    { 'x-api-key': '' });
  assert.equal(r.status, 401, `anonymous write must be rejected, got ${r.status}`);
  assert.equal(r.json.error, 'unauthorized');
});

t('admin-token inbound → 200 (unchanged)', async () => {
  const r = await call(env, 'POST', '/api/inbound', { to: ADDR, from: 'a@b.c', subject: 'admin', text: 'x' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
});

t('mailbox-token inbound to own address → 200 [MISSING FEATURE]', async () => {
  const r = await call(env, 'POST', '/api/inbound',
    { to: ADDR, from: 'a@b.c', subject: 'own-token', text: 'x' },
    { 'x-api-key': boxToken });
  assert.equal(r.status, 200, `mailbox token must authorize its own inbox, got ${r.status}: ${JSON.stringify(r.json)}`);
});

t('mailbox-token inbound via Authorization: Bearer → 200', async () => {
  const r = await call(env, 'POST', '/api/inbound',
    { to: ADDR, from: 'a@b.c', subject: 'bearer', text: 'x' },
    { 'x-api-key': '', authorization: `Bearer ${boxToken}` });
  assert.equal(r.status, 200, `bearer mailbox token must work, got ${r.status}`);
});

t('mailbox-token inbound to a DIFFERENT address → 401 (no cross-box write)', async () => {
  await call(env, 'POST', '/api/mailboxes', { name: 'authbox2', ttl_hours: 1 });
  const r = await call(env, 'POST', '/api/inbound',
    { to: 'authbox2@mail.qdp.qzz.io', from: 'a@b.c', subject: 'cross', text: 'x' },
    { 'x-api-key': boxToken });
  assert.equal(r.status, 401, `cross-box write must be rejected, got ${r.status}`);
});

t('mailbox token must NOT open admin endpoints (list/stats/send)', async () => {
  for (const [m, p] of [['GET', '/api/mailboxes'], ['GET', '/api/stats'], ['POST', '/api/send']]) {
    const r = await call(env, m, p, m === 'POST' ? {} : undefined, { 'x-api-key': boxToken });
    assert.equal(r.status, 401, `${m} ${p} with mailbox token must be 401, got ${r.status}`);
    assert.equal(r.json.error, 'unauthorized');
  }
});

t('health stays open', async () => {
  const r = await call(env, 'GET', '/health', undefined, { 'x-api-key': '' });
  assert.equal(r.status, 200);
  assert.equal(r.text, 'OK');
});

t('wrong token on regular endpoint → 401 (unchanged)', async () => {
  const r = await call(env, 'GET', '/api/mailboxes', undefined, { 'x-api-key': 'wrong-token' });
  assert.equal(r.status, 401);
});

await run(cases);