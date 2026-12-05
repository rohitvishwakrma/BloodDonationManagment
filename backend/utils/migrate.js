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
    { table: 'donation', column: 'deferral_reason', definition: 'VARCHAR(255) NULL' },
    // Whether the donor wants emails about urgent requests nearby
    { table: 'donor', column: 'notify_urgent', definition: 'TINYINT(1) NOT NULL DEFAULT 1' },
    // Each donation_history row is one unit of blood: available, issued
    // (given to a patient), discarded, or expired
    { table: 'donation_history', column: 'status', definition: "VARCHAR(20) NOT NULL DEFAULT 'available'" },
    { table: 'donation_history', column: 'used_at', definition: 'DATETIME NULL' },
    // Set once the bank has been warned this unit expires soon
    { table: 'donation_history', column: 'expiry_alerted', definition: 'TINYINT(1) NOT NULL DEFAULT 0' },
    // Set once the bank has been warned this group is low; cleared when it recovers
    { table: 'inventory', column: 'low_alerted', definition: 'TINYINT(1) NOT NULL DEFAULT 0' },
    // Fewer units than this of a group counts as low
    { table: 'bank', column: 'low_stock_units', definition: 'INT NOT NULL DEFAULT 3' }
];

// Tables added after the first release. Keep in step with schema.sql.
const TABLES = [
    // One-time links to set a new password. Only a hash of the token is kept.
    `CREATE TABLE IF NOT EXISTS password_reset (
        id INT AUTO_INCREMENT PRIMARY KEY,
        account_type VARCHAR(10) NOT NULL,
        account_id INT NOT NULL,
        token_hash CHAR(64) NOT NULL UNIQUE,
        expires_at DATETIME NOT NULL,
        used_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY account (account_type, account_id)
    )`,
    // Urgent requests for blood, posted by patients' families or hospitals.
    // pending -> open (admin approved, donors emailed) -> closed; or rejected.
    `CREATE TABLE IF NOT EXISTS blood_request (
        id INT AUTO_INCREMENT PRIMARY KEY,
        patient_name VARCHAR(100) NOT NULL,
        blood_group VARCHAR(5) NOT NULL,
        units INT NOT NULL,
        hospital VARCHAR(200) NOT NULL,
        state VARCHAR(50) NOT NULL,
        district VARCHAR(50) NOT NULL,
        pin VARCHAR(10) NOT NULL,
        contact_name VARCHAR(100) NOT NULL,
        contact_phone VARCHAR(15) NOT NULL,
        contact_email VARCHAR(100) NOT NULL,
        needed_by DATE NOT NULL,
        note VARCHAR(500) NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        donors_notified INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY status_needed (status, needed_by)
    )`
];

const runMigrations = async () => {
    for (const sql of TABLES) await db.query(sql);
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
