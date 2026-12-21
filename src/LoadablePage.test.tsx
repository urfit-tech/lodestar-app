import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom'
import { act } from 'react-dom/test-utils'
import NotificationContext from './contexts/NotificationContext'
import LoadablePage from './LoadablePage'

let mockApp: { settings: Record<string, string> }
let mockAuth: { currentMemberId: string | null }
let mockLocation: { key?: string; pathname: string; search: string; hash: string }
// what happened on screen, in order: 'loading' (the Suspense fallback), 'mount <page>', 'unmount <page>'
const mockEvents: string[] = []

// a page that records when an instance of it is mounted and unmounted
const mockPage = (name: string) => {
  const { useEffect } = require('react')
  const Page = () => {
    useEffect(() => {
      mockEvents.push(`mount ${name}`)
      return () => {
        mockEvents.push(`unmount ${name}`)
      }
    }, [])
    return null
  }
  return { __esModule: true, default: Page }
}

jest.mock('lodestar-app-element/src/contexts/AppContext', () => ({ useApp: () => mockApp }))
jest.mock('lodestar-app-element/src/contexts/AuthContext', () => ({ useAuth: () => mockAuth }))
jest.mock('lodestar-app-element/src/hooks/tracking', () => ({ useTracking: () => ({}) }))
jest.mock('react-facebook-pixel', () => ({ __esModule: true, default: { pageView: jest.fn() } }))
jest.mock('react-ga', () => ({ __esModule: true, default: { pageview: jest.fn() } }))
jest.mock('react-router-dom', () => ({ useLocation: () => mockLocation }))
jest.mock('./contexts/NotificationContext', () => ({
  __esModule: true,
  default: require('react').createContext({ loadingNotifications: true, notifications: [] }),
}))
// the loader keeps what it has loaded for the whole page load, so every test loads pages of its own
jest.mock('./pages/TestContextPage', () => mockPage('TestContextPage'), { virtual: true })
jest.mock('./pages/TestNavigationPage', () => mockPage('TestNavigationPage'), { virtual: true })
jest.mock('./pages/TestFirstPage', () => mockPage('TestFirstPage'), { virtual: true })
jest.mock('./pages/TestSecondPage', () => mockPage('TestSecondPage'), { virtual: true })

const flush = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)))
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await flush()
  }
}

const Loading: React.FC = () => {
  useEffect(() => {
    mockEvents.push('loading')
  }, [])
  return null
}

class ErrorBoundary extends React.Component<{}, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    mockEvents.push('failed')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

// Same shape as the providers above the router: the children stay the same, but a render hands out a new context
// value, which renders LoadablePage again.
let renderProviderAgain: () => void = () => {}
const Providers: React.FC = ({ children }) => {
  const [, setCount] = useState(0)
  renderProviderAgain = () => setCount(count => count + 1)
  return (
    <NotificationContext.Provider value={{ loadingNotifications: false, notifications: [] }}>
      {children}
    </NotificationContext.Provider>
  )
}

describe('LoadablePage', () => {
  let root: HTMLDivElement

  beforeEach(() => {
    mockApp = { settings: {} }
    mockAuth = { currentMemberId: null }
    mockLocation = { key: 'entry-1', pathname: '/page', search: '', hash: '' }
    mockEvents.length = 0
    root = document.createElement('div')
    document.body.appendChild(root)
  })

  afterEach(() => {
    // inside act, so that the unmount is recorded before the next test starts
    act(() => {
      ReactDOM.unmountComponentAtNode(root)
    })
    root.remove()
  })

  const renderLoadable = async (pageName: string) => {
    act(() => {
      ReactDOM.render(
        <Providers>
          <ErrorBoundary>
            <React.Suspense fallback={<Loading />}>
              <LoadablePage pageName={pageName} />
            </React.Suspense>
          </ErrorBoundary>
        </Providers>,
        root,
      )
    })
    await settle()
  }

  const renderAgain = async () => {
    act(() => renderProviderAgain())
    await settle()
  }

  it('keeps the page that is on screen when the app, auth or notification context changes', async () => {
    await renderLoadable('TestContextPage')
    expect(mockEvents).toEqual(['loading', 'mount TestContextPage'])

    // refresh-token in flight, then answered; app settings loaded; notifications refetched
    mockAuth = { currentMemberId: null }
    await renderAgain()
    mockAuth = { currentMemberId: 'member-1' }
    await renderAgain()
    mockApp = { settings: { 'tracking.ga_id': 'ga-id' } }
    await renderAgain()
    await renderAgain()

    expect(mockEvents).toEqual(['loading', 'mount TestContextPage'])
  })

  it.each<[string, Partial<typeof mockLocation>]>([
    ['a new history entry of the same address', { key: 'entry-2' }],
    ['another address of the same route', { key: 'entry-2', pathname: '/page/2' }],
    ['another query string', { search: '?tab=b' }],
    ['another hash', { hash: '#b' }],
  ])('still starts the page from scratch for %s, without the loading screen', async (_, change) => {
    await renderLoadable('TestNavigationPage')
    mockEvents.length = 0

    mockLocation = { ...mockLocation, ...change }
    await renderAgain()

    expect(mockEvents).toEqual(['unmount TestNavigationPage', 'mount TestNavigationPage'])
  })

  it('loads each page once and shows the page the route names', async () => {
    await renderLoadable('TestFirstPage')
    await renderLoadable('TestSecondPage')
    expect(mockEvents).toEqual([
      'loading',
      'mount TestFirstPage',
      'unmount TestFirstPage',
      'loading',
      'mount TestSecondPage',
    ])
    mockEvents.length = 0

    // both are loaded by now: going back and forth shows them at once
    await renderLoadable('TestFirstPage')
    await renderLoadable('TestSecondPage')
    expect(mockEvents).toEqual([
      'unmount TestSecondPage',
      'mount TestFirstPage',
      'unmount TestFirstPage',
      'mount TestSecondPage',
    ])
  })

  it('tries the download again after a failed one', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await renderLoadable('TestLatePage')
      expect(mockEvents).toEqual(['loading', 'failed'])
      mockEvents.length = 0

      // the page can be downloaded now; a new visit must not get the failure that was kept from the first one
      jest.doMock('./pages/TestLatePage', () => mockPage('TestLatePage'), { virtual: true })
      act(() => {
        ReactDOM.unmountComponentAtNode(root)
      })
      await renderLoadable('TestLatePage')

      expect(mockEvents).toEqual(['loading', 'mount TestLatePage'])
    } finally {
      consoleError.mockRestore()
    }
  })
})
