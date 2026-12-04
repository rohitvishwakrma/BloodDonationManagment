const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { validatePassword } = require('../utils/helpers');

// Get admin by email or username
const getAdminByLogin = async (login) => {
    const [rows] = await db.query(
        'SELECT * FROM admin WHERE email = ? OR username = ?', 
        [login, login]
    );
    return rows[0];
};

// Get admin by ID
const getAdminById = async (id) => {
    const [rows] = await db.query('SELECT * FROM admin WHERE id = ?', [id]);
    return rows[0];
};

// Create admin
const createAdmin = async (username, email, password) => {
    const [result] = await db.query(
        'INSERT INTO admin (username, email, password) VALUES (?, ?, ?)',
        [username, email, password]
    );
    return result.insertId;
};

// Checks and saves a new admin. Used by the logged-in-admin "Add Admin" API and
// by `npm run admin:create`. Returns { error, status } or { id }.
const addAdmin = async ({ username, email, password, re_password }) => {
    username = (username || '').trim();
    email = (email || '').trim().toLowerCase();
    if (!username) return { status: 400, error: 'Username is required' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, error: 'A valid email is required' };
    const passwordError = validatePassword(password, re_password);
    if (passwordError) return { status: 400, error: passwordError };

    const [existing] = await db.query('SELECT id FROM admin WHERE email = ? OR username = ?', [email, username]);
    if (existing.length > 0) return { status: 409, error: 'An admin with this username or email already exists' };

    const hashed = await bcrypt.hash(password, 10);
    try {
        const id = await createAdmin(username, email, hashed);
        return { id, username, email };
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return { status: 409, error: 'An admin with this username or email already exists' };
        throw err;
    }
};

// Get dashboard stats
const getDashboardStats = async () => {
    const [donors] = await db.query('SELECT COUNT(*) as count FROM donor');
    const [banks] = await db.query("SELECT COUNT(*) as count FROM bank WHERE Action = 'accepted'");
    const [pendingBanks] = await db.query("SELECT COUNT(*) as count FROM bank WHERE Action = 'pending'");
    const [camps] = await db.query("SELECT COUNT(*) as count FROM blood_camp");
    return { 
        totalDonors: donors[0].count, 
        totalBanks: banks[0].count, 
        pendingBanks: pendingBanks[0].count, 
        totalCamps: camps[0].count 
    };
};

module.exports = { getAdminByLogin, getAdminById, createAdmin, addAdmin, getDashboardStats };