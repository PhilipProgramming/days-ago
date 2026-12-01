import { describe, expect, it } from "vitest"
import { createMarqueeClock } from "./marqueeMotion"
import {
  INITIAL_GATE,
  INITIAL_SPEED,
  activateFast,
  applyPointer,
  clearHover,
  discardFastActivations,
  expireFastActivations,
  ignoreEmulatedMouse,
  motionTarget,
  runningSpeed,
  selectSpeed,
  type SpeedState,
} from "./marqueeSpeed"

function frames() {
  let nextId = 1
  let time = 0
  const queue = new Map<number, (now: number) => void>()
  return {
    request(callback: (now: number) => void) {
      const id = nextId++
      queue.set(id, callback)
      return id
    },
    cancel(id: number) {
      queue.delete(id)
    },
    now: () => time,
    flush(ms: number) {
      time += ms
      const jobs = [...queue.values()]
      queue.clear()
      for (const callback of jobs) callback(time)
    },
  }
}

describe("marquee speed controls", () => {
  it("starts on the slow speed with nothing hovered or paused", () => {
    expect(INITIAL_SPEED).toEqual({ speed: "slow", hovering: false, paused: false })
    expect(runningSpeed(INITIAL_SPEED)).toBe(26)
    expect(motionTarget(INITIAL_SPEED, false)).toBe(26)
  })

  it("keeps exactly one speed selected", () => {
    const fast = selectSpeed(INITIAL_SPEED, "fast")
    expect(fast.speed).toBe("fast")
    expect(selectSpeed(fast, "fast")).toBe(fast)
    expect(selectSpeed(fast, "slow").speed).toBe("slow")
    expect(selectSpeed(INITIAL_SPEED, "slow")).toBe(INITIAL_SPEED)
  })

  it("inverts the selected speed only while the pointer is over the display", () => {
    const cases: Array<[SpeedState["speed"], boolean, number]> = [
      ["slow", false, 26],
      ["slow", true, 105],
      ["fast", false, 105],
      ["fast", true, 26],
    ]
    for (const [speed, hovering, expected] of cases) {
      expect(runningSpeed({ speed, hovering, paused: false })).toBe(expected)
    }
  })

  it("recomputes the inverted speed when the selection changes during a hover", () => {
    const hovered = applyPointer(INITIAL_SPEED, "enter", "mouse")
    expect(runningSpeed(hovered)).toBe(105)
    const changed = selectSpeed(hovered, "fast")
    expect(changed.hovering).toBe(true)
    expect(changed.speed).toBe("fast")
    expect(runningSpeed(changed)).toBe(26)
  })

  it("follows rapid pointer entry and exit without retaining hover", () => {
    const phases = ["enter", "leave", "enter", "leave", "enter"] as const
    let state = INITIAL_SPEED
    const speeds = [runningSpeed(state)]
    for (const phase of phases) {
      state = applyPointer(state, phase, "mouse")
      speeds.push(runningSpeed(state))
    }
    expect(speeds).toEqual([26, 105, 26, 105, 26, 105])
    expect(state.speed).toBe("slow")
  })

  it("ignores touch and pen, and the mouse events that follow a touch", () => {
    expect(applyPointer(INITIAL_SPEED, "enter", "touch")).toBe(INITIAL_SPEED)
    expect(applyPointer(INITIAL_SPEED, "enter", "pen")).toBe(INITIAL_SPEED)
    const hovered = applyPointer(INITIAL_SPEED, "enter", "mouse")
    expect(applyPointer(hovered, "enter", "touch").hovering).toBe(false)
    expect(applyPointer(hovered, "cancel", "touch").hovering).toBe(false)
    expect(applyPointer(hovered, "leave", "touch")).toBe(hovered)
    expect(ignoreEmulatedMouse(0)).toBe(true)
    expect(ignoreEmulatedMouse(799)).toBe(true)
    expect(ignoreEmulatedMouse(800)).toBe(false)
  })

  it("lets pause and reduced motion override speed and hover", () => {
    const moving = { speed: "fast" as const, hovering: true, paused: false }
    expect(motionTarget(moving, false)).toBe(26)
    expect(motionTarget({ ...moving, paused: true }, false)).toBe(0)
    expect(motionTarget(moving, true)).toBe(0)
    expect(runningSpeed(moving)).toBe(26)
  })

  it("toggles pause once for three activations and starts over afterward", () => {
    let state = INITIAL_SPEED
    let gate = INITIAL_GATE
    const toggles: boolean[] = []
    for (const now of [0, 200, 400, 500]) {
      const result = activateFast(state, gate, now, "pointer")
      state = result.state
      gate = result.gate
      if (result.toggledPause) toggles.push(state.paused)
    }
    expect(toggles).toEqual([true])
    expect(state.speed).toBe("fast")
    expect(state.paused).toBe(true)
    expect(gate.stamps).toEqual([500])
    expect(motionTarget(state, false)).toBe(0)
  })

  it("accepts the third activation at the end of the 600ms window", () => {
    let state = INITIAL_SPEED
    let gate = INITIAL_GATE
    let toggled = false
    for (const now of [0, 300, 600]) {
      const result = activateFast(state, gate, now, "pointer")
      state = result.state
      gate = result.gate
      toggled = toggled || result.toggledPause
    }
    expect(toggled).toBe(true)
    expect(gate.stamps).toEqual([])
  })

  it("drops activations that fall outside the window", () => {
    let state = INITIAL_SPEED
    let gate = INITIAL_GATE
    let toggled = false
    for (const now of [0, 300, 900]) {
      const result = activateFast(state, gate, now, "keyboard")
      state = result.state
      gate = result.gate
      toggled = toggled || result.toggledPause
    }
    expect(toggled).toBe(false)
    expect(state.paused).toBe(false)
    expect(gate.stamps).toEqual([300, 900])
    expect(expireFastActivations({ stamps: [0, 200] }, 801).stamps).toEqual([])
    expect(expireFastActivations({ stamps: [0, 200] }, 800)).toEqual({ stamps: [200] })
  })

  it("pauses and resumes on successive triple activations", () => {
    let state = INITIAL_SPEED
    let gate = INITIAL_GATE
    const pauses: boolean[] = []
    for (const now of [0, 150, 300, 1000, 1150, 1300]) {
      const result = activateFast(state, gate, now, "pointer")
      state = result.state
      gate = result.gate
      if (result.toggledPause) pauses.push(state.paused)
    }
    expect(pauses).toEqual([true, false])
    expect(runningSpeed(state)).toBe(105)
  })

  it("does not let an unrelated selection complete the triple", () => {
    const first = activateFast(INITIAL_SPEED, INITIAL_GATE, 0, "pointer")
    const slowed = selectSpeed(first.state, "slow")
    const second = activateFast(slowed, first.gate, 200, "keyboard")
    expect(second.toggledPause).toBe(false)
    expect(second.gate.stamps).toEqual([0, 200])
    expect(second.state.speed).toBe("fast")
    expect(second.state.paused).toBe(false)
  })

  it("drops an unfinished sequence so the next activation starts over", () => {
    const first = activateFast(INITIAL_SPEED, INITIAL_GATE, 0, "pointer")
    const second = activateFast(first.state, first.gate, 200, "pointer")
    const discarded = discardFastActivations(second.gate)
    const next = activateFast(second.state, discarded, 250, "keyboard")
    expect(discarded.stamps).toEqual([])
    expect(next.toggledPause).toBe(false)
    expect(next.gate.stamps).toEqual([250])
    expect(next.state.paused).toBe(false)
    expect(discardFastActivations(INITIAL_GATE)).toBe(INITIAL_GATE)
  })

  it("counts pointer and keyboard activations as the same gesture", () => {
    let state = INITIAL_SPEED
    let gate = INITIAL_GATE
    const sources = ["pointer", "keyboard", "keyboard"] as const
    let toggled = 0
    sources.forEach((source, index) => {
      const result = activateFast(state, gate, index * 180, source)
      state = result.state
      gate = result.gate
      if (result.toggledPause) toggled += 1
    })
    expect(toggled).toBe(1)
    expect(state.paused).toBe(true)
    const single = activateFast(INITIAL_SPEED, INITIAL_GATE, 0, "keyboard")
    expect(single.toggledPause).toBe(false)
    expect(single.state.paused).toBe(false)
    expect(single.state.speed).toBe("fast")
  })

  it("clears hover and keeps the selected speed and pause choice", () => {
    const state = { speed: "fast" as const, hovering: true, paused: true }
    expect(clearHover(state)).toEqual({ speed: "fast", hovering: false, paused: true })
    expect(clearHover(INITIAL_SPEED)).toBe(INITIAL_SPEED)
  })

  it("retargets the running clock without moving the text back to the start", () => {
    const clockFrames = frames()
    const clock = createMarqueeClock({
      requestFrame: clockFrames.request,
      cancelFrame: clockFrames.cancel,
      now: clockFrames.now,
      watchVisibility: false,
    })
    const strip = { style: { transform: "" } }
    const track = clock.attach("left", strip)
    track.setPeriod(900)
    for (let step = 0; step < 40; step += 1) clockFrames.flush(1000 / 60)
    const offset = track.offset
    clock.setTargetSpeed(runningSpeed({ speed: "slow", hovering: true, paused: false }))
    expect(track.offset).toBe(offset)
    clock.pause()
    expect(track.offset).toBe(offset)
    clockFrames.flush(1000 / 60)
    expect(track.offset).not.toBe(0)
    const held = track.offset
    clock.setTargetSpeed(runningSpeed({ speed: "fast", hovering: false, paused: true }))
    clock.resume()
    expect(track.offset).toBe(held)
    track.detach()
  })
})