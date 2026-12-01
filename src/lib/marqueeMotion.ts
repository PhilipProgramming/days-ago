export const MARQUEE_SLOW_PX_PER_SECOND = 26
export const MARQUEE_FAST_PX_PER_SECOND = 105
export const MARQUEE_ACCELERATION = 52
export const MARQUEE_MAX_FRAME_SECONDS = 0.05
export const MARQUEE_DISCARD_FRAME_SECONDS = 0.25

export type MarqueeDirection = "left" | "right"

export type MarqueeSample = {
  offset: number
  velocity: number
}

export type MarqueeMover = {
  style: { transform: string }
}

type ClockOptions = {
  requestFrame?: (callback: (time: number) => void) => number
  cancelFrame?: (id: number) => void
  now?: () => number
  watchVisibility?: boolean
}

type Track = {
  direction: MarqueeDirection
  offset: number
  velocity: number
  period: number
  element: MarqueeMover | null
}

export type MarqueeBinding = {
  readonly offset: number
  readonly velocity: number
  setPeriod: (period: number) => void
  detach: () => void
}

export function copiesFor(trackWidth: number, period: number): number {
  if (!(trackWidth > 0) || !(period > 0)) return 2
  return Math.ceil(trackWidth / period) + 2
}

export function frameDelta(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0
  if (seconds > MARQUEE_DISCARD_FRAME_SECONDS) return 0
  return Math.min(seconds, MARQUEE_MAX_FRAME_SECONDS)
}

export function signedSpeed(direction: MarqueeDirection, speed: number): number {
  const magnitude = Math.abs(speed)
  if (magnitude === 0) return 0
  return direction === "left" ? -magnitude : magnitude
}

export function approachVelocity(
  velocity: number,
  target: number,
  dt: number,
  acceleration = MARQUEE_ACCELERATION,
): number {
  if (!(dt > 0) || !Number.isFinite(velocity) || !Number.isFinite(target)) return velocity
  const delta = target - velocity
  const maxStep = Math.abs(acceleration) * dt
  if (Math.abs(delta) <= maxStep) return target
  return velocity + Math.sign(delta) * maxStep
}

export function wrapOffset(offset: number, period: number, direction: MarqueeDirection): number {
  if (!(period > 0) || !Number.isFinite(offset)) return direction === "right" ? -period : 0
  const positive = ((offset % period) + period) % period
  if (direction === "left") return positive === 0 ? 0 : positive - period
  return positive === 0 ? -period : positive - period
}

export function integrateMarquee(
  state: MarqueeSample,
  dt: number,
  direction: MarqueeDirection,
  targetSpeed: number,
  period: number,
): MarqueeSample {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0
  const velocity = approachVelocity(state.velocity, signedSpeed(direction, targetSpeed), safeDt)
  if (!(period > 0)) return { offset: state.offset, velocity }
  const travelled = ((state.velocity + velocity) / 2) * safeDt
  return {
    offset: wrapOffset(state.offset + travelled, period, direction),
    velocity,
  }
}

function applyTransform(track: Track) {
  if (!track.element) return
  track.element.style.transform = `translate3d(${track.offset}px, 0, 0)`
}

export function createMarqueeClock(options: ClockOptions = {}) {
  const requestFrame = options.requestFrame ?? requestAnimationFrame
  const cancelFrame = options.cancelFrame ?? cancelAnimationFrame
  const now = options.now ?? (() => performance.now())
  const watchVisibility = options.watchVisibility ?? typeof document !== "undefined"
  const tracks = new Set<Track>()
  let targetSpeed = MARQUEE_SLOW_PX_PER_SECOND
  let paused = false
  let frame = 0
  let last = 0
  let suspended = false

  function schedule() {
    if (frame !== 0 || tracks.size === 0 || suspended) return
    frame = requestFrame(tick)
  }

  function tick(time: number) {
    frame = 0
    const dt = frameDelta((time - last) / 1000)
    last = time
    const speed = paused ? 0 : targetSpeed
    for (const track of tracks) {
      const next = integrateMarquee(track, dt, track.direction, speed, track.period)
      track.offset = next.offset
      track.velocity = next.velocity
      applyTransform(track)
    }
    schedule()
  }

  function onVisibility() {
    if (typeof document === "undefined") return
    if (document.hidden) {
      if (frame !== 0) cancelFrame(frame)
      frame = 0
      suspended = true
      return
    }
    if (!suspended) return
    suspended = false
    last = now()
    schedule()
  }

  if (watchVisibility) document.addEventListener("visibilitychange", onVisibility)

  return {
    get targetSpeed() {
      return targetSpeed
    },
    get paused() {
      return paused
    },
    get size() {
      return tracks.size
    },
    get pendingFrame() {
      return frame
    },
    setTargetSpeed(speed: number) {
      if (!Number.isFinite(speed) || speed <= 0) return
      targetSpeed = speed
    },
    pause() {
      paused = true
    },
    resume() {
      paused = false
    },
    attach(direction: MarqueeDirection, element: MarqueeMover): MarqueeBinding {
      const track: Track = { direction, offset: 0, velocity: 0, period: 0, element }
      tracks.add(track)
      if (tracks.size === 1) last = now()
      schedule()
      return {
        get offset() {
          return track.offset
        },
        get velocity() {
          return track.velocity
        },
        setPeriod(period: number) {
          if (!Number.isFinite(period) || period <= 0) return
          const first = track.period === 0
          track.period = period
          track.offset = first
            ? direction === "right" ? -period : 0
            : wrapOffset(track.offset, period, direction)
          applyTransform(track)
        },
        detach() {
          tracks.delete(track)
          track.element = null
          if (tracks.size === 0 && frame !== 0) {
            cancelFrame(frame)
            frame = 0
          }
        },
      }
    },
  }
}

export type MarqueeClock = ReturnType<typeof createMarqueeClock>

let shared: MarqueeClock | undefined

export function marqueeClock(): MarqueeClock {
  shared ??= createMarqueeClock()
  return shared
}
