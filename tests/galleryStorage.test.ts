import { describe, expect, it } from 'vitest'
import { GALLERY_KEY, GalleryStorage } from '../src/bridge/galleryStorage'
import { storyCgs } from '../src/core/bondSystem'

describe('global gallery', () => {
  it('unions imported slot progress, preserves the chosen wallpaper, and survives slot deletion', () => {
    const items = new Map<string,string>()
    const storage = {getItem:(key:string) => items.get(key) ?? null, setItem:(key:string,value:string) => { items.set(key,value) }}
    const first = new GalleryStorage(storage), other = new GalleryStorage(storage)
    const morning = storyCgs.ch01_morning, rain = storyCgs.ch04_rainy_quilt
    first.sync([{unlockedCgs:[morning],seenStories:[]}], morning)
    other.sync([{unlockedCgs:[],seenStories:['ch04_rainy_quilt']}])
    expect(first.sync([])).toEqual({unlockedCgs:[morning,rain], seenStories:['ch04_rainy_quilt'],titleWallpaper:morning})
    expect(first.sync([], rain).titleWallpaper).toBe(rain)
    expect(other.sync().titleWallpaper).toBe(rain)
    expect(first.sync([], null).titleWallpaper).toBeNull()
    items.set(GALLERY_KEY, '{invalid')
    expect(first.sync().unlockedCgs).toEqual([morning,rain])
  })
})
