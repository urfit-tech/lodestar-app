import axios from 'axios'
import { getFingerPrintId } from 'lodestar-app-element/src/hooks/util'

// Setting key holding the 模擬交易王 sign-in endpoint. The flow is off for every app that does not set it.
export const SIMTRADE_SSO_ENDPOINT_SETTING = 'simtrade.sso.endpoint'

const REQUEST_TIMEOUT_MS = 15 * 1000
const PENDING_KEY = 'simtrade-sso-pending'
const PENDING_TTL_MS = 10 * 60 * 1000
const SIGNED_OUT_CODES = ['E_SESSION', 'E_NO_MEMBER', 'E_NO_DEVICE']

export type SimtradeEntryResult =
  | { code: 'GRANTED'; url: string }
  | { code: 'LOGIN_REQUIRED' }
  | { code: 'NOT_ENABLED' }
  | { code: 'CHECK_FAILED'; emailUnverified?: boolean }

const getOrigin = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null
  }
  try {
    const { protocol, origin } = new URL(value)
    return protocol === 'https:' || protocol === 'http:' ? origin : null
  } catch {
    return null
  }
}

/** True when the nav item links to the site that owns the configured sign-in endpoint. */
export const isSimtradeNav = (href: unknown, endpoint: string | undefined): boolean => {
  const origin = getOrigin(endpoint)
  return !!origin && getOrigin(href) === origin
}

/**
 * Asks 模擬交易王 whether the signed-in member may enter.
 * The auth token is reissued first: it proves the session is still valid and 模擬交易王 only accepts fresh tokens.
 * Anything that is not an explicit answer is CHECK_FAILED, never NOT_ENABLED.
 */
export const requestSimtradeEntry = async (appId: string, endpoint: string): Promise<SimtradeEntryResult> => {
  try {
    const { data: session } = await axios.post(
      `${process.env.REACT_APP_API_BASE_ROOT}/auth/refresh-token`,
      { appId, fingerPrintId: await getFingerPrintId() },
      { withCredentials: true, timeout: REQUEST_TIMEOUT_MS },
    )
    if (SIGNED_OUT_CODES.includes(session?.code)) {
      return { code: 'LOGIN_REQUIRED' }
    }
    const authToken = session?.code === 'SUCCESS' ? session.result?.authToken : null
    if (!authToken) {
      return { code: 'CHECK_FAILED' }
    }

    const { data } = await axios.post(endpoint, undefined, {
      headers: { Authorization: `Bearer ${authToken}` },
      timeout: REQUEST_TIMEOUT_MS,
      validateStatus: () => true,
    })
    if (data?.code === 'GRANTED' && getOrigin(data.url) === getOrigin(endpoint)) {
      return { code: 'GRANTED', url: data.url }
    }
    if (data?.code === 'NOT_ENABLED') {
      return { code: 'NOT_ENABLED' }
    }
    // LOGIN_REQUIRED lands here on purpose: the session was just confirmed, so signing in again would not help.
    return { code: 'CHECK_FAILED', emailUnverified: data?.reason === 'email_unverified' }
  } catch {
    return { code: 'CHECK_FAILED' }
  }
}

// Remembers across the social login redirect that the member was on the way to 模擬交易王.
export const rememberPendingEntry = () => {
  try {
    sessionStorage.setItem(PENDING_KEY, String(Date.now()))
  } catch {
    // storage is unavailable: the member has to click the entry again after login
  }
}

export const clearPendingEntry = () => {
  try {
    sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // nothing was stored
  }
}

/** Returns whether an entry was pending and forgets it, so it is continued at most once. */
export const takePendingEntry = (): boolean => {
  try {
    const age = Date.now() - Number(sessionStorage.getItem(PENDING_KEY) || 0)
    clearPendingEntry()
    return age >= 0 && age < PENDING_TTL_MS
  } catch {
    return false
  }
}
