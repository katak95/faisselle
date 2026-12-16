import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { meetingAt, type MeetingLayout } from '../meetingLayout'
import { t } from '../../../shared/i18n'
import { railBuckets, railStart, type MeetingRail as Rail } from '../../../shared/meetingRail'
import { visibleFocus } from '../focusNavigation'
import { useLanguage } from '../i18n'
import { useReducedMotion } from '../motion'
import { fullTicks, monthLabel, railCard, railKey, railVisible, railWindow, TICK_PITCH, tickName, ticksOnScreen, tickStep, railWeekStart } from '../meetingRail'

type ListDays = { month: number; labelled: boolean; first: number; last: number; top: number; bottom: number; listHeight: number; screen: number; outset: number }
type RailProps = {
  root: HTMLElement
  day: string
  failed?: boolean
  onJump: (at: number, id: string, individual: boolean) => void
}

/** Hide the rail when the margin cannot fit it clear of row actions and the scrollbar. */
function railOutset(root: HTMLElement, row: HTMLElement) {
  const scrollbar = root.offsetWidth - root.clientWidth
  const margin = Math.floor((root.getBoundingClientRect().width - scrollbar - row.getBoundingClientRect().width) / 2)
  const clearance = Math.max(0, 10 - scrollbar)
  if (margin < 24 + clearance) return 0
  return Math.max(24, margin - 16)
}

/** Measure the full history, even if a fast scroll is still fetching the visible cards. */
function useListDays(root: HTMLElement, layout: MeetingLayout) {
  const [days, setDays] = useState<ListDays>()
  useLayoutEffect(() => {
    const section = root.querySelector<HTMLElement>('.meeting-history')
    if (!section) return
    const style = getComputedStyle(root)
    const band = parseFloat(style.getPropertyValue('--month-band'))
    const cover = parseFloat(style.scrollPaddingTop)
    const { slots } = layout
    let outset = 0
    const measure = () => {
      const view = root.getBoundingClientRect()
      if (!view.height) return
      const y = view.top - section.getBoundingClientRect().top
      const labelled = slots[0].heading <= y + cover
      const top = meetingAt(slots, y + (labelled ? band : 0))
      const bottom = meetingAt(slots, y + view.height)
      const next = {
        month: slots[top.index].at, labelled, first: top.index, last: Math.max(top.index, bottom.index - Number(bottom.inGap)),
        top: top.position, bottom: bottom.position, listHeight: root.scrollHeight, screen: root.clientHeight, outset,
      }
      setDays(current => current && (Object.keys(next) as (keyof ListDays)[]).every(k => next[k] === current[k]) ? current : next)
    }
    const update = () => {
      const row = section.querySelector<HTMLElement>('.native-meeting-row')
      if (row) outset = railOutset(root, row)
      measure()
    }
    const resize = new ResizeObserver(update)
    update()
    root.addEventListener('meetingjump', measure)
    // A thumb drag can cross a month in a single frame. Paint its label with the rows.
    const scroll = () => flushSync(measure)
    root.addEventListener('scroll', scroll, { passive: true })
    resize.observe(root)
    resize.observe(section)
    return () => { root.removeEventListener('meetingjump', measure); root.removeEventListener('scroll', scroll); resize.disconnect() }
  }, [root, layout])
  return days
}

export function MeetingDates({ root, layout, day, failed, onJump }: RailProps & { layout: MeetingLayout }) {
  const lang = useLanguage()
  const weekStart = useMemo(() => railWeekStart(lang), [lang])
  const previous = useRef<Rail['unit']>(undefined)
  const rail = useMemo(() => railBuckets(layout.slots, weekStart, previous.current), [layout, weekStart])
  useLayoutEffect(() => { previous.current = rail.unit }, [rail])
  const days = useListDays(root, layout)
  if (!days) return null
  return <div className="meeting-dates" style={{ '--pane-height': `${days.screen}px`, '--rail-outset': `${days.outset}px` } as CSSProperties}>
    <div className="meeting-month" aria-hidden="true" data-shown={days.labelled}>
      <span>{monthLabel(days.month)}</span>
    </div>
    {days.outset > 0 && railVisible({ rail, ...days }) &&
      <MeetingRail rail={rail} weekStart={weekStart} days={days} root={root} day={day} failed={failed} onJump={onJump} />}
  </div>
}

const INTENT = 100, AFTER_SCROLL = 200, AFTER_DRAG = 500

/** One scrub surface, one keyboard tab stop. Only activation moves the list. */
function MeetingRail({ rail, weekStart, days, root, day, failed, onJump }: RailProps & {
  rail: Rail; weekStart: number; days: ListDays
}) {
  const { buckets, unit } = rail
  const lang = useLanguage()
  const reduced = useReducedMotion()
  const marks = useMemo(() => {
    const most = Math.max(...buckets.map(bucket => bucket.count))
    return buckets.map((bucket, i) => {
      const start = railStart(bucket, buckets[i - 1], unit, weekStart)
      const length = unit === 'meeting' ? 5.5 : 5.5 + (tickStep(bucket.count, most) - 1) * 2
      return { label: tickName(bucket, unit), length, start }
    })
  }, [buckets, unit, weekStart, lang, day])
  const [first, last] = ticksOnScreen(rail, days)!
  const [focus, setFocus] = useState<string>()
  const [pointer, setPointer] = useState<number>()
  const [open, setOpen] = useState(false)
  const [pressed, setPressed] = useState<string>()
  const { offset: follow, size, limit } = railWindow(rail, days.top, days.bottom)
  const offset = reduced ? Math.round(follow) : follow
  const { start, end } = fullTicks(offset, size)
  const list = useRef<HTMLDivElement>(null)
  const intent = useRef<ReturnType<typeof setTimeout>>(undefined)
  const quietUntil = useRef(0)
  const cardId = useId()
  const focused = buckets.findIndex(b => b.id === focus)
  const stop = Math.min(end, Math.max(start, focused < 0 ? first : focused))
  const held = pressed == null ? -1 : buckets.findIndex(b => b.id === pressed)
  // Target the closest tick whose centre is still inside the window.
  const atPointer = (y: number) => offset + Math.min(size - 1, Math.max(0, y - .5))
  const cursor = held >= 0 ? held : pointer != null ? atPointer(pointer) : open ? focused : -1
  const index = Math.round(cursor)
  const shown = useRef({ index: 0, y: 0 })
  if (index >= 0 && (held < 0 || index !== shown.current.index)) {
    shown.current = { index, y: Math.round(((reduced ? index : cursor) - offset + .5) * TICK_PITCH) }
  }
  const bucket = buckets[shown.current.index] ?? buckets[0]
  const card = useMemo(() => railCard(bucket, unit), [bucket, unit, lang, day])
  const expanded = open && index >= 0
  const cancel = () => { clearTimeout(intent.current); intent.current = undefined }
  const close = () => { cancel(); setPressed(undefined); setOpen(false); setPointer(undefined) }
  const jump = (i: number) => {
    const b = buckets[i]
    cancel()
    setPressed(b.id)
    onJump(b.newest, b.id, unit === 'meeting')
  }
  const preview = (y: number) => {
    if (pressed != null || performance.now() < quietUntil.current) return
    setPointer(y)
    if (open || intent.current) return
    intent.current = setTimeout(() => { intent.current = undefined; setOpen(true) }, INTENT)
  }
  const keyboard = (i: number) => {
    cancel()
    setPointer(undefined)
    setFocus(buckets[i].id)
    setOpen(performance.now() >= quietUntil.current)
  }

  // If the list is scrolled with keyboard focus on the rail, keep its one tab stop in view.
  useLayoutEffect(() => {
    const column = list.current
    if (focus != null && focused !== stop && column?.contains(document.activeElement)) {
      column.querySelectorAll('button')[stop]?.focus({ preventScroll: true })
    }
  }, [focus, focused, stop])
  useLayoutEffect(() => { if (failed && pressed != null) close() }, [failed, pressed])

  useEffect(() => {
    const scrolled = () => { quietUntil.current = Math.max(quietUntil.current, performance.now() + AFTER_SCROLL); close() }
    const dragged = () => { quietUntil.current = performance.now() + AFTER_DRAG; close() }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const column = list.current!
    root.addEventListener('meetingjump', scrolled)
    root.addEventListener('scroll', scrolled, { passive: true })
    column.addEventListener('wheel', scrolled, { passive: true })
    window.addEventListener('dragend', dragged)
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', close)
    return () => {
      root.removeEventListener('meetingjump', scrolled)
      root.removeEventListener('scroll', scrolled)
      column.removeEventListener('wheel', scrolled)
      window.removeEventListener('dragend', dragged)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', close)
      cancel()
    }
  }, [root])

  return <nav className="meeting-rail" aria-label={t('Meeting dates')}
    style={{ '--rail-height': `${size * TICK_PITCH}px`, '--rail-pitch': `${TICK_PITCH}px` } as CSSProperties}>
    <div ref={list} className="meeting-rail-ticks" data-scrubbing={pointer != null}
      onPointerMove={e => {
        if (!e.buttons && e.pointerType !== 'touch') preview((e.clientY - e.currentTarget.getBoundingClientRect().top) / TICK_PITCH)
      }}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault()
        cancel()
        const y = (e.clientY - e.currentTarget.getBoundingClientRect().top) / TICK_PITCH
        setPressed(buckets[Math.round(atPointer(y))].id)
      }}
      onPointerCancel={close}
      onClick={e => {
        if (e.detail) jump(held >= 0 ? held : Math.round(atPointer((e.clientY - e.currentTarget.getBoundingClientRect().top) / TICK_PITCH)))
      }}
      onPointerLeave={e => {
        if (held >= 0 && !e.buttons) return
        if (focused >= 0 && document.activeElement?.matches(visibleFocus)) keyboard(focused)
        else close()
      }}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) { setFocus(undefined); close() }
      }}
      onKeyDown={e => {
        if (e.altKey || e.metaKey || e.ctrlKey) return
        if (e.key === 'Enter' || e.key === ' ') { setPressed(buckets[stop].id); return }
        const next = railKey(e.key, stop, size, offset)
        if (next === undefined) return
        e.preventDefault(); e.stopPropagation()
        if (next === 'leave') root.focus({ preventScroll: true })
        else list.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true })
      }}>
      <div className="meeting-rail-track" role="list" style={{ transform: `translateY(${-offset * TICK_PITCH}px)` }}>
        {buckets.map((b, i) => {
          const active = i === index
          const distance = cursor < 0 ? Infinity : Math.abs(i - cursor)
          const strength = reduced ? Number(active) : Math.pow(Math.max(0, 1 - distance / 4.5), 1.6)
          // Grow each tick from its own resting length to the same peak.
          const rest = marks[i].length
          const scale = (rest + (24 - rest) * strength) / 24
          // Ease the end fades out over the final tick so the first and last dates stay legible.
          const top = (i + .5 - offset) / 2.5 + Math.max(0, 1 - offset)
          const bottom = (size + offset - i - .5) / 2.5 + Math.max(0, 1 - (limit - offset))
          const opacity = active ? 1 : Math.max(0, Math.min(1, top, bottom))
          return <span role="listitem" key={b.id} style={{ opacity }} inert={(i < start || i > end) && i !== focused}>
            <button type="button" className="meeting-rail-tick" tabIndex={i === stop ? 0 : -1}
              aria-label={marks[i].label} aria-current={i >= first && i <= last ? 'true' : undefined}
              aria-describedby={expanded && active ? cardId : undefined}
              data-active={active} data-start={marks[i].start} data-pressed={i === held}
              onFocus={e => { if (e.currentTarget.matches(visibleFocus)) keyboard(i) }}
              onClick={e => { if (!e.detail) jump(i) }}>
              <i aria-hidden="true" style={{ transform: i === held ? 'scale(.92,1.5)' : `scaleX(${scale})` }} />
            </button>
          </span>
        })}
      </div>
    </div>
    <div className="meeting-rail-card" style={{ transform: `translateY(calc(${shown.current.y}px - 50%))` }}>
      <div id={cardId} role="tooltip" aria-hidden={!expanded} data-open={expanded}>
        <p><strong><bdi>{card.heading}</bdi></strong>{card.count && <span>{card.count}</span>}</p>
        <div><bdi>{card.detail}</bdi></div>
        {card.summary && <div><bdi>{card.summary}</bdi></div>}
      </div>
    </div>
  </nav>
}
