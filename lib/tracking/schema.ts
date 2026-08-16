/**
 * The track schema, as plain strings.
 *
 * Split out of `db.ts` so it carries no `expo-sqlite` import and can therefore be
 * executed by `node:sqlite` in `scripts/track-check.ts`. That test used to hold its
 * own copy of these statements, which is exactly the arrangement where the copy
 * drifts from the original and the test keeps passing against a schema the app does
 * not have.
 */

export const CREATE_SQL = [
  `create table if not exists track_sessions (`,
  `  id                 text primary key,`,
  `  started_at         integer not null,`,
  `  ended_at           integer,`,
  `  status             text not null check (status in ('recording','paused','saved','discarded')),`,
  `  reference_track_id text,`,
  `  name               text,`,
  `  point_count        integer not null default 0,`,
  `  distance_m         real    not null default 0,`,
  `  ascent_m           real    not null default 0,`,
  `  moving_ms          integer not null default 0,`,
  `  last_lat real, last_lng real, last_alt_m real, last_at integer,`,
  `  last_batch_at      integer`,
  `);`,
  `create table if not exists track_points (`,
  `  session_id text    not null references track_sessions(id) on delete cascade,`,
  `  seq        integer not null,`,
  `  at         integer not null,`,
  `  lat        real    not null,`,
  `  lng        real    not null,`,
  `  alt_m      real,`,
  `  acc_m      real,`,
  `  speed_ms   real,`,
  `  moving     integer not null default 1,`,
  `  valid      integer not null default 1,`,
  `  primary key (session_id, seq)`,
  `);`,
  `create index if not exists track_points_session_idx on track_points (session_id, at);`,
].join('\n');

/**
 * Columns added after the schema had already shipped to a device.
 *
 * `create table if not exists` is a no-op against an existing table, so a database
 * already on a phone would silently lack these and every write to them would throw.
 * Each entry is applied only when `pragma table_info` says the column is absent.
 */
export const ADDED_COLUMNS: { table: string; column: string; ddl: string }[] = [
  {
    table: 'track_sessions',
    column: 'last_batch_at',
    ddl: 'alter table track_sessions add column last_batch_at integer',
  },
];
