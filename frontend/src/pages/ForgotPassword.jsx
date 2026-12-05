import React, { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { forgotPassword } from '../services/api'
import '../components/bank/BankLogin.css'
import './PasswordReset.css'

const LOGIN = { donor: '/donor/login', bank: '/bank/login' }

// Asks for the account's email and sends it a link to set a new password
const ForgotPassword = () => {
  const [params] = useSearchParams()
  const [type, setType] = useState(params.get('type') === 'bank' ? 'bank' : 'donor')
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await forgotPassword({ type, email })
      setSent(res.data.message)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the link. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bank-login-page">
      <div className="bank-login-wrapper">
        <div className="bank-login-form-side">
          <h1>🔑 Forgot Password</h1>
          <p className="bank-login-subtitle">
            Enter the email you log in with. We'll send you a link to choose a new password.
          </p>

          {sent ? (
            <div className="password-reset-success">
              <i className="fa-solid fa-envelope-circle-check"></i> {sent}
              <p>Didn't get it? Check your spam folder, or try again in a few minutes.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="bank-login-form">
              <div className="password-reset-type" role="group" aria-label="Account type">
                <button type="button" className={type === 'donor' ? 'active' : ''} onClick={() => setType('donor')}>
                  Donor
                </button>
                <button type="button" className={type === 'bank' ? 'active' : ''} onClick={() => setType('bank')}>
                  Blood bank
                </button>
              </div>

              <div className="bank-login-input-group">
                <label><i className="fa-solid fa-envelope"></i> Email</label>
                <input
                  type="email" value={email} placeholder="Enter your registered email"
                  onChange={(e) => setEmail(e.target.value)} autoComplete="email" required
                />
              </div>

              {error && <div className="bank-login-error">{error}</div>}

              <button type="submit" className="bank-login-btn" disabled={loading}>
                {loading ? (
                  <><i className="fa-solid fa-spinner fa-spin"></i> Sending...</>
                ) : (
                  <><i className="fa-solid fa-paper-plane"></i> Send reset link</>
                )}
              </button>
            </form>
          )}

          <div className="bank-login-links">
            <Link to={LOGIN[type]}>
              <i className="fa-solid fa-arrow-left"></i> Back to {type === 'bank' ? 'blood bank' : 'donor'} login
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ForgotPassword
