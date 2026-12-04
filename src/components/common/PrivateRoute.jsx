import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

// passwordChangePage: true only on the change-password page itself
const PrivateRoute = ({ children, role, passwordChangePage = false }) => {
  const { user, loading } = useAuth()

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '50px' }}>Loading...</div>
  }

  if (!user) {
    return <Navigate to="/" />
  }

  if (role && user.role !== role) {
    return <Navigate to="/" />
  }

  // After an admin reset, a bank must pick a new password before anything else
  if (user.role === 'bank_admin' && user.must_change_password && !passwordChangePage) {
    return <Navigate to="/bank/change-password" replace />
  }

  return children
}

export default PrivateRoute