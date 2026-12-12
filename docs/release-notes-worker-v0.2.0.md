# MailGofer Worker v0.2.0

> Backend hardening release: fresh-database schema fix, inbound authentication, single-mailbox routes, and concurrency safety. The Android client line (v1.4.x) is versioned separately on the `master` branch.

## Fixes

- `schema.sql` primary keys corrected to `INTEGER PRIMARY KEY AUTOINCREMENT`: a database created from the shipped schema now works end to end (previously every insert path failed on a fresh database).
- Single-mailbox detail and delete routes are wired into the router.
- `POST /api/inbound` now requires the management `API_TOKEN` or the target mailbox's own token; anonymous writes get 401. A mailbox token can only write to its own address and never unlocks management endpoints.
- TTL overflow no longer produces a 500; invalid JSON returns a proper 400; error envelopes no longer leak stack traces.
- MIME bodies containing `--` are no longer discarded wholesale.
- Two concurrent mailbox-creation races that produced UNIQUE-constraint 500s are eliminated.
- The send page no longer 401s on load and no longer ships a hardcoded placeholder token.

## Performance

- Daily usage counting uses an indexed range scan; added `idx_messages_to_addr` on `messages(to_addr)`.

## Behavior change

- Inbound webhook callers must present `API_TOKEN` (or the destination mailbox's token). Cloudflare Email Routing delivery is unaffected (it enters through the `email()` handler, not the HTTP webhook).

## Verification

- Tests: `npm test` 9 files, all green (54 cases, each fix landed red-first).
- `wrangler dev --local` smoke: mailbox creation, auth boundaries, TTL, single-mailbox delete.
- Production D1 (`mail_api`) verified on the corrected INTEGER schema; `idx_messages_to_addr` applied additively.
- Deployed worker verified live: `/health` 200, anonymous inbound 401, token-authenticated stats 200.

---

# MailGofer Worker v0.2.0

> 后端加固版本:新建库 schema 修复、入站鉴权、单箱路由接线与并发安全。Android 客户端线(v1.4.x)在 `master` 分支独立版本化。

## 修复

- `schema.sql` 主键改为 `INTEGER PRIMARY KEY AUTOINCREMENT`:按随附 schema 新建的库全链路可用(此前新库所有插入路径失败)。
- 单箱详情与删除路由接入路由器。
- `POST /api/inbound` 现要求管理 `API_TOKEN` 或目标邮箱自身 token;匿名写入返回 401。邮箱 token 只能写入本箱地址,绝不解锁管理端点。
- TTL 溢出不再 500;非法 JSON 返回规范 400;错误信封不再泄漏堆栈。
- 含 `--` 的 MIME 正文不再被整段丢弃。
- 两处并发建箱 UNIQUE 竞态 500 消除。
- 发件页加载不再 401,不再携带硬编码占位 token。

## 性能

- 当日用量计数改索引范围扫描;新增 `messages(to_addr)` 索引 `idx_messages_to_addr`。

## 行为变更

- 入站 webhook 调用方必须携带 `API_TOKEN`(或目标邮箱 token)。Cloudflare Email Routing 投递不受影响(走 `email()` 处理器,不经 HTTP webhook)。

## 验证

- 测试:`npm test` 9 文件全绿(54 用例,每项修复先红后绿)。
- `wrangler dev --local` 冒烟:建箱、鉴权边界、TTL、单箱删除。
- 生产 D1(`mail_api`)核实为修复后的 INTEGER schema;`idx_messages_to_addr` 已增量补齐。
- 线上部署实测:`/health` 200、匿名入站 401、带 token 统计 200。