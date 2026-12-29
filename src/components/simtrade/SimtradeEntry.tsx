import { Button, Spinner } from '@chakra-ui/react'
import { Modal } from 'antd'
import { useApp } from 'lodestar-app-element/src/contexts/AppContext'
import { useAuth } from 'lodestar-app-element/src/contexts/AuthContext'
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  clearPendingEntry,
  isSimtradeNav,
  rememberPendingEntry,
  requestSimtradeEntry,
  SIMTRADE_SSO_ENDPOINT_SETTING,
  takePendingEntry,
} from '../../helpers/simtradeSso'
import { useAuthModal } from '../../hooks/auth'
import { AuthModalContext } from '../auth/AuthModal'
import simtradeMessages from './translation'

type EntryStatus = 'idle' | 'loginRequired' | 'checking' | 'notEnabled' | 'failed' | 'emailUnverified'

// Above the mobile nav menu (.ant-popover is 10001 in styles.scss), which stays open behind the dialog.
const DIALOG_Z_INDEX = 10002

const SimtradeEntryContext = React.createContext<{
  isEntry: (href: unknown) => boolean
  enter: () => void
}>({ isEntry: () => false, enter: () => {} })

export const useSimtradeEntry = () => useContext(SimtradeEntryContext)

// Social login finishes on /oauth2, which then loads the page the member came from; continue there instead.
const isOauthCallbackPage = () => window.location.pathname.toLowerCase().startsWith('/oauth2')

/** Runs the 模擬交易王 sign-in flow for the header nav. Must be rendered inside AuthModalContext. */
export const SimtradeEntryProvider: React.FC = ({ children }) => {
  const { formatMessage } = useIntl()
  const { id: appId, settings } = useApp()
  const { isAuthenticated, isAuthenticating } = useAuth()
  const { visible: authModalVisible, setVisible: setAuthModalVisible } = useContext(AuthModalContext)
  const authModal = useAuthModal()
  const [status, setStatus] = useState<EntryStatus>('idle')
  const checkingRef = useRef(false)
  const mountedRef = useRef(true)
  const wasBusyRef = useRef(false)
  const endpoint = settings[SIMTRADE_SSO_ENDPOINT_SETTING]
  const messages = simtradeMessages.SimtradeEntry

  useEffect(() => {
    mountedRef.current = true
    // Coming back with the browser's back button restores this page as it was left, still "checking".
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        checkingRef.current = false
        setStatus('idle')
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => {
      mountedRef.current = false
      // The loading page and the page itself each render a layout: hand a check in progress over to the next one.
      checkingRef.current && rememberPendingEntry()
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  const check = useCallback(async () => {
    if (checkingRef.current || !endpoint) {
      return
    }
    checkingRef.current = true
    setStatus('checking')
    const result = await requestSimtradeEntry(appId, endpoint)
    if (!mountedRef.current) {
      return
    }
    if (result.code === 'GRANTED') {
      // Same tab: a new tab would be blocked after login, and 模擬交易王 needs the referrer to sign in automatically.
      window.location.assign(result.url)
      return
    }
    checkingRef.current = false
    setStatus(
      result.code === 'LOGIN_REQUIRED'
        ? 'loginRequired'
        : result.code === 'NOT_ENABLED'
        ? 'notEnabled'
        : result.emailUnverified
        ? 'emailUnverified'
        : 'failed',
    )
  }, [appId, endpoint])

  useEffect(() => {
    if (!endpoint || isOauthCallbackPage()) {
      return
    }
    const isBusy = isAuthenticating || authModalVisible
    const wasBusy = wasBusyRef.current
    wasBusyRef.current = isBusy
    if (isBusy) {
      return
    }
    if (isAuthenticated) {
      // Wait for the login modal to close: registration still saves the profile after the member is signed in.
      takePendingEntry() && check()
    } else if (wasBusy) {
      // The login modal was closed, or the page loaded without a session: the member did not sign in.
      clearPendingEntry()
    }
  }, [authModalVisible, check, endpoint, isAuthenticated, isAuthenticating])

  const close = () => setStatus('idle')

  const handleLogin = () => {
    setStatus('idle')
    rememberPendingEntry()
    authModal.open(setAuthModalVisible)
  }

  const title = {
    idle: '',
    loginRequired: formatMessage(messages.loginTitle),
    checking: formatMessage(messages.checking),
    notEnabled: formatMessage(messages.notEnabledTitle),
    failed: formatMessage(messages.failedTitle),
    emailUnverified: formatMessage(messages.failedTitle),
  }[status]

  return (
    <SimtradeEntryContext.Provider
      value={{
        isEntry: href => isSimtradeNav(href, endpoint),
        enter: () => (isAuthenticated || isAuthenticating ? check() : setStatus('loginRequired')),
      }}
    >
      {children}
      {status !== 'idle' && (
        <Modal
          visible
          centered
          title={title}
          width={420}
          zIndex={DIALOG_Z_INDEX}
          onCancel={close}
          closable={status !== 'checking'}
          keyboard={status !== 'checking'}
          maskClosable={status !== 'checking'}
          footer={
            status === 'checking' ? null : status === 'notEnabled' ? (
              <Button variant="primary" onClick={close}>
                {formatMessage(messages.confirm)}
              </Button>
            ) : (
              <>
                <Button variant="ghost" className="mr-2" onClick={close}>
                  {formatMessage(messages.cancel)}
                </Button>
                <Button variant="primary" onClick={status === 'loginRequired' ? handleLogin : check}>
                  {formatMessage(status === 'loginRequired' ? messages.login : messages.retry)}
                </Button>
              </>
            )
          }
        >
          {status === 'checking' && <Spinner />}
          {status === 'loginRequired' && formatMessage(messages.loginDescription)}
          {status === 'notEnabled' && formatMessage(messages.notEnabledDescription)}
          {status === 'failed' && formatMessage(messages.failedDescription)}
          {status === 'emailUnverified' && formatMessage(messages.emailUnverified)}
        </Modal>
      )}
    </SimtradeEntryContext.Provider>
  )
}
