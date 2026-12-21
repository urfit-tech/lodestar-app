import { useApp } from 'lodestar-app-element/src/contexts/AppContext'
import { useAuth } from 'lodestar-app-element/src/contexts/AuthContext'
import { useTracking } from 'lodestar-app-element/src/hooks/tracking'
import React, { useContext, useEffect } from 'react'
import ReactPixel from 'react-facebook-pixel'
import ReactGA from 'react-ga'
import { useLocation } from 'react-router-dom'
import NotificationContext from './contexts/NotificationContext'

// One lazy component per page name for the whole page load. React.lazy() returns a new component type on every call,
// so calling it while rendering made React throw the routed page away and mount a new one on every render of
// LoadablePage, that is on every change of the app, auth or notification context.
const lazyPages: { [pageName: string]: React.LazyExoticComponent<React.ComponentType<any>> } = {}

const getLazyPage = (pageName: string) => {
  if (!lazyPages[pageName]) {
    const lazyPage = React.lazy(() =>
      import(`./pages/${pageName}`).catch(error => {
        // a failed download must not stay cached: the next visit of this page tries again
        if (lazyPages[pageName] === lazyPage) {
          delete lazyPages[pageName]
        }
        throw error
      }),
    )
    lazyPages[pageName] = lazyPage
  }
  return lazyPages[pageName]
}

const LoadablePage: React.FC<{ pageName: string }> = ({ pageName }) => {
  const tracking = useTracking()
  const { settings } = useApp()
  const { currentMemberId } = useAuth()
  const location = useLocation()

  const { refetchNotifications } = useContext(NotificationContext)

  useEffect(() => {
    settings['tracking.ga_id'] && ReactGA.pageview(window.location.pathname + window.location.search)
    settings['tracking.fb_pixel_id'] && ReactPixel.pageView()
  }, [settings, tracking])

  useEffect(() => {
    currentMemberId && refetchNotifications && refetchNotifications()
  }, [currentMemberId, pageName, refetchNotifications])

  const PageComponent = getLazyPage(pageName)
  // A navigation still starts the page from scratch, as it always did (pages rely on their initial state per
  // address); only a re-render without a navigation keeps the page that is on screen.
  const navigationKey = [location.key, location.pathname, location.search, location.hash].join('|')
  return <PageComponent key={navigationKey} />
}

export default LoadablePage
