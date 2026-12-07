import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findCatalog, searchCatalog } from "../src/catalog.ts";

function fixture() {
  const db = new Database(":memory:");
  db.run(`CREATE TABLE local_thread_catalog (
    host_id TEXT, thread_id TEXT, display_title TEXT,
    source_created_at REAL, source_updated_at REAL, source_recency_at REAL,
    source_kind TEXT, missing_candidate INTEGER)`);
  const insert = db.prepare("INSERT INTO local_thread_catalog VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  insert.run("chatgpt:x", "c1", "MCPとSQLite", 1790000000, 1790000100, 1790000100, "chatgpt", 0);
  insert.run("chatgpt:x", "c2", "mcp の設計", 1790000200, 1790000300, 1790000300, "chatgpt", 0);
  insert.run("chatgpt:x", "c3", "MCP 削除済み", 1790000000, 1790000000, 1790000000, "chatgpt", 1);
  insert.run("local", "t1", "MCP の CLI セッション", 1790000000, 1790000500, 1790000500, "cli", 0);
  insert.run("chatgpt:x", "c4", "100%_達成", 1790000000, 1790000000, 1790000000, "chatgpt", 0);
  return db;
}

test("matches chatgpt titles case-insensitively, newest first, excluding missing and non-chatgpt rows", () => {
  expect(searchCatalog(fixture(), "mcp", 20)).toEqual([
    { id: "c2", title: "mcp の設計", created_at: "2026-09-21T14:16:40.000Z", updated_at: "2026-09-21T14:18:20.000Z" },
    { id: "c1", title: "MCPとSQLite", created_at: "2026-09-21T14:13:20.000Z", updated_at: "2026-09-21T14:15:00.000Z" },
  ]);
});

test("requires every whitespace-separated word to match", () => {
  expect(searchCatalog(fixture(), "mcp sqlite", 20).map((c) => c.id)).toEqual(["c1"]);
});

test("treats LIKE wildcards literally", () => {
  expect(searchCatalog(fixture(), "%", 20).map((c) => c.id)).toEqual(["c4"]);
});

test("empty query lists recent chats up to the limit", () => {
  expect(searchCatalog(fixture(), "  ", 2).map((c) => c.id)).toEqual(["c2", "c1"]);
});

test("picks the catalog with the newest chat and skips unusable files", () => {
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  const create = (name: string, updated: number) => {
    const db = new Database(join(dir, name));
    db.run("CREATE TABLE local_thread_catalog (source_kind TEXT, source_updated_at REAL)");
    db.run("INSERT INTO local_thread_catalog VALUES ('chatgpt', ?)", [updated]);
    db.close();
  };
  try {
    expect(findCatalog(dir)).toBe(join(dir, "codex-dev.db"));
    new Database(join(dir, "codex.db")).close();
    create("codex-dev.db", 1790000000);
    expect(findCatalog(dir)).toBe(join(dir, "codex-dev.db"));
    rmSync(join(dir, "codex.db"));
    create("codex.db", 1790000100);
    expect(findCatalog(dir)).toBe(join(dir, "codex.db"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
