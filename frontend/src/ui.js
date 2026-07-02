import { setLang, getLang, applyTranslations } from './i18n.js'

export function initUI(callbacks) {
  const { onPause, onSpeed, onVariables, onEvent, onBehavior } = callbacks

  // ── Theme toggle ──────────────────────────────────────────────────────────
  const btnTheme = document.getElementById('btn-theme')
  if (btnTheme) {
    const saved = localStorage.getItem('lifesim-theme') || 'dark'
    if (saved === 'light') { document.body.classList.add('theme-light'); btnTheme.textContent = '☀️' }
    btnTheme.addEventListener('click', () => {
      const light = document.body.classList.toggle('theme-light')
      btnTheme.textContent = light ? '☀️' : '🌙'
      localStorage.setItem('lifesim-theme', light ? 'light' : 'dark')
    })
  }

  // ── Language switcher ─────────────────────────────────────────────────────
  const langSel = document.getElementById('lang-select')
  if (langSel) {
    langSel.value = getLang()
    langSel.addEventListener('change', () => setLang(langSel.value))
    applyTranslations()
  }

  const btnPause = document.getElementById('btn-pause')
  let paused = false
  btnPause.addEventListener('click', async () => {
    const res = await fetch('/control/pause', { method: 'POST' })
    const data = await res.json()
    paused = data.paused
    btnPause.textContent = paused ? '▶ Resume' : '⏸ Pause'
    btnPause.classList.toggle('active', paused)
    onPause(paused)
  })

  const speedSlider = document.getElementById('speed-slider')
  const speedLabel = document.getElementById('speed-label')
  speedSlider.addEventListener('input', () => {
    const v = speedSlider.value / 100
    const display = v < 0.01 ? '~0×' : `${Math.pow(100, v).toFixed(v < 0.5 ? 2 : 0)}×`
    speedLabel.textContent = display
    fetch('/control/speed', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speed: v }),
    })
    onSpeed(v)
  })

  // Boost toggle — 50 ticks per loop (~100× normal throughput)
  const btnBoost = document.getElementById('btn-boost')
  if (btnBoost) {
    let boosted = false
    btnBoost.addEventListener('click', async () => {
      const res = await fetch('/control/boost', { method: 'POST' })
      const d = await res.json()
      boosted = d.boost
      btnBoost.classList.toggle('active', boosted)
      btnBoost.textContent = boosted ? '⚡ Boost ON' : '⚡ Boost'
    })
  }

  // Step button — advance one tick while paused
  const btnStep = document.getElementById('btn-step')
  if (btnStep) {
    btnStep.addEventListener('click', () => {
      fetch('/control/step', { method: 'POST' })
    })
  }

  function makeSlider(id, labelId, scale, key, fmt) {
    const el = document.getElementById(id)
    const lbl = document.getElementById(labelId)
    const format = fmt || (v => v.toFixed(2))
    const update = () => { lbl.textContent = format(el.value / scale) }
    el.addEventListener('input', () => {
      update()
      fetch('/control/variables', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: el.value / scale }),
      })
    })
    update()  // initialize label from current slider value
  }
  makeSlider('sl-food', 'lbl-food', 100, 'food_abundance', v => v.toFixed(2))

  // Mutation rate — show as multiplier (1× = normal)
  const mutEl = document.getElementById('sl-mut')
  const mutLbl = document.getElementById('lbl-mut')
  mutEl.addEventListener('input', () => {
    const v = mutEl.value / 100
    mutLbl.textContent = `${v.toFixed(1)}×`
    fetch('/control/variables', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mutation_rate: v }),
    })
  })
  mutLbl.textContent = `${(mutEl.value / 100).toFixed(1)}×`

  // Temperature — show in °F (0→32°F, 0.5→77°F, 1→122°F)
  const tempEl = document.getElementById('sl-temp')
  const tempLbl = document.getElementById('lbl-temp')
  tempEl.addEventListener('input', () => {
    const v = tempEl.value / 100
    tempLbl.textContent = `${Math.round(32 + v * 90)}°F`
    fetch('/control/variables', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ temperature: v }),
    })
  })
  tempLbl.textContent = `${Math.round(32 + (tempEl.value / 100) * 90)}°F`

  // Species barrier (special label)
  const barrierEl = document.getElementById('sl-barrier')
  const barrierLbl = document.getElementById('lbl-barrier')
  const updateBarrier = () => {
    const v = barrierEl.value / 100
    barrierLbl.textContent = v === 0 ? 'Off' : `${Math.round(v * 100)}%`
  }
  barrierEl.addEventListener('input', () => {
    updateBarrier()
    fetch('/control/variables', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ species_barrier: barrierEl.value / 100 }),
    })
  })
  updateBarrier()  // initialize label

  // Longevity (lifespan multiplier)
  const lifespanEl = document.getElementById('sl-lifespan')
  const lifespanLbl = document.getElementById('lbl-lifespan')
  const updateLifespan = () => { lifespanLbl.textContent = `${(lifespanEl.value / 100).toFixed(1)}×` }
  lifespanEl.addEventListener('input', () => {
    updateLifespan()
    fetch('/control/variables', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lifespan_multiplier: lifespanEl.value / 100 }),
    })
  })
  updateLifespan()  // initialize label

  // Behavior override
  const behaviorSel = document.getElementById('behavior-select')
  behaviorSel.addEventListener('change', () => {
    const mode = behaviorSel.value === 'auto' ? null : behaviorSel.value
    fetch('/control/behavior', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    })
    if (onBehavior) onBehavior(mode)
  })

  for (const [btnId, type] of [['btn-drought','drought'],['btn-boom','boom'],['btn-plague','plague']]) {
    document.getElementById(btnId).addEventListener('click', () => {
      fetch('/control/event', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, duration: 500 }),
      })
      onEvent(type)
    })
  }

  // Screenshot export
  const btnScreen = document.getElementById('btn-screenshot')
  if (btnScreen) {
    btnScreen.addEventListener('click', () => {
      const canvas = document.querySelector('#sim-canvas canvas')
      if (!canvas) return
      const link = document.createElement('a')
      link.download = `lifesim-t${Date.now()}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
    })
  }

  // Apex predator spawn
  const btnSpawnPredator = document.getElementById('btn-spawn-predator')
  if (btnSpawnPredator) {
    btnSpawnPredator.addEventListener('click', () => {
      fetch('/control/spawn_predator', { method: 'POST' })
    })
  }

  // Pause-on-event toggles
  const chkSpeciation = document.getElementById('chk-pause-speciation')
  const chkExtinction = document.getElementById('chk-pause-extinction')
  function sendPauseOnEvent() {
    fetch('/control/variables', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pause_on_speciation: chkSpeciation?.checked ?? false,
        pause_on_extinction: chkExtinction?.checked ?? false,
      }),
    })
  }
  if (chkSpeciation) chkSpeciation.addEventListener('change', sendPauseOnEvent)
  if (chkExtinction) chkExtinction.addEventListener('change', sendPauseOnEvent)
}

export function updateTopBar(stats, tick, climate) {
  if (!stats) return
  document.getElementById('stat-pop').textContent = stats.population ?? '-'
  if (stats.mutation_count != null) {
    document.getElementById('stat-mutations').textContent = stats.mutation_count.toLocaleString()
    const tot = document.getElementById('mutation-total')
    if (tot) tot.textContent = stats.mutation_count.toLocaleString()
  }
  if (stats.species_count != null) {
    document.getElementById('stat-species').textContent = stats.species_count
  }
  document.getElementById('stat-tick').textContent = tick ?? '-'
  document.getElementById('stat-food').textContent = stats.food_total != null ? Math.round(stats.food_total).toLocaleString() : '-'
  document.getElementById('stat-temp').textContent = climate ? `${Math.round(32 + climate.temperature * 90)}°F` : '-'
  if (climate?.season != null) {
    const a = climate.season  // season_angle 0–2π
    const icon = a < Math.PI / 2 ? '🌸' : a < Math.PI ? '☀️' : a < Math.PI * 1.5 ? '🍂' : '❄️'
    const name = a < Math.PI / 2 ? 'Spring' : a < Math.PI ? 'Summer' : a < Math.PI * 1.5 ? 'Autumn' : 'Winter'
    const el = document.getElementById('stat-season')
    if (el) { el.textContent = icon; el.title = name }
  }
  document.getElementById('stat-tickms').textContent = stats.tick_ms != null ? `${stats.tick_ms}ms` : '-'
  if (stats.year != null) document.getElementById('stat-year').textContent = stats.year.toFixed(1)
  if (stats.day != null) document.getElementById('stat-day').textContent = stats.day
  if (stats.max_generation != null) document.getElementById('stat-gen').textContent = stats.max_generation
  if (stats.oldest_age != null) {
    const el = document.getElementById('stat-oldest')
    if (el) el.textContent = `${stats.oldest_age}t`
  }
}

export function updateEventLog(events) {
  if (!events || events.length === 0) return
  const log = document.getElementById('event-log')
  for (const ev of events) {
    // Deduplicate by tick+type
    if (document.querySelector(`[data-ev="${ev.tick}-${ev.type}"]`)) continue
    const div = document.createElement('div')
    div.className = `event-entry ${ev.type}`
    div.dataset.ev = `${ev.tick}-${ev.type}`
    const yearStr = ev.year != null ? `<span class="year-tag">Y${ev.year} </span>` : ''
    if (ev.type === 'generation_milestone') {
      div.innerHTML = `${yearStr}🧬 Gen <b>${ev.generation}</b> reached (complexity: ${ev.complexity})`
    } else if (ev.type === 'sentience_milestone') {
      div.innerHTML = `${yearStr}✨ Sentience <b>${ev.sentience}</b> — Gen ${ev.generation} [${ev.behavior}]`
    } else if (ev.type === 'mutation') {
      div.innerHTML = `${yearStr}🔀 Mutation in <b>${(ev.genes || []).join(', ')}</b> (G${ev.generation})`
    } else if (ev.type === 'new_species') {
      div.innerHTML = `${yearStr}🌿 <b>+${ev.new}</b> new species — ${ev.species_count} total`
      div.style.borderColor = '#ffaa44'
    } else if (ev.type === 'extinction') {
      div.innerHTML = `${yearStr}💀 <b>${ev.lost}</b> species extinct — ${ev.species_count} remain`
      div.style.borderColor = '#aa4422'
    } else if (ev.type === 'apex_predator') {
      div.innerHTML = `${yearStr}🦈 Apex predator spawned at (${ev.x}, ${ev.y})`
      div.style.borderColor = '#888'
    } else {
      div.innerHTML = `${yearStr}${ev.type}`
    }
    log.insertBefore(div, log.firstChild)
    // Keep last 20
    while (log.children.length > 20) log.removeChild(log.lastChild)
  }
}
