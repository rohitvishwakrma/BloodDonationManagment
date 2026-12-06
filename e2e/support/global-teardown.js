// Deletes everything the browser tests created: every account and record
// named pw-...@example.invalid, from this run or an earlier one that stopped
// before cleaning up.
const fs = require('fs');
const { db } = require('./db');
const { FIXTURES_FILE } = require('./data');

const LIKE = 'pw-%@example.invalid';

module.exports = async () => {
    const [donors] = await db.query('SELECT id FROM donor WHERE email LIKE ?', [LIKE]);
    const donorIds = donors.map((d) => d.id);
    const [bankAdmins] = await db.query('SELECT id FROM bank_admin WHERE username LIKE ?', [LIKE]);
    const bankAdminIds = bankAdmins.map((a) => a.id);
    const [banks] = await db.query('SELECT bank_id FROM bank WHERE Email LIKE ?', [LIKE]);
    const bankIds = banks.map((b) => b.bank_id);

    if (donorIds.length) {
        await db.query("DELETE FROM password_reset WHERE account_type = 'donor' AND account_id IN (?)", [donorIds]);
        await db.query('DELETE FROM donation_history WHERE donor_id IN (?)', [donorIds]);
        await db.query('DELETE FROM donation WHERE donor_id IN (?)', [donorIds]);
        await db.query('DELETE FROM donor WHERE id IN (?)', [donorIds]);
    }
    if (bankAdminIds.length) {
        await db.query("DELETE FROM password_reset WHERE account_type = 'bank' AND account_id IN (?)", [bankAdminIds]);
    }
    if (bankIds.length) {
        await db.query('DELETE FROM donation_history WHERE bank_id IN (?)', [bankIds]);
        await db.query('DELETE FROM donation WHERE bank_id IN (?)', [bankIds]);
        await db.query('DELETE FROM inventory WHERE bank_id IN (?)', [bankIds]);
        await db.query('DELETE FROM bank_admin WHERE bank_id IN (?)', [bankIds]);
        await db.query('DELETE FROM bank WHERE bank_id IN (?)', [bankIds]);
    }
    await db.query('DELETE FROM bank_admin WHERE username LIKE ?', [LIKE]);
    await db.query('DELETE FROM blood_request WHERE contact_email LIKE ?', [LIKE]);
    await db.query('DELETE FROM blood_camp WHERE organizer_email_id LIKE ?', [LIKE]);
    await db.query('DELETE FROM admin WHERE email LIKE ?', [LIKE]);

    await db.end();
    fs.rmSync(FIXTURES_FILE, { force: true });
};
