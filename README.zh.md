<p align="center">
  <a href="https://img.shields.io/github/stars/lingion/mailgofer?style=for-the-badge&logo=github&color=FFD700"><img src="https://img.shields.io/github/stars/lingion/mailgofer?style=for-the-badge&logo=github&color=FFD700" alt="Stars"></a>
  <a href="https://github.com/lingion/mailgofer/network/members"><img src="https://img.shields.io/github/forks/lingion/mailgofer?style=for-the-badge&logo=github&color=8B5CF6" alt="Forks"></a>
  <a href="https://github.com/lingion/mailgofer/issues"><img src="https://img.shields.io/github/issues/lingion/mailgofer?style=for-the-badge&logo=github&color=EF4444" alt="Issues"></a>
  <a href="https://github.com/lingion/mailgofer/blob/main/LICENSE"><img src="https://img.shields.io/github/license/lingion/mailgofer?style=for-the-badge&logo=github&color=10B981" alt="License"></a>
  <br>
  <a href="https://github.com/lingion/mailgofer/commits/main"><img src="https://img.shields.io/github/last-commit/lingion/mailgofer?style=flat-square" alt="Last commit"></a>
  <img src="https://img.shields.io/badge/runtime-Cloudflare%20Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white" alt="CF Workers">
  <img src="https://img.shields.io/badge/storage-Cloudflare%20D1-FF7043?style=flat-square&logo=cloudflare&logoColor=white" alt="D1">
  <img src="https://img.shields.io/badge/lang-JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JS">
  <a href="README.md"><img src="https://img.shields.io/badge/README-English-0078D4?style=flat-square" alt="English"></a>
</p>

<h1 align="center">MailGofer</h1>

<p align="center">
  套在 Cloudflare Workers + D1 上的邮件 API 后端。<br>
  Webhook 收发。不需要域名。给你的脚本和 Agent 用的，不是给人打开浏览器看的。
</p>

---

## MailGofer 是什么？

市面上叫「临时邮箱」的东西都是人用的：打开一个网页，点生成，复制地址，在浏览器里刷新收件。

MailGofer 不是这个东西。

MailGofer 是一套 HTTP API。你跑在自己的 Cloudflare 账号里，用它给 Claude Code 接个收信函数，给 GitHub Actions 跑完测试之后投一份报告到可查询的地址，或者在注册脚本里随手起一个带 TTL 的邮箱收验证码。

- **核心就是一条 webhook**：`POST /api/inbound` 丢一封邮件进去，`GET /api/emails?email=...` 读回来。没了。
- **不要域名、不要 MX 记录、不要 SMTP**：邮箱地址 (`xxx@mail.<你的域名>`) 只是 D1 里的一行字符串。域名那部分不需要真实存在。
- **免费层级完全够用**：每天 10 万次请求、500 万次 D1 读取——个人用途根本撞不到上限。
- **一条命令部署**：`wrangler deploy`。没有构建步骤，没有 npm 依赖。
- **API 优先**：Bearer token 鉴权，JSON 进出——5 分钟接入任何 AI Agent 的工具循环。

---

## 适合谁？

| 你想干什么... | 方案 |
|-------------|------|
| 随手打开网页，收个验证码就关 | 找任意一个临时邮箱网站（✗ — 它们都没有 API） |
| 让 CI 脚本 POST 一条消息进来，用 API 轮询读回去 | MailGofer — ✓ |
| 给 AI Agent 里的 tool function 接上收信能力 | MailGofer — ✓ |
| 有一个自己完全控制、不存在月账单的邮件 API 端点 | MailGofer — ✓ |

---

## 仓库结构

| 组件 | 用途 |
|---|---|
| `src/index.js` | 主 worker——`POST /api/inbound` 与邮箱查询 API |
| `schema.sql` | D1 数据库结构（mailboxes / messages） |
| `wrangler.toml` | Worker 配置——部署前必须替换占位符 |
| `cloudflare_mail_client.py` | 可选 Python 客户端 |
| `LICENSE` | GNU GPL-3.0 |
| `README.md` | English documentation |
| `README.zh.md` | 中文文档（本文件） |

---

## 技术栈

| 层 | 选型 |
|---|---|
| 运行时 | Cloudflare Workers（V8 isolates） |
| 存储 | Cloudflare D1（SQLite） |
| 入站（核心） | HTTP webhook |
| 入站（可选） | Cloudflare Email Routing |
| 发件（可选） | Resend HTTP API |
| 鉴权 | Bearer token / `x-api-key` / `?api_key=<API_TOKEN>` |
| 客户端（可选） | Python 3（`requests`） |

worker 没有 Node 依赖，没有构建步骤。`wrangler deploy` 就是唯一要敲的命令。

---

## 快速开始

### 1. 准备

- 一个 Cloudflare 账号（免费版即可）
- `wrangler` CLI：`npm i -g wrangler`
- Node.js 18+
- 核心 webhook 路径不需要域名。默认的 `*.workers.dev` 路由足以满足个人使用。

### 2. 克隆与安装

```bash
git clone https://github.com/lingion/mailgofer.git
cd mailgofer
npm install
```

### 3. 创建 D1 数据库

```bash
wrangler d1 create mail_api
# 将打印的 `database_id` 填入 wrangler.toml
wrangler d1 execute mail_api --remote --file=./schema.sql
```

### 4. 配置 `wrangler.toml`

唯一必需的设置是 `API_TOKEN`。请以 Worker 加密 secret 方式设置，切勿写成明文变量。其余变量均为可选，对应下文某一可选扩展。

```toml
# 最小配置——替换 <your-d1-database-id>：
name = "mailgofer"
main = "src/index.js"
compatibility_date = "2026-03-22"

[[d1_databases]]
binding = "DB"
database_name = "mail_api"
database_id = "<your-d1-database-id>"

```

生成一个 token 并存为加密 secret（运行时通过 `env.API_TOKEN` 读取）：

```bash
openssl rand -hex 32
npx wrangler secret put API_TOKEN   # 按提示粘贴 token
```

自定义域名路由仅在使用 Email Routing 扩展时才需要（见下文）。

### 5. 部署

```bash
wrangler deploy
```

### 6. 烟雾测试

```bash
# 健康检查
curl https://<your-worker>.<your-subdomain>.workers.dev/health

# 生成 mailbox（可选——webhook 接受任意地址）
curl -X POST https://<your-worker>.<your-subdomain>.workers.dev/api/generate-email \
  -H 'x-api-key: <API_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"prefix":"task_demo01","label":"注册测试","ttl_hours":24}'

# 通过 webhook 存入一封邮件
curl -X POST https://<your-worker>.<your-subdomain>.workers.dev/api/inbound \
  -H 'x-api-key: <API_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "from":    "noreply@example.org",
    "to":      "task_demo01@mail.<your-domain>",
    "subject": "验证你的账号",
    "text":    "点击链接验证..."
  }'

# 读回
curl 'https://<your-worker>.<your-subdomain>.workers.dev/api/emails?email=task_demo01@mail.<your-domain>' \
  -H 'x-api-key: <API_TOKEN>'
```

---

## API 参考

所有接口需要鉴权，三选一：

- `Authorization: Bearer <API_TOKEN>`
- `x-api-key: <API_TOKEN>`
- `?api_key=<API_TOKEN>`

两个例外：`GET /health`（纯文本 `OK`，免鉴权）和 `GET /` / `/index.html`（静态发件页——页面不含数据与凭据，真正的闸门在 `/api/send`，页面通过密码输入框向你要 API token）。

`POST /api/inbound` 额外接受**邮箱 token**（创建邮箱时返回的 `token`），三通道任意——但仅当 payload 的 `to` 等于该邮箱自身地址。邮箱 token 不能写入其他地址，也不能访问任何管理端点。匿名 inbound 写入返回 401。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/health` | 健康检查。返回纯文本 `OK`（content-type text/plain，非 JSON），免鉴权 |
| GET | `/` 或 `/index.html` | 静态发件页（HTML），免鉴权；通过密码输入框向你要 API token |
| POST | `/api/generate-email` | 创建 mailbox 记录。与 `POST /api/mailboxes` 同一 handler |
| POST | `/api/send` | 通过 Resend 发件（需 `RESEND_API_KEY`，未配置返回 500；`from` 域必须等于 `ROOT_MAIL_DOMAIN` 或其子域，否则 400 `from_domain_not_allowed`） |
| GET | `/api/mailboxes` | 列出所有 mailbox |
| GET | `/api/mailboxes/:id` | 按数字 id 或完整地址读取单个 mailbox（不存在返回 404 `mailbox_not_found`） |
| DELETE | `/api/mailboxes/:id` | 删除 mailbox 并清空其全部邮件 |
| GET | `/api/mailboxes/:id/messages` | 列出 mailbox 下的邮件 |
| GET | `/api/mailboxes/:id/messages/:msg_id` | 读取单封邮件 |
| POST | `/api/mailboxes/:id/refresh` | 清空全部邮件、重新激活、重置 TTL（缺省约束沿用旧值） |
| GET | `/api/emails?email=...` | 按地址列出邮件 |
| GET | `/api/email/:id` | 按 id 读取单封 |
| DELETE | `/api/email/:id` | 删除单封 |
| DELETE | `/api/emails/clear?email=...` | 清空某地址下的所有邮件 |
| GET | `/api/stats` | mailbox 与邮件计数 |
| POST | `/api/inbound` | Webhook——将邮件存入 D1。需要 `API_TOKEN` 或目标邮箱自身的 token（见上方鉴权说明）；匿名写入返回 401 |

### POST /api/inbound

```bash
curl -X POST https://<your-worker>.<your-subdomain>.workers.dev/api/inbound \
  -H 'x-api-key: <API_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "from":    "alice@example.org",
    "to":      "task_demo01@mail.<your-domain>",
    "subject": "验证你的账号",
    "text":    "点击链接验证...",
    "html":    "<a href=\"...\">验证</a>"
  }'
```

请求字段（仅 `to` 必填）：

| 字段 | 别名 | 说明 |
|---|---|---|
| `to` | `to_addr`, `recipient` | 目标 mailbox 地址。字符串或数组；取首个元素。 |
| `from` | `from_addr` | 发件人。字符串或数组；取首个元素。 |
| `subject` | — | 邮件主题。 |
| `text` | `text_body`, `body` | 纯文本正文。 |
| `html` | `html_body` | HTML 正文。 |
| `id` | `external_id` | 可选的外部消息 id，用于关联。 |

若 `to` 在 D1 中无对应 mailbox，worker 会创建一个（默认：10 分钟 TTL、5 封收件上限）。该自动建箱路径要求管理 `API_TOKEN`；邮箱 token 只对已存在的自身地址有效。

### POST /api/generate-email

```bash
curl -X POST https://<your-worker>.<your-subdomain>.workers.dev/api/generate-email \
  -H 'x-api-key: <API_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"prefix":"task_demo01","label":"注册测试","ttl_hours":24}'
```

| 字段 | 规则 |
|---|---|
| `prefix` / `name` | 可选。若提供须匹配 `^[a-z0-9_-]{6,40}$`。 |
| `address` / `email` | 可选。完整地址 `local@domain`，优先级高于 prefix+domain。 |
| `subdomain` | 可选。生成 `subdomain.<根域>`。 |
| `domain` / `email_domain` | 可选。必须是根域或其子域；否则 400 `domain_not_allowed`。 |
| `label` | 可选的自由标签。 |
| `ttl_hours` | 有效期（小时），优先于 `ttl_minutes`。须为有限正数；总时长上限 100 年，违规 400 `invalid_ttl`。 |
| `ttl_minutes` | 有效期（分钟）；`ttl_hours` 未给时生效。校验规则同 `ttl_hours`。 |
| `max_messages` | 收件上限；到上限后自动清空并停用。`<= 0` 或缺省表示无限收信（永不自动清空）。 |

**约束规则**：`ttl_hours` / `ttl_minutes` / `max_messages` 至少一项 > 0，否则 400 `constraint_required`。没有隐式默认值。只给 TTL 则不按封数清空；只给 `max_messages` 则永不过期。

**同名重建**：同名活跃邮箱已存在时，本次请求的约束绝对权威——`expires_at` 与 `max_messages` 按本次请求重写（缺 TTL 即永不过期，缺上限即无限收信），`created_at` 重置为当前时间，token 与既有邮件保留。已过期或已停用的邮箱则清空重建（201）。

`POST /api/generate-email` 与 `POST /api/mailboxes` 同一 handler，响应一致：`{ success, data: { id, mailbox_id, email, address, domain, subdomain, token, label, created_at, expires_at, active, max_messages }, usage }`。

该接口用于创建带元数据的 mailbox 记录。它不是接收邮件的前置条件——webhook 接受任意地址。

### GET 接口

```bash
# 某地址下的邮件
curl 'https://<your-worker>.<your-subdomain>.workers.dev/api/emails?email=task_demo01@mail.<your-domain>' \
  -H 'x-api-key: <API_TOKEN>'

# 按 id 取单封
curl 'https://<your-worker>.<your-subdomain>.workers.dev/api/email/<message_id>' \
  -H 'x-api-key: <API_TOKEN>'

# 所有 mailbox
curl 'https://<your-worker>.<your-subdomain>.workers.dev/api/mailboxes' -H 'x-api-key: <API_TOKEN>'

# 统计
curl 'https://<your-worker>.<your-subdomain>.workers.dev/api/stats' -H 'x-api-key: <API_TOKEN>'
```

`GET /api/mailboxes` 返回 `{ success, data: { mailboxes: [...] }, usage }`。每项含 `id, address, token, label, created_at, expires_at, active, max_messages, mailbox_id, domain, subdomain`。最多 200 条，按 `created_at DESC`（最新在前）。

### DELETE 接口

```bash
# 删除单封
curl -X DELETE 'https://<your-worker>.<your-subdomain>.workers.dev/api/email/<message_id>' \
  -H 'x-api-key: <API_TOKEN>'

# 清空某地址下所有邮件
curl -X DELETE 'https://<your-worker>.<your-subdomain>.workers.dev/api/emails/clear?email=<addr>@mail.<your-domain>' \
  -H 'x-api-key: <API_TOKEN>'
```

---

## 可选扩展

webhook 路径独立于以下三项。需要时启用即可。

### 扩展 A — 通过 Email Routing 接收真实 SMTP

使 worker 能够接收真实 SMTP 服务器投递到 `xxx@mail.<你的域名>` 的邮件。

1. 将域名添加到 Cloudflare，且 DNS 已在 CF 托管。
2. 在 `wrangler.toml` 中加入路由：
   ```toml
   [[routes]]
   pattern = "api.<你的域名>/*"
   zone_name = "<你的域名>"
   ```
3. 设置 `[vars] MAIL_DOMAIN = "mail.<你的域名>"`。
4. 在 Cloudflare 控制台对应 zone 下：**Email → Email Routing → Enable**，然后添加 catch-all 路由 `*@mail.<你的域名>` → **Send to Worker** → `mailgofer`。

真实 SMTP 投递的消息由 Cloudflare 分发给 worker，并经与 webhook 相同的路径写入 D1。

### 扩展 B — 转发到真实邮箱

在 `wrangler.toml` 中：

```toml
[vars]
FORWARD_TO_EMAIL = "you@gmail.com"
```

worker 读取该变量并将其作为每封入站邮件副本的目标地址。副本的实际投递由 worker 代码中接入的转发器完成；该变量只声明目标地址。

### 扩展 C — 通过 Resend 发件

添加第三个路由 `send.<你的域名>` 并设置 Resend API key：

```toml
[vars]
RESEND_API_KEY = "***"
```

```bash
curl -X POST https://send.<你的域名>/api/send \
  -H 'x-api-key: <API_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{
    "from":    "task_demo01@mail.<你的域名>",
    "to":      "bob@example.org",
    "subject": "你好",
    "text":    "通过 MailGofer 发送"
  }'
```

`from` 只须位于允许的根域（或其子域）之下，不要求是已注册的 mailbox——留空则自动生成临时地址。域名需具备合法的 SPF/DKIM 记录以保证送达率。

---

## 配置参考

| 变量 | 是否必需 | 用途 |
|---|---|---|
| `API_TOKEN` | 是 | API Bearer token。通过 `wrangler secret put API_TOKEN` 设置——切勿明文写入 `wrangler.toml`。 |
| `MAIL_DOMAIN` | 否 | 生成 mailbox 地址时使用的展示域名，不参与路由。 |
| `FORWARD_TO_EMAIL` | 否 | 转发副本的目标地址。扩展 B。 |
| `RESEND_API_KEY` | 否 | 发件服务商 key。扩展 C。 |

---

## 成本与配额

worker 完全跑在 Cloudflare 免费额度内：

| 资源 | 免费额度 |
|---|---|
| Workers 请求 | 100,000 / 天 |
| D1 读 | 5,000,000 / 天 |
| D1 写 | 100,000 / 天 |
| Email Routing 邮件 | 按目标地址限速；Cloudflare 现行 limits 页（2026-06 更新）已不再公布固定每日数字（旧文档为 25/min、100/天/目标地址），以控制台实际显示为准（仅扩展 A） |

鉴权只能挡住不持有 token 的请求，挡不住 token 被泄露或分享。不要把 worker URL 公开出去——一旦被人刷满免费配额，这个部署就连你自己也用不了了。

---

## 仓库规则

`lingion/mailgofer` 是这个项目的唯一上游。不要以镜像或 fork 作为主入口。所有改动都在这里合并。

---

## 文档

- `README.md` — English documentation
- `README.zh.md` — 中文文档（本文件）
- `RESEND_SETUP.md` — 历史性 Resend / 发件配置说明
- `schema.sql` — D1 数据库结构参考

---

## 许可证

GNU 通用公共许可证 v3.0。详见 [LICENSE](./LICENSE)。

你可以随便用、改、再分发，包括商业用途。前提是衍生作品同样以 GPL-3.0 授权，并且保留版权声明。没有任何担保。

---

## 贡献

PR 往 <https://github.com/lingion/mailgofer> 发。提交即表示你同意以 GPL-3.0 授权你的贡献。
