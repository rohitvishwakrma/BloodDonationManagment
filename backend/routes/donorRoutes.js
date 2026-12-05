const express = require('express');
const router = express.Router();
const { serverError } = require('../utils/serverError');
const bcrypt = require('bcryptjs');
const passport = require('passport');
const { isDonor } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/loginLimiter');
const { validatePassword } = require('../utils/helpers');
const { 
    getDonorById, 
    updateDonorAlerts,
    updateDonor, 
    getDonationHistory, 
    createDonationRequest, 
    searchBanksByLocation,
    getDonorByEmail,
    createDonor
} = require('../models/donorModel');
const { getAcceptedBanks } = require('../models/bankModel');
const { checkSignup, nextEligibleDate, checkSelfCheck } = require('../utils/donorRules');
const notify = require('../utils/notify');
const db = require('../config/db');

// ============ DONOR SIGNUP API ============
router.post('/signup', async (req, res) => {
    try {
        const { error, donor } = checkSignup(req.body);
        if (error) {
            return res.status(400).json({ success: false, message: error });
        }

        const { password } = req.body;
        const passwordError = validatePassword(password, req.body.re_password);
        if (passwordError) {
            return res.status(400).json({ success: false, message: passwordError });
        }

        const existing = await getDonorByEmail(donor.email);
        if (existing) {
            return res.status(400).json({ success: false, message: 'Email already exists' });
        }
        const [sameAadhar] = await db.query('SELECT 1 FROM donor WHERE aadhar = ?', [donor.aadhar]);
        if (sameAadhar.length > 0) {
            return res.status(409).json({ success: false, message: 'This Aadhaar number is already registered' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const donorId = await createDonor({ ...donor, password: hashedPassword });
        
        res.json({ success: true, message: 'Donor registered successfully', donorId });
    } catch (err) {
        console.error('Signup error:', err);
        serverError(res, err);
    }
});

// ============ DONOR LOGIN API ============
router.post('/login', loginLimiter(), (req, res, next) => {
    
    passport.authenticate('donor-local', (err, user, info) => {
        if (err) {
            console.log('❌ Auth error:', err);
            return serverError(res, err);
        }
        
        if (!user) {
            console.log('❌ Invalid credentials');
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }
        
        req.logIn(user, (err) => {
            if (err) {
                console.log('❌ Login error:', err);
                return serverError(res, err);
            }
            
            console.log('✅ Donor login successful:', user.email);
            const { password, ...userData } = user;
            res.json({ success: true, user: userData });
        });
    })(req, res, next);
});

// ============ DONOR DASHBOARD API ============
router.get('/dashboard', isDonor, async (req, res) => {
    try {
        const user = await getDonorById(req.user.id);
        const donationHistory = await getDonationHistory(req.user.id);
        const banks = await getAcceptedBanks();
        const nextEligible = await nextEligibleDate(req.user.id);

        res.json({
            success: true,
            data: {
                user,
                donationHistory,
                banks,
                nextEligibleDate: nextEligible
            }
        });
    } catch (err) {
        console.error('Dashboard error:', err);
        serverError(res, err);
    }
});

// ============ URGENT REQUEST ALERTS ============
// The donor's pincode (to find requests nearby) and whether to email them
router.put('/alerts', isDonor, async (req, res) => {
    try {
        const pin = typeof req.body.pin === 'string' ? req.body.pin.trim() : '';
        const notifyUrgent = req.body.notify_urgent === true;
        if (pin && !/^[1-9]\d{5}$/.test(pin)) {
            return res.status(400).json({ success: false, message: 'Please enter a valid 6-digit pincode' });
        }
        if (notifyUrgent && !pin) {
            return res.status(400).json({ success: false, message: 'Add your pincode so we can tell you about requests near you' });
        }
        await updateDonorAlerts(req.user.id, { pin: pin || null, notifyUrgent });
        res.json({
            success: true,
            message: notifyUrgent ? 'You will get emails about urgent requests near you' : 'You will not get emails about urgent requests'
        });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ UPDATE DONOR PROFILE API ============
router.put('/profile/:id', isDonor, loginLimiter((req) => req.user.email), async (req, res) => {
    try {
        // A donor may only change their own profile, whatever id is in the URL
        const id = req.user.id;
        if (String(req.params.id) !== String(id)) {
            return res.status(403).json({ success: false, message: 'You can only update your own profile' });
        }
        const { name, phone, address, password, re_password, current_password } = req.body;

        if (password) {
            const passwordError = validatePassword(password, re_password);
            if (passwordError) {
                return res.status(400).json({ success: false, message: passwordError });
            }
            // Changing the password needs the current one
            const [rows] = await db.query('SELECT password FROM donor WHERE id = ?', [id]);
            if (!rows[0] || !(await bcrypt.compare(current_password || '', rows[0].password))) {
                return res.status(400).json({ success: false, message: 'Current password is incorrect' });
            }
        }

        if (password) {
            const hashedPassword = await bcrypt.hash(password, 10);
            await updateDonor(id, { name, phone, address, password: hashedPassword });
        } else {
            await updateDonor(id, { name, phone, address });
        }
        
        res.json({ success: true, message: 'Profile updated successfully' });
    } catch (err) {
        console.error('Update error:', err);
        serverError(res, err);
    }
});

// ============ SEARCH BANKS BY LOCATION API ============
router.post('/banks/search', isDonor, async (req, res) => {
    try {
        const { state, district } = req.body;
        console.log('Searching banks:', { state, district });
        
        const banks = await searchBanksByLocation(state, district);
        res.json({ success: true, data: banks });
    } catch (err) {
        console.error('Search error:', err);
        serverError(res, err);
    }
});

// ============ CREATE DONATION REQUEST API ============
router.post('/donation-request', isDonor, async (req, res) => {
    try {
        // Always the logged-in donor, never a donor_id sent by the browser
        const donor_id = req.user.id;
        const { bank_id } = req.body;
        console.log('Donation request received:', { bank_id, donor_id });

        const nextEligible = await nextEligibleDate(donor_id);
        if (nextEligible) {
            return res.status(400).json({
                success: false,
                message: `You gave blood recently. You can donate again from ${nextEligible}.`
            });
        }

        const { error, answers } = checkSelfCheck(req.body.self_check);
        if (error) {
            return res.status(400).json({ success: false, message: error });
        }

        // One open request at a time, at any bank
        const [existing] = await db.query(
            "SELECT 1 FROM donation WHERE donor_id = ? AND status IN ('pending', 'approved')",
            [donor_id]
        );

        if (existing.length > 0) {
            return res.status(400).json({ success: false, message: 'You already have an open donation request. Drop it if it is still pending, or wait until the bank finishes it.' });
        }

        const donationId = await createDonationRequest(donor_id, bank_id, answers);
        await notify.donationRequested(donationId);
        res.json({ success: true, message: 'Donation request sent successfully' });
    } catch (err) {
        console.error('Donation request error:', err);
        serverError(res, err);
    }
});

// ============ DROP DONATION REQUEST API ============
// The id in the URL is kept for older pages but ignored: a donor can only
// cancel their own pending requests.
router.delete('/donation-request/:donor_id', isDonor, async (req, res) => {
    try {
        await db.query('DELETE FROM donation WHERE donor_id = ? AND status = "pending"', [req.user.id]);
        res.json({ success: true, message: 'Donation request cancelled' });
    } catch (err) {
        console.error('Drop request error:', err);
        serverError(res, err);
    }
});

// ============ GET DONATION HISTORY API ============
router.get('/donation-history', isDonor, async (req, res) => {
    try {
        const history = await getDonationHistory(req.user.id);
        res.json({ success: true, data: history });
    } catch (err) {
        console.error('History error:', err);
        serverError(res, err);
    }
});

// ============ GET ALL BANKS API ============
router.get('/banks', isDonor, async (req, res) => {
    try {
        const banks = await getAcceptedBanks();
        res.json({ success: true, data: banks });
    } catch (err) {
        console.error('Get banks error:', err);
        serverError(res, err);
    }
});

// ============ DONOR LOGOUT API ============
router.post('/logout', (req, res) => {
    req.logout((err) => {
        if (err) return serverError(res, err);
        res.json({ success: true, message: 'Logged out successfully' });
    });
});

module.exports = router;