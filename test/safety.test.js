// Login attempt limits and error messages that reveal nothing about the server.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { tag, mail, start, client, createBank } = require('./helpers');
const { serverError } = require('../utils/serverError');

before(start);

test('too many wrong passwords locks that account for this IP', async () => {
    const target = await createBank('locked');
    const bystander = await createBank('bystander');
    const guesser = client();

    for (let i = 0; i < 10; i++) {
        const res = await guesser('POST', '/api/bank/login', { username: target.email, password: `wrong${i}` });
        assert.equal(res.status, 401, `attempt ${i + 1}`);
    }
    const blocked = await guesser('POST', '/api/bank/login', { username: target.email, password: 'wrong' });
    assert.equal(blocked.status, 429);
    assert.match(blocked.data.message, /Too many failed attempts/);

    const rightButLocked = await guesser('POST', '/api/bank/login', { username: target.email, password: target.password });
    assert.equal(rightButLocked.status, 429, 'even the right password waits');

    const other = await client()('POST', '/api/bank/login', { username: bystander.email, password: bystander.password });
    assert.equal(other.status, 200, 'other accounts are not affected');
});

test('a successful login clears earlier failures', async () => {
    const bank = await createBank('recover');
    const c = client();
    for (let i = 0; i < 9; i++) await c('POST', '/api/bank/login', { username: bank.email, password: 'nope' });
    assert.equal((await c('POST', '/api/bank/login', { username: bank.email, password: bank.password })).status, 200);
    for (let i = 0; i < 9; i++) {
        assert.equal((await c('POST', '/api/bank/login', { username: bank.email, password: 'nope' })).status, 401);
    }
});

test('database errors are not sent to the browser', async () => {
    const sent = {};
    const res = { headersSent: false, status(code) { sent.status = code; return this; }, json(body) { sent.body = body; } };
    serverError(res, Object.assign(new Error("Unknown column 'secret_col' in 'field list'"), { code: 'ER_BAD_FIELD_ERROR' }));
    assert.equal(sent.status, 500);
    assert.doesNotMatch(sent.body.message, /secret_col|column|field list/i);
});

test('duplicate values get a clear 409 without SQL details', async () => {
    const sent = {};
    const res = { headersSent: false, status(code) { sent.status = code; return this; }, json(body) { sent.body = body; } };
    serverError(res, Object.assign(new Error('dup'), {
        code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry '123412341234' for key 'donor.aadhar'"
    }));
    assert.equal(sent.status, 409);
    assert.equal(sent.body.message, 'This Aadhaar number is already registered');
    assert.doesNotMatch(sent.body.message, /123412341234|donor\./);
});

test('a duplicate Aadhaar at signup is reported plainly', async () => {
    const aadhar = `9${tag}`.slice(0, 12).padEnd(12, '0');
    const anon = client();
    const body = (name) => ({ name, email: mail(name), password: 'Donor1234', re_password: 'Donor1234', aadhar });
    assert.equal((await anon('POST', '/api/donor/signup', body('aadharA'))).status, 200);
    const second = await anon('POST', '/api/donor/signup', body('aadharB'));
    assert.equal(second.status, 409);
    assert.equal(second.data.message, 'This Aadhaar number is already registered');
});

test('a malformed JSON body gets 400, not a server error', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/bank/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{not json' });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.message, 'Invalid request body');
});
