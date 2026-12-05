const db = require('../config/db');

// Site-wide totals for the public About page. Counts only: nothing that
// identifies a donor, bank or camp.
const getPublicStats = async () => {
    const [[row]] = await db.query(`
        SELECT
            (SELECT COUNT(*) FROM donor) AS donors,
            (SELECT COUNT(*) FROM bank WHERE Action = 'accepted') AS banks,
            (SELECT COUNT(*) FROM blood_camp WHERE Action = 'accepted') AS camps,
            (SELECT COUNT(*) FROM donation_history) AS donations
    `);
    return {
        donors: Number(row.donors),
        banks: Number(row.banks),
        camps: Number(row.camps),
        donations: Number(row.donations)
    };
};

module.exports = { getPublicStats };
