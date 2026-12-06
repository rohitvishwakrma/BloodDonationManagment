import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import {
  getAdminDashboard, acceptBank, rejectBank, acceptCamp, rejectCamp, resetBankPassword,
  getAdminRequests, approveRequest, rejectRequest, closeRequest
} from '../../services/api'
import { showBankCredentials } from '../../utils/bankCredentials'
import AddAdmin from './AddAdmin'
import './AdminDashboard.css'

const AdminDashboard = () => {
  const { logout } = useAuth()
  const navigate = useNavigate()

  // End the session on the server, not just leave the page
  // Leave the dashboard first: once logout clears the user, the dashboard's
  // login guard would otherwise send the admin to the home page instead.
  const handleLogout = async () => {
    navigate('/admin/login', { replace: true })
    await logout()
  }
  const [activeTab, setActiveTab] = useState('banks')
  const [banks, setBanks] = useState([])
  const [camps, setCamps] = useState([])
  const [requests, setRequests] = useState([])
  const [stats, setStats] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchDashboard()
  }, [])

  const fetchDashboard = async () => {
    setLoading(true)
    try {
      const [res, requestRes] = await Promise.all([getAdminDashboard(), getAdminRequests()])
      setRequests(requestRes.data.requests || [])
      const dashboardData = res.data.data || res.data
      setBanks(dashboardData.banks || [])
      setCamps(dashboardData.camps || [])
      setStats(dashboardData.stats || {})
    } catch (err) {
      console.error('Dashboard error:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleAcceptBank = async (bankId) => {
    if (window.confirm('Are you sure you want to accept this blood bank?')) {
      try {
        const res = await acceptBank(bankId)
        showBankCredentials(res.data)
      } catch (err) {
        window.alert(err.response?.data?.message || 'Could not accept bank')
      }
      fetchDashboard()
    }
  }

  const handleRejectBank = async (bankId) => {
    if (window.confirm('Are you sure you want to reject this blood bank?')) {
      await rejectBank(bankId)
      fetchDashboard()
    }
  }

  const handleResetPassword = async (bank) => {
    if (window.confirm(`Reset the password for ${bank.Blood_Bank_Name}? Their current password will stop working immediately.`)) {
      try {
        const res = await resetBankPassword(bank.bank_id)
        showBankCredentials(res.data, `Password reset for ${bank.Blood_Bank_Name}.`)
      } catch (err) {
        window.alert(err.response?.data?.message || 'Could not reset password')
      }
    }
  }

  const handleAcceptCamp = async (campId) => {
    if (window.confirm('Are you sure you want to accept this camp?')) {
      await acceptCamp(campId)
      fetchDashboard()
    }
  }

  const handleRejectCamp = async (campId) => {
    if (window.confirm('Are you sure you want to reject this camp?')) {
      await rejectCamp(campId)
      fetchDashboard()
    }
  }

  // approve, reject or close an urgent blood request
  const handleRequest = async (request, action) => {
    const questions = {
      approve: `Approve this request for ${request.blood_group} blood? It will be shown on the website and emailed to matching donors near ${request.district}.`,
      reject: 'Reject this request? The person who posted it will be told.',
      close: 'Close this request? It will no longer be shown.'
    }
    if (!window.confirm(questions[action])) return
    const call = { approve: approveRequest, reject: rejectRequest, close: closeRequest }[action]
    try {
      const res = await call(request.id)
      if (action === 'approve') window.alert(res.data.message)
    } catch (err) {
      window.alert(err.response?.data?.message || 'Could not update the request')
    }
    fetchDashboard()
  }

  const pendingRequests = requests.filter(r => r.status === 'pending')

  const pendingBanks = banks.filter(b => 
    b.Action === 'N/A' || b.Action === 'pending' || b.action === 'pending'
  )
  const acceptedBanks = banks.filter(b => b.Action === 'accepted')
  const pendingCamps = camps.filter(c => 
    c.Action === 'N/A' || c.Action === 'pending' || c.action === 'pending'
  )

  if (loading) {
    return (
      <div className="admin-dashboard-container">
        <div className="admin-dashboard-box" style={{ textAlign: 'center', padding: '100px' }}>
          <i className="ri-loader-4-line ri-spin" style={{ fontSize: '48px', color: '#BF222B' }}></i>
          <p>Loading dashboard...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="admin-dashboard-container">
      <div className="admin-dashboard-box">
        <div className="admin-header">
          <h2>
            <i className="ri-admin-line"></i> Admin Dashboard
          </h2>
          <button onClick={handleLogout} className="admin-logout-btn">
            <i className="ri-logout-box-r-line"></i> Log Out
          </button>
        </div>

        <div className="admin-stats">
          <div className="admin-stat-card">
            <h3><i className="ri-user-line"></i> Total Donors</h3>
            <p>{stats.totalDonors || 0}</p>
          </div>
          <div className="admin-stat-card">
            <h3><i className="ri-bank-line"></i> Total Banks</h3>
            <p>{stats.totalBanks || 0}</p>
          </div>
          <div className="admin-stat-card">
            <h3><i className="ri-time-line"></i> Pending Banks</h3>
            <p>{stats.pendingBanks || 0}</p>
          </div>
          <div className="admin-stat-card">
            <h3><i className="ri-calendar-line"></i> Total Camps</h3>
            <p>{stats.totalCamps || 0}</p>
          </div>
        </div>

        <div className="admin-nav">
          <button 
            onClick={() => setActiveTab('banks')} 
            className={`admin-nav-item ${activeTab === 'banks' ? 'active' : ''}`}
          >
            <i className="ri-bank-line"></i> Blood Bank Applications ({pendingBanks.length})
          </button>
          <button
            onClick={() => setActiveTab('acceptedBanks')}
            className={`admin-nav-item ${activeTab === 'acceptedBanks' ? 'active' : ''}`}
          >
            <i className="ri-shield-check-line"></i> Accepted Banks ({acceptedBanks.length})
          </button>
          <button 
            onClick={() => setActiveTab('camps')} 
            className={`admin-nav-item ${activeTab === 'camps' ? 'active' : ''}`}
          >
            <i className="ri-tent-line"></i> Camp Applications ({pendingCamps.length})
          </button>
          <button
            onClick={() => setActiveTab('requests')}
            className={`admin-nav-item ${activeTab === 'requests' ? 'active' : ''}`}
          >
            <i className="ri-alarm-warning-line"></i> Blood Requests ({pendingRequests.length})
          </button>
          <button
            onClick={() => setActiveTab('addAdmin')}
            className={`admin-nav-item ${activeTab === 'addAdmin' ? 'active' : ''}`}
          >
            <i className="ri-user-add-line"></i> Add Admin
          </button>
        </div>

        <div className="admin-details">
          {activeTab === 'banks' && (
            <>
              {pendingBanks.length === 0 ? (
                <div className="admin-empty-state">
                  <i className="ri-checkbox-circle-line"></i>
                  <p>No pending blood bank applications</p>
                </div>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Bank ID</th>
                      <th>Name</th>
                      <th>Category</th>
                      <th>Email</th>
                      <th>State</th>
                      <th>District</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingBanks.map((bank) => (
                      <tr key={bank.bank_id}>
                        <td>{bank.bank_id}</td>
                        <td>{bank.Blood_Bank_Name}</td>
                        <td>{bank.Category}</td>
                        <td>{bank.Email}</td>
                        <td>{bank.state}</td>
                        <td>{bank.district}</td>
                        <td>
                          <div className="admin-button-container">
                            <button onClick={() => handleAcceptBank(bank.bank_id)} className="admin-accept-btn">
                              <i className="ri-check-line"></i> Accept
                            </button>
                            <button onClick={() => handleRejectBank(bank.bank_id)} className="admin-reject-btn">
                              <i className="ri-close-line"></i> Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {activeTab === 'acceptedBanks' && (
            <>
              {acceptedBanks.length === 0 ? (
                <div className="admin-empty-state">
                  <i className="ri-bank-line"></i>
                  <p>No accepted blood banks yet</p>
                </div>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Bank ID</th>
                      <th>Name</th>
                      <th>Category</th>
                      <th>Email (login)</th>
                      <th>State</th>
                      <th>District</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {acceptedBanks.map((bank) => (
                      <tr key={bank.bank_id}>
                        <td>{bank.bank_id}</td>
                        <td>{bank.Blood_Bank_Name}</td>
                        <td>{bank.Category}</td>
                        <td>{bank.Email}</td>
                        <td>{bank.state}</td>
                        <td>{bank.district}</td>
                        <td>
                          <div className="admin-button-container">
                            <button onClick={() => handleResetPassword(bank)} className="admin-reset-btn">
                              <i className="ri-key-2-line"></i> Reset Password
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {activeTab === 'addAdmin' && <AddAdmin />}

          {activeTab === 'requests' && (
            <>
              {requests.length === 0 ? (
                <div className="admin-empty-state">
                  <i className="ri-checkbox-circle-line"></i>
                  <p>No blood requests yet</p>
                </div>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Blood Group</th>
                      <th>Units</th>
                      <th>Needed By</th>
                      <th>Hospital</th>
                      <th>Patient</th>
                      <th>Contact</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.blood_group}</strong></td>
                        <td>{r.units}</td>
                        <td>{new Date(`${String(r.needed_by).slice(0, 10)}T00:00:00`).toDateString()}</td>
                        <td>{r.hospital}, {r.district} ({r.pin}){r.note && <div className="admin-request-note">{r.note}</div>}</td>
                        <td>{r.patient_name}</td>
                        <td>{r.contact_name}<br />{r.contact_phone}<br />{r.contact_email}</td>
                        <td>
                          {r.status}
                          {r.status !== 'pending' && r.status !== 'rejected' && <div className="admin-request-note">{r.donors_notified} donors emailed</div>}
                        </td>
                        <td>
                          <div className="admin-button-container">
                            {r.status === 'pending' && (
                              <>
                                <button onClick={() => handleRequest(r, 'approve')} className="admin-accept-btn">
                                  <i className="ri-check-line"></i> Approve
                                </button>
                                <button onClick={() => handleRequest(r, 'reject')} className="admin-reject-btn">
                                  <i className="ri-close-line"></i> Reject
                                </button>
                              </>
                            )}
                            {r.status === 'open' && (
                              <button onClick={() => handleRequest(r, 'close')} className="admin-reset-btn">
                                <i className="ri-archive-line"></i> Close
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {activeTab === 'camps' && (
            <>
              {pendingCamps.length === 0 ? (
                <div className="admin-empty-state">
                  <i className="ri-checkbox-circle-line"></i>
                  <p>No pending camp applications</p>
                </div>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Camp ID</th>
                      <th>Organization</th>
                      <th>Camp Name</th>
                      <th>Email</th>
                      <th>Date</th>
                      <th>State</th>
                      <th>District</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingCamps.map((camp) => (
                      <tr key={camp.camp_id}>
                        <td>{camp.camp_id}</td>
                        <td>{camp.organization_type}</td>
                        <td>{camp.camp_name}</td>
                        <td>{camp.organizer_email_id}</td>
                        <td>{new Date(camp.camp_date).toDateString()}</td>
                        <td>{camp.State || camp.state}</td>
                        <td>{camp.District || camp.district}</td>
                        <td>
                          <div className="admin-button-container">
                            <button onClick={() => handleAcceptCamp(camp.camp_id)} className="admin-accept-btn">
                              <i className="ri-check-line"></i> Accept
                            </button>
                            <button onClick={() => handleRejectCamp(camp.camp_id)} className="admin-reject-btn">
                              <i className="ri-close-line"></i> Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default AdminDashboard