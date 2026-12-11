// 共享测试基建: node:sqlite 模拟 D1,纯本地文件,零网络。
// schema 直接用仓库 schema.sql 原文,不做任何替换 —— schema 本身也是被测对象。
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import worker from '../src/index.js';

class D1Stmt {
  constructor(db, sql) { this.db = db; this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  async first() { return this.db.prepare(this.sql).get(...this.args) ?? null; }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.args);
    return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args) }; }
}

export class D1 {
  constructor(file) { this.db = new DatabaseSync(file); }
  prepare(sql) { return new D1Stmt(this.db, sql); }
  raw() { return this.db; }
}

export function makeDb() {
  const dir = mkdtempSync(join(tmpdir(), 'mgf-test-'));
  const db = new D1(join(dir, 'test.db'));
  db.raw().exec('PRAGMA foreign_keys=ON');
  db.raw().exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return db;
}

export function makeEnv(db, extra = {}) {
  return {
    DB: db,
    MAIL_DOMAIN: 'mail.qdp.qzz.io',
    API_TOKEN: 'localtesttoken123',
    ...extra
  };
}

export async function call(env, method, path, body, headers = {}) {
  const req = new Request(`https://api.test.local${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-api-key': env.API_TOKEN, ...headers },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON (health/frontend) */ }
  return { status: res.status, json, text };
}

export function rowByAddress(db, addr) {
  return db.raw().prepare('SELECT * FROM mailboxes WHERE address = ?').get(addr) ?? null;
}

export function msgCount(db, mailboxId) {
  return db.raw().prepare('SELECT COUNT(*) AS n FROM messages WHERE mailbox_id = ?').get(mailboxId).n;
}

// 极简 runner: 顺序执行,失败计非零退出码
export async function run(cases) {
  let failed = 0;
  for (const { name, fn } of cases) {
    try {
      await fn();
      console.log(`PASS  ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').join('\n      ')}`);
    }
  }
  console.log(`\n${cases.length - failed}/${cases.length} passed`);
  process.exit(failed ? 1 : 0);
}