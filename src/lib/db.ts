import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

const MIGRATIONS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS items (
     id TEXT PRIMARY KEY NOT NULL,
     serial INTEGER NOT NULL,
     name TEXT NOT NULL,
     category TEXT NOT NULL,
     rarity TEXT,
     rarity_score INTEGER,
     reasoning TEXT,
     flavor_text TEXT,
     stat_age INTEGER,
     stat_craft INTEGER,
     stat_condition INTEGER,
     stat_uniqueness INTEGER,
     rating_status TEXT NOT NULL,
     splat_uri TEXT NOT NULL,
     up_axis TEXT NOT NULL DEFAULT '+Y',
     thumb_uri TEXT,
     frames_json TEXT,
     is_demo INTEGER NOT NULL DEFAULT 0,
     demo_slug TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS jobs (
     id TEXT PRIMARY KEY NOT NULL,
     state TEXT NOT NULL,
     provider TEXT NOT NULL,
     source TEXT NOT NULL,
     video_uri TEXT NOT NULL,
     remote_id TEXT,
     frames_json TEXT,
     splat_uri TEXT,
     item_id TEXT,
     error TEXT,
     attempts INTEGER NOT NULL DEFAULT 0,
     next_attempt_at INTEGER NOT NULL DEFAULT 0,
     progress REAL NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS mock_jobs (
     id TEXT PRIMARY KEY NOT NULL,
     created_at INTEGER NOT NULL,
     duration_ms INTEGER NOT NULL,
     sample TEXT NOT NULL
   );`,
  `DROP TABLE IF EXISTS mock_jobs;
   DROP TABLE IF EXISTS jobs;
   CREATE TABLE jobs (
     id TEXT PRIMARY KEY NOT NULL,
     state TEXT NOT NULL,
     source TEXT NOT NULL,
     scan_dir TEXT NOT NULL,
     image_count INTEGER NOT NULL DEFAULT 0,
     isolated INTEGER NOT NULL DEFAULT 0,
     frames_json TEXT,
     trainer TEXT NOT NULL,
     server_url TEXT,
     splat_uri TEXT,
     item_id TEXT,
     error TEXT,
     attempts INTEGER NOT NULL DEFAULT 0,
     next_attempt_at INTEGER NOT NULL DEFAULT 0,
     progress REAL NOT NULL DEFAULT 0,
     stage TEXT,
     restarts INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );`,
];

let opening: Promise<SQLiteDatabase> | null = null;

async function migrate(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const current = row?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]!);
      await db.execAsync(`PRAGMA user_version = ${version + 1};`);
    });
  }
}

async function open(name: string) {
  const db = await openDatabaseAsync(name);
  await migrate(db);
  return db;
}

export function getDb(name = 'gotcha.db'): Promise<SQLiteDatabase> {
  opening ??= open(name);
  return opening;
}
