// Answers a request that failed unexpectedly. The full error goes to the server
// log (Railway logs); the browser only gets a plain message, never database or
// code details such as table names, SQL or file paths.
const serverError = (res, err) => {
    console.error('Server error:', err);
    if (res.headersSent) return;

    // A UNIQUE column clash (e.g. an Aadhaar number or email already used)
    if (err?.code === 'ER_DUP_ENTRY') {
        const field = /for key '(?:[^.']+\.)?([^']+)'/.exec(err.sqlMessage || '')?.[1] || '';
        const what = /aadhar/i.test(field) ? 'Aadhaar number'
            : /email|username/i.test(field) ? 'email'
            : null;
        return res.status(409).json({
            success: false,
            message: what ? `This ${what} is already registered` : 'This record already exists'
        });
    }

    res.status(500).json({ success: false, message: 'Something went wrong on the server. Please try again.' });
};

module.exports = { serverError };
