// Blood stock unit by unit: expiry, issuing and discarding, stock from
// before units were tracked, low-stock levels, and the alert emails.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const {
    db, start, client, createBank, createDonor, loginAs, SELF_CHECK_OK, SCREENING_OK
} = require('./helpers');
const { setMailOverride } = require('../utils/mailer');
const { runStockCheck } = require('../utils/stockAlerts');

let outbox = [];
before(async () => {
    await start();
    setMailOverride((message) => { outbox.push(message); });
});

// One unit in the bank's stock, expiring in `days` days (negative: already past)
const addUnit = async (bankId, group, days) => {
    const [r] = await db.query(
        `INSERT INTO donation_history (bank_id, blood_group, donation_date, expiry_date)
         VALUES (?, ?, CURDATE() + INTERVAL ? DAY, CURDATE() + INTERVAL ? DAY)`,
        [bankId, group, days - 42, days]
    );
    await db.query(
        `INSERT INTO inventory (bank_id, bloodgroup, quantity) VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE quantity = quantity + 1`, [bankId, group]);
    return r.insertId;
};

// Stock from before units were tracked: counted, but with no unit rows
const addUntracked = async (bankId, group, n) => {
    await db.query(
        `INSERT INTO inventory (bank_id, bloodgroup, quantity) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = quantity + ?`, [bankId, group, n, n]);
};

const groupOf = (stock, group) => stock.groups.find((g) => g.group === group);
const quantity = async (bankId, group) =>
    Number((await db.query('SELECT quantity FROM inventory WHERE bank_id = ? AND bloodgroup = ?', [bankId, group]))[0][0]?.quantity || 0);

test('the stock page lists units by expiry and flags low groups', async () => {
    const bank = await createBank('stocklist');
    const s = await loginAs('bank', bank);
    const late = await addUnit(bank.id, 'A+', 30);
    const soon = await addUnit(bank.id, 'A+', 2);
    await addUnit(bank.id, 'A+', 20);
    await addUntracked(bank.id, 'O+', 4);

    const res = await s('GET', '/api/bank/stock');
    assert.equal(res.status, 200);
    assert.equal(res.data.threshold, 3);
    assert.deepEqual(res.data.units.map((u) => u.id).filter((id) => [late, soon].includes(id)), [soon, late], 'soonest first');
    assert.equal(res.data.units[0].days_left, 2);
    assert.equal(res.data.expiringSoon, 1, 'one unit within 7 days');

    assert.deepEqual(groupOf(res.data, 'A+'), { group: 'A+', quantity: 3, tracked: 3, untracked: 0, low: false });
    assert.deepEqual(groupOf(res.data, 'O+'), { group: 'O+', quantity: 4, tracked: 0, untracked: 4, low: false });
    assert.equal(groupOf(res.data, 'B-').low, true, 'none at all is low');
    assert.equal(groupOf(res.data, 'B-').quantity, 0);
});

test('expired units leave stock, including the public search', async () => {
    const bank = await createBank('stockexpire');
    await db.query("UPDATE bank SET state = 'E2E State', district = 'E2E District' WHERE bank_id = ?", [bank.id]);
    const gone = await addUnit(bank.id, 'B+', -1);
    await addUnit(bank.id, 'B+', 0); // expires today: still usable
    assert.equal(await quantity(bank.id, 'B+'), 2);

    const search = await client()('POST', '/api/availability/search', { state: 'E2E State', district: 'E2E District', blood_group: 'B+' });
    assert.equal(search.data.data.totalUnits, 1, 'only the unexpired unit is offered');

    const [[row]] = await db.query('SELECT status, used_at FROM donation_history WHERE id = ?', [gone]);
    assert.equal(row.status, 'expired');
    assert.ok(row.used_at);
    assert.equal(await quantity(bank.id, 'B+'), 1);
});

test('a bank issues or discards its own available units, once', async () => {
    const bank = await createBank('stockuse');
    const other = await createBank('stockother');
    const s = await loginAs('bank', bank);
    const a = await addUnit(bank.id, 'AB-', 10);
    const b = await addUnit(bank.id, 'AB-', 10);
    const theirs = await addUnit(other.id, 'AB-', 10);

    assert.equal((await s('POST', `/api/bank/units/${a}/issue`)).status, 200);
    assert.equal((await s('POST', `/api/bank/units/${a}/discard`)).status, 400, 'not twice');
    assert.equal((await s('POST', `/api/bank/units/${b}/discard`)).status, 200);
    assert.equal((await s('POST', `/api/bank/units/${theirs}/issue`)).status, 400, "not another bank's");
    assert.equal((await s('POST', `/api/bank/units/${b}/sell`)).status, 404);

    const [rows] = await db.query('SELECT id, status FROM donation_history WHERE id IN (?) ORDER BY id', [[a, b, theirs]]);
    assert.deepEqual(rows.map((r) => r.status), ['issued', 'discarded', 'available']);
    assert.equal(await quantity(bank.id, 'AB-'), 0);
    assert.equal(await quantity(other.id, 'AB-'), 1);
});

test('untracked stock can be removed down to the tracked units', async () => {
    const bank = await createBank('stockuntracked');
    const s = await loginAs('bank', bank);
    await addUntracked(bank.id, 'O-', 2);
    await addUnit(bank.id, 'O-', 15);

    assert.equal((await s('POST', '/api/bank/stock/O-/untracked')).status, 200);
    assert.equal((await s('POST', '/api/bank/stock/O-/untracked')).status, 200);
    assert.equal((await s('POST', '/api/bank/stock/O-/untracked')).status, 400, 'the last one has an expiry date');
    assert.equal(await quantity(bank.id, 'O-'), 1);
    assert.equal((await s('POST', '/api/bank/stock/X/untracked')).status, 400);
});

test('the low-stock level can be changed', async () => {
    const bank = await createBank('stocklevel');
    const s = await loginAs('bank', bank);
    await addUntracked(bank.id, 'A-', 2);

    assert.equal((await s('PUT', '/api/bank/stock-settings', { low_stock_units: -1 })).status, 400);
    assert.equal((await s('PUT', '/api/bank/stock-settings', { low_stock_units: 1.5 })).status, 400);
    assert.equal(groupOf((await s('GET', '/api/bank/stock')).data, 'A-').low, true);
    assert.equal((await s('PUT', '/api/bank/stock-settings', { low_stock_units: 2 })).status, 200);
    const stock = (await s('GET', '/api/bank/stock')).data;
    assert.equal(stock.threshold, 2);
    assert.equal(groupOf(stock, 'A-').low, false);
});

test('the stock check emails each new problem once', async () => {
    const bank = await createBank('stockmail');
    await addUntracked(bank.id, 'A+', 5);
    await addUnit(bank.id, 'O+', 2);    // expires in 2 days
    await addUnit(bank.id, 'O+', 20);
    await addUnit(bank.id, 'B+', -3);   // already expired
    await addUntracked(bank.id, 'B+', 3);

    const mine = () => outbox.filter((m) => m.to === bank.email);
    outbox = [];
    await runStockCheck();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(mine().length, 1, 'one email per bank');
    const { subject, text } = mine()[0];
    assert.match(subject, /units expired, units expiring soon, low stock of/);
    assert.match(text, /1 unit passed the expiry date .*B\+ × 1/);
    assert.match(text, /1 unit expire soon: O\+ on/);
    assert.match(text, /Running low \(fewer than 3 units\): .*O\+ \(2\)/);
    assert.doesNotMatch(text, /A\+ \(/, 'A+ has 5: not low');

    outbox = [];
    await runStockCheck();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(mine().length, 0, 'nothing new, no email');

    // O+ recovers, then drops again: warned again
    await addUnit(bank.id, 'O+', 30);
    await runStockCheck();
    const [[unit]] = await db.query(
        "SELECT id FROM donation_history WHERE bank_id = ? AND blood_group = 'O+' AND status = 'available' ORDER BY expiry_date DESC LIMIT 1", [bank.id]);
    await (await loginAs('bank', bank))('POST', `/api/bank/units/${unit.id}/issue`);
    outbox = [];
    await runStockCheck();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(mine().length, 1);
    assert.match(mine()[0].text, /Running low .*O\+ \(2\)/);
});

test('completing a donation adds one unit that expires in 42 days', async () => {
    const bank = await createBank('stockdonate');
    const donor = await createDonor('stockdonate');
    const asBank = await loginAs('bank', bank);
    await (await loginAs('donor', donor))('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
    const [[don]] = await db.query('SELECT id FROM donation WHERE donor_id = ?', [donor.id]);
    await asBank('POST', `/api/bank/donation/approve/${don.id}`, { donation_date: '2027-01-01', donation_time: '10:00' });
    await asBank('POST', `/api/bank/donation/complete/${don.id}/${bank.id}/${donor.id}`, { screening: SCREENING_OK });

    const stock = (await asBank('GET', '/api/bank/stock')).data;
    assert.equal(stock.units.length, 1);
    assert.equal(stock.units[0].blood_group, 'O+');
    assert.equal(stock.units[0].days_left, 42);
    assert.deepEqual(groupOf(stock, 'O+'), { group: 'O+', quantity: 1, tracked: 1, untracked: 0, low: true });
});
