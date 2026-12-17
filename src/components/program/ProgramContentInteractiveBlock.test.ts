import { getInteractiveContentUrl } from './ProgramContentInteractiveBlock'

const CONTENT_ID = '7f0c2a52-6d0e-4b8a-9d43-1f2e3a4b5c6d'

describe('getInteractiveContentUrl', () => {
  it('adds the unit ID to an https URL', () => {
    expect(getInteractiveContentUrl('https://go.example.com/lesson', CONTENT_ID)).toBe(
      `https://go.example.com/lesson?programContentId=${CONTENT_ID}`,
    )
  })

  it('keeps existing query parameters and replaces a stale unit ID', () => {
    expect(getInteractiveContentUrl(' https://go.example.com/?a=1&programContentId=old ', CONTENT_ID)).toBe(
      `https://go.example.com/?a=1&programContentId=${CONTENT_ID}`,
    )
  })

  it('refuses anything that is not https', () => {
    expect(getInteractiveContentUrl('http://go.example.com/', CONTENT_ID)).toBeNull()
    expect(getInteractiveContentUrl('javascript:alert(1)', CONTENT_ID)).toBeNull()
    expect(getInteractiveContentUrl('/relative/path', CONTENT_ID)).toBeNull()
  })

  it('returns null when no URL is set', () => {
    expect(getInteractiveContentUrl(undefined, CONTENT_ID)).toBeNull()
    expect(getInteractiveContentUrl('', CONTENT_ID)).toBeNull()
    expect(getInteractiveContentUrl(42, CONTENT_ID)).toBeNull()
  })
})
