const db = require('../config/db');

// Columns added after the first release. schema.sql only creates missing
// tables (CREATE TABLE IF NOT EXISTS), so existing databases, such as the one
// on Railway, get new columns here when the server starts.
const COLUMNS = [
    {
        table: 'bank_admin',
        column: 'must_change_password',
        definition: 'TINYINT(1) NOT NULL DEFAULT 0 AFTER role'
    },
    // The donor's health answers when asking to donate
    { table: 'donation', column: 'self_check', definition: 'JSON NULL' },
    // The bank's readings before the donation
    { table: 'donation', column: 'screening', definition: 'JSON NULL' },
    // Why the bank turned the donor away, when status is 'deferred'
    { table: 'donation', column: 'deferral_reason', definition: 'VARCHAR(255) NULL' }
];

const runMigrations = async () => {
    for (const { table, column, definition } of COLUMNS) {
        const [rows] = await db.query(
            `SELECT 1 FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
            [table, column]);
        if (rows.length === 0) {
            await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
            console.log(`Migration: added ${table}.${column}`);
        }
    }
};

module.exports = { runMigrations };
