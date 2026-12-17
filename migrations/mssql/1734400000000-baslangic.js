// First schema: staff, cards, card comments and support sessions.
// MSSQL: nvarchar keeps Turkish text; the filtered unique index lets many cards have no fingerprint.
const UP = [
  `CREATE TABLE staff (
    id nvarchar(200) PRIMARY KEY,
    name nvarchar(200) NOT NULL,
    active bit NOT NULL DEFAULT 1,
    first_seen_at datetime2 NOT NULL,
    last_seen_at datetime2 NOT NULL
  )`,
  `CREATE TABLE cards (
    id int IDENTITY(1,1) PRIMARY KEY,
    title nvarchar(300) NOT NULL,
    description nvarchar(max),
    status nvarchar(20) NOT NULL,
    position int NOT NULL DEFAULT 0,
    kind nvarchar(20) NOT NULL,
    source nvarchar(20) NOT NULL,
    fingerprint nvarchar(64),
    occurrence_count int NOT NULL DEFAULT 1,
    first_seen_at datetime2 NOT NULL,
    last_seen_at datetime2 NOT NULL,
    last_payload nvarchar(max),
    customer_info nvarchar(max),
    assignee_id nvarchar(200) REFERENCES staff(id),
    created_by nvarchar(200),
    created_at datetime2 NOT NULL,
    updated_at datetime2 NOT NULL,
    resolved_at datetime2
  )`,
  `CREATE UNIQUE INDEX cards_fingerprint ON cards (fingerprint) WHERE fingerprint IS NOT NULL`,
  `CREATE INDEX cards_status ON cards (status, position)`,
  `CREATE TABLE card_comments (
    id int IDENTITY(1,1) PRIMARY KEY,
    card_id int NOT NULL REFERENCES cards(id),
    staff_id nvarchar(200),
    body nvarchar(max) NOT NULL,
    created_at datetime2 NOT NULL
  )`,
  `CREATE INDEX card_comments_card ON card_comments (card_id)`,
  `CREATE TABLE support_sessions (
    id int IDENTITY(1,1) PRIMARY KEY,
    code nvarchar(6) NOT NULL,
    card_id int REFERENCES cards(id),
    staff_id nvarchar(200) NOT NULL,
    customer_info nvarchar(max),
    started_at datetime2 NOT NULL,
    ended_at datetime2 NOT NULL,
    duration_sec int NOT NULL,
    ended_by nvarchar(20) NOT NULL,
    detail_key nvarchar(300)
  )`,
  `CREATE INDEX support_sessions_card ON support_sessions (card_id)`,
  `CREATE INDEX support_sessions_started ON support_sessions (started_at)`,
];
const DOWN = ['DROP TABLE support_sessions', 'DROP TABLE card_comments', 'DROP TABLE cards', 'DROP TABLE staff'];

module.exports = class Baslangic1734400000000 {
  name = 'Baslangic1734400000000';
  async up(queryRunner) { for (const sql of UP) await queryRunner.query(sql); }
  async down(queryRunner) { for (const sql of DOWN) await queryRunner.query(sql); }
};
