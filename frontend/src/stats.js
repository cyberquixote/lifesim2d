import { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, BarController, BarElement, Tooltip, Legend, Filler } from 'chart.js'
import { drawCreature } from './creature_artist.js'
Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, BarController, BarElement, Tooltip, Legend, Filler)

const MAX_HISTORY = 300

export class StatsPanel {
  constructor() {
    this._popHistory = []
    this._tickHistory = []
    this._popChart = null
    this._speciesChart = null
    this._complexityChart = null
    this._driftChart = null
    this._speciesHistory = {}
    this._speciesSnap = []  // kept for popup access
  }

  init() {
    const popCtx = document.getElementById('pop-chart').getContext('2d')
    this._popChart = new Chart(popCtx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [{
          label: 'Population',
          data: [],
          borderColor: '#5577ff',
          backgroundColor: 'rgba(85,119,255,0.1)',
          borderWidth: 1.5,
          pointRadius: 0,
          fill: true,
          tension: 0.3,
        }]
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { display: false },
          y: { ticks: { color: '#556', font: { size: 10 } }, grid: { color: '#1a1a2a' } }
        }
      }
    })

    const spCtx = document.getElementById('species-chart').getContext('2d')
    this._speciesChart = new Chart(spCtx, {
      type: 'bar',
      data: { labels: ['Species'], datasets: [] },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { stacked: true, display: false },
          y: { stacked: true, ticks: { color: '#556', font: { size: 10 } }, grid: { color: '#1a1a2a' } }
        }
      }
    })

    // Genetic drift chart
    const driftEl = document.getElementById('drift-chart')
    if (driftEl) {
      this._driftChart = new Chart(driftEl.getContext('2d'), {
        type: 'line',
        data: {
          labels: [],
          datasets: [{
            label: 'Genetic Drift',
            data: [],
            borderColor: '#ff9944',
            backgroundColor: 'rgba(255,153,68,0.1)',
            borderWidth: 1.5,
            pointRadius: 0,
            fill: true,
            tension: 0.3,
          }]
        },
        options: {
          animation: false,
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { display: false },
            y: { min: 0, ticks: { color: '#556', font: { size: 10 } }, grid: { color: '#1a1a2a' } }
          }
        }
      })
    }

    // complexity bar is pure HTML, no Chart.js needed
  }

  update(stats, tick) {
    if (!stats) return
    this._popHistory.push(stats.population)
    this._tickHistory.push(tick)
    if (this._popHistory.length > MAX_HISTORY) {
      this._popHistory.shift()
      this._tickHistory.shift()
    }

    this._popChart.data.labels = this._tickHistory.map(t => t % 50 === 0 ? t : '')
    this._popChart.data.datasets[0].data = this._popHistory
    this._popChart.update('none')
  }

  updateDrift(driftHistory) {
    if (!this._driftChart || !driftHistory || driftHistory.length === 0) return
    this._driftChart.data.labels = driftHistory.map(d => d.tick)
    this._driftChart.data.datasets[0].data = driftHistory.map(d => d.drift)
    this._driftChart.update('none')
  }

  updateSpecies(speciesSnapshot) {
    if (!speciesSnapshot || speciesSnapshot.length === 0) return
    this._speciesSnap = speciesSnapshot
    const chart = this._speciesChart
    // Only living species in the population bar chart
    const living = speciesSnapshot.filter(s => !s.extinct && s.population > 0)
    const labels = living.map(s => `Sp.${s.id}`)
    const data = living.map(s => s.population)
    const colors = living.map(s => `hsl(${s.hue},65%,50%)`)

    chart.data.labels = labels
    chart.data.datasets = [{
      data,
      backgroundColor: colors,
      borderColor: colors.map(c => c.replace('50%', '35%')),
      borderWidth: 1,
    }]
    chart.update('none')

    const tot = document.getElementById('species-total')
    if (tot) tot.textContent = living.length

    this._updateGallery(living)
  }

  _updateGallery(speciesSnapshot) {
    const container = document.getElementById('species-gallery')
    if (!container) return

    // Keep top 30 species by population (already sorted by -population from server)
    const top = speciesSnapshot.slice(0, 30)
    const PORTRAIT_SIZE = 60

    // Remove cards for extinct species
    const activeIds = new Set(top.map(s => s.id))
    container.querySelectorAll('.species-card').forEach(card => {
      if (!activeIds.has(Number(card.dataset.sid))) card.remove()
    })

    for (const sp of top) {
      let card = container.querySelector(`.species-card[data-sid="${sp.id}"]`)
      if (!card) {
        card = document.createElement('div')
        card.className = 'species-card'
        card.dataset.sid = sp.id

        const canvas = document.createElement('canvas')
        canvas.width = PORTRAIT_SIZE
        canvas.height = PORTRAIT_SIZE
        canvas.style.cssText = 'border-radius:4px;display:block;margin:0 auto'
        card.appendChild(canvas)

        const label = document.createElement('div')
        label.className = 'sp-label'
        card.appendChild(label)

        const pop = document.createElement('div')
        pop.className = 'sp-pop'
        card.appendChild(pop)

        card.addEventListener('click', () => {
          if (window.onSpeciesSelect) window.onSpeciesSelect(sp.id)
          showSpeciesDetailModal(sp)
        })

        const nameBtn = document.createElement('button')
        nameBtn.className = 'sp-name-btn'
        nameBtn.textContent = '🏷'
        nameBtn.title = 'AI-generate a species name'
        nameBtn.addEventListener('click', async (e) => {
          e.stopPropagation()
          nameBtn.textContent = '…'
          try {
            const res = await fetch(`/ollama/name_species/${sp.id}`, { method: 'POST' })
            const d = await res.json()
            nameBtn.textContent = d.name || '?'
            nameBtn.title = d.name || ''
          } catch { nameBtn.textContent = '🏷' }
        })
        card.appendChild(nameBtn)

        container.appendChild(card)
      }

      // Repaint portrait
      const canvas = card.querySelector('canvas')
      const ctx = canvas.getContext('2d')
      if (sp.avg_genome && Object.keys(sp.avg_genome).length > 0) {
        const genome = { ...sp.avg_genome, hue: sp.hue, energyPct: 0.75 }
        drawCreaturePortrait(ctx, genome, PORTRAIT_SIZE)
      }
      card.querySelector('.sp-label').textContent = `Sp.${sp.id}`
      card.querySelector('.sp-pop').textContent = sp.population
      card.style.borderColor = `hsl(${sp.hue},55%,38%)`
    }
  }

  updateEcology(organisms) {
    if (!organisms || organisms.size === 0) return
    let herb = 0, omni = 0, carn = 0, total = 0
    const stageCounts = [0,0,0,0,0,0]
    for (const [, o] of organisms) {
      total++
      const diet = o.diet ?? 0.3
      if (diet < 0.35) herb++
      else if (diet > 0.65) carn++
      else omni++
      const stage = Math.min(5, Math.floor((o.complexity ?? 0) * 6))
      stageCounts[stage]++
    }
    if (total > 0) {
      document.getElementById('diet-herb').style.width = `${(herb/total*100).toFixed(1)}%`
      document.getElementById('diet-omni').style.width = `${(omni/total*100).toFixed(1)}%`
      document.getElementById('diet-carn').style.width = `${(carn/total*100).toFixed(1)}%`
    }
    // Complexity stacked bar
    const cxBar = document.getElementById('complexity-bar')
    const cxLeg = document.getElementById('complexity-legend')
    if (cxBar && total > 0) {
      const stageColors = ['#334','#3a5a9a','#2a8a5a','#8a7a2a','#8a4a22','#8a2222']
      const stageNames = ['S0','S1','S2','S3','S4','S5']
      cxBar.innerHTML = stageCounts.map((n, i) =>
        n > 0 ? `<div style="width:${(n/total*100).toFixed(1)}%;background:${stageColors[i]};transition:width 0.4s" title="Stage ${i}: ${n}"></div>` : ''
      ).join('')
      cxLeg.innerHTML = stageCounts.map((n, i) =>
        n > 0 ? `<span style="color:${stageColors[i]};filter:brightness(1.6)">■ ${stageNames[i]}:${n}</span>` : ''
      ).join('')
    }
  }

  updatePhyloTree(speciesSnapshot) {
    const container = document.getElementById('phylo-tree')
    if (!container || !speciesSnapshot || speciesSnapshot.length === 0) return

    const species = speciesSnapshot
    const byId = new Map(species.map(s => [s.id, s]))

    // Build depth map via BFS from roots
    const depth = new Map()
    const childrenOf = new Map()
    for (const sp of species) {
      const pid = sp.parent_species_id
      if (pid !== undefined && pid !== -1 && byId.has(pid)) {
        if (!childrenOf.has(pid)) childrenOf.set(pid, [])
        childrenOf.get(pid).push(sp.id)
        if (!depth.has(sp.id)) depth.set(sp.id, 0)
      } else {
        depth.set(sp.id, 0)
      }
    }
    // BFS to set depths
    const queue = species.filter(s => depth.get(s.id) === 0).map(s => s.id)
    for (let qi = 0; qi < queue.length; qi++) {
      const sid = queue[qi]
      const children = childrenOf.get(sid) || []
      for (const cid of children) {
        depth.set(cid, (depth.get(sid) ?? 0) + 1)
        queue.push(cid)
      }
    }

    const maxDepth = Math.max(0, ...depth.values())
    const ROW_H = 30, COL_W = 44, PAD = 14
    const svgH = (maxDepth + 1) * ROW_H + PAD * 2
    const svgW = Math.max(species.length * COL_W + PAD * 2, 200)

    // Assign x positions per depth level
    const byDepth = new Map()
    for (const sp of species) {
      const d = depth.get(sp.id) ?? 0
      if (!byDepth.has(d)) byDepth.set(d, [])
      byDepth.get(d).push(sp.id)
    }
    const posX = new Map(), posY = new Map()
    for (const [d, ids] of byDepth) {
      ids.forEach((id, i) => {
        posX.set(id, PAD + i * COL_W + COL_W / 2)
        posY.set(id, PAD + d * ROW_H + ROW_H / 2)
      })
    }

    // Build SVG
    let lines = '', nodes = ''
    for (const sp of species) {
      const x = posX.get(sp.id) ?? 0, y = posY.get(sp.id) ?? 0
      const pid = sp.parent_species_id
      if (pid !== undefined && pid !== -1 && posX.has(pid)) {
        const px = posX.get(pid), py = posY.get(pid)
        const lineStyle = sp.extinct ? 'stroke:#2a3a4a;stroke-width:1;stroke-dasharray:3,3' : 'stroke:#2a3a4a;stroke-width:1'
        lines += `<line x1="${px}" y1="${py}" x2="${x}" y2="${y}" style="${lineStyle}"/>`
      }
      const hue = sp.hue ?? 0
      if (sp.extinct) {
        // Faded crossed-out node for extinct species
        const col = `hsl(${hue},30%,35%)`
        nodes += `<circle cx="${x}" cy="${y}" r="7" fill="${col}" opacity="0.45" title="Sp.${sp.id} (extinct @ t${sp.last_seen_tick})"/>`
        nodes += `<line x1="${x-5}" y1="${y-5}" x2="${x+5}" y2="${y+5}" stroke="#aa4444" stroke-width="1.2" opacity="0.6"/>`
        nodes += `<line x1="${x+5}" y1="${y-5}" x2="${x-5}" y2="${y+5}" stroke="#aa4444" stroke-width="1.2" opacity="0.6"/>`
        nodes += `<text x="${x}" y="${y + 16}" text-anchor="middle" opacity="0.4" font-size="8">${sp.id}✝</text>`
      } else {
        const col = `hsl(${hue},70%,50%)`
        nodes += `<circle cx="${x}" cy="${y}" r="7" fill="${col}" opacity="0.9" title="Sp.${sp.id} pop:${sp.population}"/>`
        nodes += `<text x="${x}" y="${y + 16}" text-anchor="middle">${sp.id}</text>`
      }
    }
    container.innerHTML = `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">${lines}${nodes}</svg>`
  }
}

export function showOrganismDetail(data) {
  const panel = document.getElementById('inspect-panel')
  const detail = document.getElementById('organism-detail')
  if (!data) { panel.style.display = 'none'; return }
  panel.style.display = ''

  const g = data.genome
  const rows = Object.entries(g).map(([k, v]) => {
    if (typeof v !== 'number') return ''
    const pct = Math.max(0, Math.min(1, v / getMax(k)))
    return `<div class="genome-row">
      <span style="width:110px;color:#667">${k}</span>
      <div class="genome-bar-bg"><div class="genome-bar" style="width:${Math.round(pct*100)}%;background:${barColor(k)}"></div></div>
      <span style="width:40px;color:#99b;text-align:right">${typeof v === 'number' ? v.toFixed(2) : v}</span>
    </div>`
  }).join('')

  detail.innerHTML = `<div style="color:#aac;margin-bottom:6px">ID: ${data.id} &nbsp; Age: ${data.age}</div>${rows}`
}

function showSpeciesDetailModal(sp) {
  const modal = document.getElementById('species-modal')
  const content = document.getElementById('modal-content')
  if (!modal || !content) return

  const g = sp.avg_genome || {}
  const geneMax = { size: 3, speed: 3, diet: 1, aggression: 1, kin_recognition: 1,
                    communication: 1, complexity: 1, limb_count: 2, symmetry: 1 }
  const barRows = Object.entries(g).map(([k, v]) => {
    const pct = Math.max(0, Math.min(1, v / (geneMax[k] || 1))) * 100
    return `<div class="genome-bar-row">
      <div class="genome-bar-label"><span>${k}</span><span>${typeof v === 'number' ? v.toFixed(3) : v}</span></div>
      <div class="genome-bar-track"><div class="genome-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
    </div>`
  }).join('')

  const dietLabel = (g.diet ?? 0.3) < 0.35 ? 'Herbivore' : (g.diet ?? 0.3) > 0.65 ? 'Carnivore' : 'Omnivore'
  const stage = Math.min(5, Math.floor((g.complexity ?? 0) * 6))

  content.innerHTML = `
    <h2 style="color:hsl(${sp.hue},70%,65%)">Species ${sp.id}</h2>
    <div style="font-size:11px;color:#778;margin-bottom:10px">
      Population: <b style="color:#aac">${sp.population}</b> &nbsp;·&nbsp;
      Diet: <b style="color:#aac">${dietLabel}</b> &nbsp;·&nbsp;
      Body Stage: <b style="color:#aac">${stage}</b>
    </div>
    <div style="font-size:10px;color:#556;margin-bottom:6px;text-transform:uppercase;letter-spacing:1px">Avg Genome</div>
    ${barRows}
  `
  modal.classList.add('open')
}

function drawCreaturePortrait(ctx, genome, size) {
  // drawCreature does clearRect internally; set canvas CSS bg for dark background
  ctx.canvas.style.background = '#050510'
  drawCreature(ctx, genome, size)
}

function getMax(key) {
  const maxes = { size: 3, speed: 3, sense_radius: 200, metabolism_rate: 0.2, max_lifespan: 8000,
    hue: 360, diet: 1, fertility: 1, kin_recognition: 1, aggression: 1, communication: 1 }
  return maxes[key] || 1
}
function barColor(key) {
  const colors = { size: '#4488ff', speed: '#44ffaa', diet: '#ff6644', aggression: '#ff4466',
    kin_recognition: '#aa44ff', communication: '#ffaa44' }
  return colors[key] || '#5577ff'
}
