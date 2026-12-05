const express = require('express');
const router = express.Router();
const { serverError } = require('../utils/serverError');
const bcrypt = require('bcryptjs');
const passport = require('passport');
const { isAdmin } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/loginLimiter');
const { getDashboardStats, addAdmin } = require('../models/adminModel');
const { getAllBanks, updateBankStatus, deleteBank } = require('../models/bankModel');
const { getAllCamps, updateCampStatus, deleteCamp } = require('../models/campModel');
const { initializeInventory } = require('../models/inventoryModel');
const db = require('../config/db');
const { ensureBankLogin, resetBankPassword } = require('../models/bankAdminModel');
const notify = require('../utils/notify');
const {
    getRequest, listAllRequests, setRequestStatus, matchingDonors, setDonorsNotified
} = require('../models/requestModel');

// A bank's or camp's current status (pending, accepted, rejected), or null if
// it doesn't exist. Used to email only when the status actually changes.
const statusOf = async (kind, id) => {
    const [[row]] = kind === 'bank'
        ? await db.query('SELECT Action FROM bank WHERE bank_id = ?', [id])
        : await db.query('SELECT Action FROM blood_camp WHERE camp_id = ?', [id]);
    return row ? row.Action : null;
};

// ============ ADMIN LOGIN API ============
router.post('/login', loginLimiter(), (req, res, next) => {
    
    passport.authenticate('admin-local', (err, user, info) => {
        if (err) {
            console.log('❌ Auth error:', err);
            return serverError(res, err);
        }
        
        if (!user) {
            console.log('❌ Invalid credentials');
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }
        
        req.logIn(user, (err) => {
            if (err) {
                console.log('❌ Login error:', err);
                return serverError(res, err);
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
        serverError(res, err);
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
        serverError(res, err);
    }
});

// ============ ACCEPT BANK API ============
router.post('/acceptBloodBank/:bank_id', isAdmin, async (req, res) => {
    try {
        const bankId = req.params.bank_id;
        const before = await statusOf('bank', bankId);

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

        if (before !== 'accepted') await notify.bankDecided(bankId, 'accepted', { tempPassword: Boolean(tempPassword) });

        res.json({
            success: true,
            message: 'Bank accepted successfully',
            ...(tempPassword && { username: bank.Email, tempPassword })
        });
    } catch (err) {
        console.error('Accept bank error:', err);
        serverError(res, err);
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
        serverError(res, err);
    }
});

// ============ REJECT BANK API ============
router.post('/rejectBloodBank/:bank_id', isAdmin, async (req, res) => {
    try {
        const bankId = req.params.bank_id;
        const before = await statusOf('bank', bankId);
        await updateBankStatus(bankId, 'rejected');
        if (before && before !== 'rejected') await notify.bankDecided(bankId, 'rejected');
        res.json({ success: true, message: 'Bank rejected successfully' });
    } catch (err) {
        console.error('Reject bank error:', err);
        serverError(res, err);
    }
});

// ============ ACCEPT CAMP API ============
router.post('/acceptCamp/:camp_id', isAdmin, async (req, res) => {
    try {
        const campId = req.params.camp_id;
        const before = await statusOf('camp', campId);
        await updateCampStatus(campId, 'accepted');
        if (before && before !== 'accepted') await notify.campDecided(campId, 'accepted');
        res.json({ success: true, message: 'Camp accepted successfully' });
    } catch (err) {
        console.error('Accept camp error:', err);
        serverError(res, err);
    }
});

// ============ REJECT CAMP API ============
router.post('/rejectCamp/:camp_id', isAdmin, async (req, res) => {
    try {
        const campId = req.params.camp_id;
        const before = await statusOf('camp', campId);
        await updateCampStatus(campId, 'rejected');
        if (before && before !== 'rejected') await notify.campDecided(campId, 'rejected');
        res.json({ success: true, message: 'Camp rejected successfully' });
    } catch (err) {
        console.error('Reject camp error:', err);
        serverError(res, err);
    }
});

// ============ URGENT BLOOD REQUESTS ============
router.get('/requests', isAdmin, async (req, res) => {
    try {
        res.json({ success: true, requests: await listAllRequests() });
    } catch (err) {
        serverError(res, err);
    }
});

// Shows the request on the website and emails matching donors nearby
router.post('/requests/:id/approve', isAdmin, async (req, res) => {
    try {
        const request = await getRequest(req.params.id);
        if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
        if (!(await setRequestStatus(request.id, ['pending'], 'open'))) {
            return res.status(400).json({ success: false, message: `This request is already ${request.status}` });
        }
        const donors = await matchingDonors(request);
        await setDonorsNotified(request.id, donors.length);
        notify.requestApproved(request, donors);
        res.json({
            success: true,
            donorsNotified: donors.length,
            message: `Request approved. ${donors.length} matching donor${donors.length === 1 ? '' : 's'} nearby will be emailed.`
        });
    } catch (err) {
        serverError(res, err);
    }
});

router.post('/requests/:id/reject', isAdmin, async (req, res) => {
    try {
        const request = await getRequest(req.params.id);
        if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
        if (!(await setRequestStatus(request.id, ['pending'], 'rejected'))) {
            return res.status(400).json({ success: false, message: `This request is already ${request.status}` });
        }
        await notify.requestRejected(request);
        res.json({ success: true, message: 'Request rejected' });
    } catch (err) {
        serverError(res, err);
    }
});

// The need was met (or no longer applies): stop showing it
router.post('/requests/:id/close', isAdmin, async (req, res) => {
    try {
        const request = await getRequest(req.params.id);
        if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
        if (!(await setRequestStatus(request.id, ['open'], 'closed'))) {
            return res.status(400).json({ success: false, message: `Only open requests can be closed; this one is ${request.status}` });
        }
        res.json({ success: true, message: 'Request closed' });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ GET ALL BANKS API ============
router.get('/banks', isAdmin, async (req, res) => {
    try {
        const banks = await getAllBanks();
        res.json({ success: true, data: banks });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ GET ALL CAMPS API ============
router.get('/camps', isAdmin, async (req, res) => {
    try {
        const camps = await getAllCamps();
        res.json({ success: true, data: camps });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ ADMIN LOGOUT API ============
router.post('/logout', (req, res) => {
    req.logout((err) => {
        if (err) return serverError(res, err);
        res.json({ success: true, message: 'Logged out successfully' });
    });
});

module.exports = router;