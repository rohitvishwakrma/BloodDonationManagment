// Password rule for banks, donors and admins: at least 8 characters, letters and numbers only,
// with at least one letter and one number.
// The server checks the same rule: keep in step with backend/utils/helpers.js
export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{8,}$/

export const PASSWORD_HINT =
  'At least 8 characters, letters and numbers only, with at least one letter and one number'

// Returns an error message, or '' when the password is valid
export const validatePassword = (password, confirmPassword) => {
  if (!PASSWORD_RULE.test(password || '')) {
    return 'Password must be at least 8 characters, use only letters and numbers, and contain at least one letter and one number'
  }
  if (password !== confirmPassword) return 'Passwords do not match'
  return ''
}
