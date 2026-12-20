export interface MotionVector {
  x: number
  y: number
  z: number
}

export const IMPACT_MIN_SPEED_METERS_PER_SECOND = 4
export const IMPACT_MAX_GPS_ACCURACY_METERS = 50
export const IMPACT_MAX_GPS_FIX_AGE_MS = 5_000

export function isImpactGpsFixEligible(
  speedMetersPerSecond: number | null,
  accuracyMeters: number | null,
  fixAgeMilliseconds: number,
): boolean {
  return (
    speedMetersPerSecond !== null &&
    Number.isFinite(speedMetersPerSecond) &&
    speedMetersPerSecond >= IMPACT_MIN_SPEED_METERS_PER_SECOND &&
    accuracyMeters !== null &&
    Number.isFinite(accuracyMeters) &&
    accuracyMeters >= 0 &&
    accuracyMeters <= IMPACT_MAX_GPS_ACCURACY_METERS &&
    Number.isFinite(fixAgeMilliseconds) &&
    fixAgeMilliseconds >= 0 &&
    fixAgeMilliseconds <= IMPACT_MAX_GPS_FIX_AGE_MS
  )
}

export class RoadImpactDetector {
  private baseline: MotionVector | null = null
  private lastSampleAt: number | null = null
  private thresholdSamples = 0
  private lastThresholdSampleAt = 0
  private lastAlertAt = Number.NEGATIVE_INFINITY

  observe(sample: MotionVector, timestamp: number): boolean {
    if (
      ![sample.x, sample.y, sample.z, timestamp].every(Number.isFinite)
    ) {
      this.resetBaseline()
      return false
    }

    if (
      this.baseline === null ||
      (this.lastSampleAt !== null && timestamp - this.lastSampleAt > 1_000)
    ) {
      this.baseline = { ...sample }
      this.lastSampleAt = timestamp
      this.thresholdSamples = 0
      return false
    }

    const deltaX = sample.x - this.baseline.x
    const deltaY = sample.y - this.baseline.y
    const deltaZ = sample.z - this.baseline.z
    const impactMagnitude = Math.hypot(deltaX, deltaY, deltaZ)
    const baselineWeight = 0.08
    this.baseline.x += deltaX * baselineWeight
    this.baseline.y += deltaY * baselineWeight
    this.baseline.z += deltaZ * baselineWeight
    this.lastSampleAt = timestamp

    if (timestamp - this.lastThresholdSampleAt > 180) {
      this.thresholdSamples = 0
    }
    if (impactMagnitude >= 12.5) {
      this.thresholdSamples += 1
      this.lastThresholdSampleAt = timestamp
    }
    if (impactMagnitude >= 20) this.thresholdSamples = 2
    if (this.thresholdSamples < 2) return false

    this.thresholdSamples = 0
    if (timestamp - this.lastAlertAt < 12_000) return false
    this.lastAlertAt = timestamp
    return true
  }

  reset(): void {
    this.resetSignal()
    this.lastAlertAt = Number.NEGATIVE_INFINITY
  }

  resetSignal(): void {
    this.resetBaseline()
  }

  private resetBaseline(): void {
    this.baseline = null
    this.lastSampleAt = null
    this.thresholdSamples = 0
    this.lastThresholdSampleAt = 0
  }
}
