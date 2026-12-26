import { climateAt } from '../simulation/terrain/climate.ts'
import { BIOMES } from '../simulation/terrain/generateTerrain.ts'
import { Application, Container, Graphics } from 'pixi.js'
import type {
  CreatureSnapshot,
  FoodSnapshot,
  SnapshotEvent,
  WorldEvent,
} from '../shared/messages.ts'
import type { WorldBounds } from '../simulation/core/types.ts'
import {
  cameraTransform,
  clampCameraToWorld,
  panCamera,
  screenToWorld,
  zoomCamera,
  MIN_ZOOM,
  type Camera,
} from './camera.ts'
import {
  HEAT_CELL_SIZE,
  foodHeatGrid,
  heatIntensity,
  type OverlayOptions,
} from './terrainOverlay.ts'
import {
  BOUNDARY_PRESSURE_MARGIN,
  NEIGHBOR_PERCEPTION_RADIUS,
} from '../simulation/core/config.ts'

/**
 * PixiJS world viewport.
 *
 * Ownership: this module owns the canvas, display objects, and camera. It never
 * owns authoritative state: each frame it copies the newest world/snapshot from
 * the worker. Sprites are pooled by stable id and reused; nothing is recreated
 * per frame. React never renders a component per creature or resource.
 */

export interface PixiWorldOptions {
  /** Host element the canvas is appended to; also the resize source. */
  readonly host: HTMLElement
  readonly getSnapshot: () => SnapshotEvent | null
  readonly getWorld: () => WorldEvent | null
  readonly getSelectedId: () => number | null
  /** Overlay switches owned by React; read once per frame. */
  readonly getOverlays: () => OverlayOptions
  /** Vision radius of the selected creature, when its details are known. */
  readonly getVisionRange: () => number | null
  /**
   * Left click on the world: the creature under the pointer (or null) and the
   * world point that was clicked.
   */
  readonly onPick: (creatureId: number | null, point: { x: number; y: number } | null) => void
}

/** World-unit spacing of the background guide lines. */
const GRID_SPACING = 128
/** Palette is indexed by the creature's stable hue. */
const CREATURE_PALETTE = [0x8fe3a1, 0x4fb3a9, 0x6fb3e0, 0xd8c46a, 0xd98f6a, 0xb58fe0] as const
const HUE_SEGMENTS = 360 / CREATURE_PALETTE.length
const WHEEL_ZOOM_SENSITIVITY = 0.0015
const FOOD_RADIUS = 3.5
const PICK_RADIUS_PADDING = 4
const CLICK_DRAG_TOLERANCE_PX = 4
/** Heat overlay rebuild cadence; matches the statistics update interval. */
const HEAT_REFRESH_MS = 750
const HEAT_COLOR = 0x7fd18b
const HEAT_MAX_ALPHA = 0.45
const VISION_RING_COLOR = 0x6fb3e0
const NEIGHBOR_RING_COLOR = 0xd8c46a
const BOUNDARY_MARGIN_COLOR = 0xd98f6a

const creatureColor = (hue: number): number => {
  const index = Math.floor(hue / HUE_SEGMENTS) % CREATURE_PALETTE.length
  return CREATURE_PALETTE[index] ?? CREATURE_PALETTE[0]
}

export class PixiWorld {
  private readonly getSnapshot: () => SnapshotEvent | null
  private readonly getWorld: () => WorldEvent | null
  private readonly getSelectedId: () => number | null
  private readonly getOverlays: () => OverlayOptions
  private readonly getVisionRange: () => number | null
  private readonly onPick: PixiWorldOptions['onPick']
  private readonly host: HTMLElement
  private readonly app: Application
  private readonly worldLayer = new Container()
  private readonly terrainCache = new Container()
  private readonly terrainLayer = new Graphics()
  private readonly rockLayer = new Graphics()
  private readonly grid = new Graphics()
  private readonly worldBorder = new Graphics()
  private readonly environment = new Graphics()
  private readonly highlights = new Graphics()
  private environmentKey = ''
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private readonly heatLayer = new Graphics()
  private readonly foodLayer = new Container()
  private readonly creatureLayer = new Container()
  private readonly selectionLayer = new Graphics()
  private readonly debugLayer = new Graphics()
  private readonly foodSprites = new Map<number, Graphics>()
  private readonly creatureSprites = new Map<number, Graphics>()
  private readonly resizeObserver: ResizeObserver
  private fitted = true
  private camera: Camera | null = null
  private bounds: WorldBounds | null = null
  private worldRunId: number | null = null
  private heatRenderedAt = 0
  private dragPointerId: number | null = null
  private dragMoved = false
  private dragStart = { x: 0, y: 0 }
  private lastPointer = { x: 0, y: 0 }
  private disposed = false

  private constructor(options: PixiWorldOptions, app: Application) {
    this.host = options.host
    this.getSnapshot = options.getSnapshot
    this.getWorld = options.getWorld
    this.getSelectedId = options.getSelectedId
    this.getOverlays = options.getOverlays
    this.getVisionRange = options.getVisionRange
    this.onPick = options.onPick
    this.app = app
    this.resizeObserver = new ResizeObserver(() => this.resize())
  }

  /**
   * Creates and mounts the renderer. Throws if WebGL is unavailable - there is
   * no Canvas fallback, by design, so the caller can show a clear error.
   */
  static async create(options: PixiWorldOptions): Promise<PixiWorld> {
    const app = new Application()
    await app.init({
      autoStart: false,
      background: '#070b10',
      antialias: true,
      preference: ['webgl'],
      autoDensity: true,
      resolution: Math.min(globalThis.devicePixelRatio ?? 1, 2),
      width: Math.max(options.host.clientWidth, 1),
      height: Math.max(options.host.clientHeight, 1),
    })

    if (app.renderer.name !== 'webgl') {
      app.destroy({ removeView: true }, { children: true })
      throw new Error(`EvoTerra requires a WebGL renderer, but PixiJS initialized "${app.renderer.name}".`)
    }

    const world = new PixiWorld(options, app)
    try {
      world.mount()
    } catch (error) {
      world.destroy()
      throw error
    }
    return world
  }

  private mount(): void {
    this.terrainCache.addChild(this.terrainLayer, this.rockLayer)
    this.terrainCache.cacheAsTexture({ resolution: 1, antialias: true })
    this.worldLayer.addChild(
      this.terrainCache,
      this.environment,
      this.grid,
      this.worldBorder,
      this.heatLayer,
      this.foodLayer,
      this.creatureLayer,
      this.highlights,
      this.selectionLayer,
      this.debugLayer,
    )
    this.app.stage.addChild(this.worldLayer)
    this.host.appendChild(this.app.canvas)

    const canvas = this.app.canvas
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', 'World map. Arrows pan, plus and minus zoom, Home fits, Enter and Shift Enter cycle creatures.')
    canvas.addEventListener('keydown', this.onKey)
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.touchAction = 'none'
    canvas.style.cursor = 'grab'

    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    this.resizeObserver.observe(this.host)

    canvas.addEventListener('webglcontextrestored', this.invalidate)
    this.frameRequest = requestAnimationFrame(this.render)
    this.resize()
  }

  /** Tears down listeners, observers, display objects, and the renderer. */
  destroy(): void {
    if (this.disposed) return
    this.disposed = true

    cancelAnimationFrame(this.frameRequest)
    this.app.canvas.removeEventListener('webglcontextrestored', this.invalidate)
    this.resizeObserver.disconnect()

    const canvas = this.app.canvas
    canvas.removeEventListener('keydown', this.onKey)
    canvas.removeEventListener('pointerdown', this.onPointerDown)
    canvas.removeEventListener('pointermove', this.onPointerMove)
    canvas.removeEventListener('pointerup', this.onPointerUp)
    canvas.removeEventListener('pointercancel', this.onPointerUp)
    canvas.removeEventListener('wheel', this.onWheel)

    this.foodSprites.clear()
    this.creatureSprites.clear()
    this.app.destroy({ removeView: true }, { children: true })
  }

  /** Viewport size in CSS pixels; mirrors the host element. */
  private viewport = { width: 1, height: 1 }

  private resize = (): void => {
    if (this.disposed) return
    const width = Math.max(this.host.clientWidth, 1)
    const height = Math.max(this.host.clientHeight, 1)
    this.viewport = { width, height }
    this.app.renderer.resize(width, height)
    if (this.fitted) this.fit()
    else this.applyCamera()
  }

  /** Builds the static scene once per run, when its WORLD event arrives. */
  private setupWorld(world: WorldEvent): void {
    const bounds = world.bounds
    this.bounds = bounds
    this.worldRunId = world.runId

    const { cellSize, cols, rows, passable } = world.terrain
    this.terrainLayer.clear()
    this.terrainLayer.rect(0, 0, bounds.width, bounds.height).fill({ color: 0x0d1a14 })
    this.rockLayer.clear()
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const index = row * cols + col
        const biome = world.terrain.biomes?.[index]
        if (biome !== undefined) {
          const x = col * cellSize
          const y = row * cellSize
          const shade = ((row * 47 + col * 13 + row * col) % 11) / 110
          this.terrainLayer.rect(x, y, cellSize, cellSize)
            .fill({ color: BIOMES[biome].color, alpha: 1 - shade })
          if (biome === 1 && index % 3 === 0) {
            this.terrainLayer.circle(x + 8, y + 8, 5).fill({ color: 0x276451, alpha: 0.38 })
          } else if (biome === 3 && index % 2 === 0) {
            this.terrainLayer.moveTo(x + 3, y + 11).lineTo(x + 8, y + 5).lineTo(x + 13, y + 11)
              .stroke({ color: 0xc8bbdb, width: 1, alpha: 0.36 })
          } else if (biome === 2 && index % 4 === 0) {
            this.terrainLayer.rect(x + 3, y + 7, 9, 1).fill({ color: 0x69ceef, alpha: 0.4 })
          }
          continue
        }
        if (passable[index] === 1) continue
        this.rockLayer
          .rect(col * cellSize, row * cellSize, cellSize, cellSize)
          .fill({ color: 0x2b333b })
      }
    }

    this.terrainCache.updateCacheTexture()
    this.grid.clear()
    for (let x = 0; x <= bounds.width; x += GRID_SPACING) {
      this.grid.moveTo(x, 0).lineTo(x, bounds.height)
    }
    for (let y = 0; y <= bounds.height; y += GRID_SPACING) {
      this.grid.moveTo(0, y).lineTo(bounds.width, y)
    }
    this.grid.stroke({ width: 1, color: 0x1c2733, alpha: 0.7 })

    this.worldBorder
      .clear()
      .rect(0, 0, bounds.width, bounds.height)
      .stroke({ width: 2, color: 0x2f4657, alpha: 1 })

    // A run reset reuses ids, so drop old visual objects.
    for (const sprite of this.foodSprites.values()) sprite.destroy()
    this.foodSprites.clear()
    this.foodLayer.removeChildren()
    for (const sprite of this.creatureSprites.values()) sprite.destroy()
    this.creatureSprites.clear()
    this.creatureLayer.removeChildren()
    this.heatLayer.clear()
    this.debugLayer.clear()
    this.heatRenderedAt = 0

    this.fit()
  }

  fit(): void {
    if (!this.bounds) return
    const { width, height } = this.bounds
    const scale = Math.min(this.viewport.width / width, this.viewport.height / height)
    this.camera = { cx: width / 2, cy: height / 2, zoom: Math.max(Math.min(scale * 0.95, 1), MIN_ZOOM) }
    this.fitted = true
    this.applyCamera()
  }

  zoom(factor: number, anchor = { x: this.viewport.width / 2, y: this.viewport.height / 2 }): void {
    if (!this.camera || !this.bounds) return
    this.fitted = false
    this.camera = clampCameraToWorld(zoomCamera(this.camera, factor, anchor, this.viewport), this.bounds)
    this.applyCamera()
  }

  private onKey = (event: KeyboardEvent): void => {
    if (!this.camera || !this.bounds || event.ctrlKey || event.metaKey || event.altKey) return
    const key = event.key
    if (key === 'Home') this.fit()
    else if (key === '+' || key === '=') this.zoom(1.4)
    else if (key === '-') this.zoom(1 / 1.4)
    else if (key === 'Enter') {
      const creatures = this.getSnapshot()?.creatures
      if (!creatures?.length) return
      const current = creatures.findIndex(c => c.id === this.getSelectedId())
      const next = event.shiftKey ? (current <= 0 ? creatures.length - 1 : current - 1) : (current + 1) % creatures.length
      const c = creatures[next]
      this.onPick(c.id, c)
      if (!this.fitted) {
        this.camera = { ...this.camera, cx: c.x, cy: c.y }
        this.applyCamera()
      }
    } else {
      const dx = key === 'ArrowLeft' ? 48 : key === 'ArrowRight' ? -48 : 0
      const dy = key === 'ArrowUp' ? 48 : key === 'ArrowDown' ? -48 : 0
      if (!dx && !dy) return
      this.fitted = false
      this.camera = clampCameraToWorld(panCamera(this.camera, dx, dy), this.bounds)
      this.applyCamera()
    }
    event.preventDefault()
  }

  private applyCamera(): void {
    if (!this.camera) return
    this.invalidate()
    const transform = cameraTransform(this.camera, this.viewport)
    this.worldLayer.scale.set(transform.scale)
    this.worldLayer.position.set(transform.x, transform.y)
  }

  private frames = 0
  private frameRequest = 0
  private dirty = true
  private drawn: SnapshotEvent | null = null
  private lastView = ''
  private heatTick = -1
  private invalidate = () => { this.dirty = true }

  private visible(x: number, y: number, padding: number) {
    const camera = this.camera
    return camera !== null && Math.abs(x - camera.cx) <= this.viewport.width / (2 * camera.zoom) + padding &&
      Math.abs(y - camera.cy) <= this.viewport.height / (2 * camera.zoom) + padding
  }

  get frameCount(): number { return this.frames }

  private render = (): void => {
    if (this.disposed) return
    this.frameRequest = requestAnimationFrame(this.render)

    const world = this.getWorld()
    if (world && world.runId !== this.worldRunId) this.setupWorld(world)

    const snapshot = this.getSnapshot()
    if (!snapshot || this.bounds === null) return
    if (snapshot.runId !== this.worldRunId) return

    // Pixi's automatic ticker would submit an identical WebGL scene on every idle frame.
    const overlays = this.getOverlays()
    const view = [this.getSelectedId(), this.getVisionRange(), overlays.grid, overlays.senseRadii,
      overlays.foodHeat, overlays.group, overlays.route, overlays.temperature, overlays.elevation,
      overlays.moisture, this.reduceMotion.matches].join('/')
    const heatDue = overlays.foodHeat && snapshot.tick !== this.heatTick &&
      performance.now() - this.heatRenderedAt >= HEAT_REFRESH_MS
    if (!this.dirty && snapshot === this.drawn && view === this.lastView && !heatDue) return
    this.dirty = false
    this.drawn = snapshot
    this.lastView = view
    this.frames++
    this.grid.visible = overlays.grid
    this.worldBorder.visible = overlays.grid
    this.heatLayer.visible = overlays.foodHeat
    this.debugLayer.visible = overlays.senseRadii

    if (world) this.drawEnvironment(world, snapshot.tick, overlays)
    this.highlights.clear()
    for (const c of snapshot.creatures) {
      if (overlays.group && overlays.group === c.group) {
        this.highlights.circle(c.x, c.y, c.radius + 4).stroke({ width: 1.5, color: 0x93fff1 })
      }
      if (c.attacking && !this.reduceMotion.matches) {
        this.highlights.circle(c.x, c.y, c.radius + 6).stroke({ width: 1.5, color: 0xff9058 })
      }
    }
    this.syncFood(snapshot.food)
    this.syncCreatures(snapshot.creatures)
    this.drawSelection(snapshot.creatures)
    if (overlays.foodHeat) this.syncHeat(snapshot)
    if (overlays.senseRadii) this.drawSenseRadii(snapshot.creatures)
    this.app.render()
  }

  /** Rebuild only on an overlay change, season boundary or scheduled event. */
  private drawEnvironment(world: WorldEvent, tick: number, options: OverlayOptions) {
    const { climate, temperature, elevation, moisture, route } = options
    const events = climate?.events.filter(e => tick >= e.start && tick < e.end) ?? []
    const season = climate?.seasonTicks ? Math.floor(tick / climate.seasonTicks) % 4 : 0
    const key = [world.runId, season, temperature, elevation, moisture, route, ...events.map(e => climate!.events.indexOf(e))].join('/')
    if (key === this.environmentKey) return
    this.environmentKey = key
    const layer = this.environment.clear()
    const { cellSize, cols, rows, biomes, temperature: field } = world.terrain
    if (!biomes || !field) return
    const scalar = elevation ? world.terrain.elevation : moisture ? world.terrain.moisture : undefined
    if (temperature || scalar || route != null) {
      for (let i = 0; i < rows * cols; i++) {
        const col = i % cols
        const row = Math.floor(i / cols)
        const x = col * cellSize
        const y = row * cellSize
        if (scalar) {
          const t = scalar[i]
          const rgb = elevation ? [35 + 210*t, 47 + 186*t, 74 + 124*t] : [226 - 190*t, 155 + 42*t, 65 + 190*t]
          const color = (Math.round(rgb[0]) << 16) | (Math.round(rgb[1]) << 8) | Math.round(rgb[2])
          layer.rect(x, y, cellSize, cellSize).fill({ color, alpha: 0.8 })
        } else if (temperature) {
          const offset = climate ? climateAt(climate, tick, col, row).offset : 0
          const t = Math.max(0, Math.min(1, field[i] + offset))
          const color = (Math.round(50 + 205*t) << 16) | (100 << 8) | Math.round(255 - 200*t)
          layer.rect(x, y, cellSize, cellSize).fill({ color, alpha: 0.62 })
        }
        if (route != null && (biomes[i] === Math.floor(route / 6) || biomes[i] === route % 6)) {
          layer.rect(x, y, cellSize, cellSize)
            .fill({ color: biomes[i] === route % 6 ? 0x6bbdff : 0xffda69, alpha: 0.45 })
        }
      }
    }
    for (const event of events) {
      layer.circle((event.col + 0.5) * cellSize, (event.row + 0.5) * cellSize, event.radius * cellSize)
        .stroke({ color: event.type === 'cold' ? 0xa5dfff : 0xffb266, width: 2 })
    }
  }

  /** Rebuilds the food-density overlay at the statistics cadence, not per frame. */
  private syncHeat(snapshot: SnapshotEvent): void {
    if (this.bounds === null) return
    const now = performance.now()
    if (this.heatRenderedAt !== 0 && now - this.heatRenderedAt < HEAT_REFRESH_MS) return
    this.heatLayer.clear()

    const grid = foodHeatGrid(this.bounds, snapshot.food)
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        const intensity = heatIntensity(grid.units[row * grid.cols + col] ?? 0)
        if (intensity <= 0) continue
        this.heatLayer
          .rect(col * HEAT_CELL_SIZE, row * HEAT_CELL_SIZE, HEAT_CELL_SIZE, HEAT_CELL_SIZE)
          .fill({ color: HEAT_COLOR, alpha: intensity * HEAT_MAX_ALPHA })
      }
    }
    this.heatTick = snapshot.tick
    this.heatRenderedAt = now
  }

  /** Selected-creature sensing radii against the terrain; off by default. */
  private drawSenseRadii(creatures: readonly CreatureSnapshot[]): void {
    this.debugLayer.clear()
    if (this.bounds === null) return
    const selectedId = this.getSelectedId()
    if (selectedId === null) return
    const selected = creatures.find((creature) => creature.id === selectedId)
    if (selected === undefined) return

    const visionRange = this.getVisionRange()
    if (visionRange !== null) {
      this.debugLayer
        .circle(selected.x, selected.y, visionRange)
        .stroke({ width: 1, color: VISION_RING_COLOR, alpha: 0.5 })
    }
    this.debugLayer
      .circle(selected.x, selected.y, NEIGHBOR_PERCEPTION_RADIUS)
      .stroke({ width: 1, color: NEIGHBOR_RING_COLOR, alpha: 0.4 })
    this.debugLayer
      .rect(
        BOUNDARY_PRESSURE_MARGIN,
        BOUNDARY_PRESSURE_MARGIN,
        Math.max(this.bounds.width - BOUNDARY_PRESSURE_MARGIN * 2, 0),
        Math.max(this.bounds.height - BOUNDARY_PRESSURE_MARGIN * 2, 0),
      )
      .stroke({ width: 1, color: BOUNDARY_MARGIN_COLOR, alpha: 0.35 })
  }

  private syncFood(food: readonly FoodSnapshot[]): void {
    for (const item of food) {
      let sprite = this.foodSprites.get(item.id)
      if (sprite === undefined) {
        sprite = new Graphics().circle(0, 0, FOOD_RADIUS).fill({ color: 0x7fd18b })
        this.foodSprites.set(item.id, sprite)
        this.foodLayer.addChild(sprite)
      }
      sprite.visible = this.visible(item.x, item.y, FOOD_RADIUS)
      if (!sprite.visible) continue
      sprite.position.set(item.x, item.y)
      sprite.scale.set(0.35 + 0.65 * item.amountRatio)
      sprite.alpha = 0.25 + 0.75 * item.amountRatio
    }
  }

  private syncCreatures(creatures: readonly CreatureSnapshot[]): void {
    const seen = new Set<number>()
    for (const creature of creatures) {
      seen.add(creature.id)
      let sprite = this.creatureSprites.get(creature.id)
      if (sprite === undefined) {
        sprite = new Graphics()
          .circle(0, 0, creature.radius * 2.2)
          .fill({ color: creatureColor(creature.hue), alpha: 0.16 })
          .circle(0, 0, creature.radius)
          .fill({ color: creatureColor(creature.hue) })
          .circle(-creature.radius * 0.25, -creature.radius * 0.25, creature.radius * 0.36)
          .fill({ color: 0xffffff, alpha: 0.72 })
        this.creatureSprites.set(creature.id, sprite)
        this.creatureLayer.addChild(sprite)
      }
      sprite.visible = this.visible(creature.x, creature.y, creature.radius * 2.2)
      if (!sprite.visible) continue
      sprite.position.set(creature.x, creature.y)
      sprite.alpha = 0.4 + 0.6 * creature.energyRatio
    }

    for (const [id, sprite] of this.creatureSprites) {
      if (seen.has(id)) continue
      this.creatureLayer.removeChild(sprite)
      sprite.destroy()
      this.creatureSprites.delete(id)
    }
  }

  private drawSelection(creatures: readonly CreatureSnapshot[]): void {
    const selectedId = this.getSelectedId()
    this.selectionLayer.clear()
    if (selectedId === null) return
    const selected = creatures.find((creature) => creature.id === selectedId)
    if (selected === undefined) return
    this.selectionLayer
      .circle(selected.x, selected.y, selected.radius + 3)
      .stroke({ width: 1.5, color: 0xf4e4a6, alpha: 1 })
  }

  private localPoint(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  private pickCreature(point: { x: number; y: number }): number | null {
    if (!this.camera) return null
    const snapshot = this.getSnapshot()
    if (!snapshot) return null
    const worldPoint = screenToWorld(this.camera, this.viewport, point)
    let bestId: number | null = null
    let bestSquared = Number.POSITIVE_INFINITY

    for (const creature of snapshot.creatures) {
      const dx = creature.x - worldPoint.x
      const dy = creature.y - worldPoint.y
      const squared = dx * dx + dy * dy
      const reach = creature.radius + PICK_RADIUS_PADDING
      if (squared > reach * reach) continue
      if (squared < bestSquared) {
        bestSquared = squared
        bestId = creature.id
      }
    }
    return bestId
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    this.dragPointerId = event.pointerId
    this.dragMoved = false
    this.dragStart = this.localPoint(event)
    this.lastPointer = this.dragStart
    this.app.canvas.setPointerCapture(event.pointerId)
    this.app.canvas.style.cursor = 'grabbing'
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (this.dragPointerId !== event.pointerId || !this.camera || !this.bounds) return

    const point = this.localPoint(event)
    if (Math.hypot(point.x - this.dragStart.x, point.y - this.dragStart.y) > CLICK_DRAG_TOLERANCE_PX) {
      this.dragMoved = true
    }
    if (!this.dragMoved) return
    this.fitted = false
    const dx = point.x - this.lastPointer.x
    const dy = point.y - this.lastPointer.y
    this.lastPointer = point

    this.camera = clampCameraToWorld(panCamera(this.camera, dx, dy), this.bounds)
    this.applyCamera()
  }

  private onPointerUp = (event: PointerEvent): void => {
    if (this.dragPointerId !== event.pointerId) return
    const point = this.localPoint(event)
    this.dragPointerId = null
    if (this.app.canvas.hasPointerCapture(event.pointerId)) {
      this.app.canvas.releasePointerCapture(event.pointerId)
    }
    this.app.canvas.style.cursor = 'grab'

    if (!this.dragMoved && event.type !== 'pointercancel') {
      const creatureId = this.pickCreature(point)
      const worldPoint = this.camera
        ? screenToWorld(this.camera, this.viewport, point)
        : null
      this.onPick(creatureId, worldPoint)
    }
  }

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    if (!this.camera || !this.bounds) return

    this.zoom(Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY), this.localPoint(event))
  }
}
