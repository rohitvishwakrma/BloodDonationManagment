import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { checkResetLink, resetPassword } from '../services/api'
import { validatePassword, PASSWORD_HINT } from '../utils/passwordRule'
import '../components/bank/BankLogin.css'
import './PasswordReset.css'

const LOGIN = { donor: '/donor/login', bank: '/bank/login' }

// Opened from the emailed link: /reset-password?token=...
const ResetPassword = () => {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  // checking, ready, invalid or done
  const [stage, setStage] = useState('checking')
  const [type, setType] = useState('donor')
  const [form, setForm] = useState({ password: '', re_password: '' })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const res = await checkResetLink(token || 'none')
        if (cancelled) return
        setType(res.data.type)
        setStage('ready')
      } catch (err) {
        if (cancelled) return
        setMessage(err.response?.data?.message || 'This reset link has expired or was already used. Please ask for a new one.')
        setStage('invalid')
      }
    }
    check()
    return () => { cancelled = true }
  }, [token])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    const ruleError = validatePassword(form.password, form.re_password)
    if (ruleError) return setError(ruleError)

    setLoading(true)
    try {
      const res = await resetPassword({ token, ...form })
      setMessage(res.data.message)
      setStage('done')
    } catch (err) {
      setError(err.response?.data?.message || 'Could not change the password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  return (
    <div className="bank-login-page">
      <div className="bank-login-wrapper">
        <div className="bank-login-form-side">
          <h1>🔑 Choose a New Password</h1>

          {stage === 'checking' && <p className="bank-login-subtitle">Checking your link...</p>}

          {stage === 'invalid' && (
            <>
              <div className="bank-login-error">{message}</div>
              <div className="bank-login-links">
                <Link to="/forgot-password"><i className="fa-solid fa-rotate-right"></i> Ask for a new link</Link>
              </div>
            </>
          )}

          {stage === 'done' && (
            <>
              <div className="password-reset-success">
                <i className="fa-solid fa-circle-check"></i> {message}
              </div>
              <div className="bank-login-links">
                <Link to={LOGIN[type]}><i className="fa-solid fa-right-to-bracket"></i> Go to login</Link>
              </div>
            </>
          )}

          {stage === 'ready' && (
            <>
              <p className="bank-login-subtitle">
                Choose a new password for your {type === 'bank' ? 'blood bank' : 'donor'} account.
              </p>
              <form onSubmit={handleSubmit} className="bank-login-form">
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
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default ResetPassword
