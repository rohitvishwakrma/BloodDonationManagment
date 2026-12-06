const express = require('express');
const router = express.Router();
const { serverError } = require('../utils/serverError');
const bcrypt = require('bcryptjs');
const passport = require('passport');
const { isBankAdmin, isBankAdminAllowingPasswordChange } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/loginLimiter');
const { getBankById, createBank, updateBank, updateBankStatus } = require('../models/bankModel');
const { getPendingDonations, approveDonation, completeDonation, getDonationsByBank } = require('../models/donationModel');
const { getBloodStockSummary } = require('../models/inventoryModel');
const { getStock, expireUnits, useUnit, useUntrackedUnit, setLowStockUnits } = require('../models/stockModel');
const { updateBankAdminPassword } = require('../models/bankAdminModel');
const { getAllDonors } = require('../models/donorModel');
const db = require('../config/db');
const { validatePassword } = require('../utils/helpers');
const { nextEligibleDate, checkScreening, toDateString, VITALS, CONFIRMS, BLOOD_GROUPS } = require('../utils/donorRules');
const notify = require('../utils/notify');

// ============ BANK LOGIN API ============
router.post('/login', loginLimiter(), async (req, res) => {
    try {
        const { username, password } = req.body;
        const [rows] = await db.query('SELECT * FROM bank_admin WHERE username = ?', [username]);
        
        if (rows.length === 0) {
            console.log('❌ Bank admin not found');
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }
        
        const admin = rows[0];
        const isMatch = await bcrypt.compare(password, admin.password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }
        admin.role = 'bank_admin';

        // A bank sets its password when it registers, but may only log in once an admin accepts it
        const bank = await getBankById(admin.bank_id);
        if (!bank || bank.Action !== 'accepted') {
            const message = bank?.Action === 'rejected'
                ? 'Your blood bank registration was rejected. Please contact the admin.'
                : 'Your blood bank registration is waiting for admin approval.';
            return res.status(403).json({ success: false, message });
        }

        req.login(admin, (err) => {
            if (err) {
                console.error('❌ Login error:', err);
                return serverError(res, err);
            }
            
            const { password: _, ...userData } = admin;
            userData.role = 'bank_admin';
            console.log('✅ Bank login successful:', username);
            res.json({ success: true, user: userData });
        });
    } catch (err) {
        console.error('❌ Bank login error:', err);
        serverError(res, err);
    }
});

// ============ BANK DASHBOARD API ============
router.get('/dashboard', isBankAdmin, async (req, res) => {
    try {
        console.log('📊 Dashboard requested for bank:', req.user.bank_id);
        
        const bank = await getBankById(req.user.bank_id);
        const pending = await getPendingDonations(req.user.bank_id);
        await expireUnits(req.user.bank_id);
        const inventory = await getBloodStockSummary(req.user.bank_id);
        const donors = await getAllDonors();
        const donations = await getDonationsByBank(req.user.bank_id);
        
        console.log('📋 Pending donations count:', pending.length);
        console.log('📋 Total donations count:', donations.length);
        
        res.json({ 
            success: true, 
            data: { 
                bankdata: bank, 
                pendingDonations: pending, 
                bloodInventory: inventory,
                donordata: donors,
                donationdata: donations
            } 
        });
    } catch (err) {
        console.error('❌ Dashboard error:', err);
        serverError(res, err);
    }
});

// ============ CHECK IF A BANK EMAIL IS ALREADY REGISTERED ============
// Lets the registration form stop at step 1 instead of failing at submit.
// /register already answers 409 for a used email, so this reveals nothing new.
router.post('/check-email', async (req, res) => {
    const email = String(req.body?.email || '').trim();
    if (!email) {
        return res.status(400).json({ success: false, message: 'Email is required' });
    }
    try {
        const [existing] = await db.query('SELECT id FROM bank_admin WHERE username = ?', [email]);
        res.json({ success: true, registered: existing.length > 0 });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ BANK REGISTRATION API ============
router.post('/register', async (req, res) => {
    const { password, re_password, ...bankData } = req.body;
    const email = (bankData.Email || '').trim();

    if (!email) {
        return res.status(400).json({ success: false, message: 'Email is required' });
    }
    const passwordError = validatePassword(password, re_password);
    if (passwordError) {
        return res.status(400).json({ success: false, message: passwordError });
    }

    let conn;
    try {
        // The email is the bank's login username, so it must be unused
        const [existing] = await db.query('SELECT id FROM bank_admin WHERE username = ?', [email]);
        if (existing.length > 0) {
            return res.status(409).json({ success: false, message: 'A blood bank with this email is already registered' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        // Save the bank and its login together, or neither
        conn = await db.getConnection();
        await conn.beginTransaction();
        const bankId = await createBank({ ...bankData, Email: email }, conn);
        await conn.query(
            'INSERT INTO bank_admin (username, password, bank_id) VALUES (?, ?, ?)',
            [email, hashedPassword, bankId]);
        await conn.commit();

        res.json({ success: true, message: 'Bank registered successfully', bankId });
    } catch (err) {
        if (conn) await conn.rollback().catch(() => {});
        console.error('❌ Registration error:', err);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'A blood bank with this email is already registered' });
        }
        serverError(res, err);
    } finally {
        if (conn) conn.release();
    }
});

// ============ APPROVE DONATION API ============
router.post('/donation/approve/:donation_id', isBankAdmin, async (req, res) => {
    try {
        const { donation_id } = req.params;
        const { donation_date, donation_time } = req.body;

        // Only this bank's own donation requests
        const [rows] = await db.query('SELECT status FROM donation WHERE id = ? AND bank_id = ?', [donation_id, req.user.bank_id]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Donation request not found' });
        }
        // An approved one may be approved again to change its date
        if (rows[0].status !== 'pending' && rows[0].status !== 'approved') {
            return res.status(400).json({ success: false, message: `This donation is already ${rows[0].status}` });
        }

        console.log('✅ Approving donation:', donation_id);

        await approveDonation(donation_id, donation_date, donation_time);
        await notify.donationScheduled(donation_id);
        res.json({ success: true, message: 'Donation approved successfully' });
    } catch (err) {
        console.error('❌ Approve error:', err);
        serverError(res, err);
    }
});

// ============ COMPLETE DONATION API ============
// The bank and donor ids in the URL are kept for older pages but not trusted:
// both come from the logged-in bank and the donation itself.
router.post('/donation/complete/:donation_id/:bank_id/:donor_id', isBankAdmin, async (req, res) => {
    try {
        const { donation_id } = req.params;
        const bank_id = req.user.bank_id;

        const [rows] = await db.query('SELECT donor_id, status FROM donation WHERE id = ? AND bank_id = ?', [donation_id, bank_id]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Donation request not found' });
        }
        if (rows[0].status !== 'approved') {
            return res.status(400).json({
                success: false,
                message: rows[0].status === 'pending'
                    ? 'Approve this donation and set a date first'
                    : `This donation is already ${rows[0].status}`
            });
        }
        const donor_id = rows[0].donor_id;

        // A donation at another bank may have been completed since the request
        const nextEligible = await nextEligibleDate(donor_id);
        if (nextEligible) {
            return res.status(400).json({
                success: false,
                message: `This donor gave blood recently and can donate again from ${nextEligible}. Defer the donation instead.`
            });
        }

        const { error, problems, screening } = checkScreening(req.body.screening);
        if (error) {
            return res.status(400).json({ success: false, message: error, problems });
        }

        console.log('✅ Completing donation:', { donation_id, bank_id, donor_id });

        const [donor] = await db.query('SELECT bloodgroup FROM donor WHERE id = ?', [donor_id]);
        const bloodGroup = donor[0]?.bloodgroup;

        await completeDonation(
            donation_id,
            bank_id,
            donor_id,
            bloodGroup,
            toDateString(new Date()),
            screening
        );
        
        await notify.donationCompleted(donation_id);
        res.json({ success: true, message: 'Donation completed successfully' });
    } catch (err) {
        console.error('❌ Complete error:', err);
        serverError(res, err);
    }
});

// ============ DEFER DONATION API ============
// The donor came but can't give blood today (failed screening, unwell, too
// soon). Nothing is added to stock; the donor sees the reason and can ask again.
router.post('/donation/defer/:donation_id', isBankAdmin, async (req, res) => {
    try {
        const { donation_id } = req.params;
        const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
        if (!reason) {
            return res.status(400).json({ success: false, message: 'Please give a reason for deferring' });
        }
        if (reason.length > 255) {
            return res.status(400).json({ success: false, message: 'Please keep the reason under 255 characters' });
        }

        const [rows] = await db.query('SELECT status FROM donation WHERE id = ? AND bank_id = ?', [donation_id, req.user.bank_id]);
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Donation request not found' });
        }
        if (rows[0].status !== 'pending' && rows[0].status !== 'approved') {
            return res.status(400).json({ success: false, message: `This donation is already ${rows[0].status}` });
        }

        // Keep whatever readings were taken, even ones out of range
        const taken = req.body.screening && typeof req.body.screening === 'object' ? req.body.screening : {};
        const readings = {};
        for (const key of Object.keys(VITALS)) {
            const value = Number(taken[key]);
            if (taken[key] !== '' && taken[key] != null && Number.isFinite(value)) readings[key] = value;
        }
        for (const key of Object.keys(CONFIRMS)) readings[key] = taken[key] === true;
        const screening = JSON.stringify(readings);
        await db.query(
            "UPDATE donation SET status = 'deferred', deferral_reason = ?, screening = ? WHERE id = ?",
            [reason, screening, donation_id]
        );
        await notify.donationDeferred(donation_id);
        res.json({ success: true, message: 'Donation deferred' });
    } catch (err) {
        console.error('❌ Defer error:', err);
        serverError(res, err);
    }
});

// ============ UPDATE BANK PROFILE API ============
router.put('/profile/:bank_id', isBankAdmin, loginLimiter((req) => req.user.username), async (req, res) => {
    try {
        // A bank may only change its own profile, whatever id is in the URL
        const bank_id = req.user.bank_id;
        if (String(req.params.bank_id) !== String(bank_id)) {
            return res.status(403).json({ success: false, message: 'You can only update your own bank' });
        }

        // Check the new password before saving anything
        const changingPassword = Boolean(req.body.password);
        if (changingPassword) {
            const passwordError = validatePassword(req.body.password, req.body.re_password);
            if (passwordError) {
                return res.status(400).json({ success: false, message: passwordError });
            }
            // Changing the password needs the current one
            const [rows] = await db.query('SELECT password FROM bank_admin WHERE id = ?', [req.user.id]);
            if (!rows[0] || !(await bcrypt.compare(req.body.current_password || '', rows[0].password))) {
                return res.status(400).json({ success: false, message: 'Current password is incorrect' });
            }
        }

        // The email is also the login username, so the two must change together
        const email = String(req.body.Email || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ success: false, message: 'A valid email is required' });
        }
        const emailChanged = email.toLowerCase() !== String(req.user.username).toLowerCase();
        if (emailChanged) {
            const [taken] = await db.query('SELECT id FROM bank_admin WHERE username = ? AND id <> ?', [email, req.user.id]);
            if (taken.length > 0) {
                return res.status(409).json({ success: false, message: 'Another blood bank already uses this email' });
            }
        }

        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await updateBank(bank_id, { ...req.body, Email: email }, conn);
            if (emailChanged) {
                await conn.query('UPDATE bank_admin SET username = ? WHERE id = ?', [email, req.user.id]);
            }
            await conn.commit();
        } catch (err) {
            await conn.rollback().catch(() => {});
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ success: false, message: 'Another blood bank already uses this email' });
            }
            throw err;
        } finally {
            conn.release();
        }

        if (changingPassword) {
            const hashed = await bcrypt.hash(req.body.password, 10);
            await updateBankAdminPassword(bank_id, hashed);
        }

        res.json({
            success: true,
            message: emailChanged
                ? `Profile updated. From now on, log in with ${email}.`
                : 'Profile updated successfully',
            username: email
        });
    } catch (err) {
        console.error('❌ Profile update error:', err);
        serverError(res, err);
    }
});

// ============ BLOOD STOCK, UNIT BY UNIT ============
router.get('/stock', isBankAdmin, async (req, res) => {
    try {
        res.json({ success: true, ...(await getStock(req.user.bank_id)) });
    } catch (err) {
        serverError(res, err);
    }
});

// A unit leaves stock: given to a patient, or thrown away
const UNIT_ACTIONS = { issue: 'issued', discard: 'discarded' };
router.post('/units/:id/:action', isBankAdmin, async (req, res) => {
    try {
        const status = UNIT_ACTIONS[req.params.action];
        if (!status) return res.status(404).json({ success: false, message: 'Not found' });
        if (!(await useUnit(req.user.bank_id, req.params.id, status))) {
            return res.status(400).json({ success: false, message: 'This unit is not in your available stock' });
        }
        res.json({ success: true, message: `Unit ${status}` });
    } catch (err) {
        serverError(res, err);
    }
});

// Same, for stock recorded before units had expiry dates
router.post('/stock/:group/untracked', isBankAdmin, async (req, res) => {
    try {
        if (!BLOOD_GROUPS.includes(req.params.group)) {
            return res.status(400).json({ success: false, message: 'Unknown blood group' });
        }
        if (!(await useUntrackedUnit(req.user.bank_id, req.params.group))) {
            return res.status(400).json({ success: false, message: `No ${req.params.group} units without an expiry date left` });
        }
        res.json({ success: true, message: 'Unit removed from stock' });
    } catch (err) {
        serverError(res, err);
    }
});

// Fewer units than this of a group counts as low
router.put('/stock-settings', isBankAdmin, async (req, res) => {
    try {
        const units = Number(req.body.low_stock_units);
        if (!Number.isInteger(units) || units < 0 || units > 100) {
            return res.status(400).json({ success: false, message: 'Low-stock level must be a whole number from 0 to 100' });
        }
        await setLowStockUnits(req.user.bank_id, units);
        res.json({ success: true, message: units ? `You will be warned when a group has fewer than ${units} units` : 'Low-stock warnings are off' });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ GET INVENTORY API ============
router.get('/inventory', isBankAdmin, async (req, res) => {
    try {
        await expireUnits(req.user.bank_id);
        const inventory = await getBloodStockSummary(req.user.bank_id);
        res.json({ success: true, data: inventory });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ GET DONATIONS API ============
router.get('/donations', isBankAdmin, async (req, res) => {
    try {
        const donations = await getDonationsByBank(req.user.bank_id);
        res.json({ success: true, data: donations });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ BANK LOGOUT API ============
// ============ CHANGE PASSWORD API ============
// Used right after an admin reset (the bank cannot use anything else until it
// has done this), and by any bank that wants to change its password.
router.post('/change-password', isBankAdminAllowingPasswordChange, loginLimiter((req) => req.user.username), async (req, res) => {
    try {
        const { current_password, password, re_password } = req.body;

        const passwordError = validatePassword(password, re_password);
        if (passwordError) {
            return res.status(400).json({ success: false, message: passwordError });
        }

        const [rows] = await db.query('SELECT * FROM bank_admin WHERE id = ?', [req.user.id]);
        const admin = rows[0];
        if (!admin || !(await bcrypt.compare(current_password || '', admin.password))) {
            return res.status(400).json({ success: false, message: 'Current password is incorrect' });
        }
        if (await bcrypt.compare(password, admin.password)) {
            return res.status(400).json({ success: false, message: 'New password must be different from the current one' });
        }

        const hashed = await bcrypt.hash(password, 10);
        await db.query(
            'UPDATE bank_admin SET password = ?, must_change_password = 0 WHERE id = ?',
            [hashed, admin.id]);

        const { password: _, ...userData } = admin;
        res.json({
            success: true,
            message: 'Password changed successfully',
            user: { ...userData, must_change_password: 0, role: 'bank_admin' }
        });
    } catch (err) {
        console.error('❌ Change password error:', err);
        serverError(res, err);
    }
});

router.post('/logout', (req, res) => {
    req.logout((err) => {
        if (err) return serverError(res, err);
        res.json({ success: true, message: 'Logged out successfully' });
    });
});

module.exports = router;