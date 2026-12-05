import { createContext, useContext } from 'react'

// The login state shared by every page. AuthProvider (AuthContext.jsx) fills
// it in; components read it with useAuth(). Kept apart from the provider so
// that file exports only a component, which React's hot reload needs.
export const AuthContext = createContext()

export const useAuth = () => useContext(AuthContext)
