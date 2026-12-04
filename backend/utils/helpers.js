const crypto = require('crypto');

// Password rule for banks, donors and admins: at least 8 characters, letters and numbers only,
// with at least one letter and one number.
// Keep in step with frontend/src/utils/passwordRule.js
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{8,}$/;
const PASSWORD_RULE_MESSAGE =
    'Password must be at least 8 characters, use only letters and numbers, and contain at least one letter and one number';

// Returns an error message, or null when the password is valid
const validatePassword = (password, confirmPassword) => {
    if (typeof password !== 'string' || !PASSWORD_RULE.test(password)) return PASSWORD_RULE_MESSAGE;
    if (confirmPassword !== undefined && password !== confirmPassword) return 'Passwords do not match';
    return null;
};

// Only for banks that registered before banks chose their own password:
// they have no login yet, so accepting them issues a one-time password.
// Avoids look-alike characters such as 0/O or 1/l/I, and follows PASSWORD_RULE.
const generateTempPassword = (length = 12) => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    let out;
    do {
        out = '';
        for (let i = 0; i < length; i++) out += chars[crypto.randomInt(chars.length)];
    } while (!PASSWORD_RULE.test(out));
    return out;
};

const hashPassword = async (password, bcrypt) => {
    return await bcrypt.hash(password, 10);
};

const formatDate = (date) => {
    return new Date(date).toISOString().split('T')[0];
};

const calculateExpiryDate = (donationDate) => {
    const expiry = new Date(donationDate);
    expiry.setDate(expiry.getDate() + 42);
    return expiry.toISOString().split('T')[0];
};

module.exports = { PASSWORD_RULE, validatePassword, generateTempPassword, hashPassword, formatDate, calculateExpiryDate };