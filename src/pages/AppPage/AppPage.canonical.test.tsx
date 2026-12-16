/**
 * Custom pages (app_page) tell search engines their canonical address: the page address without query string or hash.
 * The custom member page is private and gets none.
 */
import { useQuery } from '@apollo/client'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Helmet } from 'react-helmet'
import { useLocation } from 'react-router-dom'
import AppPage from './index'

jest.mock('@apollo/client', () => ({ gql: () => ({}), useQuery: jest.fn() }))
jest.mock('@craftjs/core', () => ({
  Editor: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Frame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
jest.mock('lodestar-app-element/src/components/common/CraftElement', () => ({}))
jest.mock('lodestar-app-element/src/components/common/Tracking', () => ({
  __esModule: true,
  default: { View: () => null },
}))
jest.mock('lodestar-app-element/src/contexts/AppContext', () => ({
  useApp: () => ({ id: 'app-a', loading: false, enabledModules: {}, settings: { title: 'Test site' }, navs: [] }),
}))
jest.mock('lodestar-app-element/src/contexts/AuthContext', () => ({
  useAuth: () => ({ currentMemberId: 'member-a', isAuthenticating: false }),
}))
jest.mock('lodestar-app-element/src/hooks/tracking', () => ({ useTracking: () => ({}) }))
jest.mock('lodestar-app-element/src/hooks/util', () => ({
  fetchCurrentGeolocation: jest.fn(),
  getFingerPrintId: jest.fn(),
}))
jest.mock('react-intl', () => ({
  defineMessages: (messages: unknown) => messages,
  useIntl: () => ({ formatMessage: (message: { defaultMessage?: string }) => message.defaultMessage || '' }),
}))
jest.mock('react-router-dom', () => ({ Link: 'a', Redirect: () => null, useLocation: jest.fn() }))
jest.mock('use-query-params', () => ({ useQueryParams: () => [{}], StringParam: {} }))
jest.mock('../../components/common/AppRouter', () => ({ useAppRouter: () => ({ sidebarExpanded: false }) }))
jest.mock('../../components/common/MessengerChat', () => () => null)
jest.mock('../../components/layout/DefaultLayout', () => ({ children }: { children: React.ReactNode }) => (
  <>{children}</>
))
jest.mock('../../components/layout/VipSidebar', () => () => null)
jest.mock('../../components/page', () => ({}))
jest.mock('../../components/page/HaohaomingSection', () => () => null)
jest.mock('../../contexts/LocaleContext', () => ({
  __esModule: true,
  default: require('react').createContext({ defaultLocale: 'zh-tw', currentLocale: 'zh-tw' }),
}))
jest.mock('../../helpers', () => ({ getBraftContent: () => '', getOgLocale: () => 'zh_TW' }))
jest.mock('../../hooks/member', () => ({ useVipTheme: () => ({ isVip: false }) }))
jest.mock('../LoadingPage', () => () => null)
jest.mock('../NotFoundPage', () => () => null)
jest.mock('../translation', () => ({ __esModule: true, default: { AppPage: { logoutAlert: { id: 'logoutAlert' } } } }))
jest.mock('./CraftBlock', () => () => null)

const mockQuery = useQuery as jest.Mock
const mockLocation = useLocation as jest.Mock

const renderLinks = (pathname: string, pages: { path: string }[]) => {
  mockLocation.mockReturnValue({ pathname, search: '?utm_source=ad', hash: '#top' })
  mockQuery.mockReturnValue({
    loading: false,
    data: {
      app_page: pages.map((page, index) => ({
        id: `page-${index}`,
        title: 'Page',
        path: page.path,
        options: null,
        craft_data: null,
        meta_tag: null,
        published_at: '2026-12-01T00:00:00+00:00',
        language: null,
        app_page_sections: [],
      })),
    },
  })
  Helmet.canUseDOM = false
  renderToStaticMarkup(<AppPage renderFallback={() => <></>} />)
  return Helmet.renderStatic().link.toString()
}

describe('custom page canonical', () => {
  it.each(['/', '/enterprise', '/about/team'])('%s points at its own address without query or hash', pathname => {
    const links = renderLinks(pathname, [{ path: pathname }])
    expect(links).toContain(`rel="canonical" href="${window.location.origin}${pathname}"`)
    expect(links).not.toContain('utm_source')
    expect(links).not.toContain('#top')
  })

  it('gives the custom member page no canonical', () => {
    expect(renderLinks('/members/member-a', [{ path: '/members/:memberId' }])).not.toContain('rel="canonical"')
  })

  it('adds none when no custom page matches the address', () => {
    expect(renderLinks('/programs', [])).not.toContain('rel="canonical"')
  })
})
