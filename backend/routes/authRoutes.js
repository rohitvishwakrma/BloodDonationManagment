const express = require('express');
const router = express.Router();
const passport = require('passport');
const { serverError } = require('../utils/serverError');
const { validatePassword } = require('../utils/helpers');
const { TYPES, LINK_MINUTES, requestReset, findLiveReset, resetPassword } = require('../utils/passwordReset');

router.get('/status', (req, res) => {
    if (req.isAuthenticated()) {
        const { password, ...user } = req.user;
        res.json({ isAuthenticated: true, user, role: req.user.role });
    } else {
        res.json({ isAuthenticated: false, user: null });
    }
});

router.post('/logout', (req, res) => {
    req.logout((err) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true });
    });
});

router.get('/current-user', (req, res) => {
    if (req.isAuthenticated()) {
        const { password, ...user } = req.user;
        res.json({ success: true, user });
    } else {
        res.json({ success: false, user: null });
    }
});

// ============ FORGOT PASSWORD ============
// In 15 minutes, at most 3 requests for one email and 20 in all from one IP,
// so the form can't be used to flood an inbox. Kept in memory, like the login
// limiter.
const RESET_WINDOW_MS = 15 * 60 * 1000;
const RESET_MAX_PER_EMAIL = 3;
const RESET_MAX_PER_IP = 20;
const resetRequests = new Map(); // key -> { count, resetAt }
setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of resetRequests) if (entry.resetAt <= now) resetRequests.delete(key);
}, RESET_WINDOW_MS).unref();

// Counts one request; false if either limit is already reached
const allowResetRequest = (ip, email) => {
    const now = Date.now();
    const keys = [[`email:${ip}:${email}`, RESET_MAX_PER_EMAIL], [`ip:${ip}`, RESET_MAX_PER_IP]];
    const entries = keys.map(([key]) => {
        const entry = resetRequests.get(key);
        return entry && entry.resetAt > now ? entry : { count: 0, resetAt: now + RESET_WINDOW_MS };
    });
    if (entries.some((entry, i) => entry.count >= keys[i][1])) return false;
    entries.forEach((entry, i) => { entry.count += 1; resetRequests.set(keys[i][0], entry); });
    return true;
};

const SENT_MESSAGE = `If an account with that email exists, we've sent it a link to reset the password. The link works for ${LINK_MINUTES} minutes.`;

router.post('/forgot-password', async (req, res) => {
    try {
        const type = req.body.type;
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        if (!TYPES.includes(type)) {
            return res.status(400).json({ success: false, message: 'Unknown account type' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
        }

        if (!allowResetRequest(req.ip, email)) {
            return res.status(429).json({ success: false, message: 'Too many reset requests. Please try again in 15 minutes.' });
        }

        // The same answer whether or not the account exists
        await requestReset(type, email);
        res.json({ success: true, message: SENT_MESSAGE });
    } catch (err) {
        serverError(res, err);
    }
});

// Lets the reset page say up front that a link has expired
router.get('/reset-password/:token', async (req, res) => {
    try {
        const reset = await findLiveReset(req.params.token);
        if (!reset) {
            return res.status(400).json({ success: false, message: 'This reset link has expired or was already used. Please ask for a new one.' });
        }
        res.json({ success: true, type: reset.account_type });
    } catch (err) {
        serverError(res, err);
    }
});

router.post('/reset-password', async (req, res) => {
    try {
        const { token, password, re_password } = req.body;
        const passwordError = validatePassword(password, re_password);
        if (passwordError) {
            return res.status(400).json({ success: false, message: passwordError });
        }
        if (!(await resetPassword(token, password))) {
            return res.status(400).json({ success: false, message: 'This reset link has expired or was already used. Please ask for a new one.' });
        }
        res.json({ success: true, message: 'Your password has been changed. You can log in now.' });
    } catch (err) {
        serverError(res, err);
    }
});

module.exports = router;