const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const passport = require('passport');
const { isAdmin } = require('../middleware/auth');
const { getDashboardStats, addAdmin } = require('../models/adminModel');
const { getAllBanks, updateBankStatus, deleteBank } = require('../models/bankModel');
const { getAllCamps, updateCampStatus, deleteCamp } = require('../models/campModel');
const { initializeInventory } = require('../models/inventoryModel');
const db = require('../config/db');
const { ensureBankLogin, resetBankPassword } = require('../models/bankAdminModel');

// ============ ADMIN LOGIN API ============
router.post('/login', (req, res, next) => {
    
    passport.authenticate('admin-local', (err, user, info) => {
        if (err) {
            console.log('❌ Auth error:', err);
            return res.status(500).json({ success: false, message: err.message });
        }
        
        if (!user) {
            console.log('❌ Invalid credentials');
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }
        
        req.logIn(user, (err) => {
            if (err) {
                console.log('❌ Login error:', err);
                return res.status(500).json({ success: false, message: err.message });
            }
            
            console.log('✅ Login successful:', user.email || user.username);
            const { password, ...userData } = user;
            res.json({ success: true, user: userData });
        });
    })(req, res, next);
});

// ============ ADD ADMIN API ============
// Only a logged-in admin can create another admin. (This used to be open to
// anyone.) The first admin of a new database is made with `npm run admin:create`.
router.post('/signup', (req, res, next) => {
    if (req.isAuthenticated() && req.user?.role === 'admin') return next();
    res.status(403).json({ success: false, message: 'Only a logged-in admin can add admins' });
}, async (req, res) => {
    try {
        const result = await addAdmin(req.body);
        if (result.error) {
            return res.status(result.status).json({ success: false, message: result.error });
        }
        console.log(`Admin "${result.username}" added by "${req.user.username}"`);
        res.json({ success: true, message: 'Admin created successfully' });
    } catch (err) {
        console.error('Add admin error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ ADMIN DASHBOARD API ============
router.get('/dashboard', isAdmin, async (req, res) => {
    try {
        const stats = await getDashboardStats();
        const banks = await getAllBanks();
        const camps = await getAllCamps();
        res.json({ success: true, data: { stats, banks, camps } });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ ACCEPT BANK API ============
router.post('/acceptBloodBank/:bank_id', isAdmin, async (req, res) => {
    try {
        const bankId = req.params.bank_id;
        
        // Update bank status to accepted
        await updateBankStatus(bankId, 'accepted');
        
        // Get bank details
        const [bankRows] = await db.query('SELECT * FROM bank WHERE bank_id = ?', [bankId]);
        const bank = bankRows[0];
        
        if (!bank) {
            return res.status(404).json({ success: false, message: 'Bank not found' });
        }

        // The bank chose its password at registration; only older banks get one here
        const tempPassword = await ensureBankLogin(bank);

        // Initialize inventory
        const conn = await db.getConnection();
        try {
            await initializeInventory(bankId, conn);
        } finally {
            conn.release();
        }

        res.json({
            success: true,
            message: 'Bank accepted successfully',
            ...(tempPassword && { username: bank.Email, tempPassword })
        });
    } catch (err) {
        console.error('Accept bank error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ RESET BANK PASSWORD API ============
// For a bank that forgot its password: issues a new one-time password, shown
// to the admin once. The bank should then change it from its profile.
router.post('/resetBankPassword/:bank_id', isAdmin, async (req, res) => {
    try {
        const [bankRows] = await db.query('SELECT * FROM bank WHERE bank_id = ?', [req.params.bank_id]);
        const bank = bankRows[0];
        if (!bank) {
            return res.status(404).json({ success: false, message: 'Bank not found' });
        }
        if (bank.Action !== 'accepted') {
            return res.status(400).json({ success: false, message: 'Only accepted banks can have their password reset' });
        }

        const { username, tempPassword } = await resetBankPassword(bank);
        res.json({ success: true, message: 'Password reset successfully', username, tempPassword });
    } catch (err) {
        console.error('Reset bank password error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ REJECT BANK API ============
router.post('/rejectBloodBank/:bank_id', isAdmin, async (req, res) => {
    try {
        const bankId = req.params.bank_id;
        await updateBankStatus(bankId, 'rejected');
        res.json({ success: true, message: 'Bank rejected successfully' });
    } catch (err) {
        console.error('Reject bank error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ ACCEPT CAMP API ============
router.post('/acceptCamp/:camp_id', isAdmin, async (req, res) => {
    try {
        const campId = req.params.camp_id;
        await updateCampStatus(campId, 'accepted');
        res.json({ success: true, message: 'Camp accepted successfully' });
    } catch (err) {
        console.error('Accept camp error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ REJECT CAMP API ============
router.post('/rejectCamp/:camp_id', isAdmin, async (req, res) => {
    try {
        const campId = req.params.camp_id;
        await updateCampStatus(campId, 'rejected');
        res.json({ success: true, message: 'Camp rejected successfully' });
    } catch (err) {
        console.error('Reject camp error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ GET ALL BANKS API ============
router.get('/banks', isAdmin, async (req, res) => {
    try {
        const banks = await getAllBanks();
        res.json({ success: true, data: banks });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ GET ALL CAMPS API ============
router.get('/camps', isAdmin, async (req, res) => {
    try {
        const camps = await getAllCamps();
        res.json({ success: true, data: camps });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============ ADMIN LOGOUT API ============
router.post('/logout', (req, res) => {
    req.logout((err) => {
        if (err) return res.status(500).json({ success: false, message: err.message });
        res.json({ success: true, message: 'Logged out successfully' });
    });
});

// ============ CHECK DB API (Debug) ============
router.get('/check-db', async (req, res) => {
    try {
        const [admins] = await db.query('SELECT id, username, email FROM admin');
        res.json({ success: true, admins });
    } catch (err) {
        res.json({ success: false, error: err.message });
    }
});

module.exports = router;