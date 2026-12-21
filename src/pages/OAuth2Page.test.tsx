import { message } from 'antd'
import axios from 'axios'
import React from 'react'
import ReactDOM from 'react-dom'
import { act } from 'react-dom/test-utils'
import OAuth2Page, { resetLineLoginAttemptForTests, resetOauthCallbackRejectionForTests } from './OAuth2Page'

jest.mock('axios')
const mockSocialLogin = jest.fn()
const mockRoute: { provider?: string; query: Record<string, string | undefined> } = { query: {} }
const mockHistory = {}
// the props last given to each device modal by the page that is on screen
const mockDeviceModals: {
  login?: { visible: boolean; onOk?: () => void }
  bind?: { visible: boolean }
} = {}
jest.mock('lodestar-app-element/src/contexts/AppContext', () => ({
  useApp: () => ({ id: 'app-id', settings: { 'auth.line_client_id': 'line-client' } }),
}))
jest.mock('lodestar-app-element/src/contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticating: false, currentMemberId: null, socialLogin: mockSocialLogin }),
}))
jest.mock('lodestar-app-element/src/helpers/error', () => ({
  BackendServerError: class BackendServerError extends Error {},
  BindDeviceError: class BindDeviceError extends Error {},
  LoginDeviceError: class LoginDeviceError extends Error {},
}))
jest.mock('react-intl', () => ({ useIntl: () => ({ formatMessage: (descriptor: { id?: string }) => descriptor?.id }) }))
jest.mock('react-router-dom', () => ({
  useHistory: () => mockHistory,
  useParams: () => ({ provider: mockRoute.provider }),
}))
jest.mock('use-query-params', () => ({
  StringParam: {},
  useQueryParam: (name: string) => [mockRoute.query[name]],
}))
jest.mock('antd', () => ({ message: { error: jest.fn() } }))
jest.mock('../components/auth/login/OverBindDeviceModal', () => (props: { visible: boolean }) => {
  mockDeviceModals.bind = props
  return null
})
jest.mock('../components/auth/login/OverLoginDeviceModal', () => (props: { visible: boolean; onOk?: () => void }) => {
  mockDeviceModals.login = props
  return null
})
jest.mock('../helpers', () => ({ handleError: jest.fn() }))
jest.mock('../helpers/translation', () => ({
  codeMessages: { E_OAUTH_STATE: { id: 'code.E_OAUTH_STATE', defaultMessage: '登入驗證已失效，請重新登入' } },
}))
jest.mock('../pages/LoadingPage', () => () => null)

const mockedAxios = axios as jest.Mocked<typeof axios>
const mockedMessageError = message.error as jest.Mock
const COOKIE_NAME = '__Host-oauth_state_nonce'
const NONCE = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const OTHER_NONCE = 'cccccccccccccccccccccccccccccccc'
const flush = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)))
// works under fake timers: lets promise chains started by effects settle without advancing time
const flushMicrotasks = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve()
    }
  })
const postsTo = (path: string) => mockedAxios.post.mock.calls.filter(([url]) => String(url).endsWith(path))
const telemetryCalls = () => postsTo('/auth/oauth-callback-check')
const tokenCalls = () => postsTo('/auth/get-oauth-token')
const encodeState = (state: Record<string, unknown>) => btoa(JSON.stringify(state))

// cookie value / state nonce pairs for every non-match result
const REJECTED_CASES: [string, string | null, Record<string, unknown>][] = [
  ['mismatch', OTHER_NONCE, { nonce: NONCE }],
  ['no_cookie', null, { nonce: NONCE }],
  ['no_state_nonce', NONCE, {}],
]

describe('OAuth2Page state nonce enforcement', () => {
  const originalLocation = window.location
  let cookieValue: string | null
  let cookieWrites: number
  let events: string[]
  let root: HTMLDivElement
  let replaceStateSpy: jest.SpyInstance
  let locationReplace: jest.Mock

  beforeEach(() => {
    resetOauthCallbackRejectionForTests()
    resetLineLoginAttemptForTests()
    mockDeviceModals.login = undefined
    mockDeviceModals.bind = undefined
    mockedAxios.post.mockReset()
    mockedAxios.post.mockImplementation(((url: string) =>
      url.endsWith('/auth/oauth-callback-check')
        ? Promise.resolve({ status: 204 })
        : Promise.resolve({ data: { code: 'SUCCESS', result: { token: 'exchanged-token' } } })) as any)
    mockSocialLogin.mockReset().mockResolvedValue(undefined)
    events = []
    mockedMessageError.mockReset().mockImplementation(() => {
      events.push('message.error')
    })
    replaceStateSpy = jest.spyOn(window.history, 'replaceState').mockImplementation(() => {
      events.push('replaceState')
    })
    locationReplace = jest.fn()
    mockRoute.provider = undefined
    mockRoute.query = {}
    cookieValue = null
    cookieWrites = 0
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => (cookieValue === null ? '' : `${COOKIE_NAME}=${cookieValue}`),
      set: () => {
        cookieWrites += 1
      },
    })
    delete (window as any).location
    ;(window as any).location = {
      ...originalLocation,
      protocol: 'https:',
      host: 'example.test',
      origin: 'https://example.test',
      pathname: '/oauth2',
      hash: '',
      href: 'https://example.test/oauth2',
      replace: locationReplace,
    }
    root = document.createElement('div')
    document.body.appendChild(root)
  })

  afterEach(() => {
    ReactDOM.unmountComponentAtNode(root)
    root.remove()
    jest.useRealTimers()
    replaceStateSpy.mockRestore()
    delete (document as any).cookie
    delete (window as any).location
    ;(window as any).location = originalLocation
  })

  const renderPage = () => {
    act(() => {
      ReactDOM.render(<OAuth2Page />, root)
    })
  }

  // a new instance of the page, as when the tree above the page is rebuilt
  const remountPage = () => {
    act(() => {
      ReactDOM.unmountComponentAtNode(root)
    })
    renderPage()
  }

  const expectRejected = (target: string) => {
    expect(events).toEqual(['replaceState', 'message.error'])
    expect(replaceStateSpy).toHaveBeenCalledTimes(1)
    expect(replaceStateSpy).toHaveBeenCalledWith(null, '', window.location.pathname)
    expect(mockedMessageError).toHaveBeenCalledWith('code.E_OAUTH_STATE')
    expect(locationReplace).not.toHaveBeenCalled()
    act(() => {
      jest.advanceTimersByTime(1999)
    })
    expect(locationReplace).not.toHaveBeenCalled()
    act(() => {
      jest.advanceTimersByTime(1)
    })
    expect(locationReplace).toHaveBeenCalledTimes(1)
    expect(locationReplace).toHaveBeenCalledWith(target)
  }

  const expectNotRejected = () => {
    expect(replaceStateSpy).not.toHaveBeenCalled()
    expect(mockedMessageError).not.toHaveBeenCalled()
    expect(locationReplace).not.toHaveBeenCalled()
  }

  const setImplicitCallback = (provider: string, redirect: string, extra: Record<string, unknown>) => {
    mockRoute.query = { state: encodeState({ provider, redirect, ...extra }) }
    window.location.hash = `#access_token=${provider}-token`
  }

  describe('implicit flow (Google / Facebook)', () => {
    it('logs in once and reports match when the state nonce is in the cookie', async () => {
      setImplicitCallback('google', '/programs/x', { nonce: NONCE })
      cookieValue = `bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.${NONCE}`

      renderPage()
      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'google', result: 'match' })
      expect(telemetryCalls()[0][2]).toEqual({ withCredentials: true })
      expect(mockSocialLogin).toHaveBeenCalledTimes(1)
      expect(mockSocialLogin).toHaveBeenCalledWith({ provider: 'google', providerToken: 'google-token' })
      expect(window.location.href).toBe('/programs/x')
      expectNotRejected()
      expect(cookieWrites).toBe(0)
    })

    it.each(REJECTED_CASES)(
      'rejects %s: no login, address cleaned before the message, back to the redirect after 2 seconds',
      async (result, cookie, extra) => {
        jest.useFakeTimers()
        setImplicitCallback('google', '/x', extra)
        cookieValue = cookie

        renderPage()

        await flushMicrotasks()
        renderPage()
        await flushMicrotasks()

        expect(telemetryCalls()).toHaveLength(1)
        expect(telemetryCalls()[0][1]).toEqual({ provider: 'google', result })
        expect(mockSocialLogin).not.toHaveBeenCalled()
        expectRejected('/x')
        expect(mockSocialLogin).not.toHaveBeenCalled()
        expect(cookieWrites).toBe(0)
      },
    )

    it('rejects a Facebook callback without a matching nonce', async () => {
      jest.useFakeTimers()
      setImplicitCallback('facebook', '/p?a=1', { nonce: NONCE })
      cookieValue = OTHER_NONCE

      renderPage()

      await flushMicrotasks()

      expect(telemetryCalls()[0][1]).toEqual({ provider: 'facebook', result: 'mismatch' })
      expect(mockSocialLogin).not.toHaveBeenCalled()
      expectRejected('/p?a=1')
    })

    it.each(['/OAuth2/x', '/%6Fauth2', '/oauth2?code=1', '/%E0%A4%A'])(
      'sends a rejected callback to / instead of the redirect %s',
      async redirect => {
        jest.useFakeTimers()
        setImplicitCallback('google', redirect, { nonce: NONCE })
        cookieValue = OTHER_NONCE

        renderPage()

        await flushMicrotasks()

        expect(mockSocialLogin).not.toHaveBeenCalled()
        expectRejected('/')
      },
    )
  })

  describe('authorization code flow (LINE)', () => {
    const setLineCallback = (extra: Record<string, unknown>) => {
      mockRoute.query = { code: 'line-code', state: encodeState({ provider: 'line', redirect: '/l', ...extra }) }
    }

    it('exchanges the code once and logs in on match', async () => {
      setLineCallback({ nonce: NONCE })
      cookieValue = NONCE

      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'line', result: 'match' })
      expect(tokenCalls()).toHaveLength(1)
      expect(tokenCalls()[0][1]).toEqual({
        appId: 'app-id',
        provider: 'line',
        redirectUri: 'https://example.test/oauth2',
        code: 'line-code',
      })
      expect(mockSocialLogin).toHaveBeenCalledWith({
        provider: 'line',
        providerToken: 'exchanged-token',
        accountLinkToken: '',
      })
      expect(window.location.href).toBe('/l')
      expectNotRejected()
    })

    it.each(REJECTED_CASES)('does not exchange the code on %s', async (result, cookie, extra) => {
      jest.useFakeTimers()
      setLineCallback(extra)
      cookieValue = cookie

      renderPage()

      await flushMicrotasks()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'line', result })
      expect(tokenCalls()).toHaveLength(0)
      expect(mockSocialLogin).not.toHaveBeenCalled()
      expectRejected('/l')
      expect(tokenCalls()).toHaveLength(0)
    })

    describe('when the page is mounted more than once in a page load', () => {
      const EXCHANGED = { data: { code: 'SUCCESS', result: { token: 'exchanged-token' } } }
      const { LoginDeviceError, BindDeviceError } = jest.requireMock('lodestar-app-element/src/helpers/error')

      // the exchange stays unanswered until the test answers it
      const holdExchange = () => {
        let answer: (response: unknown) => void = () => {}
        const response = new Promise(resolve => {
          answer = resolve
        })
        mockedAxios.post.mockImplementation(((url: string) =>
          url.endsWith('/auth/oauth-callback-check') ? Promise.resolve({ status: 204 }) : response) as any)
        return { answer: () => answer(EXCHANGED) }
      }

      beforeEach(() => {
        setLineCallback({ nonce: NONCE })
        cookieValue = NONCE
      })

      it('sends the code once however often the page is mounted before the exchange answers', async () => {
        const exchange = holdExchange()

        renderPage()
        await flush()
        remountPage()
        await flush()
        remountPage()
        await flush()

        // three mounts, one exchange
        expect(telemetryCalls()).toHaveLength(3)
        expect(tokenCalls()).toHaveLength(1)
        expect(mockSocialLogin).not.toHaveBeenCalled()
        expect(window.location.href).toBe('https://example.test/oauth2')

        exchange.answer()
        await flush()

        expect(tokenCalls()).toHaveLength(1)
        expect(mockSocialLogin).toHaveBeenCalledTimes(1)
        expect(mockSocialLogin).toHaveBeenCalledWith({
          provider: 'line',
          providerToken: 'exchanged-token',
          accountLinkToken: '',
        })
        expect(window.location.href).toBe('/l')
        expectNotRejected()
      })

      it('finishes the login when the page that sent the code is no longer mounted', async () => {
        const exchange = holdExchange()

        renderPage()
        await flush()
        act(() => {
          ReactDOM.unmountComponentAtNode(root)
        })
        exchange.answer()
        await flush()

        expect(tokenCalls()).toHaveLength(1)
        expect(mockSocialLogin).toHaveBeenCalledTimes(1)
        expect(window.location.href).toBe('/l')
      })

      it('does not send the code again after the exchange failed: one message, then the redirect', async () => {
        mockedAxios.post.mockImplementation(((url: string) =>
          url.endsWith('/auth/oauth-callback-check')
            ? Promise.resolve({ status: 204 })
            : Promise.reject(new Error('Request failed with status code 400'))) as any)

        renderPage()
        await flush()

        expect(tokenCalls()).toHaveLength(1)
        expect(mockedMessageError).toHaveBeenCalledTimes(1)
        expect(mockedMessageError).toHaveBeenCalledWith('Request failed with status code 400')
        expect(window.location.href).toBe('/l')

        remountPage()
        await flush()

        expect(tokenCalls()).toHaveLength(1)
        expect(mockedMessageError).toHaveBeenCalledTimes(1)
        expect(mockSocialLogin).not.toHaveBeenCalled()
        expect(window.location.href).toBe('/l')
      })

      it('offers the force login on the page that is on screen, with the token of the one exchange', async () => {
        const exchange = holdExchange()
        mockSocialLogin.mockRejectedValueOnce(new LoginDeviceError('device limit'))

        renderPage()
        await flush()
        remountPage()
        await flush()
        expect(mockDeviceModals.login?.visible).toBe(false)

        exchange.answer()
        await flush()

        expect(tokenCalls()).toHaveLength(1)
        expect(mockSocialLogin).toHaveBeenCalledTimes(1)
        expect(mockDeviceModals.login?.visible).toBe(true)
        expect(mockDeviceModals.bind?.visible).toBe(false)
        expect(window.location.href).toBe('https://example.test/oauth2')
        expect(mockedMessageError).not.toHaveBeenCalled()

        act(() => {
          mockDeviceModals.login?.onOk?.()
        })
        await flush()

        expect(tokenCalls()).toHaveLength(1)
        expect(mockSocialLogin).toHaveBeenCalledTimes(2)
        expect(mockSocialLogin).toHaveBeenLastCalledWith({
          provider: 'line',
          providerToken: 'exchanged-token',
          isForceLogin: true,
        })
        expect(window.location.href).toBe('/l')
      })

      it.each([
        ['login', () => new LoginDeviceError('device limit')],
        ['bind', () => new BindDeviceError('device limit')],
      ] as const)(
        'shows the %s device modal again on a page mounted after the login was refused',
        async (modal, error) => {
          mockSocialLogin.mockRejectedValueOnce(error())

          renderPage()
          await flush()
          expect(mockDeviceModals[modal]?.visible).toBe(true)

          remountPage()
          await flush()

          expect(tokenCalls()).toHaveLength(1)
          expect(mockSocialLogin).toHaveBeenCalledTimes(1)
          expect(mockDeviceModals[modal]?.visible).toBe(true)
          expect(mockDeviceModals[modal === 'login' ? 'bind' : 'login']?.visible).toBe(false)
          expect(window.location.href).toBe('https://example.test/oauth2')
          expect(mockedMessageError).not.toHaveBeenCalled()
        },
      )

      it('exchanges another code that arrives in the same page load', async () => {
        renderPage()
        await flush()
        expect(tokenCalls()).toHaveLength(1)

        mockRoute.query = { ...mockRoute.query, code: 'line-code-2' }
        remountPage()
        await flush()

        expect(tokenCalls()).toHaveLength(2)
        expect(tokenCalls()[1][1]).toMatchObject({ provider: 'line', code: 'line-code-2' })
        expect(mockSocialLogin).toHaveBeenCalledTimes(2)
      })
    })
  })

  describe('backend-exchanged providers (Oauth2Section)', () => {
    beforeEach(() => {
      window.location.pathname = '/oauth2/commonhealth'
    })

    it('exchanges the code on match', async () => {
      mockRoute.provider = 'commonhealth'
      mockRoute.query = {
        code: 'c-code',
        state: encodeState({ provider: 'commonhealth', redirect: '/c', nonce: NONCE }),
      }
      cookieValue = NONCE

      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'commonhealth', result: 'match' })
      expect(tokenCalls()).toHaveLength(1)
      expect(tokenCalls()[0][1]).toMatchObject({ provider: 'commonhealth', code: 'c-code' })
      expect(mockSocialLogin).toHaveBeenCalledWith({
        provider: 'commonhealth',
        providerToken: 'exchanged-token',
        accountLinkToken: '',
      })
      expect(window.location.href).toBe('/c')
      expectNotRejected()
    })

    it.each(REJECTED_CASES)('does not exchange the commonhealth code on %s', async (result, cookie, extra) => {
      jest.useFakeTimers()
      mockRoute.provider = 'commonhealth'
      mockRoute.query = { code: 'c-code', state: encodeState({ provider: 'commonhealth', redirect: '/c', ...extra }) }
      cookieValue = cookie

      renderPage()

      await flushMicrotasks()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'commonhealth', result })
      expect(tokenCalls()).toHaveLength(0)
      expect(replaceStateSpy).toHaveBeenCalledWith(null, '', '/oauth2/commonhealth')
      expectRejected('/c')
      expect(tokenCalls()).toHaveLength(0)
      expect(mockSocialLogin).not.toHaveBeenCalled()
    })

    it('rejects a partner-initiated callback without our state', async () => {
      jest.useFakeTimers()
      mockRoute.provider = 'parenting'
      mockRoute.query = { code: 'p-code' }
      cookieValue = NONCE

      renderPage()

      await flushMicrotasks()

      expect(telemetryCalls()[0][1]).toEqual({ provider: 'parenting', result: 'no_state_nonce' })
      expect(tokenCalls()).toHaveLength(0)
      expectRejected('/')
    })
  })

  describe('per mount behaviour', () => {
    it('logs in again after a real unmount and a fresh mount of the same URL', async () => {
      setImplicitCallback('google', '/again', { nonce: NONCE })
      cookieValue = NONCE

      renderPage()
      await flush()
      expect(mockSocialLogin).toHaveBeenCalledTimes(1)
      expect(telemetryCalls()).toHaveLength(1)

      act(() => {
        ReactDOM.unmountComponentAtNode(root)
      })
      renderPage()
      await flush()

      expect(mockSocialLogin).toHaveBeenCalledTimes(2)
      expect(telemetryCalls()).toHaveLength(2)
      expect(telemetryCalls().map(([, body]) => body)).toEqual([
        { provider: 'google', result: 'match' },
        { provider: 'google', result: 'match' },
      ])
      expectNotRejected()
    })

    it('still leaves the page when unmounted right after the rejection', async () => {
      jest.useFakeTimers()
      setImplicitCallback('google', '/x', { nonce: NONCE })
      cookieValue = OTHER_NONCE

      renderPage()
      await flushMicrotasks()
      expect(replaceStateSpy).toHaveBeenCalledTimes(1)
      act(() => {
        ReactDOM.unmountComponentAtNode(root)
      })
      act(() => {
        jest.advanceTimersByTime(1999)
      })
      expect(locationReplace).not.toHaveBeenCalled()
      act(() => {
        jest.advanceTimersByTime(1)
      })
      expect(locationReplace).toHaveBeenCalledTimes(1)
      expect(locationReplace).toHaveBeenCalledWith('/x')
      act(() => {
        jest.advanceTimersByTime(10000)
      })
      expect(locationReplace).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['the cleaned address', true],
      ['the same address', false],
    ])('does not reject again when remounted with %s after a rejection', async (_, cleaned) => {
      jest.useFakeTimers()
      setImplicitCallback('google', '/x', { nonce: NONCE })
      cookieValue = OTHER_NONCE

      renderPage()
      await flushMicrotasks()
      expect(events).toEqual(['replaceState', 'message.error'])

      act(() => {
        ReactDOM.unmountComponentAtNode(root)
      })
      if (cleaned) {
        mockRoute.query = {}
        window.location.hash = ''
      }
      renderPage()
      await flushMicrotasks()

      expect(events).toEqual(['replaceState', 'message.error'])
      expect(mockSocialLogin).not.toHaveBeenCalled()
      act(() => {
        jest.advanceTimersByTime(2000)
      })
      expect(locationReplace).toHaveBeenCalledTimes(1)
      expect(locationReplace).toHaveBeenCalledWith('/x')
      act(() => {
        jest.advanceTimersByTime(10000)
      })
      expect(locationReplace).toHaveBeenCalledTimes(1)
    })

    it('logs in on match when the state only arrives on the second render', async () => {
      cookieValue = NONCE
      mockRoute.query = {}

      renderPage()
      await flush()
      expect(telemetryCalls()).toHaveLength(0)
      expect(mockSocialLogin).not.toHaveBeenCalled()
      expectNotRejected()

      setImplicitCallback('google', '/late', { nonce: NONCE })
      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'google', result: 'match' })
      expect(mockSocialLogin).toHaveBeenCalledTimes(1)
      expect(window.location.href).toBe('/late')
      expectNotRejected()
    })

    it('still rejects a mismatch when the state only arrives on the second render', async () => {
      jest.useFakeTimers()
      cookieValue = OTHER_NONCE
      mockRoute.query = {}

      renderPage()

      await flushMicrotasks()
      expect(telemetryCalls()).toHaveLength(0)
      expectNotRejected()

      setImplicitCallback('google', '/late', { nonce: NONCE })
      renderPage()
      await flushMicrotasks()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'google', result: 'mismatch' })
      expect(mockSocialLogin).not.toHaveBeenCalled()
      expectRejected('/late')
    })

    it('waits for the query of a backend-exchanged provider before judging the nonce', async () => {
      window.location.pathname = '/oauth2/commonhealth'
      mockRoute.provider = 'commonhealth'
      mockRoute.query = {}
      cookieValue = NONCE

      renderPage()
      await flush()
      expect(telemetryCalls()).toHaveLength(0)
      expectNotRejected()

      mockRoute.query = {
        code: 'c-code',
        state: encodeState({ provider: 'commonhealth', redirect: '/c', nonce: NONCE }),
      }
      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(1)
      expect(telemetryCalls()[0][1]).toEqual({ provider: 'commonhealth', result: 'match' })
      expect(tokenCalls()).toHaveLength(1)
      expectNotRejected()
    })
  })

  describe('telemetry', () => {
    it('still logs in on match when the telemetry call fails or throws synchronously', async () => {
      mockRoute.query = { code: 'line-code', state: encodeState({ provider: 'line', redirect: '/l', nonce: NONCE }) }
      cookieValue = NONCE
      mockedAxios.post.mockImplementation(((url: string) => {
        if (url.endsWith('/auth/oauth-callback-check')) {
          throw new Error('boom')
        }
        return Promise.resolve({ data: { code: 'SUCCESS', result: { token: 'line-id-token' } } })
      }) as any)

      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(1)
      expect(mockSocialLogin).toHaveBeenCalledWith({
        provider: 'line',
        providerToken: 'line-id-token',
        accountLinkToken: '',
      })
    })

    it('neither reports nor rejects when the state carries no known provider', async () => {
      mockRoute.query = { state: 'not-a-state' }

      renderPage()
      await flush()

      expect(telemetryCalls()).toHaveLength(0)
      expect(mockSocialLogin).not.toHaveBeenCalled()
      expectNotRejected()
    })
  })
})
