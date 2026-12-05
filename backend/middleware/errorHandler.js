const { serverError } = require('../utils/serverError');

// Last-resort handler for errors no route caught (Express 5 also sends
// rejected async handlers here). Same plain answer as serverError.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    // Malformed JSON in a request body is the client's mistake, not a server error
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, message: 'Invalid request body' });
    }
    serverError(res, err);
};

module.exports = errorHandler;
