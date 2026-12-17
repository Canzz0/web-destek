// First schema: staff, cards, card comments and support sessions.
const UP = [
  `CREATE TABLE staff (
    id varchar(200) PRIMARY KEY,
    name varchar(200) NOT NULL,
    active tinyint(1) NOT NULL DEFAULT 1,
    first_seen_at datetime(3) NOT NULL,
    last_seen_at datetime(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE cards (
    id int AUTO_INCREMENT PRIMARY KEY,
    title varchar(300) NOT NULL,
    description mediumtext,
    status varchar(20) NOT NULL,
    position int NOT NULL DEFAULT 0,
    kind varchar(20) NOT NULL,
    source varchar(20) NOT NULL,
    fingerprint varchar(64),
    occurrence_count int NOT NULL DEFAULT 1,
    first_seen_at datetime(3) NOT NULL,
    last_seen_at datetime(3) NOT NULL,
    last_payload mediumtext,
    customer_info mediumtext,
    assignee_id varchar(200) REFERENCES staff(id),
    created_by varchar(200),
    created_at datetime(3) NOT NULL,
    updated_at datetime(3) NOT NULL,
    resolved_at datetime(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE UNIQUE INDEX cards_fingerprint ON cards (fingerprint)`,
  `CREATE INDEX cards_status ON cards (status, position)`,
  `CREATE TABLE card_comments (
    id int AUTO_INCREMENT PRIMARY KEY,
    card_id int NOT NULL REFERENCES cards(id),
    staff_id varchar(200),
    body mediumtext NOT NULL,
    created_at datetime(3) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE INDEX card_comments_card ON card_comments (card_id)`,
  `CREATE TABLE support_sessions (
    id int AUTO_INCREMENT PRIMARY KEY,
    code varchar(6) NOT NULL,
    card_id int REFERENCES cards(id),
    staff_id varchar(200) NOT NULL,
    customer_info mediumtext,
    started_at datetime(3) NOT NULL,
    ended_at datetime(3) NOT NULL,
    duration_sec int NOT NULL,
    ended_by varchar(20) NOT NULL,
    detail_key varchar(300)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE INDEX support_sessions_card ON support_sessions (card_id)`,
  `CREATE INDEX support_sessions_started ON support_sessions (started_at)`,
];
const DOWN = ['DROP TABLE support_sessions', 'DROP TABLE card_comments', 'DROP TABLE cards', 'DROP TABLE staff'];

module.exports = class Baslangic1734400000000 {
  name = 'Baslangic1734400000000';
  async up(queryRunner) { for (const sql of UP) await queryRunner.query(sql); }
  async down(queryRunner) { for (const sql of DOWN) await queryRunner.query(sql); }
};
