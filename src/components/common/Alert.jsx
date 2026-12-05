import React, { useState, useEffect, useRef } from 'react'
import './Alert.css'

const Alert = ({ message, type, onClose }) => {
  const [visible, setVisible] = useState(true)

  // Latest onClose, kept in a ref so a parent re-render (which usually passes
  // a new function) doesn't restart the 5-second timer
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  const close = () => {
    setVisible(false)
    if (onCloseRef.current) onCloseRef.current()
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false)
      if (onCloseRef.current) onCloseRef.current()
    }, 5000)
    return () => clearTimeout(timer)
  }, [])

  if (!visible) return null

  const icons = {
    success: 'ri-checkbox-circle-line',
    error: 'ri-error-warning-line',
    warning: 'ri-alert-line',
    info: 'ri-information-line'
  }

  return (
    <div className={`alert alert-${type}`}>
      <i className={icons[type] || icons.info}></i>
      <span className="alert-message">{message}</span>
      <button className="alert-close" onClick={close} aria-label="Close">×</button>
    </div>
  )
}

export default Alert