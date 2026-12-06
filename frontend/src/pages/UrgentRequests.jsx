import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getBloodRequests, postBloodRequest, getStates, getDistricts } from '../services/api'
import './UrgentRequests.css'

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

const toDay = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// "Today", "Tomorrow", or the date
const neededBy = (value) => {
  const day = String(value).slice(0, 10)
  if (day === toDay(0)) return 'Today'
  if (day === toDay(1)) return 'Tomorrow'
  return new Date(`${day}T00:00:00`).toDateString()
}

const EMPTY_FORM = {
  patient_name: '', blood_group: '', units: 1, hospital: '', state: '', district: '', pin: '',
  contact_name: '', contact_phone: '', contact_email: '', needed_by: toDay(0), note: ''
}

// Open requests for blood, and a form to ask for it
const UrgentRequests = () => {
  const [requests, setRequests] = useState([])
  const [withContact, setWithContact] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [states, setStates] = useState([])
  const [districts, setDistricts] = useState([])
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const [list, stateList] = await Promise.all([getBloodRequests(), getStates()])
        if (cancelled) return
        setRequests(list.data.requests || [])
        setWithContact(Boolean(list.data.withContact))
        setStates(stateList.data.data || [])
      } catch (err) {
        console.error('Could not load requests:', err)
        if (!cancelled) setLoadError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const handleState = async (state) => {
    setForm({ ...form, state, district: '' })
    setDistricts([])
    if (!state) return
    try {
      const res = await getDistricts(state)
      setDistricts(res.data.data || [])
    } catch (err) {
      console.error('Could not load districts:', err)
    }
  }

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSending(true)
    try {
      const res = await postBloodRequest({ ...form, units: Number(form.units) })
      setDone(res.data.message)
      setForm(EMPTY_FORM)
      setDistricts([])
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the request. Please try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="urgent-page">
      <div className="urgent-head">
        <div>
          <h1><i className="ri-alarm-warning-line"></i> Urgent Blood Requests</h1>
          <p>Patients near you who need blood soon. If your blood group can help, please get in touch.</p>
        </div>
        {!showForm && (
          <button className="urgent-primary" onClick={() => { setShowForm(true); setDone('') }}>
            <i className="ri-add-line"></i> Request blood
          </button>
        )}
      </div>

      {showForm && (
        <div className="urgent-form-card">
          <div className="urgent-form-head">
            <h2>Request blood for a patient</h2>
            <button className="urgent-link" onClick={() => setShowForm(false)}>Close</button>
          </div>
          {done ? (
            <div className="urgent-done">
              <i className="ri-checkbox-circle-line"></i> {done}
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <p className="urgent-note">
                An admin checks each request first. Once approved, it is shown here and emailed to registered donors
                nearby whose blood group can help. If the need is immediate, also <Link to="/availability">check stock at blood banks</Link>.
              </p>
              <div className="urgent-grid">
                <label>Patient's name
                  <input name="patient_name" value={form.patient_name} onChange={handleChange} maxLength="100" required />
                </label>
                <label>Blood group needed
                  <select name="blood_group" value={form.blood_group} onChange={handleChange} required>
                    <option value="">Select</option>
                    {BLOOD_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
                <label>Units needed
                  <input type="number" name="units" min="1" max="10" value={form.units} onChange={handleChange} required />
                </label>
                <label>Needed by
                  <input type="date" name="needed_by" min={toDay(0)} max={toDay(30)} value={form.needed_by} onChange={handleChange} required />
                </label>
                <label className="urgent-wide">Hospital
                  <input name="hospital" value={form.hospital} onChange={handleChange} maxLength="200" required />
                </label>
                <label>State
                  <select value={form.state} onChange={(e) => handleState(e.target.value)} required>
                    <option value="">Select</option>
                    {states.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label>District
                  <select name="district" value={form.district} onChange={handleChange} required disabled={!form.state}>
                    <option value="">Select</option>
                    {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
                <label>Hospital pincode
                  <input name="pin" value={form.pin} onChange={handleChange} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength="6" title="6-digit pincode" required />
                </label>
                <label>Contact name
                  <input name="contact_name" value={form.contact_name} onChange={handleChange} maxLength="100" required />
                </label>
                <label>Contact mobile
                  <input type="tel" name="contact_phone" value={form.contact_phone} onChange={handleChange} pattern="[6-9][0-9]{9}" maxLength="10" title="10-digit mobile number" required />
                </label>
                <label>Contact email
                  <input type="email" name="contact_email" value={form.contact_email} onChange={handleChange} maxLength="100" required />
                </label>
                <label className="urgent-wide">Note (optional)
                  <textarea name="note" value={form.note} onChange={handleChange} maxLength="500" rows="2" placeholder="e.g. Surgery on Friday, ward 4" />
                </label>
              </div>
              <p className="urgent-privacy">
                The patient's name and your phone number are shown only to logged-in donors and blood banks, and in the emails to matching donors.
              </p>
              {error && <div className="urgent-error">{error}</div>}
              <button type="submit" className="urgent-primary" disabled={sending}>
                {sending ? 'Sending...' : 'Send request'}
              </button>
            </form>
          )}
        </div>
      )}

      {loading ? (
        <p className="urgent-empty">Loading requests...</p>
      ) : loadError ? (
        <p className="urgent-empty">
          Could not load requests. Please refresh the page in a minute.
        </p>
      ) : requests.length === 0 ? (
        <p className="urgent-empty">
          <i className="ri-heart-line"></i> No urgent requests right now.
        </p>
      ) : (
        <>
          {!withContact && (
            <p className="urgent-note">
              <Link to="/donor/login">Log in as a donor</Link> to see who to contact.
            </p>
          )}
          <div className="urgent-list">
            {requests.map((r) => (
              <div className="urgent-card" key={r.id}>
                <div className="urgent-group">{r.blood_group}</div>
                <div className="urgent-body">
                  <h3>{r.units} unit{r.units === 1 ? '' : 's'} needed by {neededBy(r.needed_by)}</h3>
                  <p><i className="ri-hospital-line"></i> {r.hospital}, {r.district}</p>
                  {r.note && <p className="urgent-card-note">{r.note}</p>}
                  {withContact && r.contact_phone && (
                    <p className="urgent-contact">
                      <i className="ri-phone-line"></i> {r.contact_name}: <a href={`tel:${r.contact_phone}`}>{r.contact_phone}</a>
                      {r.patient_name && <span> (patient: {r.patient_name})</span>}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default UrgentRequests
