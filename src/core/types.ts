export type Mode = 'Roaming' | 'Sleeping' | 'Working' | 'Eating' | 'Petting' | 'Focusing'
export type Phase = 'day' | 'dusk' | 'night'
export type Atmosphere = 'auto' | Phase
export type WeatherKind = 'clear' | 'rain' | 'mist' | 'starfall'
export type RoomThemeId = 'classic' | 'starlight' | 'sakura_salt'
export type Speed = 0 | 1 | 3
export type Rotation = 0 | 1 | 2 | 3
export type Layer = 'floor' | 'wall' | 'surface'
export type Wall = 'left' | 'right'
export type FurnitureKind = 'whale_bed' | 'oak_desk' | 'cloud_chair' | 'oak_nightstand' | 'amber_lamp' | 'wardrobe' | 'computer' | 'whale_rug' | 'poster_ocean' | 'poster_whale' | 'tapestry' | 'shelf' | 'tea_table' | 'snack_tray' | 'plant' | 'whale_toy' | 'window'
export type FoodId = 'dried_fish' | 'whale_cake' | 'soda' | 'cocoa'
export type PortraitEmotion = 'normal' | 'happy' | 'laugh' | 'shy' | 'surprised' | 'sleepy'
export type PortraitMode = 'mesh' | 'layered'
export type AccessoryId = 'star_hairclip' | 'pearl_pin' | 'round_glasses' | 'whale_headphones' | 'cozy_scarf'
export type AccessorySlot = 'hairpin' | 'eyewear' | 'headwear' | 'neckwear'
export type JobId = 'aquarium_proofread' | 'jellyfish_radio' | 'seabed_illust' | 'tide_patisserie'
export type StoryId = 'ch01_morning' | 'ch02_desk_cocoa' | 'ch03_payday_parfait' | 'ch04_rainy_quilt' | 'ch05_starlight_promise'
export type CgId = 'cg_01_morning_sunlight' | 'cg_02_desk_cocoa' | 'cg_03_payday_parfait' | 'cg_04_rainy_quilt' | 'cg_05_starlight_promise'
export interface ActiveJob { id: JobId; remaining: number; total: number; theatrical?: boolean; greatSuccess?: boolean }
export interface BondingState {
  xp: number; jobsCompleted: number; jobEarnings: number; activeJob: ActiveJob | null
  seenStories: StoryId[]; unlockedCgs: CgId[]
}
export interface Cell { x: number; z: number }
export interface Slot { id: string; x: number; y: number; z: number; accepts: FurnitureKind[] }
export interface FurnitureDef {
  kind: FurnitureKind; name: string; layer: Layer; size: [number, number]; comfort: number; price: number
  walkable?: boolean; locked?: boolean; slots?: Slot[]
}
export interface FoodDef { id: FoodId; name: string; price: number; hunger: number; mood: number }
// Floor uses the minimum occupied grid cell. Wall x is the along-wall cell and z is the height cell.
// Rotation is a positive Three.js Y-axis quarter turn. Slot coordinates are local meters.
export interface Placement extends Cell { id: string; kind: FurnitureKind; rot: Rotation; wall?: Wall; parentId?: string; slot?: string }
export interface Stats { energy: number; hunger: number; social: number; mood: number }
export interface Preferences {
  atmosphere: Atmosphere; speed: Speed; sound: boolean; plumbob: boolean; autoTalk: boolean; lamp: 'auto' | 'on' | 'off'
  portraitMode?: PortraitMode; weather?: WeatherKind; roomTheme?: RoomThemeId
}
export interface Character {
  mode: Mode; pos: Cell; path: Cell[]; facing: number; targetId?: string
  intent?: 'sleep' | 'work' | 'focus'; actionLeft: number; roamIn: number
}
export interface DiaryEntry {
  id: string
  day: number
  time: string
  text: string
  emotion?: PortraitEmotion
  source: 'chat' | 'event' | 'manual'
}
export interface CabinDiary {
  playerName?: string
  facts: string[]
  entries: DiaryEntry[]
}
export interface GameState {
  version: 1; minutes: number; coins: number; stats: Stats; room: Placement[]
  foods: Record<FoodId, number>; inventory: Partial<Record<FurnitureKind, number>>
  character: Character; prefs: Preferences; focus: { endsAt: number; minutes: number } | null
  bonding: BondingState
  diary?: CabinDiary
  wardrobe?: { owned: AccessoryId[]; equipped: AccessoryId[] }
  recent: string[]; lastNight?: number; coinProgress?: number
}
export type Command =
  | { type: 'interact'; id: string }
  | { type: 'pet' | 'roam' | 'cancelFocus' }
  | { type: 'feed' | 'buyFood'; id: FoodId }
  | { type: 'buyFurniture'; kind: FurnitureKind }
  | { type: 'buyAccessory'; id: AccessoryId }
  | { type: 'toggleAccessory'; id: AccessoryId }
  | { type: 'place'; item: Placement }
  | { type: 'store'; id: string }
  | { type: 'focus'; minutes: 15 | 25 | 45 }
  | { type: 'prefs'; patch: Partial<Preferences> }
  | { type: 'chat'; moodDelta: number; earnBond?: boolean }
  | { type: 'updateDiary'; playerName?: string; addFact?: string; removeFact?: string; addEntry?: string; removeEntryId?: string }
  | { type: 'startJob'; id: JobId; theatrical?: boolean; greatSuccess?: boolean }
  | { type: 'completeJob'; boostGreatSuccess?: boolean }
  | { type: 'sleepUntilMorning' }
  | { type: 'cancelJob' }
  | { type: 'finishStory'; id: StoryId; branch?: 0 | 1 }
  | { type: 'unlockStoryCg'; id: StoryId }
export interface Outcome { state: GameState; ok: boolean; message?: string; focusReward?: boolean; jobReward?: JobId }
export interface Validation { ok: boolean; reason?: string }
