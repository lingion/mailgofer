CREATE TABLE IF NOT EXISTS mailboxes (
  -- INTEGER 自增主键: INSERT 不提供 id,由 SQLite 分配;
  -- 代码依赖 meta.last_row_id 与整型 id(客户端 get_cf_email_detail(int))。
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  address TEXT NOT NULL UNIQUE,
  token TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  max_messages INTEGER NOT NULL DEFAULT 5
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mailbox_id TEXT NOT NULL,
  external_id TEXT,
  from_addr TEXT,
  to_addr TEXT,
  subject TEXT,
  text_body TEXT,
  html_body TEXT,
  raw_json TEXT,
  received_at TEXT NOT NULL,
  FOREIGN KEY(mailbox_id) REFERENCES mailboxes(id)
);

CREATE INDEX IF NOT EXISTS idx_messages_mailbox_id ON messages(mailbox_id);
CREATE INDEX IF NOT EXISTS idx_messages_received_at ON messages(received_at);
-- /api/emails?email=... 与 /api/emails/clear 按 to_addr 过滤;
-- usage 的当日计数按 received_at 范围扫描(替代 date() 全表扫)。
CREATE INDEX IF NOT EXISTS idx_messages_to_addr ON messages(to_addr);

CREATE TABLE IF NOT EXISTS sent_messages (
  -- 此表 INSERT 显式提供字符串 id(sent_xxx),保持 TEXT 主键。
  id TEXT PRIMARY KEY,
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  subject TEXT,
  text_body TEXT,
  html_body TEXT,
  provider TEXT,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'sent',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sent_from ON sent_messages(from_address);
CREATE INDEX IF NOT EXISTS idx_sent_created ON sent_messages(created_at);
