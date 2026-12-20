export function applyEdgeAssistFilter(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const luminance = new Uint8Array(width * height)
  const edgeStrength = new Uint8Array(width * height)
  const output = new Uint8ClampedArray(width * height * 4)
  const roadRegionTop = Math.floor(height * 0.32)
  const edgeThreshold = 145

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = (y * width + x) * 4
      const value = Math.round(
        pixels[sourceIndex] * 0.299 +
          pixels[sourceIndex + 1] * 0.587 +
          pixels[sourceIndex + 2] * 0.114,
      )
      luminance[y * width + x] = value
      output[sourceIndex] = pixels[sourceIndex]
      output[sourceIndex + 1] = pixels[sourceIndex + 1]
      output[sourceIndex + 2] = pixels[sourceIndex + 2]
      output[sourceIndex + 3] = 255
    }
  }

  for (let y = Math.max(1, roadRegionTop); y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const topLeft = luminance[(y - 1) * width + x - 1]
      const top = luminance[(y - 1) * width + x]
      const topRight = luminance[(y - 1) * width + x + 1]
      const left = luminance[y * width + x - 1]
      const right = luminance[y * width + x + 1]
      const bottomLeft = luminance[(y + 1) * width + x - 1]
      const bottom = luminance[(y + 1) * width + x]
      const bottomRight = luminance[(y + 1) * width + x + 1]
      const horizontal = -topLeft + topRight - 2 * left + 2 * right - bottomLeft + bottomRight
      const vertical = -topLeft - 2 * top - topRight + bottomLeft + 2 * bottom + bottomRight

      const magnitude = Math.sqrt(horizontal * horizontal + vertical * vertical)
      if (magnitude > edgeThreshold) {
        edgeStrength[y * width + x] = Math.min(255, 110 + Math.round((magnitude - edgeThreshold) * 0.35))
      }
    }
  }

  for (let y = Math.max(1, roadRegionTop); y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      let strength = 0
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          strength = Math.max(strength, edgeStrength[(y + offsetY) * width + x + offsetX])
        }
      }
      if (strength === 0) continue

      const index = (y * width + x) * 4
      const blend = 0.78 + (strength / 255) * 0.18
      output[index] = output[index] * (1 - blend) + 255 * blend
      output[index + 1] = output[index + 1] * (1 - blend) + 225 * blend
      output[index + 2] = output[index + 2] * (1 - blend)
    }
  }

  return output
}
