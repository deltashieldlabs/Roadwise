export interface CrosswalkPattern {
  top: number
  bottom: number
  left: number
  right: number
}

interface StripeBand {
  top: number
  bottom: number
  coverageTotal: number
  rows: number
  longestRun: number
}

export function findCrosswalkStripePattern(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): CrosswalkPattern | null {
  if (width < 16 || height < 16 || pixels.length < width * height * 4) return null

  const left = Math.floor(width * 0.1)
  const right = Math.ceil(width * 0.9)
  const top = Math.floor(height * 0.38)
  const bottom = Math.floor(height * 0.94)
  const roiWidth = right - left
  const luminance = new Uint8Array(roiWidth * (bottom - top))
  const histogram = new Uint32Array(256)
  let pixelCount = 0

  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const index = (y * width + x) * 4
      const value = Math.round(
        pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114,
      )
      luminance[pixelCount] = value
      histogram[value] += 1
      pixelCount += 1
    }
  }

  let totalLuminance = 0
  for (let value = 0; value < histogram.length; value += 1) {
    totalLuminance += value * histogram[value]
  }

  let backgroundWeight = 0
  let backgroundLuminance = 0
  let bestVariance = 0
  let threshold = 110
  for (let value = 0; value < histogram.length; value += 1) {
    backgroundWeight += histogram[value]
    if (backgroundWeight === 0) continue

    const foregroundWeight = pixelCount - backgroundWeight
    if (foregroundWeight === 0) break

    backgroundLuminance += value * histogram[value]
    const backgroundMean = backgroundLuminance / backgroundWeight
    const foregroundMean = (totalLuminance - backgroundLuminance) / foregroundWeight
    const variance =
      backgroundWeight * foregroundWeight * (backgroundMean - foregroundMean) ** 2

    if (variance > bestVariance) {
      bestVariance = variance
      threshold = value
    }
  }
  threshold = Math.max(100, Math.min(205, threshold))

  const rowCoverage: number[] = []
  const rowLongestRun: number[] = []
  for (let y = 0; y < bottom - top; y += 1) {
    let brightCount = 0
    let longestRun = 0
    let currentRun = 0
    for (let x = 0; x < roiWidth; x += 1) {
      if (luminance[y * roiWidth + x] >= threshold) {
        brightCount += 1
        currentRun += 1
        longestRun = Math.max(longestRun, currentRun)
      } else {
        currentRun = 0
      }
    }
    rowCoverage.push(brightCount / roiWidth)
    rowLongestRun.push(longestRun / roiWidth)
  }

  const bands: StripeBand[] = []
  let currentBand: StripeBand | null = null
  let lastBrightRow = -2
  for (let row = 0; row < rowCoverage.length; row += 1) {
    const coverage = rowCoverage[row]
    const longestRun = rowLongestRun[row]
    if (coverage < 0.24 || longestRun < 0.18) continue

    if (!currentBand || row - lastBrightRow > 2) {
      if (currentBand) bands.push(currentBand)
      currentBand = {
        top: row,
        bottom: row + 1,
        coverageTotal: coverage,
        rows: 1,
        longestRun,
      }
    } else {
      currentBand.bottom = row + 1
      currentBand.coverageTotal += coverage
      currentBand.rows += 1
      currentBand.longestRun = Math.max(currentBand.longestRun, longestRun)
    }
    lastBrightRow = row
  }
  if (currentBand) bands.push(currentBand)

  const usableBands = bands.filter(
    (band) =>
      band.coverageTotal / band.rows >= 0.27 &&
      band.longestRun >= 0.28 &&
      band.bottom - band.top <= height * 0.18,
  )
  if (usableBands.length < 3) return null

  const gaps: number[] = []
  for (let index = 1; index < usableBands.length; index += 1) {
    const gap = usableBands[index].top - usableBands[index - 1].bottom
    if (gap > 0) gaps.push(gap)
  }
  if (gaps.length < 2) return null

  const smallestGap = Math.min(...gaps)
  const largestGap = Math.max(...gaps)
  if (smallestGap === 0 || largestGap / smallestGap > 5) return null

  return {
    top: top + usableBands[0].top,
    bottom: top + usableBands[usableBands.length - 1].bottom,
    left,
    right,
  }
}
