import * as ort from 'onnxruntime-web/wasm'
import wasmModuleUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import wasmBinaryUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { decodeRoadSignOutputs, decodeYoloV8Output, DetectionPersistence } from './model-postprocess'
import type { ImageTransform, ModelBox } from './model-postprocess'

type ModelName = 'potholes' | 'road-signs'

type WorkerRequest =
  | { type: 'initialize'; modelUrls: Record<ModelName, string> }
  | { type: 'infer'; model: ModelName; pixels: ArrayBuffer; width: number; height: number }

type WorkerResponse =
  | { type: 'status'; message: string }
  | { type: 'model-error'; model: ModelName; message: string }
  | { type: 'ready'; availableModels: ModelName[] }
  | {
      type: 'detections'
      model: ModelName
      detections: ModelBox[]
      confirmedClassIds: number[]
      inferenceMilliseconds: number
    }

const workerScope = self as typeof self & {
  postMessage(message: WorkerResponse): void
}
const classNames: Record<ModelName, string[]> = {
  potholes: ['Pothole', 'Road crack', 'Manhole'],
  'road-signs': ['Guide sign', 'Warning sign', 'Regulatory sign', 'Indication sign', 'Supplementary sign'],
}
const modelFiles: Record<ModelName, string> = {
  potholes: 'potholes.onnx',
  'road-signs': 'road-signs.onnx',
}
const persistence: Record<ModelName, DetectionPersistence> = {
  potholes: new DetectionPersistence(),
  'road-signs': new DetectionPersistence(),
}
const sessions: Partial<Record<ModelName, ort.InferenceSession>> = {}

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { mjs: wasmModuleUrl, wasm: wasmBinaryUrl }

function post(message: WorkerResponse): void {
  workerScope.postMessage(message)
}

function getTrustedModelUrl(model: ModelName, value: string): string {
  let url: URL
  try {
    url = new URL(value, workerScope.location.href)
  } catch {
    throw new Error('Model URL is invalid.')
  }

  const expectedPath = `/models/${modelFiles[model]}`
  if (
    url.origin !== workerScope.location.origin ||
    !url.pathname.endsWith(expectedPath) ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      `Rejected ${model} model URL. Only the same-origin ${expectedPath} ONNX file is supported; checkpoint files such as .pt are not supported.`,
    )
  }

  return url.href
}

function createLetterboxedInput(
  pixels: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  inputWidth: number,
  inputHeight: number,
  center: boolean,
  normalize: boolean,
): { tensor: ort.Tensor; transform: ImageTransform } {
  const sourceCanvas = new OffscreenCanvas(sourceWidth, sourceHeight)
  const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true })
  if (!sourceContext) throw new Error('Could not create an image-processing canvas.')
  sourceContext.putImageData(new ImageData(new Uint8ClampedArray(pixels), sourceWidth, sourceHeight), 0, 0)

  const ratio = Math.min(inputWidth / sourceWidth, inputHeight / sourceHeight)
  const resizedWidth = Math.max(1, Math.round(sourceWidth * ratio))
  const resizedHeight = Math.max(1, Math.round(sourceHeight * ratio))
  const padX = center ? Math.floor((inputWidth - resizedWidth) / 2) : 0
  const padY = center ? Math.floor((inputHeight - resizedHeight) / 2) : 0
  const inputCanvas = new OffscreenCanvas(inputWidth, inputHeight)
  const inputContext = inputCanvas.getContext('2d', { willReadFrequently: true })
  if (!inputContext) throw new Error('Could not create the model input canvas.')
  inputContext.fillStyle = 'rgb(114, 114, 114)'
  inputContext.fillRect(0, 0, inputWidth, inputHeight)
  inputContext.imageSmoothingEnabled = true
  inputContext.imageSmoothingQuality = 'high'
  inputContext.drawImage(sourceCanvas, 0, 0, sourceWidth, sourceHeight, padX, padY, resizedWidth, resizedHeight)

  const inputPixels = inputContext.getImageData(0, 0, inputWidth, inputHeight).data
  const planeSize = inputWidth * inputHeight
  const tensorData = new Float32Array(planeSize * 3)
  const divisor = normalize ? 255 : 1
  for (let pixel = 0; pixel < planeSize; pixel += 1) {
    const sourceIndex = pixel * 4
    tensorData[pixel] = inputPixels[sourceIndex] / divisor
    tensorData[planeSize + pixel] = inputPixels[sourceIndex + 1] / divisor
    tensorData[planeSize * 2 + pixel] = inputPixels[sourceIndex + 2] / divisor
  }

  return {
    tensor: new ort.Tensor('float32', tensorData, [1, 3, inputHeight, inputWidth]),
    transform: { sourceWidth, sourceHeight, scale: ratio, padX, padY },
  }
}

async function loadModels(modelUrls: Record<ModelName, string>): Promise<ModelName[]> {
  const available: ModelName[] = []
  for (const model of ['potholes', 'road-signs'] as const) {
    post({ type: 'status', message: `Loading ${model === 'potholes' ? 'pothole' : 'road-sign'} model…` })
    try {
      const modelUrl = getTrustedModelUrl(model, modelUrls[model])
      sessions[model] = await ort.InferenceSession.create(modelUrl, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
      available.push(model)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The model could not be loaded.'
      post({ type: 'model-error', model, message })
    }
  }
  post({ type: 'ready', availableModels: available })
  return available
}

async function inferPotholes(
  session: ort.InferenceSession,
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<ModelBox[]> {
  const prepared = createLetterboxedInput(pixels, width, height, 640, 640, true, true)
  const input = session.inputNames[0]
  const outputName = session.outputNames[0]
  if (!input || !outputName) throw new Error('Pothole model inputs or outputs are missing.')
  const outputs = await session.run({ [input]: prepared.tensor })
  const output = outputs[outputName]
  if (!output || !(output.data instanceof Float32Array)) {
    throw new Error('Pothole model returned an unsupported output tensor.')
  }
  return decodeYoloV8Output(
    output.data,
    output.dims,
    classNames.potholes,
    prepared.transform,
    0.6,
    0.45,
    0.35,
  )
}

async function inferRoadSigns(
  session: ort.InferenceSession,
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<ModelBox[]> {
  const prepared = createLetterboxedInput(pixels, width, height, 1280, 736, false, false)
  const input = session.inputNames[0]
  const boxName = session.outputNames.find((name) => name.toLowerCase().includes('box'))
  const scoreName = session.outputNames.find((name) => name.toLowerCase().includes('score'))
  if (!input || !boxName || !scoreName) {
    throw new Error('Road-sign model inputs or outputs do not match its published contract.')
  }
  const outputs = await session.run({ [input]: prepared.tensor })
  const boxOutput = outputs[boxName]
  const scoreOutput = outputs[scoreName]
  if (
    !boxOutput ||
    !scoreOutput ||
    !(boxOutput.data instanceof Float32Array) ||
    !(scoreOutput.data instanceof Float32Array)
  ) {
    throw new Error('Road-sign model returned unsupported output tensors.')
  }
  return decodeRoadSignOutputs(
    boxOutput.data,
    boxOutput.dims,
    scoreOutput.data,
    scoreOutput.dims,
    prepared.transform,
    0.55,
    0.65,
  )
}

async function handleRequest(request: WorkerRequest): Promise<void> {
  if (request.type === 'initialize') {
    const available = await loadModels(request.modelUrls)
    if (available.length === 0) {
      post({ type: 'status', message: 'No detection models could be loaded.' })
    }
    return
  }

  const session = sessions[request.model]
  if (!session) return

  const startedAt = performance.now()
  const pixels = new Uint8ClampedArray(request.pixels)
  const detections =
    request.model === 'potholes'
      ? await inferPotholes(session, pixels, request.width, request.height)
      : await inferRoadSigns(session, pixels, request.width, request.height)
  const confirmed = persistence[request.model].confirm(detections)
  post({
    type: 'detections',
    model: request.model,
    detections,
    confirmedClassIds: [...new Set(confirmed.map((detection) => detection.classId))],
    inferenceMilliseconds: performance.now() - startedAt,
  })
}

workerScope.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  void handleRequest(event.data).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unexpected model inference error.'
    post({ type: 'status', message: `Detection frame skipped: ${message}` })
  })
})
