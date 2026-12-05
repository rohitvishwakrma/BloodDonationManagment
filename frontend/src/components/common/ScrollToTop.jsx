import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// When the page changes (for example from a footer link), start at the top
// of the new page instead of staying scrolled down where the click was.
const ScrollToTop = () => {
  const { pathname } = useLocation()

  useEffect(() => {
    // 'instant': skip the smooth scroll from theme.css, so the new page
    // appears at the top straight away
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname])

  return null
}

export default ScrollToTop
