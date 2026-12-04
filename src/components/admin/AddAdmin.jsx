import React, { useState } from 'react'
import { adminSignup } from '../../services/api'
import { validatePassword, PASSWORD_HINT } from '../../utils/passwordRule'

const EMPTY = { username: '', email: '', password: '', re_password: '' }

// "Add Admin" tab of the admin dashboard. Only a logged-in admin can add
// admins; the server refuses anyone else. There is no public signup page.
const AddAdmin = () => {
  const [form, setForm] = useState(EMPTY)
  const [message, setMessage] = useState({ text: '', type: '' })
  const [saving, setSaving] = useState(false)

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    const error = validatePassword(form.password, form.re_password)
    if (error) return setMessage({ text: error, type: 'error' })

    setSaving(true)
    setMessage({ text: '', type: '' })
    try {
      await adminSignup(form)
      setMessage({ text: `Admin "${form.username}" added. They can log in with their username or email.`, type: 'success' })
      setForm(EMPTY)
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Could not add admin', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={styles.form}>
      <h3 style={{ marginTop: 0 }}><i className="ri-user-add-line"></i> Add Admin</h3>
      <p style={styles.note}>The new admin gets full access: accepting and rejecting banks and camps, and resetting bank passwords.</p>

      <label style={styles.label}>Username
        <input name="username" value={form.username} onChange={handleChange} style={styles.input} required />
      </label>
      <label style={styles.label}>Email
        <input type="email" name="email" value={form.email} onChange={handleChange} style={styles.input} required />
      </label>
      <label style={styles.label}>Password
        <input type="password" name="password" value={form.password} onChange={handleChange} style={styles.input} autoComplete="new-password" required />
        <small style={styles.note}>{PASSWORD_HINT}</small>
      </label>
      <label style={styles.label}>Confirm password
        <input type="password" name="re_password" value={form.re_password} onChange={handleChange} style={styles.input} autoComplete="new-password" required />
      </label>

      {message.text && (
        <div style={{ ...styles.message, color: message.type === 'error' ? '#b02a37' : '#1e7e34' }}>{message.text}</div>
      )}

      <button type="submit" className="admin-accept-btn" disabled={saving}>
        <i className="ri-user-add-line"></i> {saving ? 'Adding...' : 'Add Admin'}
      </button>
    </form>
  )
}

const styles = {
  form: { background: 'white', borderRadius: '12px', padding: '24px', maxWidth: '440px', display: 'flex', flexDirection: 'column', gap: '14px', boxShadow: '0 2px 10px rgba(0, 0, 0, 0.05)' },
  label: { display: 'flex', flexDirection: 'column', gap: '6px', fontWeight: 600, fontSize: '14px' },
  input: { padding: '10px 12px', border: '1px solid #ddd', borderRadius: '8px', fontSize: '14px' },
  note: { color: '#666', fontWeight: 'normal', fontSize: '12px', margin: 0 },
  message: { fontSize: '14px' }
}

export default AddAdmin
