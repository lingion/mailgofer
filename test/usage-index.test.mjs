// RED: getUsage 当日计数用 date(received_at)=date('now') → 弃用索引全表扫;
// /api/emails 按 to_addr 过滤但无 to_addr 索引 → 全表扫。
// 锁: ①当日计数语义正确(今天计入,昨天不计) ②两条查询计划走索引。
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, call, run } from './helpers.mjs';

const db = makeDb();
const env = makeEnv(db);
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

const ADDR = 'usagebox1@mail.qdp.qzz.io';

t('setup: mailbox + one message today + one backdated yesterday', async () => {
  const c = await call(env, 'POST', '/api/mailboxes', { name: 'usagebox1', ttl_hours: 24 });
  assert.equal(c.status, 201);
  const d = await call(env, 'POST', '/api/inbound', { to: ADDR, from: 'a@b.c', subject: 'today', text: 'x' });
  assert.equal(d.status, 200);
  const box = db.raw().prepare('SELECT id FROM mailboxes WHERE address = ?').get(ADDR);
  const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  db.raw().prepare(
    "INSERT INTO messages (mailbox_id, from_addr, to_addr, subject, text_body, received_at) VALUES (?, 'a@b.c', ?, 'yesterday', 'x', ?)"
  ).run(box.id, ADDR, yesterday);
});

t('usage.used_today counts only today (semantic lock)', async () => {
  const r = await call(env, 'GET', '/api/stats');
  assert.equal(r.status, 200);
  assert.equal(r.json.usage.used_today, 1, `used_today: ${r.json.usage.used_today}`);
  assert.equal(r.json.usage.total_usage, 2);
  assert.equal(r.json.usage.remaining_today, 200000 - 1);
});

t('daily-count query plan uses received_at index, no full scan [PERF REPRO]', async () => {
  // 直接对 getUsage 现行 SQL 的当日计数子查询取执行计划(与源码保持同形)。
  // 旧形 date(received_at)=date('now') 弃用索引必红;改为范围扫描后走
  // idx_messages_received_at 才绿。源码若改回 date() 形式,本测试须同步改形,
  // 改形即暴露(评审可见)。
  const src = (await import('node:fs')).readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')
    .split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n'); // 剥离行注释,只扫代码
  const usesDateFn = /date\(received_at\)\s*=\s*date\('now'\)/.test(src);
  assert.ok(!usesDateFn, 'getUsage still uses date(received_at)=date(\'now\') — index-defeating full scan');
  const todayStart = new Date(); todayStart.setUTCHours(0, 0, 0, 0);
  const plan = db.raw().prepare(
    'EXPLAIN QUERY PLAN SELECT COUNT(*) FROM messages WHERE received_at >= ?'
  ).all(todayStart.toISOString());
  const detail = plan.map((r) => r.detail).join(' | ');
  assert.ok(!/SCAN messages\b/.test(detail), `full scan: ${detail}`);
  assert.ok(/idx_messages_received_at/.test(detail), `index not used: ${detail}`);
});

t('to_addr lookup query plan uses to_addr index [PERF REPRO]', async () => {
  const plan = db.raw().prepare(
    'EXPLAIN QUERY PLAN SELECT id FROM messages WHERE to_addr = ? ORDER BY received_at DESC LIMIT 100'
  ).all(ADDR);
  const detail = plan.map((r) => r.detail).join(' | ');
  assert.ok(!/SCAN messages\b/.test(detail), `full scan: ${detail}`);
  assert.ok(/idx_messages_to_addr/.test(detail), `index not used: ${detail}`);
});

t('/api/emails still returns correct messages after index change', async () => {
  const r = await call(env, 'GET', `/api/emails?email=${ADDR}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.data.count, 2);
  assert.equal(r.json.data.emails[0].subject, 'today', 'newest first');
});

await run(cases);