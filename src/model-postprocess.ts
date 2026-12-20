export interface ModelBox {
  classId: number
  label: string
  score: number
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface ImageTransform {
  sourceWidth: number
  sourceHeight: number
  scale: number
  padX: number
  padY: number
}

interface Candidate extends ModelBox {}

const maximumNmsCandidates = 400

function intersectionOverUnion(left: ModelBox, right: ModelBox): number {
  const width = Math.max(0, Math.min(left.x2, right.x2) - Math.max(left.x1, right.x1))
  const height = Math.max(0, Math.min(left.y2, right.y2) - Math.max(left.y1, right.y1))
  const intersection = width * height
  const leftArea = Math.max(0, left.x2 - left.x1) * Math.max(0, left.y2 - left.y1)
  const rightArea = Math.max(0, right.x2 - right.x1) * Math.max(0, right.y2 - right.y1)
  const union = leftArea + rightArea - intersection
  return union > 0 ? intersection / union : 0
}

function suppressOverlaps(candidates: Candidate[], threshold: number, limit = 30): ModelBox[] {
  const kept: ModelBox[] = []
  const classes = new Set(candidates.map((candidate) => candidate.classId))

  for (const classId of classes) {
    const ordered = candidates
      .filter((candidate) => candidate.classId === classId)
      .sort((left, right) => right.score - left.score)

    while (ordered.length > 0 && kept.length < limit) {
      const selected = ordered.shift()
      if (!selected) break
      kept.push(selected)

      for (let index = ordered.length - 1; index >= 0; index -= 1) {
        if (intersectionOverUnion(selected, ordered[index]) > threshold) {
          ordered.splice(index, 1)
        }
      }
    }
  }

  return kept.sort((left, right) => right.score - left.score).slice(0, limit)
}

function mapBoxToSource(
  box: Pick<ModelBox, 'x1' | 'y1' | 'x2' | 'y2'>,
  transform: ImageTransform,
): Pick<ModelBox, 'x1' | 'y1' | 'x2' | 'y2'> {
  const { sourceWidth, sourceHeight, scale, padX, padY } = transform
  return {
    x1: Math.max(0, Math.min(sourceWidth, (box.x1 - padX) / scale)),
    y1: Math.max(0, Math.min(sourceHeight, (box.y1 - padY) / scale)),
    x2: Math.max(0, Math.min(sourceWidth, (box.x2 - padX) / scale)),
    y2: Math.max(0, Math.min(sourceHeight, (box.y2 - padY) / scale)),
  }
}

export function decodeYoloV8Output(
  output: Float32Array,
  dimensions: readonly number[],
  classNames: readonly string[],
  transform: ImageTransform,
  confidenceThreshold: number,
  nmsThreshold: number,
  minimumCenterYFraction = 0,
): ModelBox[] {
  const featureCount = 4 + classNames.length
  if (dimensions.length !== 3 || dimensions[0] !== 1) {
    throw new Error(`Unsupported YOLO output dimensions: ${dimensions.join('x')}`)
  }

  const channelMajor = dimensions[1] === featureCount
  const rowMajor = dimensions[2] === featureCount
  if (channelMajor === rowMajor) {
    throw new Error(`YOLO output does not match ${classNames.length} configured classes.`)
  }

  const candidateCount = channelMajor ? dimensions[2] : dimensions[1]
  if (output.length < candidateCount * featureCount) {
    throw new Error('YOLO output tensor is shorter than its declared dimensions.')
  }
  const valueAt = (feature: number, candidate: number): number =>
    channelMajor
      ? output[feature * candidateCount + candidate]
      : output[candidate * featureCount + feature]

  const candidates: Candidate[] = []
  for (let index = 0; index < candidateCount; index += 1) {
    let classId = -1
    let score = confidenceThreshold
    for (let candidateClass = 0; candidateClass < classNames.length; candidateClass += 1) {
      const classScore = valueAt(candidateClass + 4, index)
      if (classScore > score) {
        classId = candidateClass
        score = classScore
      }
    }
    if (classId < 0 || !Number.isFinite(score)) continue

    const centerX = valueAt(0, index)
    const centerY = valueAt(1, index)
    const width = valueAt(2, index)
    const height = valueAt(3, index)
    if (![centerX, centerY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      continue
    }

    const sourceBox = mapBoxToSource(
      {
        x1: centerX - width / 2,
        y1: centerY - height / 2,
        x2: centerX + width / 2,
        y2: centerY + height / 2,
      },
      transform,
    )
    if (
      sourceBox.x2 <= sourceBox.x1 ||
      sourceBox.y2 <= sourceBox.y1 ||
      (sourceBox.y1 + sourceBox.y2) / 2 < transform.sourceHeight * minimumCenterYFraction
    ) {
      continue
    }

    candidates.push({
      classId,
      label: classNames[classId],
      score,
      ...sourceBox,
    })
  }

  return suppressOverlaps(
    candidates.sort((left, right) => right.score - left.score).slice(0, maximumNmsCandidates),
    nmsThreshold,
  )
}

export function decodeRoadSignOutputs(
  boxes: Float32Array,
  boxDimensions: readonly number[],
  scores: Float32Array,
  scoreDimensions: readonly number[],
  transform: ImageTransform,
  confidenceThreshold = 0.55,
  nmsThreshold = 0.65,
): ModelBox[] {
  const classNames = ['guide', 'warning', 'regulatory', 'indication', 'supplementary']
  const classCount = classNames.length + 1
  const candidateCount = boxDimensions[0]
  if (
    boxDimensions.length !== 2 ||
    boxDimensions[1] !== 4 ||
    scoreDimensions.length !== 2 ||
    scoreDimensions[0] !== candidateCount ||
    scoreDimensions[1] !== classCount ||
    boxes.length < candidateCount * 4 ||
    scores.length < candidateCount * classCount
  ) {
    throw new Error('Road-sign model outputs do not match the published model contract.')
  }

  const candidates: Candidate[] = []
  for (let index = 0; index < candidateCount; index += 1) {
    const modelX1 = boxes[index * 4]
    if (modelX1 < 0) continue
    const modelY1 = boxes[index * 4 + 1]
    const modelX2 = boxes[index * 4 + 2]
    const modelY2 = boxes[index * 4 + 3]
    if (![modelX1, modelY1, modelX2, modelY2].every(Number.isFinite)) continue

    let classId = 0
    let score = scores[index * classCount]
    for (let candidateClass = 1; candidateClass < classCount; candidateClass += 1) {
      const candidateScore = scores[index * classCount + candidateClass]
      if (candidateScore > score) {
        classId = candidateClass
        score = candidateScore
      }
    }
    if (classId === classNames.length || score < confidenceThreshold || !Number.isFinite(score)) {
      continue
    }

    const sourceBox = mapBoxToSource(
      { x1: modelX1, y1: modelY1, x2: modelX2, y2: modelY2 },
      transform,
    )
    if (sourceBox.x2 <= sourceBox.x1 || sourceBox.y2 <= sourceBox.y1) continue

    candidates.push({
      classId,
      label: classNames[classId],
      score,
      ...sourceBox,
    })
  }

  return suppressOverlaps(candidates, nmsThreshold)
}

export class DetectionPersistence {
  private readonly consecutiveByClass = new Map<number, number>()

  confirm(detections: readonly ModelBox[]): ModelBox[] {
    const presentClasses = new Set(detections.map((detection) => detection.classId))
    for (const classId of this.consecutiveByClass.keys()) {
      if (!presentClasses.has(classId)) this.consecutiveByClass.delete(classId)
    }

    for (const classId of presentClasses) {
      this.consecutiveByClass.set(classId, (this.consecutiveByClass.get(classId) ?? 0) + 1)
    }

    return detections.filter((detection) => (this.consecutiveByClass.get(detection.classId) ?? 0) >= 2)
  }

  reset(): void {
    this.consecutiveByClass.clear()
  }
}
