// Every API address is under /api; page addresses never reach the API.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { start, client, createBank, loginAs } = require('./helpers');

let base;
before(async () => { base = await start(); });

// All API routes, as [method, path]. Each must exist under /api (anything but 404).
const API_ROUTES = [
    ['GET', '/api/health'], ['GET', '/api/stats'], ['GET', '/api/current-user'], ['POST', '/api/logout'],
    ['GET', '/api/auth/status'], ['GET', '/api/auth/current-user'], ['POST', '/api/auth/logout'],
    ['POST', '/api/auth/forgot-password'], ['GET', '/api/auth/reset-password/abc'], ['POST', '/api/auth/reset-password'],
    ['POST', '/api/admin/login'], ['POST', '/api/admin/signup'], ['GET', '/api/admin/dashboard'],
    ['POST', '/api/admin/acceptBloodBank/1'], ['POST', '/api/admin/resetBankPassword/1'],
    ['POST', '/api/admin/rejectBloodBank/1'], ['POST', '/api/admin/acceptCamp/1'], ['POST', '/api/admin/rejectCamp/1'],
    ['GET', '/api/admin/banks'], ['GET', '/api/admin/camps'], ['POST', '/api/admin/logout'],
    ['POST', '/api/bank/login'], ['GET', '/api/bank/dashboard'], ['POST', '/api/bank/register'],
    ['POST', '/api/bank/donation/approve/1'], ['POST', '/api/bank/donation/complete/1/1/1'], ['POST', '/api/bank/donation/defer/1'],
    ['PUT', '/api/bank/profile/1'], ['GET', '/api/bank/inventory'], ['GET', '/api/bank/donations'],
    ['POST', '/api/bank/change-password'], ['POST', '/api/bank/logout'],
    ['POST', '/api/donor/signup'], ['POST', '/api/donor/login'], ['GET', '/api/donor/dashboard'],
    ['PUT', '/api/donor/profile/1'], ['POST', '/api/donor/banks/search'], ['POST', '/api/donor/donation-request'],
    ['DELETE', '/api/donor/donation-request/1'], ['GET', '/api/donor/donation-history'], ['GET', '/api/donor/banks'],
    ['POST', '/api/donor/logout'],
    ['POST', '/api/camp/register'], ['POST', '/api/camp/search'], ['GET', '/api/camp/camps'], ['GET', '/api/camp/accepted-camps'],
    ['POST', '/api/requests'], ['GET', '/api/requests'], ['PUT', '/api/donor/alerts'],
    ['GET', '/api/bank/stock'], ['POST', '/api/bank/units/1/issue'], ['POST', '/api/bank/stock/O+/untracked'], ['PUT', '/api/bank/stock-settings'],
    ['GET', '/api/admin/requests'], ['POST', '/api/admin/requests/1/approve'], ['POST', '/api/admin/requests/1/reject'], ['POST', '/api/admin/requests/1/close'],
    ['POST', '/api/availability/search'], ['GET', '/api/availability/blood-groups'],
    ['GET', '/api/availability/states'], ['GET', '/api/availability/districts/Kerala']
];

test('every API route answers under /api', async () => {
    const anon = client();
    for (const [method, path] of API_ROUTES) {
        const res = await anon(method, path, method === 'GET' ? undefined : {});
        assert.notEqual(res.status, 404, `${method} ${path} should exist`);
        assert.ok(res.data !== null, `${method} ${path} should answer JSON`);
    }
});

test('unknown /api addresses get a JSON 404', async () => {
    for (const path of ['/api/nope', '/api/bank/nope', '/api/admin/check-db']) {
        const res = await client()('GET', path);
        assert.equal(res.status, 404, path);
        assert.equal(res.data.success, false);
    }
});

test('protected routes answer 401 JSON, never a redirect to a page', async () => {
    for (const path of ['/api/admin/dashboard', '/api/bank/dashboard', '/api/donor/dashboard']) {
        const res = await client()('GET', path);
        assert.equal(res.status, 401, path);
        assert.equal(res.data.success, false);
    }
});

test('a user of one kind gets 403 on another kind\'s routes', async () => {
    const bank = await loginAs('bank', await createBank('wrongrole'));
    assert.equal((await bank('GET', '/api/admin/dashboard')).status, 403);
    assert.equal((await bank('GET', '/api/donor/dashboard')).status, 403);
});

test('page addresses never reach the API', async () => {
    // A browser loading a page asks for HTML; it must not get API JSON
    for (const page of ['/bank/login', '/bank/dashboard', '/admin/dashboard', '/donor/dashboard', '/camp/search', '/availability']) {
        const res = await fetch(base + page, { headers: { Accept: 'text/html,application/xhtml+xml' } });
        const body = await res.text();
        assert.ok(!/"success"\s*:\s*false|Please log in/.test(body), `${page} must not answer as the API`);
    }
});

test('old addresses without /api still work for API calls (temporary)', async () => {
    const bank = await createBank('legacy');
    const c = client();
    const login = await c('POST', '/bank/login', { username: bank.email, password: bank.password });
    assert.equal(login.status, 200);
    const dash = await c('GET', '/bank/dashboard'); // axios-style JSON request
    assert.equal(dash.status, 200);
    assert.equal(dash.data.success, true);
});
