import { Database } from "bun:sqlite";
import { join } from "node:path";
import { codexHome } from "./paths.ts";
import { toIso } from "./time.ts";

export type CatalogEntry = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

const NEWEST_CHAT = "SELECT MAX(source_updated_at) AS newest FROM local_thread_catalog WHERE source_kind = 'chatgpt'";

// App builds differ in which file they write, and a stale one can be left behind: use the one with the newest chat.
export function findCatalog(dir = join(codexHome(), "sqlite")): string {
  let best = join(dir, "codex-dev.db");
  let bestTime = -Infinity;
  for (const name of ["codex.db", "codex-dev.db"]) {
    const path = join(dir, name);
    try {
      const db = new Database(path, { readonly: true });
      try {
        const newest = db.query<{ newest: number | null }, []>(NEWEST_CHAT).get()?.newest;
        if (typeof newest === "number" && newest > bestTime) [best, bestTime] = [path, newest];
      } finally {
        db.close();
      }
    } catch {
      // Missing, unreadable or without a catalog table: try the next one.
    }
  }
  return best;
}

// ChatGPT Desktop keeps writing to this DB (WAL), so open it read-only and never write.
export function openCatalog(path = findCatalog()) {
  return new Database(path, { readonly: true });
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function searchCatalog(db: Database, query: string, limit: number): CatalogEntry[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const where = words.map(() => "AND display_title LIKE ? ESCAPE '\\'").join(" ");
  const rows = db
    .query<
      { thread_id: string; display_title: string; source_created_at: number; source_updated_at: number },
      (string | number)[]
    >(
      `SELECT thread_id, display_title, source_created_at, source_updated_at
       FROM local_thread_catalog
       WHERE source_kind = 'chatgpt' AND missing_candidate = 0 ${where}
       ORDER BY source_recency_at DESC, source_created_at DESC
       LIMIT ?`,
    )
    .all(...words.map((w) => `%${escapeLike(w)}%`), limit);
  return rows.map((r) => ({
    id: r.thread_id,
    title: r.display_title,
    created_at: toIso(r.source_created_at),
    updated_at: toIso(r.source_updated_at),
  }));
}
