export function applyEdgeAssistFilter(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const luminance = new Uint8Array(width * height)
  const output = new Uint8ClampedArray(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = (y * width + x) * 4
      const value = Math.round(
        pixels[sourceIndex] * 0.299 +
          pixels[sourceIndex + 1] * 0.587 +
          pixels[sourceIndex + 2] * 0.114,
      )
      luminance[y * width + x] = value
      const base = Math.max(0, Math.min(255, (value - 70) * 0.82 + 70))
      output[sourceIndex] = base
      output[sourceIndex + 1] = base
      output[sourceIndex + 2] = base
      output[sourceIndex + 3] = 255
    }
  }

  for (let y = 1; y < height - 1; y += 1) {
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

      if (Math.sqrt(horizontal * horizontal + vertical * vertical) > 170) {
        const index = (y * width + x) * 4
        output[index] = 255
        output[index + 1] = 205
        output[index + 2] = 20
      }
    }
  }

  return output
}
