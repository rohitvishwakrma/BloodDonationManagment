// Shows a one-time bank password: after a password reset, or when accepting a
// bank that registered before banks chose their own password. The server
// returns it only at this moment, so the admin must copy it now.
// window.prompt pre-selects the password so it can be copied with Ctrl+C.
export const showBankCredentials = (data, heading = 'Bank accepted.') => {
  if (!data?.tempPassword) return
  window.prompt(
    `${heading}\n\nLogin username: ${data.username}\n\n` +
    'Copy this password now and send it to the bank. It will not be shown again. ' +
    'Ask the bank to change it from its Profile page after logging in:',
    data.tempPassword
  )
}
