import { useEffect, useRef, useState } from 'react'
import { PixiWorld } from '../rendering/PixiWorld.ts'
import type { OverlayOptions } from '../rendering/terrainOverlay.ts'
import type { SnapshotEvent, WorldEvent } from '../shared/messages.ts'

interface WorldViewportProps {
  readonly getSnapshot: () => SnapshotEvent | null
  readonly getWorld: () => WorldEvent | null
  readonly selectedId: number | null
  readonly overlays: OverlayOptions
  /** Vision radius of the selected creature, when its details are known. */
  readonly visionRange: number | null
  readonly onPick: (creatureId: number | null, point: { x: number; y: number } | null) => void
}

/**
 * React host for the PixiJS canvas. React owns only the empty host element and
 * the loading/error overlays; the world itself is drawn by PixiWorld.
 */
export function WorldViewport({
  getSnapshot,
  getWorld,
  selectedId,
  overlays,
  visionRange,
  onPick,
}: WorldViewportProps) {
  const renderer = useRef<PixiWorld | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const selectedIdRef = useRef<number | null>(selectedId)
  selectedIdRef.current = selectedId
  const overlaysRef = useRef<OverlayOptions>(overlays)
  overlaysRef.current = overlays
  const visionRangeRef = useRef<number | null>(visionRange)
  visionRangeRef.current = visionRange

  const [rendererError, setRendererError] = useState<string | null>(null)
  const [rates, setRates] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let world: PixiWorld | null = null
    let cancelled = false
    let interval: number | undefined

    PixiWorld.create({
      host,
      getSnapshot,
      getWorld,
      getSelectedId: () => selectedIdRef.current,
      getOverlays: () => overlaysRef.current,
      getVisionRange: () => visionRangeRef.current,
      onPick,
    })
      .then((created) => {
        if (cancelled) {
          created.destroy()
          return
        }
        renderer.current = created
        world = created
        setReady(true)
        let previous = getSnapshot()
        let frames = created.frameCount
        let start = performance.now()
        interval = window.setInterval(() => {
          const now = performance.now()
          const current = getSnapshot()
          const seconds = (now - start) / 1000
          if (current && previous && previous.runId === current.runId && seconds > 0) {
            const fps = Math.round((created.frameCount - frames) / seconds)
            const steps = Math.round((current.tick - previous.tick) / seconds)
            setRates(fps === 0 && steps === 0 ? 'Idle · 0 steps/s' : `${fps} FPS  ·  ${steps} steps/s`)
          } else setRates('')
          previous = current
          frames = created.frameCount
          start = now
        }, 1500)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setRendererError(
          `The WebGL world viewport could not start: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
      })

    return () => {
      cancelled = true
      window.clearInterval(interval)
      renderer.current = null
      world?.destroy()
      world = null
    }
  }, [getSnapshot, getWorld, onPick])

  return (
    <div className="viewport">
      <div className="viewport__host" ref={hostRef} />

      {rendererError !== null ? (
        <div className="viewport__overlay viewport__overlay--error" role="alert">
          <h2>Renderer unavailable</h2>
          <p>{rendererError}</p>
          <p className="muted">
            EvoTerra renders with WebGL2/WebGL through PixiJS. There is no Canvas fallback:
            use a browser with WebGL enabled.
          </p>
        </div>
      ) : null}

      {rendererError === null && !ready ? (
        <div className="viewport__overlay">
          <p>Starting WebGL renderer…</p>
        </div>
      ) : null}

      {ready && <div className="map-tools" role="group" aria-label="Map controls">
        <button className="button" aria-label="Zoom out" onClick={() => renderer.current?.zoom(1 / 1.4)}>−</button>
        <button className="button" onClick={() => renderer.current?.fit()}>Fit</button>
        <button className="button" aria-label="Zoom in" onClick={() => renderer.current?.zoom(1.4)}>+</button>
      </div>}
      {rates && <span className="performance">{rates}</span>}
      <p className="viewport__hint">
        Drag to pan · Tap to inspect · Focus map and press Enter to cycle creatures
      </p>
    </div>
  )
}
