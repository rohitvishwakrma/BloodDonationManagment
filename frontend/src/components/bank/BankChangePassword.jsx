import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { changeBankPassword } from '../../services/api'
import { validatePassword, PASSWORD_HINT } from '../../utils/passwordRule'
import './BankLogin.css'

// Shown straight after login when an admin has reset the bank's password:
// the bank cannot reach its dashboard until it picks a new password.
const BankChangePassword = () => {
  const { user, login, logout } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ current_password: '', password: '', re_password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const forced = Boolean(user?.must_change_password)

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const ruleError = validatePassword(form.password, form.re_password)
    if (ruleError) return setError(ruleError)
    if (form.password === form.current_password) {
      return setError('New password must be different from the current one')
    }

    setLoading(true)
    try {
      const res = await changeBankPassword(form)
      login({ ...user, ...res.data.user })
      alert('Password changed. Use your new password from now on.')
      navigate('/bank/dashboard')
    } catch (err) {
      setError(err.response?.data?.message || 'Could not change password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Leave this page first: once logout clears the user, the page's login
  // guard would otherwise send the bank to the home page instead.
  const handleLogout = async () => {
    navigate('/bank/login', { replace: true })
    await logout()
  }

  return (
    <div className="bank-login-page">
      <div className="bank-login-wrapper">
        <div className="bank-login-form-side">
          <h1>🔑 Choose a New Password</h1>
          <p className="bank-login-subtitle">
            {forced
              ? 'Your password was reset by the admin. Choose your own password to continue.'
              : 'Change the password you use to log in.'}
          </p>

          <form onSubmit={handleSubmit} className="bank-login-form">
            <div className="bank-login-input-group">
              <label><i className="fa-solid fa-lock"></i> {forced ? 'Password from the admin' : 'Current password'}</label>
              <input
                type="password" name="current_password" value={form.current_password}
                onChange={handleChange} autoComplete="current-password" required
              />
            </div>

            <div className="bank-login-input-group">
              <label><i className="fa-solid fa-key"></i> New password</label>
              <input
                type="password" name="password" value={form.password}
                onChange={handleChange} autoComplete="new-password" required
              />
              <small style={{ color: '#666' }}>{PASSWORD_HINT}</small>
            </div>

            <div className="bank-login-input-group">
              <label><i className="fa-solid fa-check-circle"></i> Confirm new password</label>
              <input
                type="password" name="re_password" value={form.re_password}
                onChange={handleChange} autoComplete="new-password" required
              />
            </div>

            {error && <div className="bank-login-error">{error}</div>}

            <button type="submit" className="bank-login-btn" disabled={loading}>
              {loading ? (
                <><i className="fa-solid fa-spinner fa-spin"></i> Saving...</>
              ) : (
                <><i className="fa-solid fa-floppy-disk"></i> Save new password</>
              )}
            </button>
          </form>

          <div className="bank-login-links">
            <a href="#" onClick={(e) => { e.preventDefault(); handleLogout() }}>
              <i className="fa-solid fa-right-from-bracket"></i> Log out
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}

export default BankChangePassword
