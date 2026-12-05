// "Forgot password" for donors and blood banks.
//
// A request makes a random one-time token, keeps only its SHA-256 hash, and
// emails a link holding the token. The link works once, for 30 minutes, and
// a newer link replaces older ones. Admins are not covered: another admin
// resets them, as for banks today.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { sendMail } = require('./mailer');

const LINK_MINUTES = 30;
const TYPES = ['donor', 'bank'];

const hash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Where the reset page lives: FRONTEND_URL, else the first allowed CORS
// origin (the deployed frontend), else the local dev server.
const frontendUrl = () => (
    process.env.FRONTEND_URL ||
    (process.env.CORS_ORIGIN || '').split(',')[0].trim() ||
    'http://localhost:5173'
).replace(/\/+$/, '');

// The account to reset for this email, or null: [id, name, email]
const findAccount = async (type, email) => {
    if (type === 'donor') {
        const [[row]] = await db.query('SELECT id, name, email FROM donor WHERE email = ?', [email]);
        return row ? { id: row.id, name: row.name, email: row.email } : null;
    }
    // A bank logs in with its email as username, and only once accepted
    const [[row]] = await db.query(
        `SELECT a.id, b.Blood_Bank_Name AS name, a.username AS email
         FROM bank_admin a JOIN bank b ON b.bank_id = a.bank_id
         WHERE a.username = ? AND b.Action = 'accepted'`,
        [email]
    );
    return row || null;
};

// Emails a reset link if the account exists. Says nothing either way.
const requestReset = async (type, email) => {
    const account = await findAccount(type, email);
    if (!account) return;

    // Only the newest link works
    await db.query(
        'UPDATE password_reset SET used_at = NOW() WHERE account_type = ? AND account_id = ? AND used_at IS NULL',
        [type, account.id]
    );
    const token = crypto.randomBytes(32).toString('hex');
    await db.query(
        `INSERT INTO password_reset (account_type, account_id, token_hash, expires_at)
         VALUES (?, ?, ?, NOW() + INTERVAL ${LINK_MINUTES} MINUTE)`,
        [type, account.id, hash(token)]
    );

    const link = `${frontendUrl()}/reset-password?token=${token}`;
    // Not awaited: the answer comes back just as fast whether or not an
    // account exists. sendMail logs its own failures and never throws.
    sendMail({
        to: account.email,
        subject: 'Reset your Blood Bank password',
        text: `Hello ${account.name},\n\n` +
            `Someone asked to reset the password for your ${type === 'bank' ? 'blood bank' : 'donor'} account. ` +
            `To choose a new password, open this link within ${LINK_MINUTES} minutes:\n\n${link}\n\n` +
            "If you didn't ask for this, ignore this email: your password stays the same.\n",
        html: `<p>Hello ${escapeHtml(account.name)},</p>` +
            `<p>Someone asked to reset the password for your ${type === 'bank' ? 'blood bank' : 'donor'} account. ` +
            `To choose a new password, open this link within ${LINK_MINUTES} minutes:</p>` +
            `<p><a href="${link}">Reset my password</a></p>` +
            "<p>If you didn't ask for this, ignore this email: your password stays the same.</p>"
    });
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The live reset row for this token, or null if it is unknown, used or expired
const findLiveReset = async (token) => {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
    const [[row]] = await db.query(
        'SELECT id, account_type, account_id FROM password_reset WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()',
        [hash(token)]
    );
    return row || null;
};

// Sets the new password and uses up the link. Returns false if the link is no good.
const resetPassword = async (token, password) => {
    const reset = await findLiveReset(token);
    if (!reset) return false;
    const hashed = await bcrypt.hash(password, 10);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        // Claim the link first, so two clicks can't both use it
        const [claimed] = await connection.query(
            'UPDATE password_reset SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [reset.id]);
        if (claimed.affectedRows !== 1) {
            await connection.rollback();
            return false;
        }
        if (reset.account_type === 'donor') {
            await connection.query('UPDATE donor SET password = ? WHERE id = ?', [hashed, reset.account_id]);
        } else {
            await connection.query(
                'UPDATE bank_admin SET password = ?, must_change_password = 0 WHERE id = ?', [hashed, reset.account_id]);
        }
        await connection.commit();
        return true;
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }
};

module.exports = { TYPES, LINK_MINUTES, requestReset, findLiveReset, resetPassword };
