import { storyCgs, storyIds } from '../core/bondSystem'
import type { BondingState, CgId, StoryId } from '../core/types'

export const GALLERY_KEY = 'deep-blue-cabin.gallery.v1'
export interface GlobalGalleryState {
  unlockedCgs: CgId[]
  seenStories: StoryId[]
  titleWallpaper: CgId | null
}
type Collection = Pick<BondingState, 'unlockedCgs' | 'seenStories'>
const cgIds = storyIds.map(id => storyCgs[id])

function union(sources: readonly Collection[]): Collection {
  const seenStories = storyIds.filter(id => sources.some(s => s.seenStories.includes(id)))
  const unlockedCgs = cgIds.filter(id => sources.some(s => s.unlockedCgs.includes(id)) || seenStories.some(story => storyCgs[story] === id))
  return { seenStories, unlockedCgs }
}

export class GalleryStorage {
  state: GlobalGalleryState = { unlockedCgs: [], seenStories: [], titleWallpaper: null }
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'>) {}

  sync(collections: Collection[] = [], wallpaper?: CgId | null): GlobalGalleryState {
    let raw: string | null = null
    let saved: Partial<GlobalGalleryState> | null = null
    try {
      raw = this.storage.getItem(GALLERY_KEY)
      saved = raw ? JSON.parse(raw) : null
    } catch { /* The four slots can also rebuild the collection. */ }
    const disk = { seenStories: Array.isArray(saved?.seenStories) ? saved.seenStories : [], unlockedCgs: Array.isArray(saved?.unlockedCgs) ? saved.unlockedCgs : [] }
    const combined = union([this.state, disk, ...collections])
    const selected = wallpaper === undefined ? (saved ? saved.titleWallpaper : this.state.titleWallpaper) : wallpaper
    const titleWallpaper = selected && combined.unlockedCgs.includes(selected) ? selected : null
    this.state = { ...combined, titleWallpaper }
    const serialized = JSON.stringify(this.state)
    if (raw !== serialized && (raw || combined.unlockedCgs.length || combined.seenStories.length)) {
      try { this.storage.setItem(GALLERY_KEY, serialized) } catch { /* Keep this session's collection if storage is full. */ }
    }
    return this.state
  }
}
