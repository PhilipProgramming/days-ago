import { useLayoutEffect, useRef, useState } from "react"
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion"
import { copiesFor, marqueeClock, type MarqueeDirection } from "../lib/marqueeMotion"

type MarqueeTrackProps = {
  text: string
  direction: MarqueeDirection
  paused: boolean
}

export function MarqueeTrack({ text, direction, paused }: MarqueeTrackProps) {
  const reduced = usePrefersReducedMotion()
  const trackRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const copyRef = useRef<HTMLParagraphElement>(null)
  const measureRef = useRef<() => void>(() => {})
  const [copies, setCopies] = useState(4)
  const readable = reduced || paused
  const visibleCopies = reduced ? 1 : copies

  useLayoutEffect(() => {
    if (reduced) return
    const track = trackRef.current
    const strip = stripRef.current
    if (!track || !strip) return

    const binding = marqueeClock().attach(direction, strip)
    const observer = new ResizeObserver(() => measureRef.current())
    const measure = () => {
      const copy = copyRef.current
      if (!copy) return
      observer.observe(track)
      observer.observe(copy)
      const period = copy.getBoundingClientRect().width
      const width = track.clientWidth
      if (period < 1 || width < 1) return
      binding.setPeriod(period)
      const next = copiesFor(width, period)
      setCopies((current) => (current === next ? current : next))
    }
    measureRef.current = measure
    measure()

    const fonts = document.fonts
    const onFonts = () => measure()
    fonts.addEventListener("loadingdone", onFonts)
    let cancelled = false
    void fonts.ready.then(() => {
      if (!cancelled) measure()
    })

    return () => {
      cancelled = true
      measureRef.current = () => {}
      binding.detach()
      strip.style.transform = ""
      observer.disconnect()
      fonts.removeEventListener("loadingdone", onFonts)
    }
  }, [direction, reduced])

  useLayoutEffect(() => {
    measureRef.current()
  }, [text, copies, reduced])

  return (
    <div
      ref={trackRef}
      className={reduced ? "marquee-track is-resting" : paused ? "marquee-track is-paused" : "marquee-track"}
      tabIndex={readable ? 0 : undefined}
    >
      <p className="sr-only">{text}</p>
      {reduced ? null : (
        <div className="marquee-motion" aria-hidden="true">
          <div className="marquee-strip" ref={stripRef}>
            {Array.from({ length: visibleCopies }, (_, index) => (
              <p key={index} ref={index === 0 ? copyRef : undefined} className="marquee">
                {text}
              </p>
            ))}
          </div>
        </div>
      )}
      {readable ? (
        <p className="marquee marquee-read" aria-hidden="true">
          {text}
        </p>
      ) : null}
    </div>
  )
}
