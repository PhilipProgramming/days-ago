import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { CalendarReadout } from "../components/CalendarReadout"
import { ControlPanel } from "../components/ControlPanel"
import { MarqueeTrack } from "../components/MarqueeTrack"
import { Wordmark } from "../components/Wordmark"
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion"
import type { CivilDate } from "../lib/calendar"
import {
  INITIAL_CONTROL,
  allClear,
  check,
  clearEntry,
  dateForControl,
  selectCount,
  selectDirection,
} from "../lib/controlPanel"
import { tomorrowSentence, yesterdaySentence } from "../lib/formatDate"
import { marqueeClock } from "../lib/marqueeMotion"
import {
  INITIAL_GATE,
  INITIAL_SPEED,
  TRIPLE_ACTIVATION_MS,
  activateFast,
  applyPointer,
  clearHover,
  discardFastActivations,
  expireFastActivations,
  ignoreEmulatedMouse,
  motionTarget,
  runningSpeed,
  selectSpeed,
  togglePause,
  type ActivationSource,
  type PointerKind,
  type PointerPhase,
} from "../lib/marqueeSpeed"

type MainCalendarProps = {
  today: CivilDate
  active: boolean
  returnFocus: number
  onDifferentDay: () => void
}

function pointerKind(pointerType: string): PointerKind {
  if (pointerType === "mouse") return "mouse"
  if (pointerType === "pen") return "pen"
  return "touch"
}

export function MainCalendar({ today, active, returnFocus, onDifferentDay }: MainCalendarProps) {
  const altRef = useRef<HTMLButtonElement>(null)
  const touchAt = useRef(-1_000_000)
  const gateRef = useRef(INITIAL_GATE)
  const activationTimer = useRef<number | null>(null)
  const playbackRef = useRef(INITIAL_SPEED)
  const [control, setControl] = useState(INITIAL_CONTROL)
  const [playback, setPlayback] = useState(INITIAL_SPEED)
  const reduced = usePrefersReducedMotion()
  const date = dateForControl(today, control)
  playbackRef.current = playback

  useLayoutEffect(() => {
    const clock = marqueeClock()
    clock.setTargetSpeed(runningSpeed(playback))
    if (motionTarget(playback, reduced) === 0) clock.pause()
    else clock.resume()
  }, [playback, reduced])

  useEffect(() => {
    if (active) return
    setPlayback((current) => clearHover(current))
    gateRef.current = discardFastActivations(gateRef.current)
    if (activationTimer.current !== null) {
      window.clearTimeout(activationTimer.current)
      activationTimer.current = null
    }
  }, [active])

  useEffect(() => {
    const clear = () => setPlayback((current) => clearHover(current))
    const onHide = () => {
      if (document.hidden) clear()
    }
    window.addEventListener("blur", clear)
    document.addEventListener("visibilitychange", onHide)
    return () => {
      window.removeEventListener("blur", clear)
      document.removeEventListener("visibilitychange", onHide)
    }
  }, [])

  useEffect(() => {
    if (returnFocus === 0) return
    altRef.current?.focus({ preventScroll: true })
  }, [returnFocus])

  useEffect(() => {
    return () => {
      if (activationTimer.current !== null) window.clearTimeout(activationTimer.current)
    }
  }, [])

  function onFast(source: ActivationSource) {
    const result = activateFast(playbackRef.current, gateRef.current, performance.now(), source)
    gateRef.current = result.gate
    setPlayback((current) => {
      const selected = selectSpeed(current, "fast")
      return result.toggledPause ? togglePause(selected) : selected
    })
    if (activationTimer.current !== null) {
      window.clearTimeout(activationTimer.current)
      activationTimer.current = null
    }
    if (result.toggledPause || result.gate.stamps.length === 0) return
    activationTimer.current = window.setTimeout(() => {
      gateRef.current = expireFastActivations(gateRef.current, performance.now())
      activationTimer.current = null
    }, TRIPLE_ACTIVATION_MS + 1)
  }

  function onHousingPointer(phase: PointerPhase, event: ReactPointerEvent<HTMLDivElement>) {
    const kind = pointerKind(event.pointerType)
    if (kind === "touch") touchAt.current = performance.now()
    if (kind === "mouse" && phase === "enter" && ignoreEmulatedMouse(performance.now() - touchAt.current)) return
    setPlayback((current) => applyPointer(current, phase, kind))
  }

  return (
    <main className="calendar-screen">
      <Wordmark />
      <div className="marquee-band">
        <div
          className="crt-housing"
          onPointerEnter={(event) => onHousingPointer("enter", event)}
          onPointerLeave={(event) => onHousingPointer("leave", event)}
          onPointerCancel={(event) => onHousingPointer("cancel", event)}
        >
          <div className="crt-well">
            <div className="crt-screen">
              <MarqueeTrack direction="left" paused={playback.paused} text={yesterdaySentence(today)} />
              <div className="crt-divider" aria-hidden="true" />
              <MarqueeTrack direction="right" paused={playback.paused} text={tomorrowSentence(today)} />
            </div>
          </div>
        </div>
      </div>
      <div className="calendar-stage">
        <CalendarReadout date={date} />
        <ControlPanel
          direction={control.direction}
          count={control.count}
          onDirection={(direction) => setControl((current) => selectDirection(current, direction))}
          onCount={(value) => setControl((current) => selectCount(current, value))}
          onCheck={() => setControl((current) => check(current))}
          onAllClear={() => setControl((current) => allClear(current))}
          onClearEntry={() => setControl((current) => clearEntry(current))}
          onAlt={onDifferentDay}
          altRef={altRef}
          speed={playback.speed}
          paused={playback.paused}
          onSpeed={(speed) => setPlayback((current) => selectSpeed(current, speed))}
          onFast={onFast}
        />
      </div>
    </main>
  )
}
