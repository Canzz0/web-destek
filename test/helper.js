// Tests run against a real database: TEST_DB=postgres|mysql|mssql (default postgres).
// Connection settings come from DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME.
const db = require('../db');

const type = process.env.TEST_DB || 'postgres';
const DEFAULT_USERS = { postgres: 'postgres', mysql: 'root', mssql: 'sa' };
const dbConfig = {
  type,
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT,
  username: process.env.DB_USER || DEFAULT_USERS[type],
  password: process.env.DB_PASSWORD || (type === 'mssql' ? 'Test_12345' : 'test'),
  database: process.env.DB_NAME || 'webdestek',
};

// MSSQL containers start without a database, so it is created first.
async function createMssqlDatabase() {
  const sql = require('mssql');
  const pool = await sql.connect({ server: dbConfig.host, port: Number(dbConfig.port) || 1433, user: dbConfig.username, password: dbConfig.password, options: { trustServerCertificate: true } });
  await pool.query(`IF DB_ID('${dbConfig.database}') IS NULL CREATE DATABASE ${dbConfig.database}`);
  await pool.close();
}

// Connects (running migrations) and empties the tables.
async function freshDatabase() {
  if (type === 'mssql') await createMssqlDatabase();
  await db.connect(dbConfig);
  for (const table of ['support_sessions', 'card_comments', 'cards', 'staff']) await db.source.query(`DELETE FROM ${table}`);
}

module.exports = { dbConfig, freshDatabase, db };
