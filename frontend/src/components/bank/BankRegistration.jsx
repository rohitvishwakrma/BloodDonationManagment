import React, { useState, useRef, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { bankRegister, checkBankEmail } from '../../services/api'
import { validatePassword, PASSWORD_HINT } from '../../utils/passwordRule'
import './BankRegistration.css'

const BankRegistration = () => {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const step1Ref = useRef(null)
  const passwordRef = useRef(null)
  const emailRef = useRef(null)
  const [emailRegistered, setEmailRegistered] = useState(false)
  const [checkingEmail, setCheckingEmail] = useState(false)
  const [formData, setFormData] = useState({
    Blood_Bank_Name: '', Hospital_Name: '', Category: '', Person_Name: '', Email: '', Contact_No: '',
    password: '', re_password: '',
    Licence_No: '', License_Issue: '', License_Expiry: '', Website: '', No_Beds: '',
    state: '', district: '', Address: '', Pincode: '',
    Donor_Type: [], Donation_Type: [], Component_Type: [], Bag_Type: [], TTI_Type: []
  })

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    if (type === 'checkbox') {
      setFormData(prev => ({
        ...prev,
        [name]: checked ? [...prev[name], value] : prev[name].filter(v => v !== value)
      }))
    } else {
      setFormData({ ...formData, [name]: value })
      if (name === 'password' || name === 're_password') setPasswordError('')
      if (name === 'Email') setEmailRegistered(false)
    }
  }

  // Focus the field whose error is shown (after step 1 renders)
  useEffect(() => {
    if (step !== 1) return
    if (passwordError) passwordRef.current?.focus()
    else if (emailRegistered) emailRef.current?.focus()
  }, [step, passwordError, emailRegistered])

  // Step 1 holds the password; check it before moving on, since the step 1
  // fields are not on screen (so the browser cannot flag them) at submit time
  const checkPassword = () => {
    const error = validatePassword(formData.password, formData.re_password)
    setPasswordError(error)
    if (error) {
      setStep(1)
      return false
    }
    return true
  }

  // Ask the server whether this email already has a bank account. If the
  // check itself fails (network), let the user go on: submit checks again.
  const checkEmail = async () => {
    setCheckingEmail(true)
    try {
      const { data } = await checkBankEmail(formData.Email.trim())
      if (data.registered) {
        setEmailRegistered(true)
        setStep(1)
        return false
      }
      setEmailRegistered(false)
      return true
    } catch (err) {
      console.error('Email check failed:', err)
      return true
    } finally {
      setCheckingEmail(false)
    }
  }

  // Let the browser flag the first empty or invalid step 1 field, then
  // check the password rule and that both passwords match, and finally
  // that this email is not registered yet
  const goToStep2 = async () => {
    if (checkingEmail) return
    if (step === 1 && step1Ref.current) {
      const fields = step1Ref.current.querySelectorAll('input, select')
      const firstInvalid = Array.from(fields).find(el => !el.checkValidity())
      if (firstInvalid) {
        firstInvalid.reportValidity()
        return
      }
    }
    if (!checkPassword()) return
    if (await checkEmail()) setStep(2)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!checkPassword()) return

    // Prepare data with proper date handling
    const submitData = {
      ...formData,
      License_Issue: formData.License_Issue || null,
      License_Expiry: formData.License_Expiry || null,
      No_Beds: formData.No_Beds || null,
      Website: formData.Website || null,
      Hospital_Name: formData.Hospital_Name || null,
      // Convert arrays to comma separated strings
      Donor_Type: formData.Donor_Type.join(', '),
      Donation_Type: formData.Donation_Type.join(', '),
      Component_Type: formData.Component_Type.join(', '),
      Bag_Type: formData.Bag_Type.join(', '),
      TTI_Type: formData.TTI_Type.join(', ')
    }
    
    setLoading(true)
    try {
      await bankRegister(submitData)
      alert('Bank registered successfully! Admin will verify your request. Once accepted, log in with your email and the password you chose.')
      navigate('/')
    } catch (err) {
      console.error('Registration error:', err)
      // Email taken after the step 1 check: show it on the Email field
      if (err.response?.status === 409) {
        setEmailRegistered(true)
        setStep(1)
        return
      }
      alert(err.response?.data?.message || 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bank-reg-container">
      {/* Steps: click a step to move between the two parts of the form.
          Going to step 2 checks the password first, like the Next button. */}
      <div className="bank-reg-step-indicator" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={step === 1}
          className="bank-reg-step"
          onClick={() => setStep(1)}
        >
          <span className={`bank-reg-step-number ${step === 1 ? 'active' : ''}`}>1</span>
          <span className={`bank-reg-step-text ${step === 1 ? 'active' : ''}`}>Bank Information</span>
        </button>
        <span className="bank-reg-step-line" aria-hidden="true"></span>
        <button
          type="button"
          role="tab"
          aria-selected={step === 2}
          className="bank-reg-step"
          onClick={goToStep2}
        >
          <span className={`bank-reg-step-number ${step === 2 ? 'active' : ''}`}>2</span>
          <span className={`bank-reg-step-text ${step === 2 ? 'active' : ''}`}>Donation Information</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="bank-reg-form">
        {step === 1 && (
          <div ref={step1Ref}>
            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-bank-fill"></i> Blood Bank Details</legend>
              <div className="bank-reg-form-group">
                <label>Blood Bank Name <span className="bank-reg-required">*</span>
                  <input type="text" name="Blood_Bank_Name" value={formData.Blood_Bank_Name} onChange={handleChange} required />
                </label>
                <label>Parent Hospital Name
                  <input type="text" name="Hospital_Name" value={formData.Hospital_Name} onChange={handleChange} />
                </label>
                <label>Category <span className="bank-reg-required">*</span>
                  <select name="Category" value={formData.Category} onChange={handleChange} required>
                    <option value="">Select</option>
                    <option value="Govt">Govt</option>
                    <option value="Private">Private</option>
                    <option value="Charitable">Charitable</option>
                  </select>
                </label>
                <label>Contact Person Name <span className="bank-reg-required">*</span>
                  <input type="text" name="Person_Name" value={formData.Person_Name} onChange={handleChange} required />
                </label>
                <label>Email Id <span className="bank-reg-required">*</span>
                  <input
                    ref={emailRef}
                    type="email" name="Email" value={formData.Email} onChange={handleChange} required
                    aria-invalid={emailRegistered}
                    aria-describedby={emailRegistered ? 'bank-email-error' : undefined}
                  />
                  {emailRegistered && (
                    <small id="bank-email-error" role="alert" style={{ color: '#c62828', fontWeight: 600 }}>
                      A blood bank with this email is already registered.{' '}
                      <Link to="/bank/login">Log in instead</Link>
                    </small>
                  )}
                </label>
                <label>Password <span className="bank-reg-required">*</span>
                  <input
                    ref={passwordRef}
                    type="password" name="password" value={formData.password}
                    onChange={handleChange} minLength={8} pattern="[A-Za-z0-9]{8,}"
                    title={PASSWORD_HINT} autoComplete="new-password" required
                    aria-invalid={!!passwordError}
                    aria-describedby={passwordError ? 'bank-password-error' : undefined}
                  />
                  {passwordError && (
                    <small id="bank-password-error" role="alert" style={{ color: '#c62828', fontWeight: 600 }}>
                      {passwordError}
                    </small>
                  )}
                  <small style={{ color: '#666', fontWeight: 'normal' }}>{PASSWORD_HINT}. You will log in with your email and this password.</small>
                </label>
                <label>Confirm Password <span className="bank-reg-required">*</span>
                  <input
                    type="password" name="re_password" value={formData.re_password}
                    onChange={handleChange} autoComplete="new-password" required
                  />
                </label>
                <label>Contact No. <span className="bank-reg-required">*</span>
                  <input type="text" name="Contact_No" value={formData.Contact_No} maxLength="10" onChange={handleChange} required />
                </label>
                <label>Licence No <span className="bank-reg-required">*</span>
                  <input type="text" name="Licence_No" value={formData.Licence_No} onChange={handleChange} required />
                </label>
                <label>License Issue Date <span className="bank-reg-required">*</span>
                  <input type="date" name="License_Issue" value={formData.License_Issue} onChange={handleChange} required />
                </label>
                <label>License Expiry Date <span className="bank-reg-required">*</span>
                  <input type="date" name="License_Expiry" value={formData.License_Expiry} onChange={handleChange} required />
                </label>
                <label>Website URL
                  <input type="text" name="Website" value={formData.Website} onChange={handleChange} placeholder="https://" />
                </label>
                <label>No of Beds
                  <input type="number" name="No_Beds" value={formData.No_Beds} onChange={handleChange} placeholder="Total beds" />
                </label>
              </div>
            </fieldset>

            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-map-pin-line"></i> Blood Bank Address</legend>
              <div className="bank-reg-form-group">
                <label>State <span className="bank-reg-required">*</span>
                  <select name="state" value={formData.state} onChange={handleChange} required>
                    <option value="">Select State</option>
                    <option value="Madhya Pradesh">Madhya Pradesh</option>
                  </select>
                </label>
                <label>District <span className="bank-reg-required">*</span>
                  <select name="district" value={formData.district} onChange={handleChange} required>
                    <option value="">Select District</option>
                    <option value="Bhopal">Bhopal</option>
                    <option value="Indore">Indore</option>
                    <option value="Jabalpur">Jabalpur</option>
                    <option value="Gwalior">Gwalior</option>
                  </select>
                </label>
                <label>Address <span className="bank-reg-required">*</span>
                  <input type="text" name="Address" value={formData.Address} onChange={handleChange} required />
                </label>
                <label>Pincode <span className="bank-reg-required">*</span>
                  <input type="text" name="Pincode" value={formData.Pincode} maxLength="6" onChange={handleChange} required />
                </label>
              </div>
            </fieldset>

            <button type="button" onClick={goToStep2} className="bank-reg-next-btn" disabled={checkingEmail}>
              {checkingEmail
                ? 'Checking…'
                : <>Next <i className="ri-arrow-right-line"></i> Continue to Donation Info</>}
            </button>
          </div>
        )}

        {step === 2 && (
          <div>
            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-user-heart-line"></i> Donor Type</legend>
              <div className="bank-reg-checkbox-group">
                <label><input type="checkbox" name="Donor_Type" value="Voluntary" onChange={handleChange} /> <i className="ri-heart-line"></i> Voluntary</label>
                <label><input type="checkbox" name="Donor_Type" value="Family" onChange={handleChange} /> <i className="ri-group-line"></i> Family</label>
                <label><input type="checkbox" name="Donor_Type" value="Replacement External" onChange={handleChange} /> <i className="ri-repeat-line"></i> Replacement External</label>
                <label><input type="checkbox" name="Donor_Type" value="Directed" onChange={handleChange} /> <i className="ri-user-star-line"></i> Directed</label>
              </div>
            </fieldset>

            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-syringe-line"></i> Donation Type</legend>
              <div className="bank-reg-checkbox-group">
                <label><input type="checkbox" name="Donation_Type" value="Plasmapheresis" onChange={handleChange} /> <i className="ri-flask-line"></i> Plasmapheresis</label>
                <label><input type="checkbox" name="Donation_Type" value="Plateletpheresis" onChange={handleChange} /> <i className="ri-microscope-line"></i> Plateletpheresis</label>
                <label><input type="checkbox" name="Donation_Type" value="Whole Blood" onChange={handleChange} /> <i className="ri-droplet-line"></i> Whole Blood</label>
              </div>
            </fieldset>

            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-vial-line"></i> Component Type</legend>
              <div className="bank-reg-checkbox-group">
                <label><input type="checkbox" name="Component_Type" value="Packed Red Blood Cells" onChange={handleChange} /> <i className="ri-cell-line"></i> Packed Red Blood Cells</label>
                <label><input type="checkbox" name="Component_Type" value="Fresh Frozen Plasma" onChange={handleChange} /> <i className="ri-snowflake-line"></i> Fresh Frozen Plasma</label>
                <label><input type="checkbox" name="Component_Type" value="Whole Blood" onChange={handleChange} /> <i className="ri-droplet-line"></i> Whole Blood</label>
                <label><input type="checkbox" name="Component_Type" value="Plasma" onChange={handleChange} /> <i className="ri-water-flash-line"></i> Plasma</label>
              </div>
            </fieldset>

            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-shopping-bag-line"></i> Bag Type</legend>
              <div className="bank-reg-checkbox-group">
                <label><input type="checkbox" name="Bag_Type" value="Single (350/450ml)" onChange={handleChange} /> <i className="ri-checkbox-blank-circle-line"></i> Single (350/450ml)</label>
                <label><input type="checkbox" name="Bag_Type" value="Double (350/450ml)" onChange={handleChange} /> <i className="ri-checkbox-blank-circle-line"></i> Double (350/450ml)</label>
                <label><input type="checkbox" name="Bag_Type" value="Triple (350ml)" onChange={handleChange} /> <i className="ri-checkbox-blank-circle-line"></i> Triple (350ml)</label>
                <label><input type="checkbox" name="Bag_Type" value="Quadruple (450 ml)" onChange={handleChange} /> <i className="ri-checkbox-blank-circle-line"></i> Quadruple (450 ml)</label>
              </div>
            </fieldset>

            <fieldset className="bank-reg-fieldset">
              <legend><i className="ri-test-tube-line"></i> TTI Type</legend>
              <div className="bank-reg-checkbox-group">
                <label><input type="checkbox" name="TTI_Type" value="HIV 1&2" onChange={handleChange} /> <i className="ri-virus-line"></i> HIV 1&2</label>
                <label><input type="checkbox" name="TTI_Type" value="Hepatitis-B" onChange={handleChange} /> <i className="ri-liver-line"></i> Hepatitis-B</label>
                <label><input type="checkbox" name="TTI_Type" value="Hepatitis-C" onChange={handleChange} /> <i className="ri-liver-line"></i> Hepatitis-C</label>
                <label><input type="checkbox" name="TTI_Type" value="Malaria" onChange={handleChange} /> <i className="ri-bug-line"></i> Malaria</label>
              </div>
            </fieldset>

            <button type="submit" className="bank-reg-submit-btn" disabled={loading}>
              {loading ? <><i className="ri-loader-4-line ri-spin"></i> Submitting...</> : <><i className="ri-check-line"></i> Submit Registration</>}
            </button>
          </div>
        )}
      </form>
    </div>
  )
}

export default BankRegistration