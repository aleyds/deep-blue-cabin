export interface Vec3 { x: number; y: number; z: number }

export const FOLLOW_DISTANCE = { min: .72, closeup: .96, medium: 1.75, room: 3.15, max: 4.2 } as const

const SIDE_MARGIN = .26
const OPEN_EDGE = 6.8
const FLOOR_MARGIN = .28
const CEILING = 3.6
const DEG = Math.PI / 180

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function clampFollowDistance(distance: number): number {
  return clamp(distance, FOLLOW_DISTANCE.min, FOLLOW_DISTANCE.max)
}

function rayLimit(start: number, end: number, min: number, max: number): number {
  if (end < min && start > min) return (min - start) / (end - start)
  if (end > max && start < max) return (max - start) / (end - start)
  return 1
}

export function clampFollowCameraPosition(pos: Vec3, target: Vec3): Vec3 {
  const fraction = Math.min(
    rayLimit(target.x, pos.x, SIDE_MARGIN, OPEN_EDGE),
    rayLimit(target.y, pos.y, FLOOR_MARGIN, CEILING),
    rayLimit(target.z, pos.z, SIDE_MARGIN, OPEN_EDGE),
  )
  // The actor's outermost tiles extend slightly beyond the camera's safety margin.
  return {
    x: clamp(target.x + (pos.x - target.x) * fraction, SIDE_MARGIN, OPEN_EDGE),
    y: clamp(target.y + (pos.y - target.y) * fraction, FLOOR_MARGIN, CEILING),
    z: clamp(target.z + (pos.z - target.z) * fraction, SIDE_MARGIN, OPEN_EDGE),
  }
}

export function computeFollowEntryPosition(target: Vec3, facing: number, distance: number = FOLLOW_DISTANCE.medium): Vec3 {
  const radius = clampFollowDistance(distance)
  const rise = clamp(.26, radius * Math.sin(10 * DEG), radius * Math.sin(16 * DEG))
  const horizontal = Math.sqrt(radius ** 2 - rise ** 2)
  // The actor faces local +Z, with positive yaw toward +X.
  const azimuth = facing + 35 * DEG
  return clampFollowCameraPosition({
    x: target.x + Math.sin(azimuth) * horizontal,
    y: target.y + rise,
    z: target.z + Math.cos(azimuth) * horizontal,
  }, target)
}
