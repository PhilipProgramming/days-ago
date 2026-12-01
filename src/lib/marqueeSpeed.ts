import { MARQUEE_FAST_PX_PER_SECOND, MARQUEE_SLOW_PX_PER_SECOND } from "./marqueeMotion"

export type MarqueeSpeed = "slow" | "fast"
export type PointerKind = "mouse" | "touch" | "pen"
export type PointerPhase = "enter" | "leave" | "cancel"

export type SpeedState = {
  speed: MarqueeSpeed
  hovering: boolean
  paused: boolean
}

export const INITIAL_SPEED: SpeedState = {
  speed: "slow",
  hovering: false,
  paused: false,
}

export const TRIPLE_ACTIVATION_MS = 600

export type ActivationSource = "pointer" | "keyboard"

export type ActivationGate = {
  stamps: number[]
}

export const INITIAL_GATE: ActivationGate = {
  stamps: [],
}

export type FastActivation = {
  state: SpeedState
  gate: ActivationGate
  toggledPause: boolean
}

const EMULATED_MOUSE_MS = 800

export function selectSpeed(state: SpeedState, speed: MarqueeSpeed): SpeedState {
  if (state.speed === speed) return state
  return { ...state, speed }
}

export function togglePause(state: SpeedState): SpeedState {
  return { ...state, paused: !state.paused }
}

export function activateFast(
  state: SpeedState,
  gate: ActivationGate,
  now: number,
  source: ActivationSource,
): FastActivation {
  const selected = selectSpeed(state, "fast")
  if ((source !== "pointer" && source !== "keyboard") || !Number.isFinite(now)) {
    return { state: selected, gate, toggledPause: false }
  }
  const stamps = gate.stamps.filter((stamp) => stamp <= now && now - stamp <= TRIPLE_ACTIVATION_MS)
  stamps.push(now)
  if (stamps.length >= 3) {
    return { state: togglePause(selected), gate: INITIAL_GATE, toggledPause: true }
  }
  return { state: selected, gate: { stamps }, toggledPause: false }
}

export function expireFastActivations(gate: ActivationGate, now: number): ActivationGate {
  if (!Number.isFinite(now)) return gate
  const stamps = gate.stamps.filter((stamp) => stamp <= now && now - stamp <= TRIPLE_ACTIVATION_MS)
  if (stamps.length === gate.stamps.length) return gate
  return { stamps }
}

export function discardFastActivations(gate: ActivationGate): ActivationGate {
  return gate.stamps.length === 0 ? gate : INITIAL_GATE
}

export function clearHover(state: SpeedState): SpeedState {
  if (!state.hovering) return state
  return { ...state, hovering: false }
}

export function ignoreEmulatedMouse(msSinceTouch: number): boolean {
  return msSinceTouch >= 0 && msSinceTouch < EMULATED_MOUSE_MS
}

export function applyPointer(state: SpeedState, phase: PointerPhase, pointer: PointerKind): SpeedState {
  if (pointer !== "mouse") {
    if (phase === "leave") return state
    return clearHover(state)
  }
  const hovering = phase === "enter"
  if (state.hovering === hovering) return state
  return { ...state, hovering }
}

export function runningSpeed(state: SpeedState): number {
  const fast = state.hovering ? state.speed === "slow" : state.speed === "fast"
  return fast ? MARQUEE_FAST_PX_PER_SECOND : MARQUEE_SLOW_PX_PER_SECOND
}

export function motionTarget(state: SpeedState, reduced: boolean): number {
  if (state.paused || reduced) return 0
  return runningSpeed(state)
}
