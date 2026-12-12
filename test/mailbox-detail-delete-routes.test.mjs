// RED: GET/DELETE /api/mailboxes/:id|address 的处理函数已实现但未挂路由,当前 404。
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, rowByAddress, msgCount, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db);
const ADDR = 'detail01@mail.qdp.qzz.io';
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

t('setup: create mailbox + deposit message', async () => {
  const c = await call(env, 'POST', '/api/mailboxes', { name: 'detail01', ttl_hours: 1 });
  assert.equal(c.status, 201);
  const d = await call(env, 'POST', '/api/inbound', { to: ADDR, from: 'a@b.c', subject: 's', text: 't' });
  assert.equal(d.status, 200);
});

t('GET /api/mailboxes/:address returns mailbox detail', async () => {
  const r = await call(env, 'GET', `/api/mailboxes/${ADDR}`);
  assert.equal(r.status, 200, `expected 200, got ${r.status}: ${JSON.stringify(r.json)}`);
  assert.equal(r.json.data.address, ADDR);
  assert.equal(r.json.data.mailbox_id, 'detail01');
  assert.ok(r.json.data.token, 'detail includes token');
});

t('GET /api/mailboxes/:id returns same mailbox', async () => {
  const row = rowByAddress(db, ADDR);
  const r = await call(env, 'GET', `/api/mailboxes/${row.id}`);
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  assert.equal(r.json.data.address, ADDR);
});

t('GET unknown mailbox → 404 mailbox_not_found (not route not_found)', async () => {
  const r = await call(env, 'GET', '/api/mailboxes/nonexist99');
  assert.equal(r.status, 404);
  assert.equal(r.json.error, 'mailbox_not_found');
});

t('DELETE /api/mailboxes/:address purges messages and row', async () => {
  const row = rowByAddress(db, ADDR);
  assert.equal(msgCount(db, row.id), 1);
  const r = await call(env, 'DELETE', `/api/mailboxes/${ADDR}`);
  assert.equal(r.status, 200, `expected 200, got ${r.status}: ${JSON.stringify(r.json)}`);
  assert.equal(r.json.data.deleted, true);
  assert.equal(rowByAddress(db, ADDR), null, 'mailbox row gone');
  assert.equal(msgCount(db, row.id), 0, 'messages purged');
});

t('DELETE unknown mailbox → 404 mailbox_not_found', async () => {
  const r = await call(env, 'DELETE', '/api/mailboxes/nonexist99');
  assert.equal(r.status, 404);
  assert.equal(r.json.error, 'mailbox_not_found');
});

t('existing sub-routes not shadowed: messages list / refresh still work', async () => {
  await call(env, 'POST', '/api/mailboxes', { name: 'detail02', ttl_hours: 1 });
  const row = rowByAddress(db, 'detail02@mail.qdp.qzz.io');
  const msgs = await call(env, 'GET', `/api/mailboxes/${row.id}/messages`);
  assert.equal(msgs.status, 200);
  const ref = await call(env, 'POST', `/api/mailboxes/${row.id}/refresh`, { ttl_minutes: 5 });
  assert.equal(ref.status, 200);
});

await run(cases);