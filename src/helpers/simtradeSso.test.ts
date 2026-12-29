import axios from 'axios'
import {
  clearPendingEntry,
  isSimtradeNav,
  rememberPendingEntry,
  requestSimtradeEntry,
  takePendingEntry,
} from './simtradeSso'

jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn() } }))
jest.mock('lodestar-app-element/src/hooks/util', () => ({ getFingerPrintId: async () => 'fp' }))

const post = axios.post as jest.Mock
const ENDPOINT = 'https://trade.test/api/nschool/sso'
const SESSION = { data: { code: 'SUCCESS', result: { authToken: 'fresh-token' } } }
const URL_OK = 'https://trade.test/static/login.html#token_hash=x&type=magiclink'

const run = (session: unknown, entry?: unknown) => {
  post.mockReset()
  ;[session, entry].forEach(value =>
    value instanceof Error ? post.mockRejectedValueOnce(value) : post.mockResolvedValueOnce(value),
  )
  return requestSimtradeEntry('app', ENDPOINT)
}

describe('isSimtradeNav', () => {
  it('matches links on the configured site only', () => {
    expect(isSimtradeNav('https://trade.test/', ENDPOINT)).toBe(true)
    expect(isSimtradeNav('https://trade.test.evil.test/', ENDPOINT)).toBe(false)
    expect(isSimtradeNav('/activities', ENDPOINT)).toBe(false)
    expect(isSimtradeNav(null, ENDPOINT)).toBe(false)
  })
  it('is off without the setting', () => {
    expect(isSimtradeNav('https://trade.test/', undefined)).toBe(false)
    expect(isSimtradeNav('', '')).toBe(false)
  })
})

describe('requestSimtradeEntry', () => {
  it('sends the reissued token, without a body', async () => {
    expect(await run(SESSION, { data: { code: 'GRANTED', url: URL_OK } })).toEqual({ code: 'GRANTED', url: URL_OK })
    expect(post.mock.calls[1][0]).toBe(ENDPOINT)
    expect(post.mock.calls[1][1]).toBeUndefined()
    expect(post.mock.calls[1][2].headers).toEqual({ Authorization: 'Bearer fresh-token' })
  })
  it.each(['E_SESSION', 'E_NO_MEMBER', 'E_NO_DEVICE'])('asks for login on %s and never checks the list', async code => {
    expect(await run({ data: { code } })).toEqual({ code: 'LOGIN_REQUIRED' })
    expect(post).toHaveBeenCalledTimes(1)
  })
  it('reports a member who is not on the list', async () => {
    expect(await run(SESSION, { data: { code: 'NOT_ENABLED' } })).toEqual({ code: 'NOT_ENABLED' })
  })
  it.each([
    ['maintenance', { data: { detail: 'maintenance' } }],
    ['empty body', { data: '' }],
    ['network error', new Error('Network Error')],
    ['rejected token', { data: { code: 'LOGIN_REQUIRED' } }],
    ['link to another site', { data: { code: 'GRANTED', url: 'https://evil.test/#token_hash=x' } }],
    ['script link', { data: { code: 'GRANTED', url: 'javascript:alert(1)' } }],
  ])('treats %s as a failed check', async (_, entry) => {
    expect((await run(SESSION, entry)).code).toBe('CHECK_FAILED')
  })
  it('treats session errors as a failed check', async () => {
    expect((await run(new Error('timeout'))).code).toBe('CHECK_FAILED')
    expect((await run({ data: { code: 'QueryFailedError' } })).code).toBe('CHECK_FAILED')
  })
  it('flags an unverified email', async () => {
    expect(await run(SESSION, { data: { code: 'CHECK_FAILED', reason: 'email_unverified' } })).toEqual({
      code: 'CHECK_FAILED',
      emailUnverified: true,
    })
  })
})

describe('pending entry', () => {
  afterEach(() => jest.restoreAllMocks())
  it('is taken once', () => {
    rememberPendingEntry()
    expect(takePendingEntry()).toBe(true)
    expect(takePendingEntry()).toBe(false)
  })
  it('can be cleared and expires', () => {
    rememberPendingEntry()
    clearPendingEntry()
    expect(takePendingEntry()).toBe(false)
    rememberPendingEntry()
    const later = Date.now() + 11 * 60 * 1000
    jest.spyOn(Date, 'now').mockReturnValue(later)
    expect(takePendingEntry()).toBe(false)
  })
})
