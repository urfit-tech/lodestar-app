import React, { useState } from 'react'
import ReactDOM from 'react-dom'
import { act } from 'react-dom/test-utils'
import { requestSimtradeEntry } from '../../helpers/simtradeSso'
import { AuthModalContext } from '../auth/AuthModal'
import { SimtradeEntryProvider, useSimtradeEntry } from './SimtradeEntry'

const mockAuth = { isAuthenticated: false, isAuthenticating: false }
const mockSettings: Record<string, string> = {}

jest.mock('lodestar-app-element/src/contexts/AppContext', () => ({
  useApp: () => ({ id: 'app', settings: mockSettings }),
}))
jest.mock('lodestar-app-element/src/contexts/AuthContext', () => ({ useAuth: () => ({ ...mockAuth }) }))
jest.mock('react-intl', () => ({
  defineMessages: (messages: unknown) => messages,
  useIntl: () => ({ formatMessage: (message: { defaultMessage: string }) => message.defaultMessage }),
}))
jest.mock('@chakra-ui/react', () => {
  const React = require('react')
  return {
    Button: ({ children, onClick }: any) => React.createElement('button', { onClick }, children),
    Spinner: () => null,
  }
})
jest.mock('antd', () => ({
  Modal: ({ title, children, footer }: any) =>
    require('react').createElement('div', { id: 'dialog' }, title, children, footer),
}))
jest.mock('../auth/AuthModal', () => ({ AuthModalContext: require('react').createContext({ visible: false }) }))
jest.mock('../../hooks/auth', () => ({ useAuthModal: () => ({ open: (setVisible: any) => setVisible(true) }) }))
jest.mock('../../helpers/simtradeSso', () => ({
  ...(jest.requireActual('../../helpers/simtradeSso') as object),
  requestSimtradeEntry: jest.fn(),
}))
jest.mock('lodestar-app-element/src/hooks/util', () => ({ getFingerPrintId: async () => 'fp' }))

const request = requestSimtradeEntry as jest.Mock
const HREF = 'https://trade.test/'

describe('SimtradeEntryProvider', () => {
  const originalLocation = window.location
  let root: HTMLDivElement
  let assign: jest.Mock
  let setLoginVisible: (visible: boolean) => void

  const Nav = () => {
    const entry = useSimtradeEntry()
    return entry.isEntry(HREF) ? <button id="nav" onClick={entry.enter} /> : <i id="plain" />
  }
  const Page = () => {
    const [visible, setVisible] = useState(false)
    setLoginVisible = setVisible
    return (
      <AuthModalContext.Provider value={{ visible, setVisible }}>
        <SimtradeEntryProvider>
          <Nav />
          {visible && <div id="login" />}
        </SimtradeEntryProvider>
      </AuthModalContext.Provider>
    )
  }
  const render = async (auth: Partial<typeof mockAuth> = {}) => {
    Object.assign(mockAuth, auth)
    await act(async () => {
      ReactDOM.render(<Page />, root)
    })
  }
  const unmount = () => ReactDOM.unmountComponentAtNode(root)
  const click = (target: string) =>
    act(async () => {
      const button =
        root.querySelector<HTMLElement>(target[0] === '#' ? target : 'none') ||
        Array.from(root.querySelectorAll('button')).find(b => b.textContent === target)
      button!.click()
    })
  const dialog = () => root.querySelector('#dialog')?.textContent || ''

  beforeEach(() => {
    Object.assign(mockAuth, { isAuthenticated: false, isAuthenticating: false })
    mockSettings['simtrade.sso.endpoint'] = 'https://trade.test/api/nschool/sso'
    sessionStorage.clear()
    request.mockReset()
    assign = jest.fn()
    delete (window as any).location
    ;(window as any).location = { pathname: '/', assign }
    root = document.body.appendChild(document.createElement('div'))
  })
  afterEach(() => {
    unmount()
    root.remove()
    ;(window as any).location = originalLocation
  })

  it('leaves the nav alone when the app has no endpoint setting', async () => {
    delete mockSettings['simtrade.sso.endpoint']
    await render({ isAuthenticated: true })
    expect(root.querySelector('#plain')).not.toBeNull()
  })

  it('AC-01/06: a signed-in member enters once, even on repeated clicks', async () => {
    let answer: (value: unknown) => void = () => {}
    request.mockReturnValue(new Promise(resolve => (answer = resolve)))
    await render({ isAuthenticated: true })
    await click('#nav')
    await click('#nav')
    expect(dialog()).toContain('正在確認使用資格…')
    await act(async () => answer({ code: 'GRANTED', url: HREF + 'x' }))
    await click('#nav')
    expect(request).toHaveBeenCalledTimes(1)
    expect(assign.mock.calls).toEqual([[HREF + 'x']])
  })

  it('AC-02: a member without access sees the not-enabled dialog and stays', async () => {
    request.mockResolvedValue({ code: 'NOT_ENABLED' })
    await render({ isAuthenticated: true })
    await click('#nav')
    expect(dialog()).toContain('尚未開通 模擬交易王')
    await click('知道了')
    expect(dialog()).toBe('')
    expect(assign).not.toHaveBeenCalled()
  })

  it('AC-03: continues after the login modal signs the member in and closes', async () => {
    request.mockResolvedValue({ code: 'GRANTED', url: HREF })
    await render()
    await click('#nav')
    expect(dialog()).toContain('請先登入')
    await click('登入 nSchool')
    expect(root.querySelector('#login')).not.toBeNull()
    await render({ isAuthenticated: true })
    expect(request).not.toHaveBeenCalled()
    await act(async () => setLoginVisible(false))
    expect(assign).toHaveBeenCalledTimes(1)
  })

  it('AC-04: continues after a social login that leaves and reloads the page', async () => {
    request.mockResolvedValue({ code: 'NOT_ENABLED' })
    await render()
    await click('#nav')
    await click('登入 nSchool')
    unmount()

    window.location.pathname = '/oauth2'
    await render({ isAuthenticating: true })
    await render({ isAuthenticating: false })
    await render({ isAuthenticated: true })
    expect(request).not.toHaveBeenCalled()
    unmount()

    window.location.pathname = '/'
    await render({ isAuthenticated: false })
    await render({ isAuthenticating: true })
    await render({ isAuthenticated: true, isAuthenticating: false })
    expect(request).toHaveBeenCalledTimes(1)
    expect(dialog()).toContain('尚未開通 模擬交易王')
  })

  it('AC-03: a check started by the loading page is continued by the page that replaces it', async () => {
    let answerFirst: (value: unknown) => void = () => {}
    request
      .mockReturnValueOnce(new Promise(resolve => (answerFirst = resolve)))
      .mockResolvedValueOnce({ code: 'GRANTED', url: HREF })
    await render({ isAuthenticated: true })
    await click('#nav')
    unmount()
    await render()
    await act(async () => answerFirst({ code: 'GRANTED', url: HREF + 'stale' }))
    expect(assign.mock.calls).toEqual([[HREF]])
  })

  it('AC-05: closing the login modal ends the flow, a later login does not resume it', async () => {
    await render()
    await click('#nav')
    await click('登入 nSchool')
    await act(async () => setLoginVisible(false))
    await render({ isAuthenticated: true })
    expect(request).not.toHaveBeenCalled()
    expect(dialog()).toBe('')
  })

  it('AC-05: a failed social login ends the flow', async () => {
    await render()
    await click('#nav')
    await click('登入 nSchool')
    unmount()
    await render({ isAuthenticating: true })
    await render({ isAuthenticating: false })
    await render({ isAuthenticated: true })
    expect(request).not.toHaveBeenCalled()
  })

  it('AC-09: a failed check can be retried and is not shown as not enabled', async () => {
    request.mockResolvedValueOnce({ code: 'CHECK_FAILED' }).mockResolvedValueOnce({ code: 'GRANTED', url: HREF })
    await render({ isAuthenticated: true })
    await click('#nav')
    expect(dialog()).toContain('暫時無法確認使用資格')
    expect(dialog()).not.toContain('尚未開通')
    await click('重試')
    expect(assign).toHaveBeenCalledTimes(1)
  })

  it('asks for login when the session has expired', async () => {
    request.mockResolvedValue({ code: 'LOGIN_REQUIRED' })
    await render({ isAuthenticated: true })
    await click('#nav')
    expect(dialog()).toContain('請先登入')
  })
})
