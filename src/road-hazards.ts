export type RoadHazardKind = 'speed-bump'

export interface RoadHazard {
  id: string
  kind: RoadHazardKind
  label: string
  latitude: number
  longitude: number
}

export interface RoadPosition {
  latitude: number
  longitude: number
  speedMetersPerSecond: number | null
  headingDegrees: number | null
}

const supportedTrafficCalming = new Set(['bump', 'hump', 'table', 'rumble_strip'])
const earthRadiusMeters = 6_371_000

export function haversineDistanceMeters(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180
  const deltaLatitude = toRadians(latitudeB - latitudeA)
  const deltaLongitude = toRadians(longitudeB - longitudeA)
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(deltaLongitude / 2) ** 2
  return 2 * earthRadiusMeters * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function initialBearingDegrees(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180
  const toDegrees = (radians: number): number => (radians * 180) / Math.PI
  const phiA = toRadians(latitudeA)
  const phiB = toRadians(latitudeB)
  const deltaLambda = toRadians(longitudeB - longitudeA)
  const y = Math.sin(deltaLambda) * Math.cos(phiB)
  const x = Math.cos(phiA) * Math.sin(phiB) - Math.sin(phiA) * Math.cos(phiB) * Math.cos(deltaLambda)
  return (toDegrees(Math.atan2(y, x)) + 360) % 360
}

export function angularDifferenceDegrees(left: number, right: number): number {
  return Math.abs(((left - right + 540) % 360) - 180)
}

export function parseOverpassHazards(payload: unknown): RoadHazard[] {
  if (!payload || typeof payload !== 'object' || !('elements' in payload)) {
    throw new Error('Overpass returned an invalid response.')
  }

  const elements = (payload as { elements?: unknown }).elements
  if (!Array.isArray(elements)) throw new Error('Overpass response is missing its elements list.')

  const hazards: RoadHazard[] = []
  for (const element of elements) {
    if (!element || typeof element !== 'object') continue
    const item = element as {
      id?: unknown
      type?: unknown
      lat?: unknown
      lon?: unknown
      center?: { lat?: unknown; lon?: unknown }
      tags?: Record<string, unknown>
    }
    const trafficCalming = item.tags?.traffic_calming
    if (typeof trafficCalming !== 'string' || !supportedTrafficCalming.has(trafficCalming)) continue

    const latitude = typeof item.lat === 'number' ? item.lat : item.center?.lat
    const longitude = typeof item.lon === 'number' ? item.lon : item.center?.lon
    if (
      typeof item.id !== 'number' ||
      typeof item.type !== 'string' ||
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      continue
    }

    hazards.push({
      id: `${item.type}/${item.id}`,
      kind: 'speed-bump',
      label: trafficCalming === 'table' ? 'Raised table' : 'Speed bump',
      latitude,
      longitude,
    })
  }

  return hazards
}

export function findApproachingHazards(
  position: RoadPosition,
  hazards: readonly RoadHazard[],
  minimumDistance = 20,
  maximumDistance = 100,
  maximumHeadingDifference = 45,
): Array<{ hazard: RoadHazard; distanceMeters: number }> {
  const filterByHeading =
    position.speedMetersPerSecond !== null &&
    position.speedMetersPerSecond > 2 &&
    position.headingDegrees !== null &&
    Number.isFinite(position.headingDegrees)

  return hazards
    .map((hazard) => ({
      hazard,
      distanceMeters: haversineDistanceMeters(
        position.latitude,
        position.longitude,
        hazard.latitude,
        hazard.longitude,
      ),
    }))
    .filter(({ hazard, distanceMeters }) => {
      if (distanceMeters < minimumDistance || distanceMeters > maximumDistance) return false
      if (!filterByHeading) return true
      const bearing = initialBearingDegrees(
        position.latitude,
        position.longitude,
        hazard.latitude,
        hazard.longitude,
      )
      return angularDifferenceDegrees(position.headingDegrees!, bearing) <= maximumHeadingDifference
    })
    .sort((left, right) => left.distanceMeters - right.distanceMeters)
}

export function createOverpassQuery(latitude: number, longitude: number, radiusMeters = 1500): string {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    !Number.isFinite(radiusMeters) ||
    radiusMeters <= 0
  ) {
    throw new Error('A valid location and radius are required to query nearby hazards.')
  }

  const calmingTags = 'bump|hump|table|rumble_strip'
  return `[out:json][timeout:15];(node["traffic_calming"~"^(${calmingTags})$"](around:${radiusMeters},${latitude},${longitude});way["traffic_calming"~"^(${calmingTags})$"](around:${radiusMeters},${latitude},${longitude}););out center;`
}

export async function fetchNearbyRoadHazards(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<RoadHazard[]> {
  const query = createOverpassQuery(latitude, longitude)
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 20_000)
  const abortFromCaller = (): void => controller.abort()
  signal?.addEventListener('abort', abortFromCaller, { once: true })

  try {
    const response = await fetch(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      },
    )
    if (!response.ok) {
      throw new Error(`Overpass request failed with HTTP ${response.status}.`)
    }
    return parseOverpassHazards(await response.json())
  } finally {
    window.clearTimeout(timeoutId)
    signal?.removeEventListener('abort', abortFromCaller)
  }
}
