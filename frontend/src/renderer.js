import * as PIXI from 'pixi.js'
import { Viewport } from 'pixi-viewport'

const WORLD_W = 4000
const WORLD_H = 4000

// ─── Convex Hull (Graham scan) ───────────────────────────────────────────────
function cross(O, A, B) {
  return (A[0] - O[0]) * (B[1] - O[1]) - (A[1] - O[1]) * (B[0] - O[0])
}
function convexHull(pts) {
  if (pts.length < 3) return pts
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const lower = []
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop()
    lower.push(pt)
  }
  const upper = []
  for (let i = p.length - 1; i >= 0; i--) {
    const pt = p[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop()
    upper.push(pt)
  }
  upper.pop(); lower.pop()
  return lower.concat(upper)
}

// ─── Organism shape drawing ───────────────────────────────────────────────────
// g is a PIXI.Graphics with position already set to (o.x, o.y) and rotation to o.angle
// so everything is drawn relative to origin, facing +x

function drawOrganismShape(g, stage, r, mainColor, dimColor, limbCount) {
  switch (stage) {
    case 0: // Primordial dot
      g.circle(0, 0, r).fill({ color: mainColor, alpha: 0.9 })
      break

    case 1: { // Microbe – circle + nucleus blob
      g.circle(0, 0, r).fill({ color: mainColor, alpha: 0.85 })
      g.circle(r * 0.2, 0, r * 0.38).fill({ color: dimColor, alpha: 0.5 })
      break
    }

    case 2: { // Multicellular – oval with division membrane
      g.ellipse(0, 0, r * 1.35, r * 0.8).fill({ color: mainColor, alpha: 0.9 })
      // membrane line
      g.moveTo(0, -r * 0.8).lineTo(0, r * 0.8).stroke({ color: dimColor, alpha: 0.35, width: 1 })
      g.circle(-r * 0.38, 0, r * 0.28).fill({ color: dimColor, alpha: 0.4 })
      g.circle(r * 0.38, 0, r * 0.28).fill({ color: dimColor, alpha: 0.4 })
      break
    }

    case 3: { // Proto-worm – segmented body
      const nSeg = 3
      const spacing = r * 0.7
      for (let i = nSeg - 1; i >= 0; i--) {
        const sx = (i - (nSeg - 1) / 2) * spacing
        const sr = i === nSeg - 1 ? r * 0.8 : r * (0.62 - (nSeg - 1 - i) * 0.06)
        const alpha = i === nSeg - 1 ? 0.95 : 0.82
        g.circle(sx, 0, sr).fill({ color: mainColor, alpha })
      }
      // eyes on the leading segment
      const headX = ((nSeg - 1) - (nSeg - 1) / 2) * spacing
      g.circle(headX + r * 0.45, -r * 0.28, r * 0.13).fill({ color: 0xffffff, alpha: 0.9 })
      g.circle(headX + r * 0.45, r * 0.28, r * 0.13).fill({ color: 0xffffff, alpha: 0.9 })
      break
    }

    case 4: { // Arthropod – body + head + legs + antennae
      // body
      g.ellipse(0, 0, r * 1.35, r * 0.62).fill({ color: mainColor, alpha: 0.9 })
      // head
      g.circle(r * 1.1, 0, r * 0.44).fill({ color: mainColor, alpha: 0.92 })
      // antennae
      g.moveTo(r * 1.3, -r * 0.18).lineTo(r * 1.85, -r * 0.65).stroke({ color: dimColor, alpha: 0.65, width: 1 })
      g.moveTo(r * 1.3, r * 0.18).lineTo(r * 1.85, r * 0.65).stroke({ color: dimColor, alpha: 0.65, width: 1 })
      // legs (3 pairs minimum)
      const nLegs = Math.max(3, Math.min(6, Math.round(limbCount * 5) + 2))
      for (let i = 0; i < nLegs; i++) {
        const lx = -r * 0.7 + (i * r * 1.2 / (nLegs - 1))
        g.moveTo(lx, -r * 0.5).lineTo(lx - r * 0.15, -r * 1.1).stroke({ color: dimColor, alpha: 0.6, width: 1 })
        g.moveTo(lx, r * 0.5).lineTo(lx - r * 0.15, r * 1.1).stroke({ color: dimColor, alpha: 0.6, width: 1 })
      }
      // eyes
      g.circle(r * 1.22, -r * 0.18, r * 0.11).fill({ color: 0x111111 })
      g.circle(r * 1.22, r * 0.18, r * 0.11).fill({ color: 0x111111 })
      break
    }

    case 5: // Vertebrate – body + head + tail fin + limbs
    default: {
      // tail fin
      g.moveTo(-r * 1.5, 0).lineTo(-r * 2.1, -r * 0.65).lineTo(-r * 2.1, r * 0.65).closePath()
        .fill({ color: mainColor, alpha: 0.65 })
      // body
      g.ellipse(0, 0, r * 1.5, r * 0.62).fill({ color: mainColor, alpha: 0.9 })
      // dorsal fin
      g.moveTo(r * 0.2, -r * 0.6).lineTo(-r * 0.4, -r * 0.6).lineTo(-r * 0.1, -r * 1.15).closePath()
        .fill({ color: mainColor, alpha: 0.55 })
      // head
      g.circle(r * 1.25, 0, r * 0.52).fill({ color: mainColor, alpha: 0.95 })
      // limbs
      const nLimbs = Math.max(1, Math.round(limbCount * 2) + 1)
      for (let i = 0; i < nLimbs; i++) {
        const lx = -r * 0.5 + i * (r * 1.0 / Math.max(nLimbs - 1, 1))
        g.moveTo(lx, r * 0.58).lineTo(lx + r * 0.22, r * 1.2).stroke({ color: dimColor, alpha: 0.65, width: 1.5 })
      }
      // eye + pupil
      g.circle(r * 1.42, -r * 0.18, r * 0.18).fill({ color: 0xffffff, alpha: 0.9 })
      g.circle(r * 1.46, -r * 0.18, r * 0.09).fill({ color: 0x111111 })
      break
    }
  }
}

// ─── Renderer ────────────────────────────────────────────────────────────────

export class Renderer {
  constructor(container) {
    this.container = container
    this.app = null
    this.viewport = null
    this.hullLayer = null
    this.orgLayer = null
    this.foodLayer = null
    this.signalLayer = null
    this._orgSprites = new Map()   // id → Graphics
    this._foodSprites = []
    this._signalTexture = null
    this._signalSprite = null
    this._hullGraphics = null
    this._speciesHues = new Map()  // speciesId → hue (0-360)
    this.onSelectOrganism = null   // callback(id)
    this._oldestId = -1            // id of the oldest living organism
    this._predFlashes = []         // [{x1,y1,x2,y2,alpha}] — decaying flash lines
    this._flashGraphics = null
    this._tribalMemory = {}        // speciesId → [[x,y], ...]
    this._tribalGraphics = null
  }

  async init() {
    this.app = new PIXI.Application()
    await this.app.init({
      resizeTo: this.container,
      background: 0x080810,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    })
    this.container.appendChild(this.app.canvas)

    this.viewport = new Viewport({
      screenWidth: this.container.clientWidth,
      screenHeight: this.container.clientHeight,
      worldWidth: WORLD_W,
      worldHeight: WORLD_H,
      events: this.app.renderer.events,
    })
    this.app.stage.addChild(this.viewport)
    this.viewport
      .drag().pinch().wheel().decelerate()
      .clampZoom({ minScale: 0.05, maxScale: 8 })

    this.viewport.fit()
    this.viewport.moveCenter(WORLD_W / 2, WORLD_H / 2)

    // Background (stored for season color updates)
    this._bg = new PIXI.Graphics()
    this._bg.rect(0, 0, WORLD_W, WORLD_H).fill(0x08080f)
    this.viewport.addChild(this._bg)

    // Signal overlay
    const signalCanvas = document.createElement('canvas')
    signalCanvas.width = 200
    signalCanvas.height = 200
    this._signalCtx = signalCanvas.getContext('2d')
    this._signalTexture = PIXI.Texture.from(signalCanvas)
    this._signalSprite = new PIXI.Sprite(this._signalTexture)
    this._signalSprite.width = WORLD_W
    this._signalSprite.height = WORLD_H
    this._signalSprite.alpha = 0.25
    this.viewport.addChild(this._signalSprite)

    // Food density heatmap overlay
    const heatCanvas = document.createElement('canvas')
    heatCanvas.width = 100
    heatCanvas.height = 100
    this._heatCtx = heatCanvas.getContext('2d')
    this._heatTexture = PIXI.Texture.from(heatCanvas)
    this._heatSprite = new PIXI.Sprite(this._heatTexture)
    this._heatSprite.width = WORLD_W
    this._heatSprite.height = WORLD_H
    this._heatSprite.alpha = 0.22
    this.viewport.addChild(this._heatSprite)

    // Anchor markers (fixed territory centres, drawn once)
    this._anchorGraphics = new PIXI.Graphics()
    this._drawAnchors()
    this.viewport.addChild(this._anchorGraphics)

    // Hull layer (territory polygons, below food/organisms)
    this._hullGraphics = new PIXI.Graphics()
    this._hullGraphics.alpha = 1
    this.viewport.addChild(this._hullGraphics)

    // Food layer
    this.foodLayer = new PIXI.Container()
    this.viewport.addChild(this.foodLayer)

    // Organism layer
    this.orgLayer = new PIXI.Container()
    this.viewport.addChild(this.orgLayer)
    this.orgLayer.eventMode = 'static'

    // Predation flash overlay (above organisms)
    this._flashGraphics = new PIXI.Graphics()
    this.viewport.addChild(this._flashGraphics)

    // Tribal memory markers (below organisms)
    this._tribalGraphics = new PIXI.Graphics()
    this.viewport.addChild(this._tribalGraphics)

    window.addEventListener('resize', () => {
      this.viewport.resize(this.container.clientWidth, this.container.clientHeight)
    })
  }

  _drawAnchors() {
    // Mirror of Python _ANCHORS — 4×4 grid across the 4000×4000 world
    const W = 4000, H = 4000
    const cols = [0.12, 0.38, 0.62, 0.88]
    const rows = [0.12, 0.38, 0.62, 0.88]
    const g = this._anchorGraphics
    g.clear()
    for (const ry of rows) {
      for (const rx of cols) {
        const x = W * rx, y = H * ry
        // Subtle crosshair marker
        g.moveTo(x - 18, y).lineTo(x + 18, y).stroke({ color: 0x334466, alpha: 0.5, width: 1 })
        g.moveTo(x, y - 18).lineTo(x, y + 18).stroke({ color: 0x334466, alpha: 0.5, width: 1 })
        g.circle(x, y, 5).fill({ color: 0x223355, alpha: 0.5 })
      }
    }
  }

  setTerritoriesVisible(visible) {
    if (this._hullGraphics) this._hullGraphics.visible = visible
    if (this._anchorGraphics) this._anchorGraphics.visible = visible
  }

  // Called with species snapshot array when it arrives (every 100 ticks)
  updateHulls(speciesSnapshot, organisms) {
    if (!this._hullGraphics) return

    // Index organism positions by species_id
    const bySpecies = new Map()
    for (const [, o] of organisms) {
      const sid = o.speciesId ?? -1
      if (sid < 0) continue
      if (!bySpecies.has(sid)) bySpecies.set(sid, [])
      bySpecies.get(sid).push([o.x, o.y])
    }

    // Update hue lookup from snapshot
    for (const sp of speciesSnapshot) {
      this._speciesHues.set(sp.id, sp.hue)
    }

    const g = this._hullGraphics
    g.clear()

    for (const [sid, pts] of bySpecies) {
      if (pts.length < 3) continue
      const hue = this._speciesHues.get(sid) ?? 0
      const hullColor = hslToHex(hue / 360, 0.65, 0.5)
      const hull = convexHull(pts)
      if (hull.length < 3) continue

      // Inflate hull slightly
      const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length
      const cy = hull.reduce((s, p) => s + p[1], 0) / hull.length
      const inflated = hull.map(([x, y]) => {
        const dx = x - cx; const dy = y - cy
        const len = Math.sqrt(dx * dx + dy * dy) || 1
        return [x + dx / len * 18, y + dy / len * 18]
      })

      g.moveTo(inflated[0][0], inflated[0][1])
      for (let i = 1; i < inflated.length; i++) g.lineTo(inflated[i][0], inflated[i][1])
      g.closePath().fill({ color: hullColor, alpha: 0.07 })
      g.moveTo(inflated[0][0], inflated[0][1])
      for (let i = 1; i < inflated.length; i++) g.lineTo(inflated[i][0], inflated[i][1])
      g.closePath().stroke({ color: hullColor, alpha: 0.22, width: 2 })
    }
  }

  updateOrganisms(organisms) {
    const seen = new Set()

    for (const [id, o] of organisms) {
      seen.add(id)
      let g = this._orgSprites.get(id)
      if (!g) {
        g = new PIXI.Graphics()
        g.eventMode = 'static'
        g.cursor = 'pointer'
        g.on('pointerdown', () => {
          if (this.onSelectOrganism) this.onSelectOrganism(id)
        })
        this._orgSprites.set(id, g)
        this.orgLayer.addChild(g)
      }

      // Position + rotation (draw shapes at local origin)
      g.x = o.x
      g.y = o.y
      g.rotation = o.angle

      const stage = bodyPlanStage(o.complexity)
      const r = o.radius

      let mainColor, dimColor
      if (o.isApex) {
        // Apex predators render as gray — brightness tracks energy
        const L = 0.25 + o.energyPct * 0.25
        mainColor = hslToHex(0, 0, L)
        dimColor  = hslToHex(0, 0, 0.7)
      } else {
        const displayHue = this._speciesHues.has(o.speciesId) ? this._speciesHues.get(o.speciesId) : o.hue
        mainColor = hslToHex(displayHue / 360, 0.92, 0.30 + o.energyPct * 0.32)
        dimColor  = hslToHex(displayHue / 360, 0.6, 0.65)
      }

      g.clear()
      drawOrganismShape(g, stage, r, mainColor, dimColor, o.limbCount ?? 0)

      // Direction indicator (always points in local +x = facing direction)
      if (stage <= 1) {
        // Just a small dot nub for microbes
        g.circle(r * 0.9, 0, r * 0.28).fill({ color: 0xffffff, alpha: 0.25 })
      }
      // For stage 2+ the head/fin already indicates direction

      // Crown halo for the oldest organism
      if (id === this._oldestId) {
        g.circle(0, 0, r + 5).stroke({ color: 0xffdd44, width: 2, alpha: 0.85 })
        // Crown spikes
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2
          const ix = Math.cos(a) * (r + 5), iy = Math.sin(a) * (r + 5)
          const ox = Math.cos(a) * (r + 11), oy = Math.sin(a) * (r + 11)
          g.moveTo(ix, iy).lineTo(ox, oy).stroke({ color: 0xffdd44, width: 1.5, alpha: 0.7 })
        }
      }
    }

    // Remove dead sprites
    for (const [id, g] of this._orgSprites) {
      if (!seen.has(id)) {
        this.orgLayer.removeChild(g)
        g.destroy()
        this._orgSprites.delete(id)
      }
    }
  }

  updateFood(patches) {
    for (const s of this._foodSprites) { this.foodLayer.removeChild(s); s.destroy() }
    this._foodSprites = []
    for (const [x, y, qtyPct, typeId] of patches) {
      const g = new PIXI.Graphics()
      const r = 3 + qtyPct * 8
      const color = typeId === 2 ? 0x884422 : typeId === 1 ? 0x4488aa : 0x33aa55
      g.circle(x, y, r).fill({ color, alpha: 0.3 + qtyPct * 0.7 })
      this.foodLayer.addChild(g)
      this._foodSprites.push(g)
    }
    this._updateFoodHeatmap(patches)
  }

  _updateFoodHeatmap(patches) {
    if (!this._heatCtx) return
    const ctx = this._heatCtx
    const W = 100, H = 100
    ctx.clearRect(0, 0, W, H)
    const grid = new Float32Array(W * H)
    for (const [x, y, qtyPct] of patches) {
      const gx = Math.floor((x / WORLD_W) * W)
      const gy = Math.floor((y / WORLD_H) * H)
      if (gx >= 0 && gx < W && gy >= 0 && gy < H) grid[gy * W + gx] += qtyPct
    }
    let maxVal = 0
    for (let i = 0; i < grid.length; i++) if (grid[i] > maxVal) maxVal = grid[i]
    if (maxVal <= 0) return
    const imgData = ctx.createImageData(W, H)
    for (let i = 0; i < W * H; i++) {
      const v = grid[i] / maxVal
      imgData.data[i * 4]     = 20
      imgData.data[i * 4 + 1] = Math.floor(180 * v)
      imgData.data[i * 4 + 2] = 50
      imgData.data[i * 4 + 3] = Math.floor(v * 220)
    }
    ctx.putImageData(imgData, 0, 0)
    this._heatTexture.update()
  }

  updateSeason(temperature) {
    if (!this._bg) return
    // temperature 0=cold winter, 1=hot summer
    // Cold: deep blue-black, Hot: warm dark amber
    const r = Math.round(6 + temperature * 18)
    const g = Math.round(7 + temperature * 3)
    const b = Math.round(30 - temperature * 18)
    const color = (r << 16) | (g << 8) | b
    this._bg.clear()
    this._bg.rect(0, 0, WORLD_W, WORLD_H).fill(color)
  }

  setOldestId(id) {
    this._oldestId = id
  }

  addPredationFlashes(events) {
    for (const [x1, y1, x2, y2] of events) {
      this._predFlashes.push({ x1, y1, x2, y2, alpha: 1.0 })
    }
  }

  tickFlashes() {
    if (!this._flashGraphics) return
    this._flashGraphics.clear()
    this._predFlashes = this._predFlashes.filter(f => f.alpha > 0.05)
    for (const f of this._predFlashes) {
      this._flashGraphics.moveTo(f.x1, f.y1).lineTo(f.x2, f.y2)
        .stroke({ color: 0xff4422, width: 2, alpha: f.alpha })
      f.alpha *= 0.7
    }
  }

  updateTribalMemory(tribalMemory) {
    if (!this._tribalGraphics) return
    this._tribalGraphics.clear()
    for (const [, locs] of Object.entries(tribalMemory)) {
      for (const [x, y] of locs) {
        this._tribalGraphics.circle(x, y, 4).stroke({ color: 0xffcc00, width: 1, alpha: 0.35 })
      }
    }
  }

  updateSignal(signalGrid) {
    if (!signalGrid || !this._signalCtx) return
    const ctx = this._signalCtx
    const res = 200
    const imgData = ctx.createImageData(res, res)
    for (let i = 0; i < res * res; i++) {
      const v = Math.min(1, signalGrid[i] || 0)
      imgData.data[i * 4]     = 80
      imgData.data[i * 4 + 1] = 160
      imgData.data[i * 4 + 2] = 255
      imgData.data[i * 4 + 3] = Math.floor(v * 180)
    }
    ctx.putImageData(imgData, 0, 0)
    this._signalTexture.update()
  }
}

// complexity → body plan stage (mirrors Python logic)
function bodyPlanStage(c) {
  if (c < 0.05) return 0
  if (c < 0.15) return 1
  if (c < 0.30) return 2
  if (c < 0.50) return 3
  if (c < 0.75) return 4
  return 5
}

function hslToHex(h, s, l) {
  let r, g, b
  if (s === 0) { r = g = b = l } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    r = hue2rgb(p, q, h + 1 / 3)
    g = hue2rgb(p, q, h)
    b = hue2rgb(p, q, h - 1 / 3)
  }
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255)
}
function hue2rgb(p, q, t) {
  if (t < 0) t += 1; if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}
