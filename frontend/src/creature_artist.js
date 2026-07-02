/**
 * Procedural creature portrait renderer — Canvas2D version.
 * Mirrors the exact same body-plan shapes as drawOrganismShape in renderer.js
 * so the portrait always looks identical to the organism on the world canvas.
 */

function hsl(h, s, l, a = 1) {
  return `hsla(${h},${s}%,${l}%,${a})`
}

function bodyPlanStage(complexity) {
  if (complexity < 0.05) return 0
  if (complexity < 0.15) return 1
  if (complexity < 0.30) return 2
  if (complexity < 0.50) return 3
  if (complexity < 0.75) return 4
  return 5
}

export function drawCreaturePortrait(ctx, genome, size = 120) {
  const stage = bodyPlanStage(genome.complexity || 0)
  const hue = genome.hue ?? 0
  const limbCount = genome.limb_count ?? 0
  const energyPct = genome.energyPct ?? 0.7

  const cx = size / 2
  const cy = size / 2
  const r = size * 0.22

  // Apex predators render gray; match renderer color formula exactly for others
  let mainColor, dimColor
  if (genome.isApex || hue === -1) {
    const L = Math.round(25 + energyPct * 25)
    mainColor = `hsl(0,0%,${L}%)`
    dimColor  = 'hsl(0,0%,70%)'
  } else {
    mainColor = hsl(hue, 92, 30 + energyPct * 32)
    dimColor  = hsl(hue, 60, 65)
  }

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.translate(cx, cy)
  // Rotate so "facing right" on the canvas = facing up in portrait
  ctx.rotate(-Math.PI / 2)

  switch (stage) {
    case 0: _stage0(ctx, r, mainColor); break
    case 1: _stage1(ctx, r, mainColor, dimColor); break
    case 2: _stage2(ctx, r, mainColor, dimColor); break
    case 3: _stage3(ctx, r, mainColor); break
    case 4: _stage4(ctx, r, mainColor, dimColor, limbCount); break
    default: _stage5(ctx, r, mainColor, dimColor, limbCount); break
  }

  ctx.restore()
}

// Alias used by the Selected Creature panel
export { drawCreaturePortrait as drawCreature }

// ─── Stage renderers — match drawOrganismShape in renderer.js 1:1 ─────────────

function _stage0(ctx, r, color) {
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = color; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1
  // direction nub (matches renderer: small dot at +x edge)
  ctx.beginPath(); ctx.arc(r * 0.9, 0, r * 0.28, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill()
}

function _stage1(ctx, r, mainColor, dimColor) {
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1
  ctx.beginPath(); ctx.arc(r * 0.2, 0, r * 0.38, 0, Math.PI * 2)
  ctx.fillStyle = dimColor; ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1
  // direction nub
  ctx.beginPath(); ctx.arc(r * 0.9, 0, r * 0.28, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill()
}

function _stage2(ctx, r, mainColor, dimColor) {
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.35, r * 0.8, 0, 0, Math.PI * 2)
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1
  ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(0, r * 0.8)
  ctx.strokeStyle = dimColor; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1
  for (const ox of [-r * 0.38, r * 0.38]) {
    ctx.beginPath(); ctx.arc(ox, 0, r * 0.28, 0, Math.PI * 2)
    ctx.fillStyle = dimColor; ctx.globalAlpha = 0.4; ctx.fill(); ctx.globalAlpha = 1
  }
}

function _stage3(ctx, r, mainColor) {
  const nSeg = 3, spacing = r * 0.7
  for (let i = nSeg - 1; i >= 0; i--) {
    const sx = (i - (nSeg - 1) / 2) * spacing
    const sr = i === nSeg - 1 ? r * 0.8 : r * (0.62 - (nSeg - 1 - i) * 0.06)
    ctx.beginPath(); ctx.arc(sx, 0, sr, 0, Math.PI * 2)
    ctx.fillStyle = mainColor; ctx.globalAlpha = i === nSeg - 1 ? 0.95 : 0.82; ctx.fill(); ctx.globalAlpha = 1
  }
  const headX = ((nSeg - 1) - (nSeg - 1) / 2) * spacing
  for (const ey of [-r * 0.28, r * 0.28]) {
    ctx.beginPath(); ctx.arc(headX + r * 0.45, ey, r * 0.13, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill()
  }
}

function _stage4(ctx, r, mainColor, dimColor, limbCount) {
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.35, r * 0.62, 0, 0, Math.PI * 2)
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1
  ctx.beginPath(); ctx.arc(r * 1.1, 0, r * 0.44, 0, Math.PI * 2)
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.92; ctx.fill(); ctx.globalAlpha = 1
  ctx.strokeStyle = dimColor; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.65
  for (const [dy1, dy2] of [[-r * 0.18, -r * 0.65], [r * 0.18, r * 0.65]]) {
    ctx.beginPath(); ctx.moveTo(r * 1.3, dy1); ctx.lineTo(r * 1.85, dy2); ctx.stroke()
  }
  const nLegs = Math.max(3, Math.min(6, Math.round(limbCount * 5) + 2))
  ctx.globalAlpha = 0.6
  for (let i = 0; i < nLegs; i++) {
    const lx = -r * 0.7 + (i * r * 1.2 / (nLegs - 1))
    ctx.beginPath(); ctx.moveTo(lx, -r * 0.5); ctx.lineTo(lx - r * 0.15, -r * 1.1); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(lx, r * 0.5); ctx.lineTo(lx - r * 0.15, r * 1.1); ctx.stroke()
  }
  ctx.globalAlpha = 1
  for (const ey of [-r * 0.18, r * 0.18]) {
    ctx.beginPath(); ctx.arc(r * 1.22, ey, r * 0.11, 0, Math.PI * 2)
    ctx.fillStyle = '#111'; ctx.fill()
  }
}

function _stage5(ctx, r, mainColor, dimColor, limbCount) {
  ctx.beginPath(); ctx.moveTo(-r * 1.5, 0); ctx.lineTo(-r * 2.1, -r * 0.65); ctx.lineTo(-r * 2.1, r * 0.65); ctx.closePath()
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.65; ctx.fill(); ctx.globalAlpha = 1
  ctx.beginPath(); ctx.ellipse(0, 0, r * 1.5, r * 0.62, 0, 0, Math.PI * 2)
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1
  ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.6); ctx.lineTo(-r * 0.4, -r * 0.6); ctx.lineTo(-r * 0.1, -r * 1.15); ctx.closePath()
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1
  ctx.beginPath(); ctx.arc(r * 1.25, 0, r * 0.52, 0, Math.PI * 2)
  ctx.fillStyle = mainColor; ctx.globalAlpha = 0.95; ctx.fill(); ctx.globalAlpha = 1
  const nLimbs = Math.max(1, Math.round(limbCount * 2) + 1)
  ctx.strokeStyle = dimColor; ctx.lineWidth = 2; ctx.globalAlpha = 0.65
  for (let i = 0; i < nLimbs; i++) {
    const lx = -r * 0.5 + i * (r * 1.0 / Math.max(nLimbs - 1, 1))
    ctx.beginPath(); ctx.moveTo(lx, r * 0.58); ctx.lineTo(lx + r * 0.22, r * 1.2); ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.beginPath(); ctx.arc(r * 1.42, -r * 0.18, r * 0.18, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill()
  ctx.beginPath(); ctx.arc(r * 1.46, -r * 0.18, r * 0.09, 0, Math.PI * 2)
  ctx.fillStyle = '#111'; ctx.fill()
}
