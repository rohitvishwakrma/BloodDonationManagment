// A bank's blood stock, unit by unit.
//
// Each donation_history row is one unit, with its expiry date (42 days after
// collection) and a status: available, issued (given to a patient), discarded
// or expired. The inventory table keeps the count per blood group that the
// public "Search Blood" page reads; every change here moves it by one, so
// stock recorded before units were tracked ("untracked") is never lost.
const db = require('../config/db');
const { BLOOD_GROUPS } = require('../utils/donorRules');

// How far ahead the dashboard warns about expiring units
const EXPIRING_DAYS = 7;

const ensureInventoryRows = async (bankId, conn = db) => {
    for (const group of BLOOD_GROUPS) {
        await conn.query('INSERT IGNORE INTO inventory (bank_id, bloodgroup, quantity) VALUES (?, ?, 0)', [bankId, group]);
    }
};

// Marks available units past their expiry date as expired and takes them out
// of stock. One bank, or every bank when bankId is null.
// Returns [{ bank_id, blood_group, count }].
const expireUnits = async (bankId = null) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const [units] = await conn.query(
            `SELECT id, bank_id, blood_group FROM donation_history
             WHERE status = 'available' AND expiry_date < CURDATE() ${bankId === null ? '' : 'AND bank_id = ?'}
             FOR UPDATE`,
            bankId === null ? [] : [bankId]
        );
        if (units.length === 0) {
            await conn.commit();
            return [];
        }
        await conn.query(
            "UPDATE donation_history SET status = 'expired', used_at = NOW() WHERE id IN (?)",
            [units.map((u) => u.id)]
        );
        const counts = new Map();
        for (const u of units) {
            const key = `${u.bank_id}|${u.blood_group}`;
            counts.set(key, { bank_id: u.bank_id, blood_group: u.blood_group, count: (counts.get(key)?.count || 0) + 1 });
        }
        for (const c of counts.values()) {
            await conn.query(
                `UPDATE inventory SET quantity = GREATEST(quantity - ?, 0), last_updated_date = CURDATE()
                 WHERE bank_id = ? AND bloodgroup = ?`,
                [c.count, c.bank_id, c.blood_group]
            );
        }
        await conn.commit();
        return [...counts.values()];
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

// The bank's stock: per group, and every available unit soonest-expiring first
const getStock = async (bankId) => {
    await expireUnits(bankId);
    await ensureInventoryRows(bankId);
    const [[bank]] = await db.query('SELECT low_stock_units FROM bank WHERE bank_id = ?', [bankId]);
    const threshold = bank ? bank.low_stock_units : 3;

    const [inventory] = await db.query('SELECT bloodgroup, quantity FROM inventory WHERE bank_id = ?', [bankId]);
    const [units] = await db.query(
        `SELECT id, blood_group, donation_date, expiry_date, DATEDIFF(expiry_date, CURDATE()) AS days_left
         FROM donation_history WHERE bank_id = ? AND status = 'available'
         ORDER BY expiry_date, id`,
        [bankId]
    );

    const groups = BLOOD_GROUPS.map((group) => {
        const quantity = Number(inventory.find((r) => r.bloodgroup === group)?.quantity || 0);
        const tracked = units.filter((u) => u.blood_group === group).length;
        return {
            group,
            quantity,
            tracked,
            // Counted in stock, but from before units had expiry dates
            untracked: Math.max(quantity - tracked, 0),
            low: quantity < threshold
        };
    });

    return {
        threshold,
        groups,
        units: units.map((u) => ({ ...u, days_left: Number(u.days_left) })),
        expiringSoon: units.filter((u) => Number(u.days_left) <= EXPIRING_DAYS).length
    };
};

// One unit leaves stock: given to a patient ('issued') or thrown away
// ('discarded'). False if it isn't this bank's, or isn't available.
const useUnit = async (bankId, unitId, status) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const [[unit]] = await conn.query(
            `SELECT blood_group FROM donation_history
             WHERE id = ? AND bank_id = ? AND status = 'available' AND expiry_date >= CURDATE()
             FOR UPDATE`,
            [unitId, bankId]
        );
        if (!unit) {
            await conn.rollback();
            return false;
        }
        await conn.query('UPDATE donation_history SET status = ?, used_at = NOW() WHERE id = ?', [status, unitId]);
        await conn.query(
            `UPDATE inventory SET quantity = GREATEST(quantity - 1, 0), last_updated_date = CURDATE()
             WHERE bank_id = ? AND bloodgroup = ?`,
            [bankId, unit.blood_group]
        );
        await conn.commit();
        return true;
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

// One untracked unit of a group leaves stock. False if there are none.
const useUntrackedUnit = async (bankId, group) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const [[row]] = await conn.query(
            'SELECT quantity FROM inventory WHERE bank_id = ? AND bloodgroup = ? FOR UPDATE', [bankId, group]);
        const [[{ tracked }]] = await conn.query(
            "SELECT COUNT(*) AS tracked FROM donation_history WHERE bank_id = ? AND blood_group = ? AND status = 'available'",
            [bankId, group]
        );
        if (!row || row.quantity - tracked < 1) {
            await conn.rollback();
            return false;
        }
        await conn.query(
            'UPDATE inventory SET quantity = quantity - 1, last_updated_date = CURDATE() WHERE bank_id = ? AND bloodgroup = ?',
            [bankId, group]
        );
        await conn.commit();
        return true;
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

const setLowStockUnits = async (bankId, units) => {
    await db.query('UPDATE bank SET low_stock_units = ? WHERE bank_id = ?', [units, bankId]);
    // Recheck every group against the new level
    await db.query('UPDATE inventory SET low_alerted = 0 WHERE bank_id = ?', [bankId]);
};

module.exports = {
    EXPIRING_DAYS, ensureInventoryRows, expireUnits, getStock, useUnit, useUntrackedUnit, setLowStockUnits
};
