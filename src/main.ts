import './style.css'
import { findCrosswalkStripePattern } from './crosswalk'
import { applyEdgeAssistFilter } from './edge-filter'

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
            <div id="crosswalk-box" aria-hidden="true"></div>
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
              <span id="hazard-alert-text">HAZARD DETECTION OFF</span>
            </div>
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
            </div>
            <button id="detection-toggle" class="button button-secondary" type="button">Start crossing scan</button>
          </div>
          <p id="camera-message" class="inline-message" role="status">Camera is off. Start it when the phone is safely mounted.</p>
          <p id="view-mode-note" class="fine-print">Natural camera preview. No visual enhancement is applied.</p>
          <p id="lane-status" class="inline-message" role="status" hidden></p>
          <div class="hazard-test-panel" aria-label="Hazard detection test symbols">
            <div class="hazard-test-heading">
              <span>LIVE SYMBOL TEST</span>
              <small>Test alert only; not camera detection</small>
            </div>
            <div class="hazard-test-controls">
              <button type="button" class="hazard-test-button" data-hazard="Pothole detected ahead">
                <span aria-hidden="true">⌁</span> Pothole
              </button>
              <button type="button" class="hazard-test-button" data-hazard="Speed breaker detected ahead">
                <span aria-hidden="true">⌃</span> Speed breaker
              </button>
              <button type="button" class="hazard-test-button" data-hazard="Stop road sign detected">
                <span aria-hidden="true">!</span> Road sign
              </button>
            </div>
          </div>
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
              <strong>Experimental camera assists</strong>
              <p id="detection-status">Fog and night modes are visual adjustments. Lane Vision Assist highlights image edges; it does not identify lane boundaries.</p>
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
            <h2>Assistance we’re working toward</h2>
          </div>
          <span class="section-caption">Other hazard and sign detection needs validated on-device models.</span>
        </div>
        <div class="feature-grid">
          <article class="feature-card">
            <span class="feature-symbol pothole-symbol" aria-hidden="true">⌁</span>
            <div><h3>Potholes</h3><p>Road-surface hazard alerts</p></div>
            <span class="feature-state">PLANNED</span>
          </article>
          <article class="feature-card">
            <span class="feature-symbol bump-symbol" aria-hidden="true">⌃</span>
            <div><h3>Speed breakers</h3><p>Marked and unmarked</p></div>
            <span class="feature-state">PLANNED</span>
          </article>
          <article class="feature-card">
            <span class="feature-symbol sign-symbol" aria-hidden="true">!</span>
            <div><h3>Indian road signs</h3><p>Warnings, limits, and directions</p></div>
            <span class="feature-state">PLANNED</span>
          </article>
        </div>
      </section>

      <div class="safety-note">
        <span class="safety-icon" aria-hidden="true">i</span>
        <p><strong>Drive with care.</strong> The experimental stripe scan can miss or falsely flag a crossing and is not a safety system. Keep your phone mounted, obey road signs, and never interact with the screen while driving.</p>
      </div>
    </main>
    <footer><span>ROADWISE <span class="footer-dot">•</span> BUILT FOR MOBILE WEB</span><span>YOUR CAMERA STAYS ON THIS DEVICE</span></footer>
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
const gpsSpeed = requireElement<HTMLElement>('#gps-speed')
const motionReading = requireElement<HTMLElement>('#motion-reading')
const voiceStatus = requireElement<HTMLSpanElement>('#voice-status')
const detectionToggle = requireElement<HTMLButtonElement>('#detection-toggle')
const detectionStatus = requireElement<HTMLElement>('#detection-status')
const hazardAlert = requireElement<HTMLDivElement>('#hazard-alert')
const hazardAlertText = requireElement<HTMLElement>('#hazard-alert-text')
const detectionCanvas = requireElement<HTMLCanvasElement>('#detection-canvas')
const detectionContext = detectionCanvas.getContext('2d', { willReadFrequently: true })
const visionOverlay = requireElement<HTMLCanvasElement>('#vision-overlay')
const visionContext = visionOverlay.getContext('2d')
const laneStatus = requireElement<HTMLParagraphElement>('#lane-status')

let cameraStream: MediaStream | null = null
let locationWatchId: number | null = null
let motionEnabled = false
let hazardDetectionEnabled = false
let detectionFrameId: number | null = null
let lastFrameAnalysis = 0
let crosswalkPatternHits = 0
let selectedViewMode = 'natural'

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
  cameraStream?.getTracks().forEach((track) => track.stop())
  cameraStream = null
  cameraFeed.srcObject = null
  stopHazardDetection()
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
    void startCamera()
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
}

const viewModeNotes: Record<string, string> = {
  natural: 'Natural camera preview. No visual enhancement is applied.',
  fog: 'Fog Vision Assist adjusts contrast and brightness only; it cannot reveal obscured detail.',
  lane: 'Lane Vision Assist highlights image edges for visual contrast. It does not detect lanes or provide steering guidance.',
  night: 'Night Vision Assist boosts brightness and contrast; it is not true night vision.',
}

function updateCameraPreviewMode(): void {
  cameraFeed.classList.toggle('view-fog-assist', selectedViewMode === 'fog')
  cameraFeed.classList.toggle('view-lane-assist', selectedViewMode === 'lane')
  cameraFeed.classList.toggle('view-night-assist', selectedViewMode === 'night')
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

function stopSensors(): void {
  if (locationWatchId !== null) {
    navigator.geolocation.clearWatch(locationWatchId)
    locationWatchId = null
  }
  if (motionEnabled) {
    window.removeEventListener('devicemotion', handleDeviceMotion)
    motionEnabled = false
  }
  gpsSpeed.innerHTML = '-- <small>km/h</small>'
  motionReading.innerHTML = '-- <small>m/s²</small>'
  setSensorStatus('Phone sensors are off. No location or sensor readings are being used.')
}

function handleDeviceMotion(event: DeviceMotionEvent): void {
  const acceleration = event.acceleration
  if (!acceleration || acceleration.x === null || acceleration.y === null || acceleration.z === null) {
    motionReading.innerHTML = '-- <small>m/s²</small>'
    return
  }
  const magnitude = Math.hypot(acceleration.x, acceleration.y, acceleration.z)
  motionReading.innerHTML = `${magnitude.toFixed(1)} <small>m/s²</small>`
}

function startLocation(): boolean {
  if (!navigator.geolocation) {
    setSensorStatus('GPS is not available in this browser. Motion sensor permission can still be enabled.')
    return false
  }

  locationWatchId = navigator.geolocation.watchPosition(
    (position) => {
      const speed = position.coords.speed
      gpsSpeed.innerHTML =
        speed === null ? '-- <small>km/h</small>' : `${Math.round(speed * 3.6)} <small>km/h</small>`
      setSensorStatus(`GPS active · accuracy ±${Math.round(position.coords.accuracy)} m. Location is not stored.`)
    },
    (error) => {
      locationWatchId = null
      const message =
        error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Motion sensing may still be available.'
          : error.code === error.POSITION_UNAVAILABLE
            ? 'GPS position is unavailable right now. Motion sensing may still be available.'
            : 'GPS request timed out. Motion sensing may still be available.'
      setSensorStatus(message)
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
  )
  return true
}

async function startSensors(): Promise<void> {
  let motionStarted = false
  const motionDevice = window.DeviceMotionEvent as
    | (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> })
    | undefined

  if (!motionDevice) {
    setSensorStatus('Motion sensing is not supported here. Checking GPS availability.')
  } else {
    try {
      const permission = motionDevice.requestPermission ? await motionDevice.requestPermission() : 'granted'
      if (permission === 'granted') {
        window.addEventListener('devicemotion', handleDeviceMotion)
        motionEnabled = true
        motionStarted = true
      }
    } catch {
      setSensorStatus('Motion permission was not granted. Checking GPS availability.')
    }
  }

  const locationStarted = startLocation()
  if (motionStarted && locationStarted) {
    setSensorStatus('GPS and motion active. Readings are approximate, not hazard detections.')
  } else if (motionStarted) {
    setSensorStatus('Motion active. Readings are approximate, not hazard detections.')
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

function announceHazard(label: string): void {
  hazardAlert.classList.add('is-active')
  hazardAlertText.textContent = label.toUpperCase()

  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel()
    const announcement = new SpeechSynthesisUtterance(label)
    announcement.rate = 0.95
    window.speechSynthesis.speak(announcement)
  }
}

function setCrosswalkCandidate(pattern: ReturnType<typeof findCrosswalkStripePattern>): void {
  crosswalkPatternHits = pattern
    ? Math.min(crosswalkPatternHits + 1, 5)
    : Math.max(crosswalkPatternHits - 1, 0)

  if (pattern && crosswalkPatternHits >= 3) {
    const width = detectionCanvas.width
    const height = detectionCanvas.height
    const box = requireElement<HTMLDivElement>('#crosswalk-box')
    box.style.left = `${(pattern.left / width) * 100}%`
    box.style.top = `${(pattern.top / height) * 100}%`
    box.style.width = `${((pattern.right - pattern.left) / width) * 100}%`
    box.style.height = `${((pattern.bottom - pattern.top) / height) * 100}%`
    box.classList.add('is-visible')
    hazardAlert.classList.remove('is-monitoring')
    hazardAlert.classList.add('is-candidate')
    hazardAlertText.textContent = 'POSSIBLE ZEBRA CROSSING · NOT CONFIRMED'
  } else if (crosswalkPatternHits === 0) {
    requireElement<HTMLDivElement>('#crosswalk-box').classList.remove('is-visible')
    hazardAlert.classList.remove('is-candidate')
    hazardAlert.classList.toggle('is-monitoring', hazardDetectionEnabled)
    hazardAlertText.textContent = hazardDetectionEnabled
      ? 'SCANNING FOR ROAD STRIPE PATTERNS'
      : 'HAZARD DETECTION OFF'
  }
}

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
  const shouldRun =
    cameraStream !== null &&
    detectionContext !== null &&
    (hazardDetectionEnabled ||
      (selectedViewMode === 'lane' && visionContext !== null))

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
  if (!cameraStream || (!hazardDetectionEnabled && selectedViewMode !== 'lane')) {
    detectionFrameId = null
    clearVisionOverlay()
    return
  }

  if (
    detectionContext &&
    cameraFeed.readyState >= 2 &&
    timestamp - lastFrameAnalysis >= (selectedViewMode === 'lane' ? 120 : 250)
  ) {
    const width = selectedViewMode === 'lane' ? 320 : 160
    const height = Math.max(
      1,
      Math.round((width * cameraFrame.clientHeight) / cameraFrame.clientWidth),
    )
    detectionCanvas.width = width
    detectionCanvas.height = height
    drawCameraFrame(detectionContext, width, height)
    const pixels = detectionContext.getImageData(0, 0, width, height).data
    if (hazardDetectionEnabled) {
      const pattern = findCrosswalkStripePattern(pixels, width, height)
      setCrosswalkCandidate(pattern)
    }
    if (selectedViewMode === 'lane') {
      drawLaneAssistFilter(pixels, width, height)
    } else {
      clearVisionOverlay()
    }
    lastFrameAnalysis = timestamp
  }

  detectionFrameId = window.requestAnimationFrame(scanCameraFrame)
}

async function startHazardDetection(): Promise<void> {
  detectionToggle.disabled = true

  if (!cameraStream) {
    await startCamera()
  }

  if (!cameraStream) {
    cameraMessage.textContent = 'Camera permission is required to start the crossing scan.'
    detectionToggle.disabled = false
    return
  }

  if (!detectionContext) {
    detectionStatus.textContent = 'Canvas image processing is unavailable in this browser.'
    detectionToggle.disabled = false
    return
  }

  hazardDetectionEnabled = true
  detectionToggle.textContent = 'Stop crossing scan'
  detectionToggle.disabled = false
  detectionStatus.textContent =
    'Experimental image processing only. Possible-crossing cues are not confirmed detections.'
  crosswalkPatternHits = 0
  lastFrameAnalysis = 0
  hazardAlert.classList.remove('is-active')
  hazardAlert.classList.remove('is-candidate')
  hazardAlertText.textContent = 'SCANNING FOR ROAD STRIPE PATTERNS'
  hazardAlert.classList.add('is-monitoring')
  updateVisionLoop()
}

function stopHazardDetection(): void {
  hazardDetectionEnabled = false
  detectionToggle.textContent = 'Start crossing scan'
  detectionStatus.textContent =
    'Fog and night modes are visual adjustments. Lane Vision Assist highlights image edges; it does not identify lane boundaries.'
  hazardAlert.classList.remove('is-active', 'is-monitoring', 'is-candidate')
  hazardAlertText.textContent = 'HAZARD DETECTION OFF'
  requireElement<HTMLDivElement>('#crosswalk-box').classList.remove('is-visible')
  crosswalkPatternHits = 0
  updateVisionLoop()
}

detectionToggle.addEventListener('click', () => {
  if (hazardDetectionEnabled) {
    stopHazardDetection()
  } else {
    void startHazardDetection()
  }
})

document.querySelectorAll<HTMLButtonElement>('[data-hazard]').forEach((button) => {
  button.addEventListener('click', () => {
    const label = button.dataset.hazard
    if (!label) return

    announceHazard(label)
    document.querySelectorAll<HTMLButtonElement>('[data-hazard]').forEach((control) => {
      control.classList.remove('is-testing')
    })
    button.classList.add('is-testing')
    window.setTimeout(() => button.classList.remove('is-testing'), 1800)
  })
})

document.querySelector<HTMLButtonElement>('#voice-test')?.addEventListener('click', () => {
  if (!('speechSynthesis' in window)) {
    voiceStatus.textContent = 'Speech output is not supported in this browser.'
    return
  }
  window.speechSynthesis.cancel()
  const announcement = new SpeechSynthesisUtterance('Roadwise voice test. Please keep your attention on the road.')
  announcement.rate = 0.95
  announcement.onend = () => {
    voiceStatus.textContent = 'Voice test complete. Automatic alerts are not connected.'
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
