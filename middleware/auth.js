const isAuthenticated = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    if (req.xhr || req.headers.accept?.includes('application/json')) {
        return res.status(401).json({ success: false, message: 'Please login' });
    }
    req.flash('message', 'Please login');
    res.redirect('/');
};

const isAdmin = (req, res, next) => {
    if (req.isAuthenticated() && req.user?.role === 'admin') return next();
    res.redirect('/admin/login');
};

const isDonor = (req, res, next) => {
    if (req.isAuthenticated() && req.user?.role === 'donor') return next();
    res.redirect('/donor/login');
};

// Logged in as a bank, even one that still has to change its password.
// Only for the change-password route itself.
const isBankAdminAllowingPasswordChange = (req, res, next) => {
    if (req.isAuthenticated() && req.user?.role === 'bank_admin') return next();
    res.status(401).json({ success: false, message: 'Please login' });
};

const isBankAdmin = (req, res, next) => {
    if (!(req.isAuthenticated() && req.user?.role === 'bank_admin')) {
        return res.redirect('/bank/login');
    }
    // After an admin reset, nothing else is allowed until the bank picks a new password
    if (req.user.must_change_password) {
        return res.status(403).json({
            success: false,
            mustChangePassword: true,
            message: 'Please choose a new password before continuing'
        });
    }
    next();
};

module.exports = { isAuthenticated, isAdmin, isDonor, isBankAdmin, isBankAdminAllowingPasswordChange };