import type { Command, FoodId, GameState, Placement, StoryId } from '../core/types'
import type { StoryCursor } from '../core/memorySlots'
export type PresentationEvent = { id: number; kind: 'feed'; food: FoodId } | { id: number; kind: 'sleepPet'|'focusComplete'|'jobComplete'|'happyCelebrate'|'shyNuzzle' }
export type FollowPreset = 'closeup' | 'medium' | 'room'
export type FollowZoomDirection = 'in' | 'out'
export interface SceneView {
  game: GameState
  roomRevision: number
  build: boolean
  camera: 'wide' | 'close' | 'follow'
  story: { id: StoryId; source: 'room' | 'gallery'; freshCg: boolean; closing?: boolean; progress?: StoryCursor } | null
  selection: Placement | null
  bubble: { text: string; id: number } | null
  thinking: boolean
  presentationEvent: PresentationEvent | null
}
export interface ScenePort {
  read(): SceneView
  dispatch(command: Command): void
  select(item: Placement | null): void
  notify(text: string): void
  ready(): void
}

export interface RoomSceneHandle {
  dispose(): void
  captureThumbnail(): string | undefined
  enterRoom(): void
  setActive(active: boolean): void
  setFollowPreset?(preset: FollowPreset): void
  nudgeFollowZoom?(direction: FollowZoomDirection): void
  faceCharacterFront?(): void
}

export interface BuildAnchor { id: string; x: number; y: number }
let anchor: BuildAnchor | null = null
const anchorListeners = new Set<(value: BuildAnchor | null) => void>()

export function publishBuildAnchor(next: BuildAnchor | null): void {
  if (next?.id === anchor?.id && next?.x === anchor?.x && next?.y === anchor?.y) return
  anchor = next
  for (const listener of anchorListeners) listener(anchor)
}

export function followBuildAnchor(listener: (value: BuildAnchor | null) => void): () => void {
  anchorListeners.add(listener); listener(anchor)
  return () => { anchorListeners.delete(listener) }
}
