// RED: 仓库 schema.sql 原文建库后,走 HTTP API 全链路必须能建箱、收信、读信、删信。
// 当前 schema 的 id TEXT PRIMARY KEY 使无 id INSERT 写入 NULL → 创建 500 / 消息 id 为空串。
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, rowByAddress, msgCount, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db);
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

t('fresh mailbox create against repo schema.sql → 201 with usable id', async () => {
  const r = await call(env, 'POST', '/api/mailboxes', { name: 'schema01', ttl_hours: 1 });
  assert.equal(r.status, 201, `create failed: ${JSON.stringify(r.json)}`);
  assert.ok(r.json.data.id !== null && r.json.data.id !== '', 'mailbox id must be non-empty');
});

t('webhook deposit → readable message with non-empty id', async () => {
  const box = rowByAddress(db, 'schema01@mail.qdp.qzz.io');
  const dep = await call(env, 'POST', '/api/inbound', {
    to: 'schema01@mail.qdp.qzz.io', from: 'a@b.c', subject: 'hello', text: 'world'
  }, { 'x-api-key': env.API_TOKEN });
  assert.equal(dep.status, 200, `inbound failed: ${JSON.stringify(dep.json)}`);
  assert.ok(dep.json.data.message_id !== '' && dep.json.data.message_id !== null,
    'message_id must be non-empty (code returns meta.last_row_id)');
  assert.equal(msgCount(db, box.id), 1);

  const list = await call(env, 'GET', '/api/emails?email=schema01@mail.qdp.qzz.io');
  assert.equal(list.status, 200);
  assert.equal(list.json.data.count, 1);
  const mid = list.json.data.emails[0].id;
  assert.ok(mid !== null && mid !== '', 'listed message id must be non-empty');

  const one = await call(env, 'GET', `/api/email/${mid}`);
  assert.equal(one.status, 200, `get by id failed: ${JSON.stringify(one.json)}`);
  assert.equal(one.json.data.content, 'world');
});

await run(cases);