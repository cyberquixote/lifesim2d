import { decodeSnapshot, mergeSnapshot, emptyState } from './decode.js'
import { Renderer } from './renderer.js'
import { StatsPanel, showOrganismDetail } from './stats.js'
import { initUI, updateTopBar, updateEventLog } from './ui.js'
import { drawCreature } from './creature_artist.js'

const state = emptyState()
const renderer = new Renderer(document.getElementById('canvas-wrap'))
const statsPanel = new StatsPanel()

let selectedId = null
let selectedOrgData = null
let followingId = null

// Narration history (newest first)
const _narrateHistory = []
const MAX_NARRATE = 8

function addNarration(text) {
  if (!text) return
  _narrateHistory.unshift(text)
  if (_narrateHistory.length > MAX_NARRATE) _narrateHistory.pop()
  document.getElementById('narrator-box').textContent = _narrateHistory[0]
  const hist = document.getElementById('narration-history')
  if (hist && _narrateHistory.length > 1) {
    hist.innerHTML = _narrateHistory.slice(1).map(t =>
      `<hr class="narrate-sep"><div class="narrate-old">${t}</div>`
    ).join('')
  }
}

const STAGE_NAMES = ['Primordial Dot', 'Microbe', 'Multicellular', 'Vermicular', 'Arthropod', 'Vertebrate']
const BEHAVIOR_ICONS = {
  neutral: '⚪', expansionist: '🔴', defensive: '🔵',
  cooperative: '🟢', survival: '🟡', spiritual: '✨'
}

function initLaunchModal() {
  // Sync slider labels
  const sliders = [
    { id: 'lc-pop',      val: 'lc-pop-val',      fmt: v => Math.round(v) },
    { id: 'lc-mut',      val: 'lc-mut-val',      fmt: v => `${(v/100).toFixed(2)}×` },
    { id: 'lc-food',     val: 'lc-food-val',     fmt: v => (v/100).toFixed(1) },
    { id: 'lc-lifespan', val: 'lc-lifespan-val', fmt: v => `${(v/100).toFixed(1)}×` },
    { id: 'lc-barrier',  val: 'lc-barrier-val',  fmt: v => v == 0 ? 'Off' : `${Math.round(v)}%` },
  ]
  for (const { id, val, fmt } of sliders) {
    const el = document.getElementById(id)
    const lbl = document.getElementById(val)
    el.addEventListener('input', () => { lbl.textContent = fmt(el.value) })
    lbl.textContent = fmt(el.value)
  }

  document.getElementById('btn-launch').addEventListener('click', async () => {
    const pop      = parseInt(document.getElementById('lc-pop').value)
    const mut      = parseInt(document.getElementById('lc-mut').value) / 100
    const food     = parseInt(document.getElementById('lc-food').value) / 100
    const lifespan = parseInt(document.getElementById('lc-lifespan').value) / 100
    const barrier  = parseInt(document.getElementById('lc-barrier')?.value ?? 0) / 100

    await fetch('/control/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initial_population: pop, mutation_rate: mut, food_abundance: food, lifespan_multiplier: lifespan }),
    })
    if (barrier > 0) {
      await fetch('/control/variables', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ species_barrier: barrier }),
      })
    }

    // Sync bottom-bar sliders to match launch settings
    document.getElementById('sl-mut').value = mut * 100
    document.getElementById('lbl-mut').textContent = `${mut.toFixed(1)}×`
    document.getElementById('sl-food').value = food * 100
    document.getElementById('lbl-food').textContent = food.toFixed(2)
    document.getElementById('sl-lifespan').value = lifespan * 100
    document.getElementById('lbl-lifespan').textContent = `${lifespan.toFixed(1)}×`
    document.getElementById('sl-barrier').value = barrier * 100
    document.getElementById('lbl-barrier').textContent = barrier === 0 ? 'Off' : `${Math.round(barrier * 100)}%`

    document.getElementById('launch-modal').classList.add('hidden')
  })
}

async function main() {
  // Wire launch modal immediately — it's pure DOM, doesn't need the renderer
  initLaunchModal()

  try {
    console.log('[lifesim] starting renderer init')
    await renderer.init()
    console.log('[lifesim] renderer ready')
    statsPanel.init()
    console.log('[lifesim] stats panel ready')

    renderer.onSelectOrganism = async (id) => {
      selectedId = id
      const res = await fetch(`/organism/${id}`)
      const data = await res.json()
      if (data.error) return
      selectedOrgData = data
      showCreaturePanel(data)
      showOrganismDetail(data)

      // Fetch lineage
      const linRes = await fetch(`/lineage/${id}`)
      const linData = await linRes.json()
      showLineage(linData.chain || [])

      // Show belief button if sentient
      const beliefBtn = document.getElementById('btn-belief')
      if (data.sentience > 0.1) {
        beliefBtn.style.display = ''
        beliefBtn.onclick = async () => {
          const tribeId = data.tribe_id ?? 0
          beliefBtn.textContent = '⌛ Generating…'
          const r = await fetch(`/ollama/belief/${tribeId}`, { method: 'POST' })
          const d = await r.json()
          addNarration(d.text || '[No response from Ollama]')
          beliefBtn.textContent = '🙏 Generate Belief System'
        }
      } else {
        beliefBtn.style.display = 'none'
      }
    }

    initUI({
      onPause: () => {},
      onSpeed: () => {},
      onVariables: () => {},
      onEvent: () => {},
      onBehavior: () => {},
    })

    // --- Territory toggle (off by default) ---
    let territoriesVisible = false
    renderer.setTerritoriesVisible(false)
    const btnTerr = document.getElementById('btn-territories')
    btnTerr.addEventListener('click', () => {
      territoriesVisible = !territoriesVisible
      renderer.setTerritoriesVisible(territoriesVisible)
      btnTerr.classList.toggle('active', territoriesVisible)
    })

    // --- Save / Load / Restart / Settings ---
    document.getElementById('btn-save').addEventListener('click', () => openSavesModal(false))
    document.getElementById('btn-load').addEventListener('click', () => openSavesModal(true))

    document.getElementById('btn-restart').addEventListener('click', async () => {
      if (!confirm('Restart the simulation? All progress will be lost.')) return
      await fetch('/control/restart', { method: 'POST' })
    })

    // AI enabled/disabled — apply on load from localStorage
    function applyAiToggle(enabled) {
      document.body.classList.toggle('ai-disabled', !enabled)
      localStorage.setItem('lifesim-ai-enabled', enabled ? '1' : '0')
    }
    applyAiToggle(localStorage.getItem('lifesim-ai-enabled') === '1')

    document.getElementById('btn-settings').addEventListener('click', async () => {
      const res = await fetch('/config/ollama')
      const cfg = await res.json()
      document.getElementById('settings-ollama-url').value = cfg.base_url === 'http://localhost:11434' ? '' : cfg.base_url
      document.getElementById('settings-fast-model').value = cfg.fast_model
      document.getElementById('settings-deep-model').value = cfg.deep_model
      document.getElementById('settings-status').textContent = cfg.available ? '✓ Ollama reachable' : '✗ Ollama unreachable'
      document.getElementById('settings-status').style.color = cfg.available ? '#44aa66' : '#aa4444'
      // Reflect current AI toggle state in checkbox
      document.getElementById('settings-ai-enabled').checked = localStorage.getItem('lifesim-ai-enabled') !== '0'
      document.getElementById('settings-modal').classList.add('open')
    })

    document.getElementById('settings-cancel').addEventListener('click', () => {
      document.getElementById('settings-modal').classList.remove('open')
    })
    document.getElementById('settings-modal').addEventListener('click', (e) => {
      if (e.target === document.getElementById('settings-modal'))
        document.getElementById('settings-modal').classList.remove('open')
    })

    document.getElementById('settings-save').addEventListener('click', async () => {
      const url = document.getElementById('settings-ollama-url').value.trim() || 'http://localhost:11434'
      const fm = document.getElementById('settings-fast-model').value.trim()
      const dm = document.getElementById('settings-deep-model').value.trim()
      // Save AI toggle immediately (doesn't need Ollama connection)
      applyAiToggle(document.getElementById('settings-ai-enabled').checked)

      const statusEl = document.getElementById('settings-status')
      statusEl.textContent = 'Testing connection…'
      statusEl.style.color = '#888'
      const res = await fetch('/config/ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_url: url, fast_model: fm || undefined, deep_model: dm || undefined }),
      })
      const d = await res.json()
      if (d.available) {
        statusEl.textContent = '✓ Connected! Closing…'
        statusEl.style.color = '#44aa66'
        setTimeout(() => {
          document.getElementById('settings-modal').classList.remove('open')
          checkOllamaStatus()
        }, 800)
      } else {
        statusEl.textContent = '✗ Could not reach Ollama at that address'
        statusEl.style.color = '#aa4444'
      }
    })

    document.getElementById('saves-close-btn').addEventListener('click', () => {
      document.getElementById('saves-modal').classList.remove('open')
    })
    document.getElementById('saves-modal').addEventListener('click', (e) => {
      if (e.target === document.getElementById('saves-modal'))
        document.getElementById('saves-modal').classList.remove('open')
    })

    document.getElementById('saves-save-btn').addEventListener('click', async () => {
      const label = document.getElementById('save-label-input').value.trim()
      const res = await fetch('/saves/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label }),
      })
      const d = await res.json()
      document.getElementById('save-label-input').value = ''
      await refreshSavesList()
      const btn = document.getElementById('saves-save-btn')
      btn.textContent = `✓ Saved: ${d.filename}`
      setTimeout(() => { btn.textContent = '💾 Save Now' }, 2000)
    })

    // Narrator button
    document.getElementById('btn-narrate').addEventListener('click', async () => {
      const btn = document.getElementById('btn-narrate')
      btn.textContent = '⌛ Generating…'
      try {
        const res = await fetch('/ollama/narrate', { method: 'POST' })
        const data = await res.json()
        const narText = data.text || '[No response]'
        addNarration(narText)
        if (window._tts) window._tts(narText)
      } catch {
        addNarration('[Ollama unavailable]')
      }
      btn.textContent = '▶ Narrate Latest Event'
    })

    // Auto-narrator: runs every 60 seconds, calls /ollama/narrate-world
    let autoNarrateEnabled = false
    const btnAutoNarrate = document.getElementById('btn-auto-narrate')
    btnAutoNarrate.classList.add('active')
    btnAutoNarrate.addEventListener('click', () => {
      autoNarrateEnabled = !autoNarrateEnabled
      btnAutoNarrate.classList.toggle('active', autoNarrateEnabled)
      btnAutoNarrate.textContent = autoNarrateEnabled ? '⏱ Auto On' : '⏱ Auto Off'
    })

    async function runAutoNarrate() {
      if (!autoNarrateEnabled) return
      try {
        const res = await fetch('/ollama/narrate-world', { method: 'POST' })
        const data = await res.json()
        if (data.text) {
          addNarration(data.text)
          if (window._tts) window._tts(data.text)
        }
      } catch {}
    }
    // First run after 10s (let world warm up), then every 60s
    setTimeout(runAutoNarrate, 10000)
    setInterval(runAutoNarrate, 60000)

    // Annual Report button
    document.getElementById('btn-yearly-report').addEventListener('click', async () => {
      const btn = document.getElementById('btn-yearly-report')
      btn.textContent = '⌛ Generating…'
      btn.disabled = true
      try {
        const res = await fetch('/ollama/yearly-report', { method: 'POST' })
        const data = await res.json()
        const text = data.text || '[No response from Ollama]'
        addNarration(`📋 Annual Report — Year ${data.year}:\n${text}`)
      } catch (e) {
        addNarration('📋 Annual Report failed — Ollama unavailable.')
      } finally {
        btn.textContent = '📋 Annual Report'
        btn.disabled = false
      }
    })

    // TTS toggle
    let ttsEnabled = false
    const ttsBtn = document.getElementById('btn-tts')
    ttsBtn.addEventListener('click', () => {
      ttsEnabled = !ttsEnabled
      ttsBtn.textContent = ttsEnabled ? '🔊 Voice On' : '🔇 Voice Off'
      ttsBtn.style.borderColor = ttsEnabled ? '#44aa66' : ''
      ttsBtn.style.color = ttsEnabled ? '#88ffcc' : ''
      if (!ttsEnabled) speechSynthesis.cancel()
    })
    window._tts = (text) => {
      if (!ttsEnabled || !text || !window.speechSynthesis) return
      const u = new SpeechSynthesisUtterance(text)
      u.rate = 0.88; u.pitch = 0.95
      speechSynthesis.cancel()
      speechSynthesis.speak(u)
    }

    // Species gallery: clicking a portrait zooms to that species on world map
    window.onSpeciesSelect = (speciesId) => {
      // Find centroid of all organisms with that speciesId
      let sx = 0, sy = 0, count = 0
      for (const [, o] of state.organisms) {
        if (o.speciesId === speciesId) { sx += o.x; sy += o.y; count++ }
      }
      if (count > 0) {
        renderer.viewport.animate({
          position: { x: sx / count, y: sy / count },
          scale: 2.5,
          time: 600,
        })
      }
    }

    // Click-to-follow
    document.getElementById('btn-follow')?.addEventListener('click', () => {
      if (!selectedId) return
      if (followingId === selectedId) {
        followingId = null
        document.getElementById('btn-follow').textContent = '📍 Follow Organism'
        document.getElementById('btn-follow').classList.remove('active')
      } else {
        followingId = selectedId
        document.getElementById('btn-follow').textContent = '🔒 Following'
        document.getElementById('btn-follow').classList.add('active')
      }
    })

    // Species detail modal close
    document.getElementById('modal-close')?.addEventListener('click', () => {
      document.getElementById('species-modal')?.classList.remove('open')
    })
    document.getElementById('species-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'species-modal') e.target.classList.remove('open')
    })

    // Sidebar resize handle
    const sidebarHandle = document.getElementById('sidebar-handle')
    const sidebar = document.getElementById('sidebar')
    if (sidebarHandle && sidebar) {
      let resizing = false, startX = 0, startW = 0
      sidebarHandle.addEventListener('mousedown', (e) => {
        resizing = true; startX = e.clientX; startW = sidebar.offsetWidth
        document.body.style.userSelect = 'none'
        e.preventDefault()
      })
      window.addEventListener('mousemove', (e) => {
        if (!resizing) return
        const dx = startX - e.clientX  // sidebar is on right, drag left = wider
        sidebar.style.width = Math.min(600, Math.max(200, startW + dx)) + 'px'
      })
      window.addEventListener('mouseup', () => {
        resizing = false; document.body.style.userSelect = ''
      })
    }

    // Check Ollama status
    checkOllamaStatus()

    // Multi-user: if sim is already running (tick > 0, not paused), skip launch modal
    try {
      const statusRes = await fetch('/control/status')
      const statusData = await statusRes.json()
      if (statusData.tick > 0 || !statusData.paused) {
        document.getElementById('launch-modal').classList.add('hidden')
      }
    } catch (_) { /* server not yet ready, leave modal visible */ }

    console.log('[lifesim] connecting WebSocket')
    connectWS()
  } catch (err) {
    console.error('[lifesim] main() error:', err)
  }
}

async function checkOllamaStatus() {
  try {
    const res = await fetch('/ollama/status')
    const data = await res.json()
    const el = document.getElementById('narrator-status')
    if (data.available) {
      el.textContent = `(${data.fast_model} + ${data.deep_model})`
      el.style.color = '#44aa66'
    } else {
      el.textContent = '(Ollama offline)'
      el.style.color = '#aa4444'
    }
  } catch {
    document.getElementById('narrator-status').textContent = '(unavailable)'
  }
}

function showCreaturePanel(data) {
  const panel = document.getElementById('creature-panel')
  panel.classList.add('visible')

  const canvas = document.getElementById('creature-canvas')
  const ctx = canvas.getContext('2d')
  const g = data.genome || {}
  drawCreature(ctx, g, 120)

  const stage = data.body_plan_stage ?? 0
  const infoEl = document.getElementById('creature-info')

  const genomeFields = [
    { key: 'size', max: 3, color: '#4488ff' },
    { key: 'speed', max: 3, color: '#44ffaa' },
    { key: 'complexity', max: 1, color: '#ff88cc' },
    { key: 'aggression', max: 1, color: '#ff4466' },
    { key: 'kin_recognition', max: 1, color: '#aa44ff' },
    { key: 'communication', max: 1, color: '#ffaa44' },
    { key: 'limb_count', max: 1, color: '#44ffff' },
    { key: 'diet', max: 1, color: '#ffcc44' },
  ]

  const rows = genomeFields.map(({ key, max, color }) => {
    const v = g[key] ?? 0
    const pct = Math.min(1, v / max)
    return `<div class="genome-row">
      <label>${key}</label>
      <div class="genome-bar-bg"><div class="genome-bar" style="width:${Math.round(pct*100)}%;background:${color}"></div></div>
      <span>${typeof v === 'number' ? v.toFixed(2) : v}</span>
    </div>`
  }).join('')

  const bIcon = BEHAVIOR_ICONS[data.behavior_mode] || '⚪'
  const genderIcon = data.gender === 'F' ? '♀' : '♂'
  const genderColor = data.gender === 'F' ? '#ff88cc' : '#88ccff'
  infoEl.innerHTML = `
    <div class="stage-badge">Stage ${stage}: ${STAGE_NAMES[stage] || 'Unknown'}</div>
    <div style="color:#aac;margin-bottom:5px;font-size:11px">
      ID: ${data.id} &nbsp;·&nbsp; Gen: <b style="color:#88ffcc">${data.generation}</b>
      &nbsp;·&nbsp; <b style="color:${genderColor}">${genderIcon} ${data.gender === 'F' ? 'Female' : 'Male'}</b><br>
      Sp: ${data.species_id ?? '?'} &nbsp;·&nbsp;
      Sentience: <b style="color:#cc99ff">${(data.sentience * 100).toFixed(1)}%</b><br>
      Mode: ${bIcon} ${data.behavior_mode}
    </div>
    ${rows}
  `
}

function showLineage(chain) {
  const el = document.getElementById('lineage-info')
  if (!chain.length) { el.innerHTML = ''; return }
  const chips = chain.map(a =>
    `<span class="ancestor-chip" title="Gen ${a.generation}">G${a.generation}·${a.id}</span>`
  ).join(' ← ')
  el.innerHTML = `<div style="color:#556;font-size:10px;margin-bottom:3px">ANCESTRY</div>
    <div id="lineage-chain">${chips}</div>`
}

async function refreshSavesList() {
  const res = await fetch('/saves')
  const { saves } = await res.json()
  const listEl = document.getElementById('saves-list')
  if (!saves.length) {
    listEl.innerHTML = '<div style="color:#445;font-size:11px;padding:6px">No saves yet.</div>'
    return
  }
  listEl.innerHTML = saves.map(s => `
    <div class="save-entry">
      <span class="save-name">${s.filename}</span>
      <span class="save-meta">${s.modified} · ${s.size_kb}KB</span>
      <button class="save-load-btn" data-file="${s.filename}">Load</button>
    </div>
  `).join('')
  listEl.querySelectorAll('.save-load-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.textContent = '…'
      const res = await fetch('/saves/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: btn.dataset.file }),
      })
      const d = await res.json()
      document.getElementById('saves-modal').classList.remove('open')
      if (d.error) alert('Load failed: ' + d.error)
    })
  })
}

async function openSavesModal(focusLoad) {
  await refreshSavesList()
  document.getElementById('saves-modal').classList.add('open')
  if (!focusLoad) document.getElementById('save-label-input').focus()
}

function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${proto}://${location.host}/ws`)
  ws.binaryType = 'arraybuffer'

  const dot = document.getElementById('status-dot')

  ws.onopen = () => {
    dot.style.background = '#3c3'
    console.log('[lifesim] WebSocket connected')
  }

  ws.onmessage = (evt) => {
    const snap = decodeSnapshot(evt.data)
    mergeSnapshot(state, snap)

    renderer.updateOrganisms(state.organisms)
    if (state.foodPatches.length > 0) renderer.updateFood(state.foodPatches)
    if (state.signalGrid) renderer.updateSignal(state.signalGrid)
    if (state.climate) renderer.updateSeason(state.climate.temperature ?? 0.5)

    // Click-to-follow: keep viewport centered on selected organism
    if (followingId !== null) {
      const fo = state.organisms.get(followingId)
      if (fo) {
        renderer.viewport.moveCenter(fo.x, fo.y)
      } else {
        followingId = null
        const btn = document.getElementById('btn-follow')
        if (btn) { btn.textContent = '📍 Follow Organism'; btn.classList.remove('active') }
      }
    }

    updateTopBar(state.stats, state.tick, state.climate)
    statsPanel.update(state.stats, state.tick)

    // Update oldest organism stat + highlight on canvas
    if (state.stats?.oldest_age != null) {
      const el = document.getElementById('stat-oldest')
      if (el) el.textContent = `${state.stats.oldest_age}t`
    }
    if (state.stats?.oldest_id != null) {
      renderer.setOldestId(state.stats.oldest_id)
    }

    // Predation flash events
    if (snap.predation_events?.length) {
      renderer.addPredationFlashes(snap.predation_events)
    }
    renderer.tickFlashes()

    // Tribal memory markers
    if (snap.tribal_memory) {
      renderer.updateTribalMemory(snap.tribal_memory)
    }

    // Auto-pause signaled by backend
    if (snap.auto_pause) {
      // engine already paused itself; update button state
      const btn = document.getElementById('btn-play')
      if (btn) { btn.textContent = '▶ Play'; btn.classList.remove('active') }
    }

    // Drift chart
    if (snap.drift_history?.length) {
      statsPanel.updateDrift(snap.drift_history)
    }

    // Ecology panel (diet ratio + complexity histogram) — every tick
    statsPanel.updateEcology(state.organisms)

    // Count live organisms per species from real-time state (not stale server snapshot)
    const liveCounts = new Map()
    for (const [, o] of state.organisms) {
      if (o.speciesId >= 0) liveCounts.set(o.speciesId, (liveCounts.get(o.speciesId) ?? 0) + 1)
    }

    if (state.species.length > 0) {
      // Inject live counts into the species snapshot before rendering
      const enriched = state.species.map(sp => ({ ...sp, population: liveCounts.get(sp.id) ?? sp.population }))
      statsPanel.updateSpecies(enriched)
      statsPanel.updatePhyloTree(enriched)
      renderer.updateHulls(enriched, state.organisms)
    }
    updateEventLog(state.events)

    // Refresh selected organism's creature panel every 20 ticks
    if (selectedId && snap.tick % 20 === 0) {
      const o = state.organisms.get(selectedId)
      if (o && selectedOrgData) {
        // Update genome from live state
        const canvas = document.getElementById('creature-canvas')
        if (canvas) {
          const ctx = canvas.getContext('2d')
          const sp = state.species?.find(s => s.id === o.speciesId)
          const displayHue = o.isApex ? -1 : (sp?.hue ?? o.hue)
          drawCreature(ctx, {
            hue: displayHue, complexity: o.complexity, limb_count: o.limbCount,
            symmetry: o.symmetry, size: selectedOrgData.genome?.size || 1,
            diet: selectedOrgData.genome?.diet || 0,
            energyPct: o.energyPct, isApex: o.isApex,
          }, 120)
        }
      }
    }
  }

  ws.onclose = () => {
    dot.style.background = '#c33'
    console.log('[lifesim] WebSocket disconnected — reconnecting in 2s')
    setTimeout(connectWS, 2000)
  }

  ws.onerror = (e) => {
    console.error('[lifesim] WS error', e)
    ws.close()
  }
}

main()
