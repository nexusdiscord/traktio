import { useEffect, useRef, useState, type ReactNode } from 'react'
import { scrollRailState } from '../dashboard'

interface ScrollRailProps {
  className: string
  label: string
  children: ReactNode
}

export function ScrollRail({ className, label, children }: ScrollRailProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const update = () => {
      const state = scrollRailState(scroller.scrollLeft, scroller.clientWidth, scroller.scrollWidth)
      setCanScrollLeft(state.canLeft)
      setCanScrollRight(state.canRight)
    }
    update()
    const frame = requestAnimationFrame(update)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(scroller)
    scroller.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      scroller.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  const scroll = (direction: -1 | 1) => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const amount = Math.max(scroller.clientWidth * 0.8, 160)
    scroller.scrollBy({ left: direction * amount, behavior: 'smooth' })
  }

  return (
    <div className="scroll-rail">
      <div ref={scrollerRef} className={`scroll-rail-track ${className}`} aria-label={label}>
        {children}
      </div>
      {canScrollLeft && (
        <button
          type="button"
          className="scroll-rail-button is-left"
          aria-label={`Scroll ${label.toLowerCase()} left`}
          onClick={() => scroll(-1)}
        >
          ‹
        </button>
      )}
      {canScrollRight && (
        <button
          type="button"
          className="scroll-rail-button is-right"
          aria-label={`Scroll ${label.toLowerCase()} right`}
          onClick={() => scroll(1)}
        >
          ›
        </button>
      )}
    </div>
  )
}
