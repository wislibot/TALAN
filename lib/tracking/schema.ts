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
  // The held baseline a weak-signal stretch is measured from — see MEASURE_ACC_K. It has
  // to outlive a batch because a drive does: a baseline that reset every 15 s would never
  // accumulate the displacement that proves the movement was real.
  `  measure_lat real, measure_lng real, measure_at integer, measure_acc_m real,`,
  `  last_batch_at      integer,`,
  // When the location service last (re)started — the moment the GNSS lock went cold.
  // Null on a row written before the column existed; read as `started_at` then.
  `  service_started_at integer,`,
  // Nullable on purpose: every track recorded before this column existed has no answer,
  // and inventing one is worse than leaving it blank. No `check` here because only this
  // app's own picker writes it — but the SERVER column is constrained (0006), so adding a
  // fifth type to ACTIVITIES without widening that check makes every such track
  // unpublishable. Change both together.
  `  activity           text`,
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
  {
    table: 'track_sessions',
    column: 'activity',
    ddl: 'alter table track_sessions add column activity text',
  },
  {
    table: 'track_sessions',
    column: 'service_started_at',
    ddl: 'alter table track_sessions add column service_started_at integer',
  },
  // Null on a recording that was already open when the app updated. The fold seeds the
  // baseline from the next point it keeps, so such a track measures weak stretches from
  // mid-journey rather than not at all.
  {
    table: 'track_sessions',
    column: 'measure_lat',
    ddl: 'alter table track_sessions add column measure_lat real',
  },
  {
    table: 'track_sessions',
    column: 'measure_lng',
    ddl: 'alter table track_sessions add column measure_lng real',
  },
  {
    table: 'track_sessions',
    column: 'measure_at',
    ddl: 'alter table track_sessions add column measure_at integer',
  },
  {
    table: 'track_sessions',
    column: 'measure_acc_m',
    ddl: 'alter table track_sessions add column measure_acc_m real',
  },
];

/**
 * The extent-and-quality query, exported so a test can execute the shipped string.
 *
 * Kept here rather than inline in `db.ts` for the same reason `CREATE_SQL` is: this
 * module imports nothing from expo, so `scripts/track-check.ts` can run the real SQL
 * against `node:sqlite`. An earlier migration in this feature was silently never
 * applied and would have thrown "no such column" on every batch — SQL that only ever
 * runs on a phone is SQL nobody has checked.
 *
 * `min(case when valid = 1 …)` rather than a `where valid = 1` clause: the counts have
 * to see every row, and one scan is enough for both jobs.
 */
export const EXTENT_SQL = [
  `select min(case when valid = 1 then lng end) as west,`,
  `       min(case when valid = 1 then lat end) as south,`,
  `       max(case when valid = 1 then lng end) as east,`,
  `       max(case when valid = 1 then lat end) as north,`,
  `       count(*) as total,`,
  `       sum(case when valid = 0 then 1 else 0 end) as invalid`,
  `  from track_points`,
  ` where session_id = ?`,
].join('\n');
