import { describe, expect, it } from "vitest"
import {
  MARQUEE_ACCELERATION,
  MARQUEE_FAST_PX_PER_SECOND,
  MARQUEE_SLOW_PX_PER_SECOND,
  approachVelocity,
  copiesFor,
  createMarqueeClock,
  frameDelta,
  integrateMarquee,
  wrapOffset,
  type MarqueeSample,
} from "./marqueeMotion"

const VIEWPORTS = [1440, 1280, 1366, 768, 390, 320]

function fakeFrames() {
  let nextId = 1
  const queue = new Map<number, (time: number) => void>()
  return {
    request(callback: (time: number) => void) {
      const id = nextId++
      queue.set(id, callback)
      return id
    },
    cancel(id: number) {
      queue.delete(id)
    },
    flush(time: number) {
      const jobs = [...queue.entries()]
      queue.clear()
      for (const [, callback] of jobs) callback(time)
    },
    get pending() {
      return queue.size
    },
  }
}

describe("marquee motion", () => {
  it("keeps the slow and fast speeds", () => {
    expect(MARQUEE_SLOW_PX_PER_SECOND).toBe(26)
    expect(MARQUEE_FAST_PX_PER_SECOND).toBe(105)
  })

  it("covers every supported viewport with a repeated segment", () => {
    for (const width of VIEWPORTS) {
      for (const period of [180, 420, 860, 1500]) {
        const copies = copiesFor(width, period)
        expect(copies).toBeGreaterThanOrEqual(2)
        expect(copies * period).toBeGreaterThanOrEqual(width + period)
      }
    }
  })

  it("drops an inactive-tab gap and caps a long frame", () => {
    expect(frameDelta(1 / 60)).toBeCloseTo(1 / 60)
    expect(frameDelta(0.2)).toBe(0.05)
    expect(frameDelta(3)).toBe(0)
    expect(frameDelta(0)).toBe(0)
    expect(frameDelta(-1)).toBe(0)
    expect(frameDelta(Number.NaN)).toBe(0)
  })

  it("approaches a target velocity without overshooting", () => {
    expect(approachVelocity(0, -26, 0.5)).toBe(-26)
    expect(approachVelocity(0, 105, 0.25)).toBeCloseTo(MARQUEE_ACCELERATION * 0.25)
    expect(approachVelocity(-105, -26, 2)).toBe(-26)
    expect(approachVelocity(26, 0, 0.1)).toBeCloseTo(26 - MARQUEE_ACCELERATION * 0.1)
  })

  it("wraps leftward travel into one segment without a seam", () => {
    expect(wrapOffset(0, 200, "left")).toBe(0)
    expect(wrapOffset(-200, 200, "left")).toBe(0)
    expect(wrapOffset(-36, 200, "left")).toBeCloseTo(-36)
    expect(wrapOffset(-236, 200, "left")).toBeCloseTo(-36)
    expect(wrapOffset(-36 - 200, 200, "left")).toBeCloseTo(wrapOffset(-36, 200, "left"))
  })

  it("wraps rightward travel into one segment without a seam", () => {
    expect(wrapOffset(0, 200, "right")).toBe(-200)
    expect(wrapOffset(-200, 200, "right")).toBe(-200)
    expect(wrapOffset(-36, 200, "right")).toBeCloseTo(-36)
    expect(wrapOffset(12, 200, "right")).toBeCloseTo(-188)
    expect(wrapOffset(-36 + 200, 200, "right")).toBeCloseTo(wrapOffset(-36, 200, "right"))
  })

  it("moves yesterday left and tomorrow right at the same speed", () => {
    const period = 5000
    const dt = 1
    const left = integrateMarquee({ offset: -80, velocity: -26 }, dt, "left", 26, period)
    const right = integrateMarquee({ offset: -80, velocity: 26 }, dt, "right", 26, period)
    expect(left.velocity).toBe(-26)
    expect(right.velocity).toBe(26)
    expect(left.offset).toBeCloseTo(-106)
    expect(right.offset).toBeCloseTo(-54)
    expect(Math.abs(left.velocity)).toBe(Math.abs(right.velocity))
  })

  it("ramps from rest to the slow speed and then holds that velocity", () => {
    let state: MarqueeSample = { offset: 0, velocity: 0 }
    const period = 10000
    const dt = 1 / 240
    let time = 0
    while (time < 0.5 - dt / 2) {
      state = integrateMarquee(state, dt, "left", MARQUEE_SLOW_PX_PER_SECOND, period)
      time += dt
      expect(Math.abs(state.velocity)).toBeLessThanOrEqual(MARQUEE_SLOW_PX_PER_SECOND + 1e-6)
    }
    expect(state.velocity).toBeCloseTo(-MARQUEE_SLOW_PX_PER_SECOND, 4)
    expect(state.offset).toBeCloseTo(-6.5, 2)
    const marked = state.offset
    state = integrateMarquee(state, 1, "left", MARQUEE_SLOW_PX_PER_SECOND, period)
    expect(state.velocity).toBe(-MARQUEE_SLOW_PX_PER_SECOND)
    expect(state.offset).toBeCloseTo(marked - MARQUEE_SLOW_PX_PER_SECOND, 4)
  })

  it("changes speed without returning the text to its start", () => {
    const period = 4000
    const started = integrateMarquee({ offset: -120.5, velocity: -26 }, 0.2, "left", 105, period)
    expect(started.offset).not.toBe(0)
    expect(started.offset).not.toBe(-120.5)
    expect(started.offset).toBeLessThan(-120.5)
    expect(started.velocity).toBeLessThan(-26)
    expect(started.velocity).toBeGreaterThan(-105)
    const arrived = integrateMarquee(started, 2, "left", 105, period)
    expect(arrived.velocity).toBe(-105)
    expect(arrived.offset).not.toBe(0)
  })

  it("decelerates to a pause and resumes from the same place", () => {
    let state: MarqueeSample = { offset: -80, velocity: -26 }
    const period = 5000
    const dt = 1 / 120
    for (let step = 0; step < 80; step += 1) {
      state = integrateMarquee(state, dt, "left", 0, period)
    }
    expect(state.velocity).toBe(0)
    const held = state.offset
    expect(held).not.toBe(0)
    state = integrateMarquee(state, 0.5, "left", 0, period)
    expect(state.offset).toBeCloseTo(held, 6)
    state = integrateMarquee(state, 1 / 60, "left", 26, period)
    expect(state.velocity).toBeLessThan(0)
    expect(state.offset).toBeCloseTo(held, 1)
    expect(state.offset).not.toBe(0)
  })

  it("keeps one loop and preserves position across a speed change and a hidden tab", () => {
    const frames = fakeFrames()
    let time = 1000
    const clock = createMarqueeClock({
      requestFrame: frames.request,
      cancelFrame: frames.cancel,
      now: () => time,
      watchVisibility: false,
    })
    const yesterday = { style: { transform: "" } }
    const tomorrow = { style: { transform: "" } }
    const left = clock.attach("left", yesterday)
    const right = clock.attach("right", tomorrow)
    expect(frames.pending).toBe(1)
    expect(clock.pendingFrame).not.toBe(0)

    left.setPeriod(500)
    right.setPeriod(500)
    expect(left.offset).toBe(0)
    expect(right.offset).toBe(-500)

    for (let step = 0; step < 45; step += 1) {
      time += 1000 / 60
      frames.flush(time)
    }
    expect(frames.pending).toBe(1)
    expect(left.velocity).toBeCloseTo(-26, 4)
    expect(right.velocity).toBeCloseTo(26, 4)
    const leftAtSpeed = left.offset
    const rightAtSpeed = right.offset

    clock.setTargetSpeed(MARQUEE_FAST_PX_PER_SECOND)
    expect(left.offset).toBe(leftAtSpeed)
    expect(right.offset).toBe(rightAtSpeed)
    time += 1000 / 60
    frames.flush(time)
    expect(left.offset).not.toBe(0)
    expect(left.offset).not.toBe(leftAtSpeed)
    expect(Math.abs(left.velocity)).toBeGreaterThan(26)
    expect(Math.abs(right.velocity)).toBeGreaterThan(26)
    expect(frames.pending).toBe(1)

    const beforeGap = left.offset
    time += 5000
    frames.flush(time)
    expect(left.offset).toBeCloseTo(beforeGap, 5)
    time += 1000 / 60
    frames.flush(time)
    expect(left.offset).not.toBeCloseTo(beforeGap, 2)

    left.detach()
    expect(clock.size).toBe(1)
    expect(frames.pending).toBe(1)
    right.detach()
    expect(clock.size).toBe(0)
    expect(frames.pending).toBe(0)
    expect(clock.pendingFrame).toBe(0)
  })
})
