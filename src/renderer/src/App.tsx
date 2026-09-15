import { useCallback, useEffect, useRef, useState } from 'react'
import Tray from './components/Tray'
import TabBar, { type HubTab } from './components/TabBar'
import Timer from './components/Timer'
import ProgressRing from './components/ProgressRing'
import { useTimer, fmtClock } from './hooks/useTimer'
import { useClips } from './hooks/useClips'
import iconUrl from './assets/icon.png'
import type { AiJobEvent, ClipMeta, UiMetrics } from '@shared/types'

const HOVER_INTENT_MS = 1000
const LEAVE_GRACE_MS = 350
const EXPANDED_W = 420
const EXPANDED_H = 240

const RING_COLOR: Record<'focus' | 'break', string> = { focus: '#ff453a', break: '#30d158' }

interface Flash {
  msg: string
  kind: 'ok' | 'err'
}

export default function App() {
  const clips = useClips()
  const [expanded, setExpandedState] = useState(false)
  const [tab, setTab] = useState<HubTab>('clipboard')
  const [metrics, setMetrics] = useState<UiMetrics>({ menuBarHeight: 38, pillWidth: 196 })
  const [flash, setFlash] = useState<Flash | null>(null)
  const [aiJobs, setAiJobs] = useState<Record<number, AiJobEvent>>({})

  const expandedRef = useRef(false)
  const hoverTimer = useRef<number | null>(null)
  const leaveTimer = useRef<number | null>(null)
  const flashTimer = useRef<number | null>(null)

  const showFlash = useCallback((msg: string, kind: Flash['kind']) => {
    if (flashTimer.current != null) clearTimeout(flashTimer.current)
    setFlash({ msg, kind })
    flashTimer.current = window.setTimeout(() => setFlash(null), 1400)
  }, [])

  const timer = useTimer({
    onComplete: (finished) =>
      showFlash(finished === 'focus' ? 'Focus done — break time' : 'Break over — back to it', 'ok'),
    onPersist: (d) =>
      void window.vault.setSettings({ focusMs: d.focus, breakMs: d.break }).catch(() => {})
  })

  // Load saved focus/break durations once on mount.
  const hydrate = timer.hydrate
  useEffect(() => {
    void window.vault
      .getSettings()
      .then((s) => {
        if (s.focusMs != null && s.breakMs != null) hydrate(s.focusMs, s.breakMs)
      })
      .catch(() => {})
  }, [hydrate])

  const expand = useCallback(() => {
    if (expandedRef.current) return
    expandedRef.current = true
    setExpandedState(true)
    void window.vault.setExpanded(true).catch(() => {})
  }, [])

  const collapse = useCallback(() => {
    if (leaveTimer.current != null) {
      clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
    if (!expandedRef.current) return
    expandedRef.current = false
    setExpandedState(false)
    void window.vault.setExpanded(false).catch(() => {})
  }, [])

  // Metrics, collapse pushes, AI job events, Escape
  useEffect(() => {
    void window.vault.metrics().then(setMetrics).catch(() => {})
    const offCollapse = window.vault.onCollapse(() => {
      void window.vault.metrics().then(setMetrics).catch(() => {})
      collapse()
    })
    const offAi = window.vault.onAiJob((ev) => {
      if (ev.status === 'running') {
        setAiJobs((prev) => ({ ...prev, [ev.sourceClipId]: ev }))
        return
      }
      setAiJobs((prev) => {
        const next = { ...prev }
        delete next[ev.sourceClipId]
        return next
      })
      if (ev.status === 'done') showFlash('AI result copied', 'ok')
      else showFlash(ev.message ?? 'AI action failed', 'err')
    })
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') collapse()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offCollapse()
      offAi()
      window.removeEventListener('keydown', onKey)
    }
  }, [collapse, showFlash])

  // Hover-intent while collapsed. With ignoreMouseEvents(forward) only mousemove
  // reaches the page, so hit-test coordinates against the pill rect ourselves.
  useEffect(() => {
    const onMove = (e: MouseEvent): void => {
      if (expandedRef.current) return
      const pillLeft = (window.innerWidth - metrics.pillWidth) / 2
      const inside =
        e.clientY <= metrics.menuBarHeight + 2 &&
        e.clientX >= pillLeft &&
        e.clientX <= pillLeft + metrics.pillWidth
      if (inside) {
        if (hoverTimer.current == null) {
          hoverTimer.current = window.setTimeout(() => {
            hoverTimer.current = null
            expand()
          }, HOVER_INTENT_MS)
        }
      } else if (hoverTimer.current != null) {
        clearTimeout(hoverTimer.current)
        hoverTimer.current = null
      }
    }
    document.addEventListener('mousemove', onMove)
    return () => document.removeEventListener('mousemove', onMove)
  }, [metrics, expand])

  const startLeave = useCallback(() => {
    if (!expandedRef.current) return
    if (leaveTimer.current != null) clearTimeout(leaveTimer.current)
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null
      collapse()
    }, LEAVE_GRACE_MS)
  }, [collapse])

  const cancelLeave = useCallback(() => {
    if (leaveTimer.current != null) {
      clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
  }, [])

  const handleCopy = useCallback(
    async (clip: ClipMeta) => {
      try {
        const res = await window.vault.copyClip(clip.id)
        if (res.ok) {
          showFlash('Copied', 'ok')
          collapse()
        } else {
          showFlash(
            res.reason === 'missing-file' ? 'File no longer exists' : 'Could not copy',
            'err'
          )
        }
      } catch {
        showFlash('Could not copy', 'err')
      }
    },
    [collapse, showFlash]
  )

  const handleCopyMany = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return
      try {
        const res = await window.vault.copyMany(ids)
        if (res.ok) {
          showFlash(`Copied ${ids.length}`, 'ok')
          collapse()
        } else {
          showFlash('Select text clips to merge', 'err')
        }
      } catch {
        showFlash('Could not copy', 'err')
      }
    },
    [collapse, showFlash]
  )

  const islandStyle: React.CSSProperties = expanded
    ? { width: EXPANDED_W, height: EXPANDED_H }
    : { width: metrics.pillWidth, height: metrics.menuBarHeight }

  return (
    <div
      className="root"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) collapse()
      }}
    >
      <div
        className={`island ${expanded ? 'expanded' : ''}`}
        style={islandStyle}
        onMouseEnter={cancelLeave}
        onMouseLeave={startLeave}
      >
        <div className="pillContent">
          {flash ? (
            flash.msg
          ) : timer.running ? (
            <div className="pillTimer">
              <ProgressRing
                fraction={timer.fraction}
                size={20}
                stroke={3}
                color={RING_COLOR[timer.mode]}
              />
              <span style={{ color: RING_COLOR[timer.mode] }}>{fmtClock(timer.remainingMs)}</span>
            </div>
          ) : (
            ''
          )}
        </div>

        <div className="trayContent">
          <div className="brandRow">
            <img className="brandIcon" src={iconUrl} alt="" draggable={false} />
            <span className="brandName">Island Vault</span>
          </div>
          <TabBar
            tab={tab}
            onChange={setTab}
            clipCount={clips.length}
            timerRunning={timer.running}
          />
          <div className="panel">
            {tab === 'clipboard' && (
              <Tray
                clips={clips}
                aiJobs={aiJobs}
                onCopy={handleCopy}
                onCopyMany={handleCopyMany}
                active={expanded}
              />
            )}
            {tab === 'timer' && <Timer timer={timer} />}
          </div>
        </div>

        {expanded && flash && <div className={`flashChip ${flash.kind}`}>{flash.msg}</div>}
      </div>
    </div>
  )
}
