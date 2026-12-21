import './style.css'
import { applyEdgeAssistFilter } from './edge-filter'
import {
  IMPACT_MAX_GPS_ACCURACY_METERS,
  IMPACT_MAX_GPS_FIX_AGE_MS,
  IMPACT_MIN_SPEED_METERS_PER_SECOND,
  isImpactGpsFixEligible,
  RoadImpactDetector,
  type MotionVector,
} from './impact-detector'
import {
  fetchNearbyRoadHazards,
  findApproachingHazards,
  haversineDistanceMeters,
  type RoadHazard,
  type RoadPosition,
} from './road-hazards'
import type { ModelBox } from './model-postprocess'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('App root element was not found.')
}

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="#" aria-label="Roadwise home">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none">
            <path d="M12 4h8l8 24h-7l-1.6-5h-6.8L11 28H4l8-24Z" fill="currentColor"/>
            <path d="m16 9-1.5 5h3L16 9Zm0 9-1.2 3h2.4L16 18Z" fill="#101611"/>
          </svg>
        </span>
        <span class="brand-name">roadwise<span>.</span></span>
      </a>
      <div class="topbar-note"><span class="status-dot"></span> PHONE-ONLY DRIVER ASSIST</div>
    </header>

    <main>
      <section class="intro">
        <div>
          <p class="eyebrow">YOUR DRIVE, WITH MORE AWARENESS</p>
          <h1>A clearer view<br />of the road ahead.</h1>
          <p class="intro-copy">Camera-based assistance for Indian roads. Designed to run on your phone, with no extra hardware.</p>
        </div>
        <div class="prototype-tag"><span>01</span> EARLY ACCESS BUILD</div>
      </section>

      <section class="drive-grid" aria-label="Driver assistance controls">
        <div class="camera-panel panel">
          <div class="panel-heading">
            <div>
              <p class="eyebrow">ROAD VIEW</p>
              <h2>Forward camera</h2>
            </div>
            <span id="camera-state" class="state-pill"><span class="state-light"></span> CAMERA OFF</span>
          </div>

          <div class="camera-frame">
            <video id="camera-feed" autoplay muted playsinline aria-label="Live phone camera preview"></video>
            <canvas id="detection-canvas" aria-hidden="true"></canvas>
            <canvas id="vision-overlay" aria-hidden="true"></canvas>
            <canvas id="hazard-overlay" aria-hidden="true"></canvas>
            <div id="camera-placeholder" class="camera-placeholder">
              <div class="camera-icon" aria-hidden="true">
                <svg viewBox="0 0 48 48" fill="none">
                  <rect x="5" y="12" width="38" height="27" rx="5" stroke="currentColor" stroke-width="2"/>
                  <path d="m16 12 3-5h10l3 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                  <circle cx="24" cy="25.5" r="7" stroke="currentColor" stroke-width="2"/>
                </svg>
              </div>
              <strong>Camera preview will appear here</strong>
              <span>Mount your phone securely with the rear camera facing the road.</span>
            </div>
            <div class="camera-overlay">
              <span class="preview-label"><span class="record-dot"></span> PREVIEW ONLY</span>
              <span id="view-mode-label" class="view-label">NATURAL VIEW</span>
              <button id="fullscreen-toggle" class="fullscreen-button" type="button" aria-label="Enter fullscreen camera preview" title="Enter fullscreen camera preview" aria-pressed="false" disabled>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>
            <div id="hazard-alert" class="hazard-alert" role="status" aria-live="polite">
              <span class="hazard-alert-dot"></span>
              <span id="hazard-alert-text">HAZARD ALERT</span>
            </div>
          </div>

          <div class="driving-mode-controls">
            <button id="driving-toggle" class="button button-primary" type="button">Start Driving Mode</button>
            <p id="driving-status" class="inline-message" role="status" aria-live="polite">Starting Driving Mode requests camera and GPS. Camera frames are processed on-device. GPS stays on-device unless you enable the optional map lookup below. First use downloads about 31 MiB of models plus the ~14 MiB runtime; sign categories are unvalidated for India.</p>
          </div>
          <div class="camera-controls">
            <button id="camera-toggle" class="button button-primary" type="button">
              <svg class="button-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7.5 5.5 14 10l-6.5 4.5v-9Z" fill="currentColor"/></svg>
              Start camera
            </button>
            <div class="view-controls" role="group" aria-label="Vision assist modes">
              <button class="view-button is-selected" type="button" data-view-mode="natural" aria-pressed="true">Natural view</button>
              <button class="view-button" type="button" data-view-mode="fog" aria-pressed="false">Fog Vision Assist</button>
              <button class="view-button" type="button" data-view-mode="lane" aria-pressed="false">Lane Vision Assist</button>
              <button class="view-button" type="button" data-view-mode="night" aria-pressed="false">Night Vision Assist</button>
              <button class="view-button" type="button" data-view-mode="night-ir" aria-pressed="false">Night Vision IR</button>
            </div>
          </div>
          <p id="camera-message" class="inline-message" role="status">Camera is off. Start it when the phone is safely mounted.</p>
          <p id="view-mode-note" class="fine-print">Natural camera preview. No visual enhancement is applied.</p>
          <p id="lane-status" class="inline-message" role="status" hidden></p>
        </div>

        <aside class="assist-panel panel">
          <div class="panel-heading">
            <div>
              <p class="eyebrow">ASSIST STATUS</p>
              <h2>What’s active</h2>
            </div>
            <span class="beta-chip">BETA</span>
          </div>

          <div class="readiness-card">
            <div class="readiness-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 3 21 19H3L12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 9v4m0 3h.01" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
            </div>
            <div>
              <strong>Experimental camera + map assists</strong>
              <p>Driving Mode adds experimental camera and map alerts, plus motion-based possible-impact alerts. Speed bumps, rough pavement, or phone movement can also cause false alerts.</p>
            </div>
          </div>

          <div class="metric-list">
            <div class="metric-row">
              <span class="metric-name"><span class="metric-icon">↗</span> GPS speed</span>
              <strong id="gps-speed" class="metric-value">-- <small>km/h</small></strong>
            </div>
            <div class="metric-row">
              <span class="metric-name"><span class="metric-icon">⌁</span> Phone movement</span>
              <strong id="motion-reading" class="metric-value">-- <small>m/s²</small></strong>
            </div>
          </div>

          <button id="sensor-toggle" class="button button-secondary" type="button">Enable phone sensors</button>
          <p id="sensor-message" class="inline-message" role="status">GPS and motion access are optional and only requested when enabled.</p>
          <p id="impact-status" class="inline-message" role="status" aria-live="polite">Possible-impact alerts need Driving Mode, motion permission, a fresh GPS fix, and speed above 14 km/h. A jolt is not proof of a pothole.</p>
          <p id="road-hazard-status" class="inline-message" role="status" aria-live="polite">Mapped speed-bump lookup is off. No GPS coordinates are sent to OpenStreetMap.</p>
          <label class="location-lookup-consent" for="location-lookup-consent">
            <input id="location-lookup-consent" type="checkbox" aria-describedby="location-lookup-disclosure" />
            <span class="location-lookup-copy">
              <strong>Optional map-based speed-bump alerts</strong>
              <span id="location-lookup-disclosure">Off by default. When enabled during Driving Mode, your current GPS coordinates are sent to OpenStreetMap’s Overpass API to look up nearby tagged speed bumps. Its operators may process or log requests. Camera frames are never sent. This choice resets when you reload Roadwise.</span>
            </span>
          </label>

          <div class="voice-row">
            <div>
              <strong>Voice announcements</strong>
              <span id="voice-status">Test your phone’s speech output</span>
            </div>
            <button id="voice-test" class="icon-button" type="button" aria-label="Test voice announcement" title="Test voice announcement">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M17 9a5 5 0 0 1 0 6m2.5-8.5a8.5 8.5 0 0 1 0 11" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
            </button>
          </div>
        </aside>
      </section>

      <section class="features-section">
        <div class="section-heading">
          <div>
            <p class="eyebrow">BUILT FOR THE ROAD YOU KNOW</p>
            <h2>Experimental road assists</h2>
          </div>
          <span class="section-caption">Models and map coverage are experimental; road-sign categories need Indian-road validation.</span>
        </div>
        <div class="feature-grid">
          <article class="feature-card">
            <span class="feature-symbol pothole-symbol" aria-hidden="true">⌁</span>
            <div><h3>Potholes</h3><p>On-device road-surface model</p></div>
            <span class="feature-state">EXPERIMENTAL</span>
          </article>
          <article class="feature-card">
            <span class="feature-symbol bump-symbol" aria-hidden="true">⌃</span>
            <div><h3>Speed breakers</h3><p>OpenStreetMap tagged locations only</p></div>
            <span class="feature-state">MAP DATA</span>
          </article>
          <article class="feature-card">
            <span class="feature-symbol sign-symbol" aria-hidden="true">!</span>
            <div><h3>Road signs</h3><p>Broad categories; not validated for India</p></div>
            <span class="feature-state">EXPERIMENTAL</span>
          </article>
        </div>
      </section>

      <div class="safety-note">
        <span class="safety-icon" aria-hidden="true">i</span>
        <p><strong>Drive with care.</strong> Camera detections can be wrong or missed, and OpenStreetMap coverage can be incomplete. These experimental assists are not a safety system. Keep your phone mounted, obey road signs, and never interact with the screen while driving.</p>
      </div>
    </main>
    <footer><span>ROADWISE <span class="footer-dot">•</span> BUILT FOR MOBILE WEB</span><span>YOUR CAMERA STAYS ON THIS DEVICE</span></footer>
    <dialog id="safety-dialog" class="safety-dialog" aria-labelledby="safety-dialog-title" aria-describedby="safety-dialog-message">
      <div class="safety-dialog-content">
        <p id="safety-dialog-kicker" class="eyebrow">SAFETY FIRST</p>
        <h2 id="safety-dialog-title">Roadwise is an experimental hobby project</h2>
        <p id="safety-dialog-message">Camera detections may be inaccurate, delayed, or missed, and mapped data may be incomplete. This is not a certified safety system. Never look at or interact with the screen while driving. Set up your phone while parked and keep it securely mounted.</p>
        <div class="safety-dialog-actions">
          <button id="safety-dialog-cancel" class="safety-dialog-cancel" type="button" hidden>Not now</button>
          <button id="safety-dialog-confirm" class="safety-dialog-confirm" type="button" autofocus>I understand — continue</button>
        </div>
      </div>
    </dialog>
  </div>
`

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Required app element is missing: ${selector}`)
  return element
}

const cameraFeed = requireElement<HTMLVideoElement>('#camera-feed')
const cameraFrame = requireElement<HTMLDivElement>('.camera-frame')
const fullscreenToggle = requireElement<HTMLButtonElement>('#fullscreen-toggle')
const cameraToggle = requireElement<HTMLButtonElement>('#camera-toggle')
const cameraState = requireElement<HTMLSpanElement>('#camera-state')
const cameraMessage = requireElement<HTMLParagraphElement>('#camera-message')
const cameraPlaceholder = requireElement<HTMLDivElement>('#camera-placeholder')
const viewModeLabel = requireElement<HTMLSpanElement>('#view-mode-label')
const viewModeNote = requireElement<HTMLParagraphElement>('#view-mode-note')
const sensorToggle = requireElement<HTMLButtonElement>('#sensor-toggle')
const sensorMessage = requireElement<HTMLParagraphElement>('#sensor-message')
const impactStatus = requireElement<HTMLParagraphElement>('#impact-status')
const gpsSpeed = requireElement<HTMLElement>('#gps-speed')
const motionReading = requireElement<HTMLElement>('#motion-reading')
const voiceStatus = requireElement<HTMLSpanElement>('#voice-status')
const hazardAlert = requireElement<HTMLDivElement>('#hazard-alert')
const hazardAlertText = requireElement<HTMLElement>('#hazard-alert-text')
const detectionCanvas = requireElement<HTMLCanvasElement>('#detection-canvas')
const detectionContext = detectionCanvas.getContext('2d', { willReadFrequently: true })
const visionOverlay = requireElement<HTMLCanvasElement>('#vision-overlay')
const visionContext = visionOverlay.getContext('2d')
const hazardOverlay = requireElement<HTMLCanvasElement>('#hazard-overlay')
const hazardOverlayContext = hazardOverlay.getContext('2d')
const drivingToggle = requireElement<HTMLButtonElement>('#driving-toggle')
const drivingStatus = requireElement<HTMLParagraphElement>('#driving-status')
const roadHazardStatus = requireElement<HTMLParagraphElement>('#road-hazard-status')
const locationLookupConsent = requireElement<HTMLInputElement>('#location-lookup-consent')
const laneStatus = requireElement<HTMLParagraphElement>('#lane-status')
const safetyDialog = requireElement<HTMLDialogElement>('#safety-dialog')
const safetyDialogKicker = requireElement<HTMLParagraphElement>('#safety-dialog-kicker')
const safetyDialogTitle = requireElement<HTMLHeadingElement>('#safety-dialog-title')
const safetyDialogMessage = requireElement<HTMLParagraphElement>('#safety-dialog-message')
const safetyDialogCancel = requireElement<HTMLButtonElement>('#safety-dialog-cancel')
const safetyDialogConfirm = requireElement<HTMLButtonElement>('#safety-dialog-confirm')

type SafetyPrompt = 'entry' | 'camera' | 'driving'

const safetyPromptCopy: Record<SafetyPrompt, { kicker: string; title: string; message: string; confirm: string }> = {
  entry: {
    kicker: 'PLEASE READ BEFORE CONTINUING',
    title: 'Roadwise is an experimental hobby project',
    message:
      'Camera detections may be inaccurate, delayed, or missed, and mapped data may be incomplete. This is not a certified safety system. Never look at or interact with the screen while driving. Set up your phone while parked and keep it securely mounted.',
    confirm: 'I understand — continue',
  },
  camera: {
    kicker: 'CAMERA SAFETY',
    title: 'Set up the camera while parked',
    message:
      'The camera preview and visual filters are experimental and are not safety features. Secure your phone in a fixed mount before moving. Never look at or interact with the screen while driving.',
    confirm: 'Start camera',
  },
  driving: {
    kicker: 'DRIVING MODE SAFETY',
    title: 'Do not look at the screen while moving',
    message:
      'Driving Mode can produce inaccurate, delayed, or missed alerts. A motion jolt may be a pothole, speed bump, or rough pavement; OpenStreetMap coverage may also be incomplete. This is not a safety system. GPS is sent to OpenStreetMap only if you enable the optional map lookup. Camera frames are processed on-device and are not sent. Set up while parked and do not interact with the screen while driving.',
    confirm: 'Start Driving Mode',
  },
}

let activeSafetyPrompt: SafetyPrompt | null = null
let safetyPromptResolver: ((accepted: boolean) => void) | null = null

function requestSafetyConfirmation(prompt: SafetyPrompt): Promise<boolean> {
  if (safetyDialog.open) {
    return Promise.reject(new Error('A safety notice is already open.'))
  }

  const copy = safetyPromptCopy[prompt]
  activeSafetyPrompt = prompt
  safetyDialogKicker.textContent = copy.kicker
  safetyDialogTitle.textContent = copy.title
  safetyDialogMessage.textContent = copy.message
  safetyDialogCancel.hidden = prompt === 'entry'
  safetyDialogConfirm.textContent = copy.confirm
  safetyDialog.returnValue = ''

  return new Promise<boolean>((resolve, reject) => {
    safetyPromptResolver = resolve
    try {
      safetyDialog.showModal()
    } catch (error) {
      safetyPromptResolver = null
      activeSafetyPrompt = null
      reject(error instanceof Error ? error : new Error('Could not display the safety notice.'))
    }
  })
}

safetyDialogConfirm.addEventListener('click', () => {
  if (activeSafetyPrompt !== 'driving' || motionEnabled) {
    safetyDialog.close('continue')
    return
  }

  motionPermissionPending = true
  safetyDialogConfirm.disabled = true
  safetyDialogCancel.disabled = true
  void enableMotionSensors()
    .then((enabled) => {
      drivingMotionOwned = enabled
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Motion permission could not be requested.'
      setSensorStatus(message)
      drivingMotionOwned = false
    })
    .finally(() => {
      motionPermissionPending = false
      safetyDialogConfirm.disabled = false
      safetyDialogCancel.disabled = false
      if (safetyDialog.open) safetyDialog.close('continue')
    })
})
safetyDialogCancel.addEventListener('click', () => safetyDialog.close('cancel'))
safetyDialog.addEventListener('cancel', (event) => {
  if (activeSafetyPrompt === 'entry' || motionPermissionPending) event.preventDefault()
})
safetyDialog.addEventListener('close', () => {
  const resolve = safetyPromptResolver
  safetyPromptResolver = null
  activeSafetyPrompt = null
  resolve?.(safetyDialog.returnValue === 'continue')
})

type DetectionModel = 'potholes' | 'road-signs'
type VisionWorkerMessage =
  | { type: 'status'; message: string }
  | { type: 'model-error'; model: DetectionModel; message: string }
  | { type: 'ready'; availableModels: DetectionModel[] }
  | {
      type: 'detections'
      model: DetectionModel
      detections: ModelBox[]
      confirmedClassIds: number[]
      inferenceMilliseconds: number
    }

interface WakeLockSentinelLike extends EventTarget {
  release(): Promise<void>
}

let cameraStream: MediaStream | null = null
let locationWatchId: number | null = null
let motionEnabled = false
let drivingModeActive = false
let drivingLocationStarted = false
let drivingMotionOwned = false
let motionPermissionPending = false
let latestGpsFixAt = 0
let latestGpsAccuracyMeters: number | null = null
let lastImpactStatusHoldUntil = 0
let lastPossibleImpact: {
  latitude: number
  longitude: number
  accuracyMeters: number
  occurredAt: number
} | null = null
let visionWorker: Worker | null = null
let availableModels: DetectionModel[] = []
let modelLoadErrors: string[] = []
let workerBusy = false
let nextModelIndex = 0
let initializationResolve: ((models: DetectionModel[]) => void) | null = null
let initializationReject: ((error: Error) => void) | null = null
let initializationTimeout: number | null = null
let wakeLock: WakeLockSentinelLike | null = null
let drivingSession = 0
let latestRoadPosition: RoadPosition | null = null
let lastHazardLookupPosition: RoadPosition | null = null
let lastHazardLookupAt = 0
let hazardLookupInFlight = false
let hazardLookupController: AbortController | null = null
let locationLookupEnabled = false
let roadHazards: RoadHazard[] = []
let inferenceLastRequestedAt = 0
let lastSpokenAlertAt = 0
let latestDetections = new Map<DetectionModel, { boxes: ModelBox[]; timestamp: number }>()
const roadHazardAlertedAt = new Map<string, number>()
const classAlertedAt = new Map<string, number>()
let detectionFrameId: number | null = null
let lastFrameAnalysis = 0
let hazardAlertTimeout: number | null = null
let selectedViewMode = 'natural'
const inferenceIntervalMs = 650
const roadImpactDetector = new RoadImpactDetector()

function setCameraStatus(active: boolean, message: string): void {
  cameraState.classList.toggle('is-active', active)
  fullscreenToggle.disabled = !active
  cameraState.innerHTML = `<span class="state-light"></span> ${active ? 'CAMERA ON' : 'CAMERA OFF'}`
  cameraToggle.innerHTML = active
    ? '<svg class="button-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="9" height="9" rx="1" fill="currentColor"/></svg> Stop camera'
    : '<svg class="button-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7.5 5.5 14 10l-6.5 4.5v-9Z" fill="currentColor"/></svg> Start camera'
  cameraPlaceholder.classList.toggle('is-hidden', active)
  cameraMessage.textContent = message
}

async function startCamera(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) {
    setCameraStatus(false, 'Camera access is unavailable in this browser. Use a current browser over HTTPS.')
    return
  }

  cameraToggle.disabled = true
  cameraMessage.textContent = 'Requesting camera permission…'

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    })
    cameraStream = stream
    cameraFeed.srcObject = stream
    await cameraFeed.play()
    setCameraStatus(
      true,
      'Live preview is on. Select a Vision Assist mode to try its experimental camera overlay.',
    )
    if (selectedViewMode === 'lane' && (!visionContext || !detectionContext)) {
      laneStatus.textContent = 'Image filtering is unavailable in this browser.'
    }
    updateCameraPreviewMode()
    updateVisionLoop()
    stream.getVideoTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        if (cameraStream === stream) stopCamera('Camera access ended.')
      })
    })
  } catch (error) {
    const cameraError = error instanceof DOMException ? error.name : ''
    const message =
      cameraError === 'NotAllowedError' || cameraError === 'SecurityError'
        ? 'Camera permission was not granted. Allow camera access in your browser settings to try again.'
        : cameraError === 'NotFoundError'
          ? 'No camera was found on this device.'
          : cameraError === 'NotReadableError'
            ? 'The camera is busy in another app. Close that app and try again.'
            : 'Could not start the camera. Check browser permissions and try again.'
    setCameraStatus(false, message)
    cameraStream?.getTracks().forEach((track) => track.stop())
    cameraStream = null
    cameraFeed.srcObject = null
  } finally {
    cameraToggle.disabled = false
  }
}

function stopCamera(message = 'Camera is off. Start it when the phone is safely mounted.'): void {
  if (drivingModeActive) stopDrivingMode(false)
  cameraStream?.getTracks().forEach((track) => track.stop())
  cameraStream = null
  cameraFeed.srcObject = null
  clearHazardOverlay()
  updateVisionLoop()
  if (selectedViewMode === 'lane') {
    laneStatus.textContent = 'Camera stopped. Start it again to use the edge-highlight filter.'
  }
  updateCameraPreviewMode()
  setCameraStatus(false, message)
}

cameraToggle.addEventListener('click', () => {
  if (cameraStream) {
    stopCamera()
  } else {
    void requestSafetyConfirmation('camera')
      .then((accepted) => accepted ? startCamera() : undefined)
      .catch((error: unknown) => {
        cameraMessage.textContent =
          error instanceof Error ? error.message : 'Could not display the camera safety notice.'
      })
  }
})

function updateFullscreenToggle(): void {
  const isFullscreen =
    document.fullscreenElement === cameraFrame || cameraFrame.classList.contains('is-fullscreen')
  const label = `${isFullscreen ? 'Exit' : 'Enter'} fullscreen camera preview`
  fullscreenToggle.setAttribute('aria-label', label)
  fullscreenToggle.title = label
  fullscreenToggle.setAttribute('aria-pressed', String(isFullscreen))
  fullscreenToggle.innerHTML = isFullscreen
    ? '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8h4V4m8 0v4h4M8 20v-4H4m16 0h-4v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
}

async function toggleCameraFullscreen(): Promise<void> {
  const isFullscreen =
    document.fullscreenElement === cameraFrame || cameraFrame.classList.contains('is-fullscreen')

  if (isFullscreen) {
    if (document.fullscreenElement === cameraFrame) {
      await document.exitFullscreen()
    } else {
      cameraFrame.classList.remove('is-fullscreen')
      document.body.classList.remove('camera-fullscreen-active')
    }
    return
  }

  if (document.fullscreenEnabled && cameraFrame.requestFullscreen) {
    try {
      await cameraFrame.requestFullscreen()
      return
    } catch {
      cameraMessage.textContent = 'Browser fullscreen was unavailable; using expanded preview instead.'
    }
  }

  cameraFrame.classList.add('is-fullscreen')
  document.body.classList.add('camera-fullscreen-active')
  updateFullscreenToggle()
}

fullscreenToggle.addEventListener('click', () => {
  void toggleCameraFullscreen().catch(() => {
    cameraMessage.textContent = 'Could not change fullscreen mode. Use the fullscreen button to try again.'
  })
})

document.addEventListener('fullscreenchange', updateFullscreenToggle)
document.addEventListener('keydown', (event) => {
  if (
    event.key === 'Escape' &&
    cameraFrame.classList.contains('is-fullscreen') &&
    document.fullscreenElement !== cameraFrame
  ) {
    cameraFrame.classList.remove('is-fullscreen')
    document.body.classList.remove('camera-fullscreen-active')
    updateFullscreenToggle()
  }
})

const viewModeNames: Record<string, string> = {
  natural: 'NATURAL VIEW',
  fog: 'FOG VISION ASSIST',
  lane: 'LANE VISION ASSIST',
  night: 'NIGHT VISION ASSIST',
  'night-ir': 'NIGHT VISION IR',
}

const viewModeNotes: Record<string, string> = {
  natural: 'Natural camera preview. No visual enhancement is applied.',
  fog: 'Fog Vision Assist adjusts contrast and brightness only; it cannot reveal obscured detail.',
  lane: 'Lane Vision Assist highlights image edges for visual contrast. It does not detect lanes or provide steering guidance.',
  night: 'Night Vision Assist boosts brightness and contrast; it is not true night vision.',
  'night-ir': 'Night Vision IR applies a strong green low-light filter to the regular camera feed. It is not a real infrared sensor and cannot reveal detail in complete darkness.',
}

function updateCameraPreviewMode(): void {
  cameraFeed.classList.toggle('view-fog-assist', selectedViewMode === 'fog')
  cameraFeed.classList.toggle('view-lane-assist', selectedViewMode === 'lane')
  cameraFeed.classList.toggle('view-night-assist', selectedViewMode === 'night')
  cameraFeed.classList.toggle('view-night-ir-assist', selectedViewMode === 'night-ir')
  cameraFrame.classList.toggle('is-lane-mode', selectedViewMode === 'lane' && cameraStream !== null)
}

document.querySelectorAll<HTMLButtonElement>('[data-view-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    const mode = button.dataset.viewMode
    if (!mode || !viewModeNames[mode]) return

    selectedViewMode = mode

    document.querySelectorAll<HTMLButtonElement>('[data-view-mode]').forEach((control) => {
      const selected = control === button
      control.classList.toggle('is-selected', selected)
      control.setAttribute('aria-pressed', String(selected))
    })
    viewModeLabel.textContent = viewModeNames[mode]
    viewModeNote.textContent = viewModeNotes[mode]
    laneStatus.hidden = mode !== 'lane'
    if (mode === 'lane') {
      laneStatus.textContent =
        !visionContext || !detectionContext
          ? 'Image filtering is unavailable in this browser.'
          : cameraStream
            ? 'Edge-highlight filter active. It highlights scene edges, not lane boundaries.'
            : 'Start the camera to use the edge-highlight filter.'
    } else {
      clearVisionOverlay()
    }
    updateCameraPreviewMode()
    updateVisionLoop()
  })
})

function setSensorStatus(message: string): void {
  sensorMessage.textContent = message
  const isActive = locationWatchId !== null || motionEnabled
  sensorToggle.textContent = isActive ? 'Stop phone sensors' : 'Enable phone sensors'
}

async function enableMotionSensors(): Promise<boolean> {
  if (motionEnabled) return true

  const motionDevice = window.DeviceMotionEvent as
    | (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> })
    | undefined
  if (!motionDevice) {
    setSensorStatus('Motion sensing is not supported on this device. Possible-impact alerts are unavailable.')
    return false
  }

  try {
    const permission = motionDevice.requestPermission ? await motionDevice.requestPermission() : 'granted'
    if (permission !== 'granted') {
      setSensorStatus('Motion permission was not granted. Possible-impact alerts are unavailable.')
      return false
    }

    roadImpactDetector.reset()
    window.addEventListener('devicemotion', handleDeviceMotion)
    motionEnabled = true
    setSensorStatus('Motion active. Possible-impact alerts run only in Driving Mode with a valid GPS fix.')
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Motion permission request failed.'
    setSensorStatus(`Motion permission could not be enabled: ${message}`)
    return false
  }
}

function stopMotionSensors(): boolean {
  if (!motionEnabled) return false
  window.removeEventListener('devicemotion', handleDeviceMotion)
  motionEnabled = false
  roadImpactDetector.reset()
  motionReading.innerHTML = '-- <small>m/s²</small>'
  return true
}

function stopSensors(): void {
  if (locationWatchId !== null) {
    navigator.geolocation.clearWatch(locationWatchId)
    locationWatchId = null
  }
  stopMotionSensors()
  latestRoadPosition = null
  latestGpsFixAt = 0
  latestGpsAccuracyMeters = null
  gpsSpeed.innerHTML = '-- <small>km/h</small>'
  updateImpactStatus(null)
  setSensorStatus('Phone sensors are off. No location or sensor readings are being used.')
}

function handleDeviceMotion(event: DeviceMotionEvent): void {
  const linearAcceleration = event.acceleration
  const hasLinearAcceleration =
    linearAcceleration !== null &&
    linearAcceleration.x !== null &&
    linearAcceleration.y !== null &&
    linearAcceleration.z !== null &&
    [linearAcceleration.x, linearAcceleration.y, linearAcceleration.z].every(Number.isFinite)
  const acceleration = hasLinearAcceleration ? linearAcceleration : event.accelerationIncludingGravity
  if (
    !acceleration ||
    acceleration.x === null ||
    acceleration.y === null ||
    acceleration.z === null ||
    ![acceleration.x, acceleration.y, acceleration.z].every(Number.isFinite)
  ) {
    motionReading.innerHTML = '-- <small>m/s²</small>'
    roadImpactDetector.resetSignal()
    return
  }
  const magnitude = Math.hypot(acceleration.x, acceleration.y, acceleration.z)
  motionReading.innerHTML = hasLinearAcceleration
    ? `${magnitude.toFixed(1)} <small>m/s²</small>`
    : '-- <small>m/s²</small>'

  const position = latestRoadPosition
  const now = Date.now()
  const accuracyMeters = latestGpsAccuracyMeters
  if (
    !drivingModeActive ||
    !motionEnabled ||
    !position ||
    latestGpsFixAt === 0 ||
    !isImpactGpsFixEligible(
      position.speedMetersPerSecond,
      accuracyMeters,
      performance.now() - latestGpsFixAt,
    )
  ) {
    roadImpactDetector.resetSignal()
    return
  }
  if (accuracyMeters === null) return

  const sample: MotionVector = {
    x: acceleration.x,
    y: acceleration.y,
    z: acceleration.z,
  }
  if (!roadImpactDetector.observe(sample, performance.now())) return

  lastPossibleImpact = {
    latitude: position.latitude,
    longitude: position.longitude,
    accuracyMeters,
    occurredAt: now,
  }
  const accuracy = Math.round(lastPossibleImpact.accuracyMeters)
  lastImpactStatusHoldUntil = now + 10_000
  impactStatus.textContent = `Possible road impact near the latest GPS fix (accuracy ±${accuracy} m). Could be a pothole, speed bump, rough pavement, or phone movement; this event is not saved.`
  announceDrivingAlert('Possible road impact. Check the road only when safely stopped.', 'sensor-impact', true)
}

function updateImpactStatus(position: RoadPosition | null): void {
  if (!drivingModeActive || Date.now() < lastImpactStatusHoldUntil) return
  if (!motionEnabled) {
    impactStatus.textContent = 'Possible-impact alerts are unavailable because motion permission is off or unsupported.'
    return
  }
  if (
    !position ||
    latestGpsFixAt === 0 ||
    performance.now() - latestGpsFixAt < 0 ||
    performance.now() - latestGpsFixAt > IMPACT_MAX_GPS_FIX_AGE_MS
  ) {
    impactStatus.textContent = 'Waiting for a fresh GPS fix before possible-impact alerts can arm.'
    return
  }
  if (
    latestGpsAccuracyMeters === null ||
    !Number.isFinite(latestGpsAccuracyMeters) ||
    latestGpsAccuracyMeters < 0 ||
    latestGpsAccuracyMeters > IMPACT_MAX_GPS_ACCURACY_METERS
  ) {
    impactStatus.textContent = 'GPS accuracy is too low for possible-impact alerts. Motion events are being ignored.'
    return
  }
  if (
    position.speedMetersPerSecond === null ||
    !Number.isFinite(position.speedMetersPerSecond) ||
    position.speedMetersPerSecond < IMPACT_MIN_SPEED_METERS_PER_SECOND
  ) {
    impactStatus.textContent = 'Possible-impact alerts arm above 14 km/h with a fresh, accurate GPS fix.'
    return
  }
  impactStatus.textContent = 'Possible-impact alerts are armed. Speed bumps, rough pavement, or phone movement can also trigger false alerts.'
}

function startLocation(): boolean {
  if (!navigator.geolocation) {
    setSensorStatus('GPS is not available in this browser. Motion sensor permission can still be enabled.')
    return false
  }

  locationWatchId = navigator.geolocation.watchPosition(
    (position) => {
      const speed = position.coords.speed
      latestGpsFixAt = performance.now()
      latestGpsAccuracyMeters =
        Number.isFinite(position.coords.accuracy) && position.coords.accuracy >= 0
          ? position.coords.accuracy
          : null
      const speedKilometersPerHour =
        speed !== null && Number.isFinite(speed) && speed >= 0 ? Math.round(speed * 3.6) : null
      gpsSpeed.innerHTML =
        speedKilometersPerHour === null
          ? '-- <small>km/h</small>'
          : `${speedKilometersPerHour} <small>km/h</small>`
      setSensorStatus(
        latestGpsAccuracyMeters === null
          ? 'GPS active · accuracy unavailable. Location stays in memory and is sent to OpenStreetMap only if map lookup is enabled.'
          : `GPS active · accuracy ±${Math.round(latestGpsAccuracyMeters)} m. Location stays in memory and is sent to OpenStreetMap only if map lookup is enabled.`,
      )
      onRoadPosition({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        speedMetersPerSecond: speed,
        headingDegrees: position.coords.heading,
      })
    },
    (error) => {
      locationWatchId = null
      drivingLocationStarted = false
      latestRoadPosition = null
      latestGpsFixAt = 0
      latestGpsAccuracyMeters = null
      gpsSpeed.innerHTML = '-- <small>km/h</small>'
      const message =
        error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Motion sensing may still be available.'
          : error.code === error.POSITION_UNAVAILABLE
            ? 'GPS position is unavailable right now. Motion sensing may still be available.'
            : 'GPS request timed out. Motion sensing may still be available.'
      setSensorStatus(message)
      updateImpactStatus(null)
      if (drivingModeActive) {
        roadHazardStatus.textContent = locationLookupEnabled
          ? `${message} Mapped speed-bump alerts are unavailable.`
          : `${message} Map lookup is off; no GPS coordinates are sent to OpenStreetMap.`
      }
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
  )
  return true
}

async function startSensors(): Promise<void> {
  const motionStarted = await enableMotionSensors()
  const locationStarted = locationWatchId !== null || startLocation()
  if (motionStarted && locationStarted) {
    setSensorStatus('GPS and motion active. Possible-impact alerts run in Driving Mode only.')
  } else if (motionStarted) {
    setSensorStatus('Motion active. Enable GPS and Driving Mode for possible-impact alerts.')
  } else if (locationStarted && locationWatchId !== null) {
    setSensorStatus('GPS requested. Waiting for a position fix.')
  } else if (!motionStarted && !locationStarted) {
    setSensorStatus('No supported phone sensors are available.')
  }
  setSensorStatus(sensorMessage.textContent ?? '')
}

sensorToggle.addEventListener('click', () => {
  if (locationWatchId !== null || motionEnabled) {
    stopSensors()
  } else {
    void startSensors()
  }
})

function updateRoadHazardAlerts(position: RoadPosition): void {
  if (!locationLookupEnabled) return
  const now = Date.now()
  for (const { hazard, distanceMeters } of findApproachingHazards(position, roadHazards, 5, 100)) {
    const lastAlert = roadHazardAlertedAt.get(hazard.id) ?? 0
    if (now - lastAlert < 90_000) continue
    const announced = announceDrivingAlert(
      `Mapped ${hazard.label.toLowerCase()} in ${Math.round(distanceMeters)} metres`,
      `map:${hazard.id}`,
    )
    if (announced) roadHazardAlertedAt.set(hazard.id, now)
  }
}

function onRoadPosition(position: RoadPosition): void {
  latestRoadPosition = position
  updateImpactStatus(position)
  if (!drivingModeActive) return

  updateRoadHazardAlerts(position)
  void refreshNearbyRoadHazards(position)
}

async function refreshNearbyRoadHazards(position: RoadPosition): Promise<void> {
  if (!locationLookupEnabled || hazardLookupInFlight || !drivingModeActive) return

  const now = Date.now()
  const movedMeters = lastHazardLookupPosition
    ? haversineDistanceMeters(
        lastHazardLookupPosition.latitude,
        lastHazardLookupPosition.longitude,
        position.latitude,
        position.longitude,
      )
    : Number.POSITIVE_INFINITY
  if (movedMeters < 800 && now - lastHazardLookupAt < 60_000) return

  const controller = new AbortController()
  const session = drivingSession
  hazardLookupController = controller
  hazardLookupInFlight = true
  lastHazardLookupPosition = position
  lastHazardLookupAt = now
  roadHazardStatus.textContent = 'Checking OpenStreetMap for tagged speed bumps nearby…'

  try {
    roadHazards = await fetchNearbyRoadHazards(position.latitude, position.longitude, controller.signal)
    if (!locationLookupEnabled || !drivingModeActive || session !== drivingSession) return
    roadHazardStatus.textContent =
      roadHazards.length === 0
        ? 'No tagged speed bumps found nearby. OpenStreetMap coverage may be incomplete.'
        : `${roadHazards.length} mapped speed bump${roadHazards.length === 1 ? '' : 's'} loaded nearby. Map coverage may be incomplete.`
    updateRoadHazardAlerts(position)
  } catch (error) {
    if (controller.signal.aborted || !drivingModeActive || session !== drivingSession) return
    const message = error instanceof Error ? error.message : 'The mapped hazard lookup failed.'
    roadHazardStatus.textContent = `${message} Visual detection continues; map coverage may be incomplete.`
  } finally {
    if (hazardLookupController === controller) {
      hazardLookupController = null
      hazardLookupInFlight = false
    }
  }
}

locationLookupConsent.addEventListener('change', () => {
  locationLookupEnabled = locationLookupConsent.checked
  if (!locationLookupEnabled) {
    hazardLookupController?.abort()
    hazardLookupController = null
    hazardLookupInFlight = false
    roadHazards = []
    lastHazardLookupPosition = null
    lastHazardLookupAt = 0
    roadHazardAlertedAt.clear()
    roadHazardStatus.textContent = 'Map lookup disabled. No GPS coordinates are sent to OpenStreetMap.'
    return
  }

  if (!drivingModeActive) {
    roadHazardStatus.textContent = 'Map lookup is enabled for this page session. GPS is sent only while Driving Mode is active.'
    return
  }

  roadHazardStatus.textContent = latestRoadPosition
    ? 'Map lookup enabled. Checking OpenStreetMap for nearby tagged speed bumps…'
    : 'Map lookup enabled. Waiting for a GPS fix; no location has been sent yet.'
  if (latestRoadPosition) void refreshNearbyRoadHazards(latestRoadPosition)
})

function clearHazardOverlay(): void {
  if (!hazardOverlayContext) return
  hazardOverlayContext.setTransform(1, 0, 0, 1, 0, 0)
  hazardOverlayContext.clearRect(0, 0, hazardOverlay.width, hazardOverlay.height)
}

function drawHazardOverlay(): void {
  if (!hazardOverlayContext) return

  const bounds = cameraFrame.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  const pixelRatio = window.devicePixelRatio || 1
  const canvasWidth = Math.round(bounds.width * pixelRatio)
  const canvasHeight = Math.round(bounds.height * pixelRatio)
  if (hazardOverlay.width !== canvasWidth || hazardOverlay.height !== canvasHeight) {
    hazardOverlay.width = canvasWidth
    hazardOverlay.height = canvasHeight
  }

  const context = hazardOverlayContext
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.clearRect(0, 0, bounds.width, bounds.height)
  const scaleX = bounds.width / detectionCanvas.width
  const scaleY = bounds.height / detectionCanvas.height
  const now = performance.now()

  for (const [model, result] of latestDetections) {
    if (now - result.timestamp > inferenceIntervalMs * 4) continue
    const color = model === 'potholes' ? '#ffb36b' : '#c8f169'
    context.font = '600 11px system-ui, sans-serif'
    context.lineWidth = 2
    context.strokeStyle = color
    context.fillStyle = color
    for (const box of result.boxes.slice(0, 8)) {
      const x = box.x1 * scaleX
      const y = box.y1 * scaleY
      const width = (box.x2 - box.x1) * scaleX
      const height = (box.y2 - box.y1) * scaleY
      const label = `${model === 'road-signs' ? 'POSSIBLE ' : ''}${box.label.toUpperCase()} ${Math.round(box.score * 100)}%`
      context.strokeRect(x, y, width, height)
      const textWidth = context.measureText(label).width
      const labelY = Math.max(12, y - 5)
      context.fillRect(x, labelY - 12, textWidth + 8, 16)
      context.fillStyle = '#111710'
      context.fillText(label, x + 4, labelY)
      context.fillStyle = color
    }
  }
}

function announceDrivingAlert(message: string, alertKey: string, prioritize = false): boolean {
  const now = Date.now()
  if (
    (!prioritize && now - lastSpokenAlertAt < 3_000) ||
    now - (classAlertedAt.get(alertKey) ?? 0) < 12_000
  ) {
    return false
  }
  lastSpokenAlertAt = now
  classAlertedAt.set(alertKey, now)
  hazardAlert.classList.add('is-active')
  hazardAlertText.textContent = message.toUpperCase()
  if (hazardAlertTimeout !== null) window.clearTimeout(hazardAlertTimeout)
  hazardAlertTimeout = window.setTimeout(() => {
    hazardAlert.classList.remove('is-active')
    hazardAlertText.textContent = 'HAZARD ALERT'
    hazardAlertTimeout = null
  }, 3_200)

  if (!('speechSynthesis' in window)) {
    voiceStatus.textContent = 'Visual alert shown; speech output is not supported in this browser.'
    return true
  }
  window.speechSynthesis.cancel()
  const announcement = new SpeechSynthesisUtterance(message)
  announcement.rate = 0.95
  announcement.onerror = () => {
    voiceStatus.textContent = 'Automatic voice alert failed. Check your device audio settings.'
  }
  window.speechSynthesis.speak(announcement)
  return true
}

function handleVisionWorkerMessage(event: MessageEvent<VisionWorkerMessage>): void {
  const message = event.data
  if (message.type === 'status') {
    if (message.message.startsWith('Detection frame skipped:')) workerBusy = false
    if (drivingModeActive) drivingStatus.textContent = message.message
    return
  }
  if (message.type === 'model-error') {
    const modelName = message.model === 'potholes' ? 'Pothole' : 'Road-sign'
    const errorMessage = `${modelName} model could not load: ${message.message}`
    modelLoadErrors.push(errorMessage)
    if (drivingModeActive) drivingStatus.textContent = errorMessage
    return
  }
  if (message.type === 'ready') {
    availableModels = message.availableModels
    if (initializationTimeout !== null) window.clearTimeout(initializationTimeout)
    initializationTimeout = null
    const resolve = initializationResolve
    const reject = initializationReject
    initializationResolve = null
    initializationReject = null
    if (availableModels.length === 0) {
      const details = modelLoadErrors.length ? ` ${modelLoadErrors.join(' ')}` : ''
      const error = new Error(`No on-device detection model could be loaded.${details} Mapped speed-bump alerts can still work with GPS.`)
      reject?.(error)
      if (!reject && drivingModeActive) drivingStatus.textContent = error.message
    } else {
      resolve?.(availableModels)
      if (drivingModeActive) {
        const failures = modelLoadErrors.length ? ` ${modelLoadErrors.join(' ')}` : ''
        drivingStatus.textContent = `On-device ${availableModels.map((model) => model === 'potholes' ? 'pothole' : 'road-sign').join(' and ')} detection active. Alerts are experimental.${failures}`
      }
    }
    updateVisionLoop()
    return
  }

  workerBusy = false
  latestDetections.set(message.model, { boxes: message.detections, timestamp: performance.now() })
  drawHazardOverlay()
  for (const classId of message.confirmedClassIds) {
    const detection = message.detections.find((box) => box.classId === classId)
    if (!detection) continue
    const alertText =
      message.model === 'road-signs'
        ? `Possible ${detection.label} road sign ahead. Verify it visually.`
        : `Possible ${detection.label.toLowerCase()} ahead. Check the road.`
    announceDrivingAlert(alertText, `${message.model}:${classId}`)
  }
}

function handleVisionWorkerError(event: ErrorEvent): void {
  workerBusy = false
  const error = new Error(event.message || 'The on-device detection worker stopped unexpectedly.')
  initializationReject?.(error)
  initializationResolve = null
  initializationReject = null
  if (initializationTimeout !== null) window.clearTimeout(initializationTimeout)
  initializationTimeout = null
  visionWorker?.terminate()
  visionWorker = null
  availableModels = []
  latestDetections.clear()
  clearHazardOverlay()
  updateVisionLoop()
  if (drivingModeActive) drivingStatus.textContent = error.message
}

function initializeVisionWorker(): Promise<void> {
  if (!detectionContext) {
    return Promise.reject(new Error('On-device image processing is unavailable in this browser.'))
  }
  if (visionWorker && availableModels.length > 0) return Promise.resolve()
  if (visionWorker) {
    return Promise.reject(new Error('The detection worker is already initializing.'))
  }

  modelLoadErrors = []
  const worker = new Worker(new URL('./vision-worker.ts', import.meta.url), { type: 'module' })
  visionWorker = worker
  worker.addEventListener('message', handleVisionWorkerMessage)
  worker.addEventListener('error', handleVisionWorkerError)

  return new Promise<void>((resolve, reject) => {
    initializationResolve = () => resolve()
    initializationReject = reject
    initializationTimeout = window.setTimeout(() => {
      initializationTimeout = null
      initializationResolve = null
      initializationReject = null
      worker.terminate()
      if (visionWorker === worker) visionWorker = null
      reject(new Error('Loading the on-device models timed out. Check your connection and try again.'))
    }, 120_000)

    const appBaseUrl = new URL(import.meta.env.BASE_URL, window.location.origin)
    try {
      worker.postMessage({
        type: 'initialize',
        modelUrls: {
          potholes: new URL('models/potholes.onnx', appBaseUrl).href,
          'road-signs': new URL('models/road-signs.onnx', appBaseUrl).href,
        },
      })
    } catch (error) {
      if (initializationTimeout !== null) window.clearTimeout(initializationTimeout)
      initializationTimeout = null
      initializationResolve = null
      initializationReject = null
      worker.terminate()
      if (visionWorker === worker) visionWorker = null
      reject(error instanceof Error ? error : new Error('Could not initialize the detection worker.'))
    }
  })
}

function sendVisionFrame(pixels: Uint8ClampedArray, width: number, height: number, timestamp: number): void {
  if (
    !drivingModeActive ||
    !visionWorker ||
    !availableModels.length ||
    workerBusy ||
    timestamp - inferenceLastRequestedAt < inferenceIntervalMs
  ) {
    return
  }

  const model = availableModels[nextModelIndex % availableModels.length]
  if (!model) return
  nextModelIndex += 1
  inferenceLastRequestedAt = timestamp
  workerBusy = true
  const transferablePixels = new Uint8ClampedArray(pixels)
  try {
    visionWorker.postMessage(
      { type: 'infer', model, pixels: transferablePixels.buffer, width, height },
      [transferablePixels.buffer],
    )
  } catch (error) {
    workerBusy = false
    const message = error instanceof Error ? error.message : 'Could not send an image to the detection worker.'
    drivingStatus.textContent = message
  }
}

function requestScreenWakeLock(session: number): void {
  const wakeLockApi = (navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
  }).wakeLock
  if (!wakeLockApi) return
  void wakeLockApi.request('screen').then((sentinel) => {
    if (!drivingModeActive || session !== drivingSession) {
      void sentinel.release().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Could not release the screen wake lock.'
        drivingStatus.textContent = message
      })
      return
    }
    wakeLock = sentinel
  }).catch((error: unknown) => {
    if (!drivingModeActive || session !== drivingSession) return
    const message = error instanceof Error ? error.message : 'Screen wake lock could not be enabled.'
    drivingStatus.textContent = `Screen may sleep during driving mode: ${message}`
  })
}

async function startDrivingMode(): Promise<void> {
  const accepted = await requestSafetyConfirmation('driving')
  if (!accepted) return

  const session = ++drivingSession
  drivingToggle.disabled = true
  sensorToggle.disabled = true
  drivingStatus.textContent = 'Starting camera and requesting permissions…'

  try {
    if (!cameraStream) await startCamera()
    if (!cameraStream) {
      throw new Error(cameraMessage.textContent || 'Camera permission is required for visual hazard detection.')
    }
    if (!detectionContext || !hazardOverlayContext) {
      throw new Error('Canvas image processing is unavailable in this browser.')
    }

    drivingModeActive = true
    lastImpactStatusHoldUntil = 0
    roadImpactDetector.reset()
    drivingToggle.textContent = 'Stop Driving Mode'
    drivingToggle.disabled = false
    roadHazardStatus.textContent = locationLookupEnabled
      ? 'Waiting for a GPS position to check mapped speed bumps.'
      : 'Mapped speed-bump lookup is off. No GPS coordinates are sent to OpenStreetMap.'
    updateImpactStatus(latestRoadPosition)
    if (locationWatchId === null) {
      drivingLocationStarted = startLocation()
      if (!drivingLocationStarted) {
        roadHazardStatus.textContent = locationLookupEnabled
          ? 'GPS is unavailable. Mapped speed-bump alerts cannot run.'
          : 'GPS is unavailable. Map lookup is off; no GPS coordinates are sent to OpenStreetMap.'
        updateImpactStatus(null)
      }
    }
    if (locationLookupEnabled && latestRoadPosition) void refreshNearbyRoadHazards(latestRoadPosition)
    requestScreenWakeLock(session)
    updateVisionLoop()

    try {
      await initializeVisionWorker()
    } catch (error) {
      if (session !== drivingSession) return
      const message = error instanceof Error ? error.message : 'Could not initialize on-device detection.'
      drivingStatus.textContent = `${message} GPS-based mapped alerts may still work.`
    }
  } catch (error) {
    if (session !== drivingSession) return
    const message = error instanceof Error ? error.message : 'Driving Mode could not be started.'
    drivingStatus.textContent = message
    drivingToggle.textContent = 'Start Driving Mode'
    sensorToggle.disabled = false
    if (drivingMotionOwned) {
      stopMotionSensors()
      drivingMotionOwned = false
      setSensorStatus('Driving Mode could not start. Motion sensors enabled for it are now off.')
    }
  } finally {
    if (session === drivingSession) drivingToggle.disabled = false
  }
}

function stopDrivingMode(stopCameraToo = false): void {
  if (!drivingModeActive && !visionWorker && !drivingMotionOwned) return
  drivingSession += 1
  drivingModeActive = false
  drivingToggle.disabled = false
  drivingToggle.textContent = 'Start Driving Mode'
  sensorToggle.disabled = false
  if (hazardLookupController) hazardLookupController.abort()
  hazardLookupController = null
  hazardLookupInFlight = false
  const stoppedDrivingLocation = drivingLocationStarted && locationWatchId !== null
  if (drivingLocationStarted && locationWatchId !== null) {
    navigator.geolocation.clearWatch(locationWatchId)
    locationWatchId = null
  }
  drivingLocationStarted = false
  const stoppedDrivingMotion = drivingMotionOwned && stopMotionSensors()
  drivingMotionOwned = false
  if (stoppedDrivingLocation || stoppedDrivingMotion) {
    const sensorsStillActive = locationWatchId !== null || motionEnabled
    setSensorStatus(
      sensorsStillActive
        ? 'Driving Mode ended. Any phone sensors enabled separately remain on.'
        : 'Driving Mode ended. GPS and motion sensors are off.',
    )
  }
  if (wakeLock) {
    void wakeLock.release().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Could not release the screen wake lock.'
      drivingStatus.textContent = message
    })
    wakeLock = null
  }
  initializationReject?.(new Error('Driving Mode was stopped while models were loading.'))
  initializationResolve = null
  initializationReject = null
  if (initializationTimeout !== null) window.clearTimeout(initializationTimeout)
  initializationTimeout = null
  visionWorker?.terminate()
  visionWorker = null
  availableModels = []
  modelLoadErrors = []
  workerBusy = false
  latestDetections.clear()
  clearHazardOverlay()
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  if (hazardAlertTimeout !== null) window.clearTimeout(hazardAlertTimeout)
  hazardAlertTimeout = null
  hazardAlert.classList.remove('is-active')
  roadHazards = []
  latestRoadPosition = null
  lastHazardLookupPosition = null
  roadHazardAlertedAt.clear()
  classAlertedAt.clear()
  roadHazardStatus.textContent = locationLookupEnabled
    ? 'Driving Mode is off. Map lookup remains enabled for this page session.'
    : 'Mapped speed-bump lookup is off. No GPS coordinates are sent to OpenStreetMap.'
  impactStatus.textContent = 'Possible-impact alerts are off. Start Driving Mode with motion permission and GPS to use them.'
  drivingStatus.textContent = 'Driving Mode is off. Start it only after mounting the phone securely.'
  latestGpsFixAt = 0
  latestGpsAccuracyMeters = null
  lastImpactStatusHoldUntil = 0
  lastPossibleImpact = null
  roadImpactDetector.reset()
  updateVisionLoop()
  if (stopCameraToo && cameraStream) stopCamera()
}

drivingToggle.addEventListener('click', () => {
  if (drivingModeActive) {
    stopDrivingMode()
  } else {
    void startDrivingMode().catch((error: unknown) => {
      drivingToggle.disabled = false
      drivingStatus.textContent =
        error instanceof Error ? error.message : 'Could not display the Driving Mode safety notice.'
    })
  }
})

function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) {
    drivingStatus.textContent = 'Offline app caching is unsupported. First use downloads about 31 MiB of models plus the ~14 MiB runtime.'
    return
  }
  navigator.serviceWorker.addEventListener(
    'message',
    (event: MessageEvent<{ type?: string; message?: string }>) => {
      if (event.data.type === 'model-cache-error') {
        drivingStatus.textContent = event.data.message ?? 'A model could not be cached for offline use.'
      }
    },
  )
  const appBaseUrl = new URL(import.meta.env.BASE_URL, window.location.origin)
  void navigator.serviceWorker
    .register(new URL('sw.js', appBaseUrl).href, { scope: import.meta.env.BASE_URL })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Service worker registration failed.'
      drivingStatus.textContent = `Offline caching could not be enabled: ${message}`
    })
}

registerServiceWorker()

function clearVisionOverlay(): void {
  visionContext?.clearRect(0, 0, visionOverlay.width, visionOverlay.height)
}

function drawLaneAssistFilter(pixels: Uint8ClampedArray, width: number, height: number): void {
  if (!visionContext) return

  if (visionOverlay.width !== width || visionOverlay.height !== height) {
    visionOverlay.width = width
    visionOverlay.height = height
  }
  const output = visionContext.createImageData(width, height)
  output.data.set(applyEdgeAssistFilter(pixels, width, height))
  visionContext.putImageData(output, 0, 0)
}

function drawCameraFrame(context: CanvasRenderingContext2D, width: number, height: number): void {
  const sourceWidth = cameraFeed.videoWidth
  const sourceHeight = cameraFeed.videoHeight
  const targetAspect = width / height
  const sourceAspect = sourceWidth / sourceHeight
  let sourceX = 0
  let sourceY = 0
  let cropWidth = sourceWidth
  let cropHeight = sourceHeight

  if (sourceAspect > targetAspect) {
    cropWidth = sourceHeight * targetAspect
    sourceX = (sourceWidth - cropWidth) / 2
  } else if (sourceAspect < targetAspect) {
    cropHeight = sourceWidth / targetAspect
    sourceY = (sourceHeight - cropHeight) / 2
  }

  context.drawImage(
    cameraFeed,
    sourceX,
    sourceY,
    cropWidth,
    cropHeight,
    0,
    0,
    width,
    height,
  )
}

function updateVisionLoop(): void {
  const needsLocalAnalysis = selectedViewMode === 'lane'
  const needsModelAnalysis = drivingModeActive && availableModels.length > 0
  const shouldRun =
    cameraStream !== null &&
    detectionContext !== null &&
    (needsModelAnalysis ||
      (needsLocalAnalysis && (selectedViewMode !== 'lane' || visionContext !== null)))

  if (shouldRun && detectionFrameId === null) {
    lastFrameAnalysis = 0
    detectionFrameId = window.requestAnimationFrame(scanCameraFrame)
  } else if (!shouldRun && detectionFrameId !== null) {
    window.cancelAnimationFrame(detectionFrameId)
    detectionFrameId = null
    clearVisionOverlay()
  }
}

function scanCameraFrame(timestamp: number): void {
  const needsLocalAnalysis = selectedViewMode === 'lane'
  const needsModelAnalysis = drivingModeActive && availableModels.length > 0
  if (!cameraStream || (!needsLocalAnalysis && !needsModelAnalysis)) {
    detectionFrameId = null
    clearVisionOverlay()
    return
  }
  if (!cameraFrame.clientWidth || !cameraFrame.clientHeight) {
    detectionFrameId = window.requestAnimationFrame(scanCameraFrame)
    return
  }

  const localInterval = 120
  const localAnalysisDue = needsLocalAnalysis && timestamp - lastFrameAnalysis >= localInterval
  const modelAnalysisDue =
    needsModelAnalysis &&
    !workerBusy &&
    timestamp - inferenceLastRequestedAt >= inferenceIntervalMs
  if (detectionContext && cameraFeed.readyState >= 2 && (localAnalysisDue || modelAnalysisDue)) {
    const width = selectedViewMode === 'lane' ? 480 : 320
    const height = Math.max(
      1,
      Math.round((width * cameraFrame.clientHeight) / cameraFrame.clientWidth),
    )
    detectionCanvas.width = width
    detectionCanvas.height = height
    drawCameraFrame(detectionContext, width, height)
    const pixels = detectionContext.getImageData(0, 0, width, height).data
    if (localAnalysisDue && selectedViewMode === 'lane') {
      drawLaneAssistFilter(pixels, width, height)
    } else if (localAnalysisDue) {
      clearVisionOverlay()
    }
    if (localAnalysisDue) lastFrameAnalysis = timestamp
    if (modelAnalysisDue) sendVisionFrame(pixels, width, height, timestamp)
  }

  detectionFrameId = window.requestAnimationFrame(scanCameraFrame)
}

document.querySelector<HTMLButtonElement>('#voice-test')?.addEventListener('click', () => {
  if (!('speechSynthesis' in window)) {
    voiceStatus.textContent = 'Speech output is not supported in this browser.'
    return
  }
  window.speechSynthesis.cancel()
  const announcement = new SpeechSynthesisUtterance('Roadwise voice test. Please keep your attention on the road.')
  announcement.rate = 0.95
  announcement.onend = () => {
    voiceStatus.textContent = 'Voice test complete. Driving Mode alerts are experimental.'
  }
  announcement.onerror = () => {
    voiceStatus.textContent = 'Voice playback failed. Check your device audio settings.'
  }
  voiceStatus.textContent = 'Playing a test announcement…'
  window.speechSynthesis.speak(announcement)
})

window.addEventListener('pagehide', () => {
  stopCamera('Camera stopped when leaving the page.')
  stopSensors()
})

void requestSafetyConfirmation('entry').catch((error: unknown) => {
  drivingStatus.textContent =
    error instanceof Error ? error.message : 'Could not display the Roadwise safety notice.'
})
