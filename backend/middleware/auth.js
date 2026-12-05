// Route guards. This is a JSON API, so a request without the right login gets
// 401 (not logged in) or 403 (logged in as someone else) - never a redirect to
// a page address, which belongs to the React app.
const deny = (res, status, message) => res.status(status).json({ success: false, message });

const requireRole = (role, loginMessage) => (req, res, next) => {
    if (!req.isAuthenticated()) return deny(res, 401, loginMessage);
    if (req.user?.role !== role) return deny(res, 403, 'You do not have access to this');
    next();
};

const isAuthenticated = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    deny(res, 401, 'Please login');
};

const isAdmin = requireRole('admin', 'Please log in as admin');
const isDonor = requireRole('donor', 'Please log in as a donor');

// Logged in as a bank, even one that still has to change its password.
// Only for the change-password route itself.
const isBankAdminAllowingPasswordChange = requireRole('bank_admin', 'Please log in as a blood bank');

const isBankAdmin = (req, res, next) => {
    isBankAdminAllowingPasswordChange(req, res, () => {
        // After an admin reset, nothing else is allowed until the bank picks a new password
        if (req.user.must_change_password) {
            return res.status(403).json({
                success: false,
                mustChangePassword: true,
                message: 'Please choose a new password before continuing'
            });
        }
        next();
    });
};

module.exports = { isAuthenticated, isAdmin, isDonor, isBankAdmin, isBankAdminAllowingPasswordChange };
