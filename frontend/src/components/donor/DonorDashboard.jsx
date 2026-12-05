import React, { useState, useEffect } from 'react'
import { useAuth } from '../../context/useAuth'
import { getDonorDashboard, updateDonor, updateDonorAlerts, searchBanksByLocation, donateRequest, dropRequest } from '../../services/api'
import Dialog from '../common/Dialog'
import './DonorDashboard.css'

// Asked before every donation request. The answer to each must be "No".
const HEALTH_QUESTIONS = [
  ['alcohol_24h', 'Have you had alcohol in the last 24 hours?'],
  ['illness', 'Do you have fever, cold or any other illness right now?'],
  ['antibiotics', 'Are you taking antibiotics or other medicine?'],
  ['tattoo_surgery_12m', 'Have you had a tattoo, piercing or surgery in the last 12 months?']
]

const formatDate = (day) => new Date(`${day}T00:00:00`).toDateString()

const DonorDashboard = () => {
  const { user } = useAuth()
  const [activeSection, setActiveSection] = useState('dashboard')
  const [donationData, setDonationData] = useState([])
  const [banks, setBanks] = useState([])
  const [searchResult, setSearchResult] = useState([])
  const [location, setLocation] = useState({ state: '', district: '' })
  const [profile, setProfile] = useState({})
  const [searching, setSearching] = useState(false)
  const [nextEligible, setNextEligible] = useState(null)
  // The bank the donor is answering the health questions for
  const [askBank, setAskBank] = useState(null)
  const [answers, setAnswers] = useState({})
  const [askError, setAskError] = useState('')
  const [sending, setSending] = useState(false)
  const [alerts, setAlerts] = useState({ pin: '', notify_urgent: true })

  useEffect(() => {
    fetchDashboard()
  }, [])

  
  const fetchDashboard = async () => {
    try {
        const res = await getDonorDashboard()
        console.log('Full Response:', res)
        console.log('Response data:', res.data)
        
        // Fix: Check response structure
        const responseData = res.data.data || res.data
        console.log('User Data:', responseData.user)
        console.log('Donation History:', responseData.donationHistory)
        console.log('Banks:', responseData.banks)
        
        setDonationData(responseData.donationHistory || [])
        setBanks(responseData.banks || [])
        setProfile(responseData.user || {})
        setNextEligible(responseData.nextEligibleDate || null)
        const user = responseData.user || {}
        setAlerts({ pin: user.pin || '', notify_urgent: Boolean(user.notify_urgent) })
    } catch (err) {
        console.error('Dashboard error:', err)
    }
}

  const handleUpdateProfile = async (e) => {
    e.preventDefault()
    try {
      await updateDonor(user.id, profile)
      alert('Profile updated successfully')
      fetchDashboard()
    } catch (err) {
      alert(err.response?.data?.message || 'Update failed')
    }
  }

  const handleSaveAlerts = async (e) => {
    e.preventDefault()
    try {
      const res = await updateDonorAlerts({ pin: alerts.pin.trim(), notify_urgent: alerts.notify_urgent })
      alert(res.data.message)
    } catch (err) {
      alert(err.response?.data?.message || 'Could not save alerts')
    }
  }

  const handleSearchBanks = async (e) => {
    e.preventDefault()
    if (!location.state || !location.district) {
      alert('Please select both state and district')
      return
    }
    
    setSearching(true)
    try {
      console.log('Sending location:', location)
      const res = await searchBanksByLocation(location)
      console.log('API Response:', res.data)
      
      // Fix: Get banks data from response
      let banksData = []
      if (res.data.data) {
        banksData = res.data.data
      } else if (res.data.bankdata) {
        banksData = res.data.bankdata
      } else if (Array.isArray(res.data)) {
        banksData = res.data
      }
      
      console.log('Banks data:', banksData)
      setSearchResult(banksData)
      
      if (banksData.length === 0) {
        alert('No banks found in this location')
      }
    } catch (err) {
      console.error('Search error:', err)
      alert('Failed to search banks')
    } finally {
      setSearching(false)
    }
  }

  const handleDonate = (bank) => {
    setAskBank(bank)
    setAnswers({})
    setAskError('')
  }

  const handleSendRequest = async (e) => {
    e.preventDefault()
    if (HEALTH_QUESTIONS.some(([key]) => answers[key] === undefined)) {
      setAskError('Please answer every question')
      return
    }
    setSending(true)
    setAskError('')
    try {
      await donateRequest({ bank_id: askBank.bank_id, self_check: answers })
      setAskBank(null)
      alert('Donation request sent successfully!')
      fetchDashboard()
    } catch (err) {
      setAskError(err.response?.data?.message || 'Failed to send request')
    } finally {
      setSending(false)
    }
  }

  const handleDropRequest = async (donorId) => {
    if (window.confirm('Are you sure you want to drop this request?')) {
      await dropRequest(donorId)
      fetchDashboard()
    }
  }

  // Open requests, and deferrals so the donor sees why
  const pendingRequests = donationData.filter(d => ['pending', 'approved', 'deferred'].includes(d.status))
  const completedDonations = donationData.filter(d => d.status === 'completed')
  
  // Display banks - search result or all banks
  const displayBanks = searchResult.length > 0 ? searchResult : banks

  return (
    <div className="donor-dashboard-container">
      <div className="donor-sidebar">
        <h2>Donor Dashboard</h2>
        <ul>
          <li onClick={() => setActiveSection('dashboard')}>Dashboard</li>
          <li onClick={() => setActiveSection('donation-history')}>Donation History</li>
          <li onClick={() => setActiveSection('donation-repository')}>Donation Request</li>
          <li onClick={() => setActiveSection('profile')}>Profile</li>
        </ul>
      </div>
      
      <div className="donor-content">
        {/* Dashboard Section */}
        {activeSection === 'dashboard' && (
          <section>
            <div className="donor-welcome">
              <h2>Welcome, {profile.name}</h2>
            </div>
            <div className="donor-overview">
              <div className="donor-card">
                <h3>Blood Type</h3>
                <p>{profile.bloodgroup}</p>
              </div>
              <div className="donor-card">
                <h3>Total Donations</h3>
                <p>{profile.total_donation || 0}</p>
              </div>
              <div className="donor-card">
                <h3>Next Donation</h3>
                <p className="donor-next">{nextEligible ? `From ${formatDate(nextEligible)}` : 'You can donate now'}</p>
              </div>
            </div>
            <div className="donor-table-container">
              <h3>Recent Donation Requests</h3>
              <table className="donor-table">
                <thead>
                  <tr>
                    <th>Application Date</th>
                    <th>Bank Name</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingRequests.length === 0 ? (
                    <tr><td colSpan="4" style={{textAlign: 'center'}}>No donation requests</td></tr>
                  ) : (
                    pendingRequests.map((d, i) => (
                      <tr key={i}>
                        <td>{new Date(d.application_date).toDateString()}</td>
                        <td>{d.Blood_Bank_Name}</td>
                        <td>
                          <span className={`status-${d.status}`}>{d.status}</span>
                          {d.status === 'deferred' && d.deferral_reason && (
                            <div className="donor-deferral">{d.deferral_reason}</div>
                          )}
                        </td>
                        <td>
                          {d.status === 'pending' ? (
                            <button onClick={() => handleDropRequest(d.donor_id)} className="donor-drop-btn">
                              Drop Request
                            </button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Donation History Section */}
        {activeSection === 'donation-history' && (
          <section>
            <div className="donor-table-container">
              <h3>Donation History</h3>
              <table className="donor-table">
                <thead>
                  <tr>
                    <th>Donation Date</th>
                    <th>Blood Group</th>
                    <th>Bank Name</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {completedDonations.length === 0 ? (
                    <tr><td colSpan="4" style={{textAlign: 'center'}}>No donation history found</td></tr>
                  ) : (
                    completedDonations.map((d, i) => (
                      <tr key={i}>
                        <td>{new Date(d.donation_date).toDateString()}</td>
                        <td>{d.blood_type}</td>
                        <td>{d.Blood_Bank_Name}</td>
                        <td><span className="status-completed">Completed</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Donation Request Section */}
        {activeSection === 'donation-repository' && (
          <section>
            <form onSubmit={handleSearchBanks} className="donor-search-form">
              <select 
                value={location.state}
                onChange={(e) => setLocation({ ...location, state: e.target.value, district: '' })} 
                required
              >
                <option value="">Select State</option>
                <option value="Madhya Pradesh">Madhya Pradesh</option>
              </select>
              <select 
                value={location.district}
                onChange={(e) => setLocation({ ...location, district: e.target.value })} 
                required
                disabled={!location.state}
              >
                <option value="">Select District</option>
                <option value="Bhopal">Bhopal</option>
                <option value="Indore">Indore</option>
                <option value="Jabalpur">Jabalpur</option>
                <option value="Gwalior">Gwalior</option>
                <option value="Ujjain">Ujjain</option>
              </select>
              <button type="submit" className="donor-search-btn" disabled={searching}>
                {searching ? 'Searching...' : 'Search Banks'}
              </button>
            </form>
            {nextEligible && (
              <p className="donor-wait-note">
                You gave blood recently. You can ask to donate again from {formatDate(nextEligible)}.
              </p>
            )}
            <div className="donor-table-container">
              <h3>Available Blood Banks</h3>
              {displayBanks.length === 0 ? (
                <p style={{ textAlign: 'center', padding: '40px' }}>
                  {searchResult.length === 0 && location.state && location.district 
                    ? 'No banks found in this location' 
                    : 'Please search for banks in your area'}
                </p>
              ) : (
                <table className="donor-table">
                  <thead>
                    <tr>
                      <th>Bank Name</th>
                      <th>Category</th>
                      <th>Email</th>
                      <th>Contact</th>
                      <th>Address</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayBanks.map((bank, i) => (
                      <tr key={i}>
                        <td>{bank.Blood_Bank_Name}</td>
                        <td>{bank.Category}</td>
                        <td>{bank.Email}</td>
                        <td>{bank.Contact_No || bank.Conatct_No || 'N/A'}</td>
                        <td>{bank.Address}</td>
                        <td>
                          <button onClick={() => handleDonate(bank)} className="donor-donate-btn" disabled={Boolean(nextEligible)}>
                            Donate Here
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* Profile Section */}
        {activeSection === 'profile' && (
          <section>
            <form onSubmit={handleUpdateProfile} className="donor-profile-form">
              <h3>Edit Profile</h3>
              <label>
                Email
                <input type="email" value={profile.email || ''} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
              </label>
              <label>
                Name
                <input type="text" value={profile.name || ''} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
              </label>
              <label>
                Mobile
                <input type="text" value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
              </label>
              <label>
                Address
                <input type="text" value={profile.address || ''} onChange={(e) => setProfile({ ...profile, address: e.target.value })} />
              </label>
              <button type="submit" className="donor-update-btn">
                Update Profile
              </button>
            </form>

            <form onSubmit={handleSaveAlerts} className="donor-profile-form donor-alerts-form">
              <h3>Urgent Request Alerts</h3>
              <p className="donor-alerts-note">
                When a patient near you needs blood your group can give, we can email you.
                &quot;Near you&quot; means the same area as your pincode.
              </p>
              <label>
                Pincode
                <input type="text" inputMode="numeric" maxLength="6" pattern="[1-9][0-9]{5}" title="6-digit pincode"
                  value={alerts.pin} onChange={(e) => setAlerts({ ...alerts, pin: e.target.value })} />
              </label>
              <label className="donor-alerts-check">
                <input type="checkbox" checked={alerts.notify_urgent}
                  onChange={(e) => setAlerts({ ...alerts, notify_urgent: e.target.checked })} />
                Email me about urgent requests
              </label>
              <button type="submit" className="donor-update-btn">
                Save Alerts
              </button>
            </form>
          </section>
        )}
      </div>

      {askBank && (
        <Dialog title="Before you donate" onClose={() => setAskBank(null)}>
          <form onSubmit={handleSendRequest}>
            <p className="dialog-note">
              A few health questions for your request to <strong>{askBank.Blood_Bank_Name}</strong>.
              The bank will also check you before the donation.
            </p>
            {HEALTH_QUESTIONS.map(([key, question]) => (
              <div className="dialog-question" key={key}>
                <span>{question}</span>
                <span className="dialog-choices">
                  <label>
                    <input type="radio" name={key} checked={answers[key] === true}
                      onChange={() => setAnswers({ ...answers, [key]: true })} /> Yes
                  </label>
                  <label>
                    <input type="radio" name={key} checked={answers[key] === false}
                      onChange={() => setAnswers({ ...answers, [key]: false })} /> No
                  </label>
                </span>
              </div>
            ))}
            {askError && <div className="dialog-error">{askError}</div>}
            <div className="dialog-actions">
              <button type="button" className="dialog-secondary" onClick={() => setAskBank(null)}>Cancel</button>
              <button type="submit" className="dialog-primary" disabled={sending}>
                {sending ? 'Sending...' : 'Send request'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}

export default DonorDashboard