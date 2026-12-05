import React, { useState, useEffect } from 'react'
import { getBankDashboard, updateBank, approveDonation, completeDonation, deferDonation } from '../../services/api'
import Dialog from '../common/Dialog'
import './BankDashboard.css'

// Readings taken before a donation: [key, label, allowed range, step]
const READINGS = [
  ['weight_kg', 'Weight (kg)', 'at least 45', '0.1'],
  ['hemoglobin', 'Haemoglobin (g/dL)', 'at least 12.5', '0.1'],
  ['bp_systolic', 'Blood pressure, upper (mmHg)', '100–140', '1'],
  ['bp_diastolic', 'Blood pressure, lower (mmHg)', '60–90', '1'],
  ['pulse', 'Pulse (per minute)', '60–100', '1'],
  ['temperature_c', 'Temperature (°C)', 'up to 37.5', '0.1']
]
const CONFIRMATIONS = [
  ['no_alcohol', 'Donor is not under the influence of alcohol'],
  ['no_illness', 'Donor has no illness, infection or fever']
]

const BankDashboard = () => {
  const [activeSection, setActiveSection] = useState('dashboard')
  const [bankData, setBankData] = useState({})
  const [donors, setDonors] = useState([])
  const [donations, setDonations] = useState([])
  const [inventory, setInventory] = useState({})
  const [profile, setProfile] = useState({})
  const [selectedDate, setSelectedDate] = useState({})
  const [selectedTime, setSelectedTime] = useState({})
  // The approved donation being screened, and the screening form
  const [screenFor, setScreenFor] = useState(null)
  const [screening, setScreening] = useState({})
  const [deferReason, setDeferReason] = useState('')
  const [screenError, setScreenError] = useState(null)
  const [busy, setBusy] = useState(false)

  const fetchDashboard = async () => {
    try {
      const res = await getBankDashboard()
      const dashboardData = res.data.data || res.data
      
      setBankData(dashboardData.bankdata || {})
      setDonors(dashboardData.donordata || [])
      setDonations(dashboardData.donationdata || [])
      setInventory(dashboardData.bloodInventory || {})
      setProfile(dashboardData.bankdata || {})
    } catch (err) {
      console.error('Dashboard fetch error:', err)
    }
  }

  useEffect(() => {
    // Load once on open
    fetchDashboard()
  }, [])

  const handleUpdateProfile = async (e) => {
    e.preventDefault()
    try {
      const res = await updateBank(bankData.bank_id, profile)
      // Says so when the login email changed
      alert(res.data.message || 'Profile updated successfully')
      fetchDashboard()
    } catch (err) {
      alert(err.response?.data?.message || 'Update failed')
    }
  }

  const handleApproveDonation = async (donationId, date, time) => {
    if (!date || !time) {
      alert('Please select donation date and time')
      return
    }
    if (window.confirm('Approve this donation?')) {
      try {
        await approveDonation(donationId, { donation_date: date, donation_time: time })
      } catch (err) {
        alert(err.response?.data?.message || 'Could not approve donation')
      }
      fetchDashboard()
    }
  }

  const openScreening = (donation, donor) => {
    setScreenFor({ ...donation, donorName: donor?.name, bloodgroup: donor?.bloodgroup })
    setScreening({})
    setDeferReason('')
    setScreenError(null)
  }

  const handleCompleteDonation = async (e) => {
    e.preventDefault()
    setBusy(true)
    setScreenError(null)
    try {
      await completeDonation(screenFor.id, bankData.bank_id, screenFor.donor_id, screening)
      setScreenFor(null)
      fetchDashboard()
    } catch (err) {
      const data = err.response?.data || {}
      setScreenError({ message: data.message || 'Could not complete donation', problems: data.problems || [] })
      // Suggest the failed checks as the reason to defer
      if (data.problems?.length && !deferReason) setDeferReason(data.problems.join('; ').slice(0, 255))
    } finally {
      setBusy(false)
    }
  }

  const handleDeferDonation = async () => {
    if (!deferReason.trim()) {
      setScreenError({ message: 'Please write why the donor is deferred', problems: [] })
      return
    }
    setBusy(true)
    setScreenError(null)
    try {
      await deferDonation(screenFor.id, { reason: deferReason.trim(), screening })
      setScreenFor(null)
      fetchDashboard()
    } catch (err) {
      setScreenError({ message: err.response?.data?.message || 'Could not defer donation', problems: [] })
    } finally {
      setBusy(false)
    }
  }

  const totalBloodUnits = () => {
    if (!inventory) return 0
    let total = 0
    for (const key of Object.keys(inventory)) {
      total += Number(inventory[key]) || 0
    }
    return total
  }

  const pendingDonations = donations.filter(d => d.status === 'pending')
  const approvedDonations = donations.filter(d => d.status === 'approved')

  return (
    <div className="bank-dashboard-container">
      <div className="bank-sidebar">
        <h3><i className="ri-droplet-line" style={{ color: '#f9aa33' }}></i> Blood Bank Dashboard</h3>
        <ul>
          <li onClick={() => setActiveSection('dashboard')}>
            <i className="ri-dashboard-line" style={{ color: '#f9aa33' }}></i> Dashboard
          </li>
          <li onClick={() => setActiveSection('blood-inventory')}>
            <i className="ri-flask-line" style={{ color: '#f9aa33' }}></i> Blood Inventory
          </li>
          <li onClick={() => setActiveSection('upcoming-donation')}>
            <i className="ri-calendar-check-line" style={{ color: '#f9aa33' }}></i> Upcoming Donation
          </li>
          <li onClick={() => setActiveSection('donation-repository')}>
            <i className="ri-hand-heart-line" style={{ color: '#f9aa33' }}></i> Donation Request
          </li>
          <li onClick={() => setActiveSection('profile')}>
            <i className="ri-user-settings-line" style={{ color: '#f9aa33' }}></i> Profile
          </li>
        </ul>
      </div>

      <div className="bank-content">
        {/* Dashboard Section */}
        {activeSection === 'dashboard' && (
          <div>
            <div className="bank-welcome">
              <h2><i className="ri-bank-line" style={{ color: '#BF222B' }}></i> {bankData.Blood_Bank_Name}</h2>
              <p><i className="ri-map-pin-line" style={{ color: '#BF222B' }}></i> {bankData.Address}</p>
            </div>
            <div className="bank-stats">
              <div className="bank-stat-card">
                <h3><i className="ri-droplet-line" style={{ color: '#BF222B' }}></i> Total Blood Units</h3>
                <p>{totalBloodUnits()} units</p>
              </div>
              <div className="bank-stat-card">
                <h3><i className="ri-calendar-line" style={{ color: '#BF222B' }}></i> Upcoming Donations</h3>
                <p>{approvedDonations.length}</p>
              </div>
              <div className="bank-stat-card">
                <h3><i className="ri-time-line" style={{ color: '#BF222B' }}></i> Pending Requests</h3>
                <p>{pendingDonations.length}</p>
              </div>
            </div>
          </div>
        )}

        {/* Blood Inventory Section */}
        {activeSection === 'blood-inventory' && (
          <div className="bank-table-container">
            <h3><i className="ri-bar-chart-line" style={{ color: '#BF222B' }}></i> Blood Inventory Stock</h3>
            {inventory && Object.keys(inventory).length > 0 ? (
              <table className="bank-table">
                <thead>
                  <tr>
                    <th>Blood Type</th>
                    <th>Available Units</th>
                    <th>Last Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(inventory).map(([key, value]) => (
                    <tr key={key}>
                      <td><strong>{key}</strong></td>
                      <td>{value} units</td>
                      <td>{new Date().toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="bank-empty-state"><i className="ri-inbox-line"></i> No inventory data available</p>
            )}
          </div>
        )}

        {/* Upcoming Donation Section */}
        {activeSection === 'upcoming-donation' && (
          <div className="bank-table-container">
            <h3><i className="ri-calendar-event-line" style={{ color: '#BF222B' }}></i> Approved Donation Requests</h3>
            {approvedDonations.length === 0 ? (
              <p className="bank-empty-state"><i className="ri-inbox-line"></i> No approved donations</p>
            ) : (
              <table className="bank-table">
                <thead>
                  <tr>
                    <th>Donor Name</th>
                    <th>Blood Group</th>
                    <th>Donation Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {approvedDonations.map((d, i) => {
                    const donor = donors.find(don => don.id === d.donor_id)
                    return (
                      <tr key={i}>
                        <td>{donor?.name}</td>
                        <td><span className="status-approved">{donor?.bloodgroup}</span></td>
                        <td>{d.donation_date ? new Date(d.donation_date).toDateString() : 'Not scheduled'}</td>
                        <td>
                          <button 
                            onClick={() => openScreening(d, donor)} 
                            className="bank-complete-btn"
                          >
                            <i className="ri-stethoscope-line"></i> Screen &amp; Complete
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Donation Repository Section */}
        {activeSection === 'donation-repository' && (
          <div className="bank-table-container">
            <h3><i className="ri-list-check-line" style={{ color: '#BF222B' }}></i> Pending Donation Requests</h3>
            {pendingDonations.length === 0 ? (
              <p className="bank-empty-state"><i className="ri-inbox-line"></i> No pending requests</p>
            ) : (
              <table className="bank-table">
                <thead>
                  <tr>
                    <th>Donor Name</th>
                    <th>Blood Group</th>
                    <th>Request Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingDonations.map((d, i) => {
                    const donor = donors.find(don => don.id === d.donor_id)
                    return (
                      <tr key={i}>
                        <td>{donor?.name}</td>
                        <td><span className="status-pending">{donor?.bloodgroup}</span></td>
                        <td>{new Date(d.application_date).toDateString()}</td>
                        <td>
                          <div className="bank-action-input">
                            <input 
                              type="date" 
                              onChange={(e) => setSelectedDate({ ...selectedDate, [d.id]: e.target.value })}
                              min={new Date().toISOString().split('T')[0]}
                            />
                            <input 
                              type="time" 
                              onChange={(e) => setSelectedTime({ ...selectedTime, [d.id]: e.target.value })}
                            />
                            <button 
                              onClick={() => handleApproveDonation(d.id, selectedDate[d.id], selectedTime[d.id])} 
                              className="bank-approve-btn"
                            >
                              <i className="ri-thumb-up-line"></i> Approve
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Profile Section */}
        {activeSection === 'profile' && (
          <div className="bank-profile-form">
            <form onSubmit={handleUpdateProfile}>
              <h3><i className="ri-edit-line" style={{ color: '#BF222B' }}></i> Edit Bank Profile</h3>
              <label>
                <i className="ri-mail-line" style={{ color: '#BF222B' }}></i> Email
                <input type="email" value={profile.Email || ''} onChange={(e) => setProfile({ ...profile, Email: e.target.value })} />
              </label>
              <label>
                <i className="ri-bank-line" style={{ color: '#BF222B' }}></i> Bank Name
                <input type="text" value={profile.Blood_Bank_Name || ''} onChange={(e) => setProfile({ ...profile, Blood_Bank_Name: e.target.value })} />
              </label>
              <label>
                <i className="ri-hospital-line" style={{ color: '#BF222B' }}></i> Hospital Name
                <input type="text" value={profile.Hospital_Name || ''} onChange={(e) => setProfile({ ...profile, Hospital_Name: e.target.value })} />
              </label>
              <label>
                <i className="ri-phone-line" style={{ color: '#BF222B' }}></i> Mobile Number
                <input type="text" value={profile.Contact_No || ''} onChange={(e) => setProfile({ ...profile, Contact_No: e.target.value })} />
              </label>
              <label>
                <i className="ri-map-pin-line" style={{ color: '#BF222B' }}></i> Address
                <input type="text" value={profile.Address || ''} onChange={(e) => setProfile({ ...profile, Address: e.target.value })} />
              </label>
              <button type="submit" className="bank-update-btn">
                <i className="ri-save-line"></i> Update Profile
              </button>
            </form>
          </div>
        )}
      </div>

      {screenFor && (
        <Dialog title="Health screening" onClose={() => setScreenFor(null)}>
          <form onSubmit={handleCompleteDonation}>
            <p className="dialog-note">
              <strong>{screenFor.donorName}</strong> ({screenFor.bloodgroup}). Enter today's readings.
              The donation can only be completed if every reading is in range.
            </p>
            <div className="dialog-grid">
              {READINGS.map(([key, label, range, step]) => (
                <label key={key}>
                  <span>{label} <small>({range})</small></span>
                  <input type="number" step={step} min="0" required value={screening[key] ?? ''}
                    onChange={(e) => setScreening({ ...screening, [key]: e.target.value })} />
                </label>
              ))}
            </div>
            {CONFIRMATIONS.map(([key, label]) => (
              <label className="dialog-check" key={key}>
                <input type="checkbox" checked={screening[key] === true}
                  onChange={(e) => setScreening({ ...screening, [key]: e.target.checked })} />
                {label}
              </label>
            ))}
            {screenError && (
              <div className="dialog-error">
                {screenError.message}
                {screenError.problems.length > 0 && (
                  <ul>{screenError.problems.map((p) => <li key={p}>{p}</li>)}</ul>
                )}
              </div>
            )}
            <label className="dialog-field">
              Reason, if the donor can't donate today
              <input type="text" maxLength="255" value={deferReason} placeholder="e.g. Low haemoglobin, had alcohol"
                onChange={(e) => setDeferReason(e.target.value)} />
            </label>
            <div className="dialog-actions">
              <button type="button" className="dialog-warning" disabled={busy} onClick={handleDeferDonation}>
                Defer donor
              </button>
              <button type="submit" className="dialog-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Complete donation'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}

export default BankDashboard