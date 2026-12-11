// 生命周期回归锁 + 并发建箱竞态复现:
// 1) TTL 到期 → inbound 410 mailbox_expired 且旧邮件被清、箱停用
// 2) max_messages 收满 → 自动清空并停用,下一封 410 mailbox_inactive
// 3) max_messages=0(只给 ttl)→ 无限收信,永不自动清空
// 4) 并发 inbound 同一新地址 → ensureMailbox 双 INSERT 撞 UNIQUE(address) [BUG REPRO]
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, rowByAddress, msgCount, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db);
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

const dep = (addr, subject = 's') =>
  call(env, 'POST', '/api/inbound', { to: addr, from: 'a@b.c', subject, text: 'x' });

t('expired mailbox: inbound → 410 mailbox_expired, messages purged, deactivated', async () => {
  const c = await call(env, 'POST', '/api/mailboxes', { name: 'expired1', ttl_hours: 1 });
  assert.equal(c.status, 201);
  const addr = 'expired1@mail.qdp.qzz.io';
  await dep(addr, 'old');
  const row = rowByAddress(db, addr);
  // 回拨过期时间到过去
  db.raw().prepare('UPDATE mailboxes SET expires_at = ? WHERE id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), row.id);
  const r = await dep(addr, 'after-expiry');
  assert.equal(r.status, 410);
  assert.equal(r.json.error, 'mailbox_expired');
  assert.equal(msgCount(db, row.id), 0, 'expired messages purged');
  assert.equal(rowByAddress(db, addr).active, 0, 'deactivated');
});

t('cap reached: auto-clear + deactivate, next inbound 410 mailbox_inactive', async () => {
  await call(env, 'POST', '/api/mailboxes', { name: 'capbox01', max_messages: 2 });
  const addr = 'capbox01@mail.qdp.qzz.io';
  const r1 = await dep(addr, 'm1');
  assert.equal(r1.json.data.auto_cleared, false);
  const r2 = await dep(addr, 'm2');
  assert.equal(r2.json.data.auto_cleared, true, 'cap hit on 2nd message');
  const row = rowByAddress(db, addr);
  assert.equal(msgCount(db, row.id), 0, 'auto-cleared');
  assert.equal(row.active, 0, 'deactivated at cap');
  const r3 = await dep(addr, 'm3');
  assert.equal(r3.status, 410);
  assert.equal(r3.json.error, 'mailbox_inactive');
});

t('unlimited (ttl only, max=0): never auto-clears across many messages', async () => {
  const c = await call(env, 'POST', '/api/mailboxes', { name: 'unlimbox1', ttl_hours: 1 });
  assert.equal(c.json.data.max_messages, 0);
  const addr = 'unlimbox1@mail.qdp.qzz.io';
  for (let i = 0; i < 8; i++) {
    const r = await dep(addr, `m${i}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.auto_cleared, false);
  }
  const row = rowByAddress(db, addr);
  assert.equal(msgCount(db, row.id), 8);
  assert.equal(row.active, 1);
});

t('concurrent inbound to same NEW address must not 500 on UNIQUE(address) [BUG REPRO]', async () => {
  const addr = 'racebox01@mail.qdp.qzz.io';
  const results = await Promise.all([dep(addr, 'c1'), dep(addr, 'c2'), dep(addr, 'c3')]);
  const statuses = results.map((r) => r.status);
  const bad = results.find((r) => r.status !== 200);
  assert.ok(statuses.every((s) => s === 200), `concurrent deposits got ${JSON.stringify(statuses)}: ${String(bad?.text || '').slice(0, 300)}`);
  const row = rowByAddress(db, addr);
  assert.ok(row, 'mailbox created exactly once');
  assert.equal(msgCount(db, row.id), 3, 'all three messages stored');
});

t('concurrent same-name re-create must not 500 on UNIQUE(address) [BUG REPRO]', async () => {
  const req = () => call(env, 'POST', '/api/mailboxes', { name: 'racecreate1', ttl_hours: 1 });
  const results = await Promise.all([req(), req(), req()]);
  const statuses = results.map((r) => r.status);
  const bad = results.find((r) => ![200, 201].includes(r.status));
  assert.ok(!bad, `concurrent creates got ${JSON.stringify(statuses)}: ${String(bad?.text || '').slice(0, 300)}`);
  const rows = db.raw().prepare("SELECT COUNT(*) AS n FROM mailboxes WHERE address = 'racecreate1@mail.qdp.qzz.io'").get();
  assert.equal(rows.n, 1, 'exactly one mailbox row');
  const tokens = new Set(results.map((r) => r.json.data.token));
  assert.equal(tokens.size, 1, 'all responses must agree on one token');
});

await run(cases);