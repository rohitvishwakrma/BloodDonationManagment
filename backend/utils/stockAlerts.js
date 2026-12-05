// Checks every bank's stock on a timer: takes expired units out, then emails
// a bank about anything new: a group that has gone low, units expiring within
// three days, or units that just expired. Each warning is sent once; a low
// group is warned about again only after it has recovered and dropped again.
const db = require('../config/db');
const { expireUnits, ensureInventoryRows } = require('../models/stockModel');
const notify = require('./notify');

const EMAIL_EXPIRING_DAYS = 3;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

const runStockCheck = async () => {
    const expired = await expireUnits(null);
    const [banks] = await db.query("SELECT bank_id, low_stock_units FROM bank WHERE Action = 'accepted'");
    let emailed = 0;

    for (const bank of banks) {
        await ensureInventoryRows(bank.bank_id);

        // Recovered groups can be warned about again later
        await db.query('UPDATE inventory SET low_alerted = 0 WHERE bank_id = ? AND quantity >= ? AND low_alerted = 1',
            [bank.bank_id, bank.low_stock_units]);
        const [low] = await db.query(
            'SELECT bloodgroup, quantity FROM inventory WHERE bank_id = ? AND quantity < ? AND low_alerted = 0 ORDER BY bloodgroup',
            [bank.bank_id, bank.low_stock_units]
        );
        const [expiring] = await db.query(
            `SELECT id, blood_group, expiry_date FROM donation_history
             WHERE bank_id = ? AND status = 'available' AND expiry_alerted = 0
               AND expiry_date <= CURDATE() + INTERVAL ? DAY
             ORDER BY expiry_date`,
            [bank.bank_id, EMAIL_EXPIRING_DAYS]
        );
        const expiredHere = expired.filter((e) => e.bank_id === bank.bank_id);
        if (!low.length && !expiring.length && !expiredHere.length) continue;

        if (low.length) {
            await db.query('UPDATE inventory SET low_alerted = 1 WHERE bank_id = ? AND bloodgroup IN (?)',
                [bank.bank_id, low.map((l) => l.bloodgroup)]);
        }
        if (expiring.length) {
            await db.query('UPDATE donation_history SET expiry_alerted = 1 WHERE id IN (?)', [expiring.map((u) => u.id)]);
        }
        await notify.stockAlert(bank.bank_id, {
            low, expiring, expired: expiredHere, lowStockUnits: bank.low_stock_units
        });
        emailed += 1;
    }
    return { expiredUnits: expired.reduce((n, e) => n + e.count, 0), banksEmailed: emailed };
};

// Runs a minute after start, then every 6 hours. Errors are logged.
const startStockChecks = () => {
    const run = () => runStockCheck()
        .then((r) => { if (r.expiredUnits || r.banksEmailed) console.log('Stock check:', r); })
        .catch((err) => console.error('Stock check failed:', err.message));
    setTimeout(run, 60 * 1000).unref();
    setInterval(run, CHECK_EVERY_MS).unref();
};

module.exports = { runStockCheck, startStockChecks, EMAIL_EXPIRING_DAYS };
