import { afterEach, beforeEach, expect, it, jest } from '@jest/globals'
import axios from 'axios'
import ReactDOM from 'react-dom'
import { act } from 'react-dom/test-utils'
import { useEnrolledActivity } from './activity'

let mockAuth = { authToken: null as string | null }
jest.mock('lodestar-app-element/src/contexts/AuthContext', () => ({ useAuth: () => mockAuth }))
jest.mock('axios', () => ({ __esModule: true, default: { get: require('@jest/globals').jest.fn() } }))

type Pending = { config: any; resolve: (value: any) => void; reject: (error: any) => void }
const mockGet = axios.get as unknown as jest.Mock<any>
let requests: Pending[]
let root: HTMLDivElement

const Probe = () => {
  const { loading, error, data } = useEnrolledActivity('activity-1', 'member-1')
  return <div>{loading ? 'loading' : error ? `error:${error.response?.status}` : `data:${(data as any)?.title}`}</div>
}
const render = () =>
  act(() => {
    ReactDOM.render(<Probe />, root)
  })
const flush = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)))
const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { response: { status } })
const authHeaderOf = (request: Pending) => request.config?.headers?.authorization

beforeEach(() => {
  mockAuth = { authToken: null }
  requests = []
  mockGet.mockReset()
  mockGet.mockImplementation(
    (_url: unknown, config: unknown) =>
      new Promise((resolve, reject) => {
        requests.push({ config, resolve, reject })
      }),
  )
  root = document.createElement('div')
})

afterEach(() => {
  ReactDOM.unmountComponentAtNode(root)
})

it('asks without a token for a logged-out visitor', async () => {
  render()
  expect(requests).toHaveLength(1)
  expect(authHeaderOf(requests[0])).toBeUndefined()
  expect(requests[0].config.params).toEqual({ memberId: 'member-1' })
  requests[0].resolve({ data: { title: 'Public' } })
  await flush()
  expect(root.textContent).toBe('data:Public')
})

it('sends the login token so the server can show what this member may see', async () => {
  mockAuth = { authToken: 'member-token' }
  render()
  expect(authHeaderOf(requests[0])).toBe('Bearer member-token')
  requests[0].resolve({ data: { title: 'Mine' } })
  await flush()
  expect(root.textContent).toBe('data:Mine')
})

it('falls back to the public view when the token is rejected', async () => {
  mockAuth = { authToken: 'expired-token' }
  render()
  requests[0].reject(httpError(401))
  await flush()
  expect(requests).toHaveLength(2)
  expect(authHeaderOf(requests[1])).toBeUndefined()
  requests[1].resolve({ data: { title: 'Public' } })
  await flush()
  expect(root.textContent).toBe('data:Public')
})

it('shows the error of a hidden activity without retrying', async () => {
  mockAuth = { authToken: 'member-token' }
  render()
  requests[0].reject(httpError(404))
  await flush()
  expect(requests).toHaveLength(1)
  expect(root.textContent).toBe('error:404')
})

it('keeps the answer of the latest request when an older one finishes last', async () => {
  render()
  mockAuth = { authToken: 'admin-token' }
  render()
  expect(requests.map(authHeaderOf)).toEqual([undefined, 'Bearer admin-token'])
  requests[1].resolve({ data: { title: 'Preview' } })
  await flush()
  requests[0].reject(httpError(404))
  await flush()
  expect(root.textContent).toBe('data:Preview')
})
