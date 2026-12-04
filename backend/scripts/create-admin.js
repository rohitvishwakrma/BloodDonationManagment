// Creates an admin account. Use it once for the first admin of a new database;
// after that, admins add other admins from the dashboard.
//
//   npm run admin:create
//
// Asks for username, email and password (the password is not shown or saved
// in shell history). Reads DB_* or Railway MYSQL* env vars, like the server.
require('dotenv').config();
const readline = require('readline');
const db = require('../config/db');
const { addAdmin } = require('../models/adminModel');

// One reader for every question. Its line iterator queues lines, so piped
// input that arrives all at once is not lost between questions.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
const lines = rl[Symbol.asyncIterator]();
let hideTyping = false;
const writeOutput = rl._writeToOutput.bind(rl);
// While a password is typed, echo nothing
rl._writeToOutput = (s) => { if (!hideTyping) writeOutput(s); };

const ask = async (question, hidden = false) => {
    process.stdout.write(question);
    hideTyping = hidden;
    const { value, done } = await lines.next();
    hideTyping = false;
    if (hidden || !process.stdin.isTTY) process.stdout.write('\n');
    if (done) throw new Error('input ended before all answers were given');
    return value.trim();
};

(async () => {
    const username = await ask('Admin username: ');
    const email = await ask('Admin email: ');
    const password = await ask('Password (8+ letters and numbers): ', true);
    const re_password = await ask('Confirm password: ', true);
    rl.close();

    const result = await addAdmin({ username, email, password, re_password });
    if (result.error) {
        console.error(`Not created: ${result.error}`);
        process.exitCode = 1;
    } else {
        console.log(`Admin "${result.username}" (${result.email}) created. Log in at /#/admin/login.`);
    }
})().catch((err) => {
    console.error('admin:create failed:', err.message);
    process.exitCode = 1;
}).finally(() => db.pool.end());
