// Database access through TypeORM. The company picks PostgreSQL, MySQL or MSSQL in the setup wizard.
// Tables change only through the hand-written migrations of each database; synchronize stays off.
const { DataSource, EntitySchema } = require('typeorm');

// Drivers and migrations are required explicitly so esbuild puts them in the bundle.
const DRIVERS = {
  postgres: () => require('pg'),
  mysql: () => require('mysql2'),
  mssql: () => require('mssql'),
};
const MIGRATIONS = {
  postgres: [require('./migrations/postgres/1734400000000-baslangic')],
  mysql: [require('./migrations/mysql/1734400000000-baslangic')],
  mssql: [require('./migrations/mssql/1734400000000-baslangic')],
};
const DEFAULT_PORTS = { postgres: 5432, mysql: 3306, mssql: 1433 };

const column = (name, type, extra) => ({ name, type, ...extra });
const optional = { nullable: true };

// MSSQL drops milliseconds from plain Date columns, so it gets datetime2 (as in its migration).
const buildEntities = dateType => [
  new EntitySchema({
    name: 'Staff',
    tableName: 'staff',
    columns: {
      id: column('id', String, { primary: true }),
      name: column('name', String),
      active: column('active', Boolean),
      firstSeenAt: column('first_seen_at', dateType),
      lastSeenAt: column('last_seen_at', dateType),
    },
  }),
  new EntitySchema({
    name: 'Card',
    tableName: 'cards',
    columns: {
      id: column('id', Number, { primary: true, generated: 'increment' }),
      title: column('title', String),
      description: column('description', String, optional),
      status: column('status', String),
      position: column('position', Number),
      kind: column('kind', String),
      source: column('source', String),
      fingerprint: column('fingerprint', String, optional),
      occurrenceCount: column('occurrence_count', Number),
      firstSeenAt: column('first_seen_at', dateType),
      lastSeenAt: column('last_seen_at', dateType),
      lastPayload: column('last_payload', String, optional),
      customerInfo: column('customer_info', String, optional),
      assigneeId: column('assignee_id', String, optional),
      createdBy: column('created_by', String, optional),
      createdAt: column('created_at', dateType),
      updatedAt: column('updated_at', dateType),
      resolvedAt: column('resolved_at', dateType, optional),
    },
  }),
  new EntitySchema({
    name: 'CardComment',
    tableName: 'card_comments',
    columns: {
      id: column('id', Number, { primary: true, generated: 'increment' }),
      cardId: column('card_id', Number),
      staffId: column('staff_id', String, optional),
      body: column('body', String),
      createdAt: column('created_at', dateType),
    },
  }),
  new EntitySchema({
    name: 'SupportSession',
    tableName: 'support_sessions',
    columns: {
      id: column('id', Number, { primary: true, generated: 'increment' }),
      code: column('code', String),
      cardId: column('card_id', Number, optional),
      staffId: column('staff_id', String),
      customerInfo: column('customer_info', String, optional),
      startedAt: column('started_at', dateType),
      endedAt: column('ended_at', dateType),
      durationSec: column('duration_sec', Number),
      endedBy: column('ended_by', String),
      detailKey: column('detail_key', String, optional),
    },
  }),
];

let source = null;

// db: { type, host, port, username, password, database }
function createDataSource(db) {
  if (!DRIVERS[db.type]) throw new Error(`Desteklenmeyen veritabanı: ${db.type}`);
  return new DataSource({
    type: db.type,
    driver: DRIVERS[db.type](),
    host: db.host,
    port: Number(db.port) || DEFAULT_PORTS[db.type],
    username: db.username,
    password: db.password,
    database: db.database,
    entities: buildEntities(db.type === 'mssql' ? 'datetime2' : Date),
    migrations: MIGRATIONS[db.type],
    synchronize: false,
    // MySQL 8's default login needs the server's key when the connection has no TLS.
    ...(db.type === 'mysql' && { charset: 'utf8mb4', extra: { allowPublicKeyRetrieval: true } }),
    // Company servers often use self-signed certificates.
    ...(db.type === 'mssql' && { options: { trustServerCertificate: true } }),
  });
}

// Connects and applies pending migrations. Throws if either fails, so the server does not start half-migrated.
async function connect(db) {
  const candidate = createDataSource(db);
  await candidate.initialize();
  try {
    await candidate.runMigrations({ transaction: 'each' });
  } catch (err) {
    await candidate.destroy();
    throw err;
  }
  await source?.destroy();
  source = candidate;
}

async function testConnection(db) {
  const candidate = createDataSource(db);
  await candidate.initialize();
  await candidate.destroy();
}

const repo = name => source.getRepository(name);

module.exports = { connect, testConnection, repo, get source() { return source; } };
