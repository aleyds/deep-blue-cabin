import { describe, expect, it, vi } from 'vitest'
import { version } from '../package.json'
import {
  APP_VERSION,
  RELEASE_NOTES,
  SEEN_VERSION_KEY,
  hasUnreadReleaseNotes,
  markVersionSeen,
  readSeenVersion,
  shouldAutoOpenReleaseNotes,
} from '../src/data/changelog'

describe('release notes', () => {
  it('uses the package version for the current release', () => {
    expect(APP_VERSION).toBe(version)
    expect(RELEASE_NOTES[0].version).toBe(APP_VERSION)
  })

  it('has a title, greeting and valid highlights for every release', () => {
    for (const note of RELEASE_NOTES) {
      expect(note.badge.trim()).not.toBe('')
      expect(note.headline.trim()).not.toBe('')
      expect(note.greeting.trim()).not.toBe('')
      expect(note.highlights.length).toBeGreaterThan(0)
      for (const highlight of note.highlights) {
        expect(['new', 'improve', 'fix']).toContain(highlight.tag)
        expect(highlight.title.trim()).not.toBe('')
        expect(highlight.detail.trim()).not.toBe('')
      }
    }
  })

  it.each([
    [null, true],
    ['0.3.7', true],
    [APP_VERSION, false],
  ])('uses seen version %s to determine desktop auto-open and unread state', (seenVersion, unread) => {
    expect(hasUnreadReleaseNotes(seenVersion)).toBe(unread)
    expect(shouldAutoOpenReleaseNotes({ isDesktop: true, seenVersion })).toBe(unread)
  })

  it.each([null, '0.3.7', APP_VERSION])('keeps web startup clear with seen version %s', seenVersion => {
    expect(shouldAutoOpenReleaseNotes({ isDesktop: false, seenVersion })).toBe(false)
  })

  it('respects an explicit current version', () => {
    const input = { isDesktop: true, seenVersion: '0.3.7', currentVersion: '0.3.7' }
    expect(hasUnreadReleaseNotes(input.seenVersion, input.currentVersion)).toBe(false)
    expect(shouldAutoOpenReleaseNotes(input)).toBe(false)
  })

  it('reads and writes only the standalone seen version key', () => {
    const entries = new Map<string, string>()
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value) },
    }

    expect(SEEN_VERSION_KEY).toBe('deep-blue-cabin.seen-version')
    expect(readSeenVersion(storage)).toBeNull()
    markVersionSeen(undefined, storage)
    expect([...entries]).toEqual([[SEEN_VERSION_KEY, APP_VERSION]])
    expect(readSeenVersion(storage)).toBe(APP_VERSION)
    markVersionSeen('0.3.7', storage)
    expect(readSeenVersion(storage)).toBe('0.3.7')
  })

  it('lets the UI continue when storage is unavailable', () => {
    const denied = vi.fn(() => { throw new Error('Storage unavailable') })
    expect(readSeenVersion({ getItem: denied })).toBeNull()
    expect(() => markVersionSeen(APP_VERSION, { setItem: denied })).not.toThrow()
  })
})
