const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { generateTempPassword } = require('../utils/helpers');

// Called when the admin accepts a bank. A bank sets its own password when it
// registers, so normally there is nothing to do and this returns null.
// A bank that registered before that has no login yet: it gets a one-time
// password, returned here so the admin can pass it on (only its hash is stored),
// and must choose its own password when it first logs in.
const ensureBankLogin = async (bank) => {
    const [rows] = await db.query('SELECT id FROM bank_admin WHERE bank_id = ?', [bank.bank_id]);
    if (rows.length > 0) return null;

    const tempPassword = generateTempPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 10);
    await db.query(
        `INSERT INTO bank_admin (username, password, bank_id, must_change_password) VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE password = VALUES(password), bank_id = VALUES(bank_id), must_change_password = 1`,
        [bank.Email, hashedPassword, bank.bank_id]);
    return tempPassword;
};

// Admin "Reset password": gives the bank a new one-time password (creating its
// login if it has none) and returns it so the admin can pass it on.
// The old password stops working at once; only the hash is stored.
// The bank must choose a new password the next time it logs in.
const resetBankPassword = async (bank) => {
    const tempPassword = generateTempPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 10);
    const [result] = await db.query(
        'UPDATE bank_admin SET password = ?, must_change_password = 1 WHERE bank_id = ?',
        [hashedPassword, bank.bank_id]);
    if (result.affectedRows === 0) {
        await db.query(
            `INSERT INTO bank_admin (username, password, bank_id, must_change_password) VALUES (?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE password = VALUES(password), bank_id = VALUES(bank_id), must_change_password = 1`,
            [bank.Email, hashedPassword, bank.bank_id]);
    }
    const [rows] = await db.query('SELECT username FROM bank_admin WHERE bank_id = ?', [bank.bank_id]);
    return { username: rows[0]?.username || bank.Email, tempPassword };
};

// Get bank admin by username
const getBankAdminByUsername = async (username) => {
    const [rows] = await db.query('SELECT * FROM bank_admin WHERE username = ?', [username]);
    return rows[0];
};

// Get bank admin by bank ID
const getBankAdminByBankId = async (bankId) => {
    const [rows] = await db.query('SELECT * FROM bank_admin WHERE bank_id = ?', [bankId]);
    return rows[0];
};

// Create bank admin
const createBankAdmin = async (username, hashedPassword, bankId) => {
    const [result] = await db.query(
        'INSERT INTO bank_admin (username, password, bank_id) VALUES (?, ?, ?)',
        [username, hashedPassword, bankId]
    );
    return result.insertId;
};

// Update bank admin password
const updateBankAdminPassword = async (bankId, hashedPassword) => {
    const [result] = await db.query(
        'UPDATE bank_admin SET password = ?, must_change_password = 0 WHERE bank_id = ?',
        [hashedPassword, bankId]
    );
    return result.affectedRows;
};

// Delete bank admin
const deleteBankAdmin = async (bankId) => {
    const [result] = await db.query('DELETE FROM bank_admin WHERE bank_id = ?', [bankId]);
    return result.affectedRows;
};

module.exports = {
    ensureBankLogin,
    resetBankPassword,
    getBankAdminByUsername,
    getBankAdminByBankId,
    createBankAdmin,
    updateBankAdminPassword,
    deleteBankAdmin
};