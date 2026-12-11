// RED: 简易 MIME 解析用 part.includes('--') 判闭合标记,
// 任何正文含 "--"(签名分隔符 "-- " 极常见)的 part 被整段丢弃 → 正文为空。
// postal-mime 未安装(package.json 无依赖),走内置 fallback,正是线上路径。
import { strict as assert } from 'node:assert';
import { makeDb, makeEnv, run } from './helpers.mjs';
import worker from '../src/index.js';

const db = makeDb();
const env = makeEnv(db, { FORWARD_TO_EMAIL: '' });
const cases = [];
const t = (name, fn) => cases.push({ name, fn });

function fakeMessage(raw, { to = 'mimebox1@mail.qdp.qzz.io', subject = 'sig test' } = {}) {
  const bytes = new TextEncoder().encode(raw);
  return {
    from: 'sender@example.org',
    to,
    headers: new Map([['message-id', `<${Math.random()}@example.org>`], ['subject', subject]]),
    raw: new Response(bytes).body,
    forward: async () => {}
  };
}

async function deliver(raw, opts) {
  const pending = [];
  await worker.email(fakeMessage(raw, opts), env, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending); // 等 forwardAndStore 真正落库后再断言
}

function latestText(to) {
  const row = db.raw().prepare('SELECT text_body, html_body FROM messages WHERE to_addr = ? ORDER BY id DESC LIMIT 1').get(to);
  return row || null;
}

const ADDR = 'mimebox1@mail.qdp.qzz.io';

t('multipart text part containing "-- " signature must survive [BUG REPRO]', async () => {
  const raw = [
    'From: sender@example.org',
    'To: ' + ADDR,
    'Subject: sig test',
    'Content-Type: multipart/alternative; boundary="BOUND1"',
    '',
    '--BOUND1',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Hello there',
    '-- ',
    'My signature line',
    '--BOUND1',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p>Hello there</p>',
    '--BOUND1--',
    ''
  ].join('\r\n');
  await deliver(raw);
  const row = latestText(ADDR);
  assert.ok(row, 'message stored');
  assert.ok(row.text_body.includes('Hello there'), `text lost: ${JSON.stringify(row.text_body)}`);
  assert.ok(row.text_body.includes('My signature line'), 'signature line lost');
  assert.ok(row.html_body.includes('<p>Hello there</p>'), 'html lost');
});

t('single-part plain text containing dashes must survive', async () => {
  const raw = [
    'From: sender@example.org',
    'To: ' + ADDR,
    'Subject: dashes',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'code: 123456 -- do not share',
    ''
  ].join('\r\n');
  await deliver(raw);
  const row = latestText(ADDR);
  assert.ok(row.text_body.includes('123456'), `text lost: ${JSON.stringify(row.text_body)}`);
});

t('quoted-printable utf-8 body decodes correctly (regression guard)', async () => {
  const raw = [
    'From: sender@example.org',
    'To: ' + ADDR,
    'Subject: qp',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '=E4=BD=A0=E5=A5=BD=EF=BC=8C=E9=AA=8C=E8=AF=81=E7=A0=81 654321',
    ''
  ].join('\r\n');
  await deliver(raw);
  const row = latestText(ADDR);
  assert.ok(row.text_body.includes('你好，验证码 654321'), `qp decode wrong: ${JSON.stringify(row.text_body)}`);
});

t('base64 body decodes correctly (regression guard)', async () => {
  const raw = [
    'From: sender@example.org',
    'To: ' + ADDR,
    'Subject: b64',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from('base64 body 999888', 'utf8').toString('base64'),
    ''
  ].join('\r\n');
  await deliver(raw);
  const row = latestText(ADDR);
  assert.ok(row.text_body.includes('base64 body 999888'), `b64 decode wrong: ${JSON.stringify(row.text_body)}`);
});

await run(cases);