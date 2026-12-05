// Public totals on the About page come from the database.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { db, start, client, createBank, createDonor } = require('./helpers');

before(start);

const getStats = async () => {
    const res = await client()('GET', '/api/stats');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    return res.data.stats;
};

test('stats are open to everyone and hold only numbers', async () => {
    const stats = await getStats();
    assert.deepEqual(Object.keys(stats).sort(), ['banks', 'camps', 'donations', 'donors']);
    for (const value of Object.values(stats)) assert.ok(Number.isInteger(value) && value >= 0);
});

test('stats match the database and count only approved banks', async () => {
    const before = await getStats();
    await createDonor('statsdonor');
    await createBank('statsaccepted');
    await createBank('statspending', { accepted: false });
    const after = await getStats();
    assert.equal(after.donors, before.donors + 1);
    assert.equal(after.banks, before.banks + 1, 'a pending bank is not counted');

    const [[real]] = await db.query("SELECT COUNT(*) AS n FROM bank WHERE Action = 'accepted'");
    assert.equal(after.banks, Number(real.n));
});
