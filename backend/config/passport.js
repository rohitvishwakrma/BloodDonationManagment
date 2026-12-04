const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcryptjs');
const db = require('./db');

const TABLES = { admin: 'admin', donor: 'donor', bank_admin: 'bank_admin' };

passport.serializeUser((user, done) => {
    done(null, { id: user.id, role: user.role });
});

passport.deserializeUser(async (data, done) => {
    try {
        const table = TABLES[data.role];
        if (!table) return done(null, false);
        const [rows] = await db.query(`SELECT * FROM ${table} WHERE id = ?`, [data.id]);
        const user = rows[0];
        if (user) user.role = data.role;
        done(null, user || false);
    } catch (err) {
        done(err, false);
    }
});

const isBcryptHash = (value) => /^\$2[aby]\$/.test(value || '');

// Verifies a password. Legacy plaintext passwords are accepted once and
// immediately upgraded to a bcrypt hash, so no plaintext remains after login.
async function verifyPassword(table, row, password) {
    if (!row.password || !password) return false;
    if (isBcryptHash(row.password)) {
        return bcrypt.compare(password, row.password);
    }
    if (password !== row.password) return false;
    const hashed = await bcrypt.hash(password, 10);
    await db.query(`UPDATE ${table} SET password = ? WHERE id = ?`, [hashed, row.id]);
    return true;
}

function makeStrategy(role, lookupSql, paramsFor) {
    return new LocalStrategy(async (identifier, password, done) => {
        try {
            const [rows] = await db.query(lookupSql, paramsFor(identifier));
            const user = rows[0];
            if (!user || !(await verifyPassword(TABLES[role], user, password))) {
                return done(null, false);
            }
            user.role = role;
            return done(null, user);
        } catch (err) {
            console.error(`${role} login error:`, err.message);
            return done(err);
        }
    });
}

passport.use('admin-local', makeStrategy(
    'admin',
    'SELECT * FROM admin WHERE email = ? OR username = ?',
    (id) => [id, id]
));

passport.use('donor-local', makeStrategy(
    'donor',
    'SELECT * FROM donor WHERE email = ?',
    (id) => [id]
));

passport.use('bank_local', makeStrategy(
    'bank_admin',
    'SELECT * FROM bank_admin WHERE username = ?',
    (id) => [id]
));

module.exports = passport;
