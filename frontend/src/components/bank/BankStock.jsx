import React, { useState } from 'react'
import { markStockUnit, removeUntrackedUnit, updateStockSettings } from '../../services/api'

const expiryText = (days) => {
  if (days === 0) return 'Expires today'
  if (days === 1) return 'Expires tomorrow'
  return `${days} days left`
}

// The bank's blood stock: totals per group, every unit with its expiry date,
// and the level below which a group counts as low.
// stock: the /api/bank/stock answer; onChange reloads it.
const BankStock = ({ stock, onChange }) => {
  const [level, setLevel] = useState(null)
  const [busy, setBusy] = useState(false)

  if (!stock) {
    return <p className="bank-empty-state"><i className="ri-loader-4-line"></i> Loading stock...</p>
  }

  const act = async (call, question) => {
    if (question && !window.confirm(question)) return
    setBusy(true)
    try {
      await call()
    } catch (err) {
      alert(err.response?.data?.message || 'Could not update stock')
    } finally {
      setBusy(false)
      onChange()
    }
  }

  const handleLevel = async (e) => {
    e.preventDefault()
    try {
      const res = await updateStockSettings({ low_stock_units: Number(level) })
      alert(res.data.message)
      setLevel(null)
      onChange()
    } catch (err) {
      alert(err.response?.data?.message || 'Could not save')
    }
  }

  const untracked = stock.groups.filter((g) => g.untracked > 0)

  return (
    <div className="bank-stock">
      <div className="bank-table-container">
        <h3><i className="ri-bar-chart-line" style={{ color: '#BF222B' }}></i> Blood Stock</h3>
        <div className="bank-stock-groups">
          {stock.groups.map((g) => (
            <div key={g.group} className={`bank-stock-group ${g.low ? 'low' : ''}`}>
              <span className="bank-stock-name">{g.group}</span>
              <span className="bank-stock-count">{g.quantity}</span>
              <span className="bank-stock-label">{g.low ? 'Low' : `unit${g.quantity === 1 ? '' : 's'}`}</span>
            </div>
          ))}
        </div>

        <form className="bank-stock-level" onSubmit={handleLevel}>
          <label>
            Warn me when a blood group has fewer than
            <input type="number" min="0" max="100" required
              value={level ?? stock.threshold} onChange={(e) => setLevel(e.target.value)} />
            units
          </label>
          {level !== null && Number(level) !== stock.threshold && <button type="submit">Save</button>}
        </form>
      </div>

      <div className="bank-table-container">
        <h3><i className="ri-time-line" style={{ color: '#BF222B' }}></i> Units in Stock (soonest to expire first)</h3>
        <p className="bank-stock-hint">
          Blood can be used for 42 days. When a unit is given to a patient, mark it <strong>Issued</strong>;
          if it is spoiled, <strong>Discard</strong> it. Expired units are taken out of stock automatically.
        </p>
        {stock.units.length === 0 ? (
          <p className="bank-empty-state"><i className="ri-inbox-line"></i> No units with an expiry date in stock</p>
        ) : (
          <table className="bank-table">
            <thead>
              <tr>
                <th>Blood Group</th>
                <th>Collected</th>
                <th>Expires</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {stock.units.map((u) => (
                <tr key={u.id} className={u.days_left <= 7 ? 'bank-stock-expiring' : ''}>
                  <td><strong>{u.blood_group}</strong></td>
                  <td>{new Date(u.donation_date).toDateString()}</td>
                  <td>
                    {new Date(u.expiry_date).toDateString()}
                    <div className="bank-stock-days">{expiryText(u.days_left)}</div>
                  </td>
                  <td>
                    <div className="bank-stock-actions">
                      <button className="bank-approve-btn" disabled={busy}
                        onClick={() => act(() => markStockUnit(u.id, 'issue'), `Mark this ${u.blood_group} unit as given to a patient?`)}>
                        Issued
                      </button>
                      <button className="bank-discard-btn" disabled={busy}
                        onClick={() => act(() => markStockUnit(u.id, 'discard'), `Discard this ${u.blood_group} unit?`)}>
                        Discard
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {untracked.length > 0 && (
        <div className="bank-table-container">
          <h3><i className="ri-question-line" style={{ color: '#BF222B' }}></i> Stock Without an Expiry Date</h3>
          <p className="bank-stock-hint">
            These units were recorded before each unit had an expiry date. Remove them one at a time as they are used or thrown away.
          </p>
          <table className="bank-table">
            <thead>
              <tr>
                <th>Blood Group</th>
                <th>Units</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {untracked.map((g) => (
                <tr key={g.group}>
                  <td><strong>{g.group}</strong></td>
                  <td>{g.untracked}</td>
                  <td>
                    <button className="bank-discard-btn" disabled={busy}
                      onClick={() => act(() => removeUntrackedUnit(g.group), `Remove one ${g.group} unit from stock?`)}>
                      Remove one
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default BankStock
