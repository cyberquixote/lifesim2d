const DICT = {
  en: {
    // topbar
    'lbl-pop': 'Pop', 'lbl-mutations': 'Mutations', 'lbl-species': 'Species',
    'lbl-maxgen': 'Max Gen', 'lbl-year': 'Year', 'lbl-day': 'Day',
    'lbl-tick': 'Tick', 'lbl-food': 'Food', 'lbl-temp': 'Temp',
    'lbl-tickms': 'ms/tick', 'lbl-eldest': 'Eldest',
    // sidebar panels
    'panel-population': 'Population', 'panel-species-gallery': 'Species Gallery',
    'panel-selected': 'Selected Creature', 'panel-events': 'Events',
    'panel-narrator': 'Narrator', 'panel-ecology': 'Ecology',
    'panel-phylogeny': 'Phylogeny', 'panel-drift': 'Genetic Drift',
    'panel-tools': 'Tools',
    // bottom bar
    'btn-pause': '⏸ Pause', 'btn-play': '▶ Play',
    'btn-step': '⏭ Step', 'btn-boost': '⚡ Boost',
    'lbl-speed': 'Speed',
    'sl-food-lbl': 'Food Abundance', 'sl-mut-lbl': 'Mutation Rate',
    'sl-temp-lbl': 'Temperature', 'sl-barrier-lbl': 'Species Barrier',
    'sl-lifespan-lbl': 'Longevity',
    'lbl-behavior': 'Behavior',
    'lbl-events': 'Events',
    'btn-drought': '🔥 Drought', 'btn-boom': '🌿 Boom', 'btn-plague': '☠️ Plague',
    'btn-territories': '🗺 Territories', 'btn-save': '💾 Save',
    'btn-load': '📂 Load', 'btn-restart': '↺ Restart', 'btn-settings': '⚙ Settings',
    // narrator buttons
    'btn-narrate': '▶ Narrate Latest Event', 'btn-auto-narrate-on': '⏱ Auto On',
    'btn-auto-narrate-off': '⏱ Auto Off', 'btn-yearly-report': '📋 Annual Report',
    // tools panel
    'btn-screenshot': '📷 Screenshot', 'tools-autopause': 'Auto-pause on event:',
    'chk-speciation': 'New Species', 'chk-extinction': 'Extinction',
    // launch modal
    'launch-sub': 'Autonomous evolutionary simulation — configure before launch',
    'lc-pop-lbl': 'Initial Population', 'lc-mut-lbl': 'Evolutionary Pressure',
    'lc-food-lbl': 'Food Abundance', 'lc-lifespan-lbl': 'Longevity',
    'lc-barrier-lbl': 'Species Barrier', 'btn-launch': '▶ Launch Simulation',
  },
  es: {
    'lbl-pop': 'Pob', 'lbl-mutations': 'Mutaciones', 'lbl-species': 'Especies',
    'lbl-maxgen': 'Gen Máx', 'lbl-year': 'Año', 'lbl-day': 'Día',
    'lbl-tick': 'Tick', 'lbl-food': 'Comida', 'lbl-temp': 'Temp',
    'lbl-tickms': 'ms/tick', 'lbl-eldest': 'Mayor',
    'panel-population': 'Población', 'panel-species-gallery': 'Galería de Especies',
    'panel-selected': 'Criatura Seleccionada', 'panel-events': 'Eventos',
    'panel-narrator': 'Narrador', 'panel-ecology': 'Ecología',
    'panel-phylogeny': 'Filogenia', 'panel-drift': 'Deriva Genética',
    'panel-tools': 'Herramientas',
    'btn-pause': '⏸ Pausar', 'btn-play': '▶ Reanudar',
    'btn-step': '⏭ Paso', 'btn-boost': '⚡ Turbo',
    'lbl-speed': 'Velocidad',
    'sl-food-lbl': 'Abundancia Alimentaria', 'sl-mut-lbl': 'Tasa de Mutación',
    'sl-temp-lbl': 'Temperatura', 'sl-barrier-lbl': 'Barrera de Especie',
    'sl-lifespan-lbl': 'Longevidad',
    'lbl-behavior': 'Comportamiento', 'lbl-events': 'Eventos',
    'btn-drought': '🔥 Sequía', 'btn-boom': '🌿 Explosión', 'btn-plague': '☠️ Plaga',
    'btn-territories': '🗺 Territorios', 'btn-save': '💾 Guardar',
    'btn-load': '📂 Cargar', 'btn-restart': '↺ Reiniciar', 'btn-settings': '⚙ Ajustes',
    'btn-narrate': '▶ Narrar Último Evento', 'btn-auto-narrate-on': '⏱ Auto Activado',
    'btn-auto-narrate-off': '⏱ Auto Desactivado', 'btn-yearly-report': '📋 Informe Anual',
    'btn-screenshot': '📷 Captura', 'tools-autopause': 'Pausar automáticamente:',
    'chk-speciation': 'Nueva Especie', 'chk-extinction': 'Extinción',
    'launch-sub': 'Simulación evolutiva autónoma — configure antes de lanzar',
    'lc-pop-lbl': 'Población Inicial', 'lc-mut-lbl': 'Presión Evolutiva',
    'lc-food-lbl': 'Abundancia Alimentaria', 'lc-lifespan-lbl': 'Longevidad',
    'lc-barrier-lbl': 'Barrera de Especie', 'btn-launch': '▶ Lanzar Simulación',
  },
  pt: {
    'lbl-pop': 'Pop', 'lbl-mutations': 'Mutações', 'lbl-species': 'Espécies',
    'lbl-maxgen': 'Ger Máx', 'lbl-year': 'Ano', 'lbl-day': 'Dia',
    'lbl-tick': 'Tick', 'lbl-food': 'Comida', 'lbl-temp': 'Temp',
    'lbl-tickms': 'ms/tick', 'lbl-eldest': 'Mais Velho',
    'panel-population': 'População', 'panel-species-gallery': 'Galeria de Espécies',
    'panel-selected': 'Criatura Selecionada', 'panel-events': 'Eventos',
    'panel-narrator': 'Narrador', 'panel-ecology': 'Ecologia',
    'panel-phylogeny': 'Filogenia', 'panel-drift': 'Deriva Genética',
    'panel-tools': 'Ferramentas',
    'btn-pause': '⏸ Pausar', 'btn-play': '▶ Retomar',
    'btn-step': '⏭ Passo', 'btn-boost': '⚡ Turbo',
    'lbl-speed': 'Velocidade',
    'sl-food-lbl': 'Abundância Alimentar', 'sl-mut-lbl': 'Taxa de Mutação',
    'sl-temp-lbl': 'Temperatura', 'sl-barrier-lbl': 'Barreira de Espécie',
    'sl-lifespan-lbl': 'Longevidade',
    'lbl-behavior': 'Comportamento', 'lbl-events': 'Eventos',
    'btn-drought': '🔥 Seca', 'btn-boom': '🌿 Explosão', 'btn-plague': '☠️ Praga',
    'btn-territories': '🗺 Territórios', 'btn-save': '💾 Guardar',
    'btn-load': '📂 Carregar', 'btn-restart': '↺ Reiniciar', 'btn-settings': '⚙ Definições',
    'btn-narrate': '▶ Narrar Último Evento', 'btn-auto-narrate-on': '⏱ Auto Ligado',
    'btn-auto-narrate-off': '⏱ Auto Desligado', 'btn-yearly-report': '📋 Relatório Anual',
    'btn-screenshot': '📷 Captura', 'tools-autopause': 'Pausar automaticamente:',
    'chk-speciation': 'Nova Espécie', 'chk-extinction': 'Extinção',
    'launch-sub': 'Simulação evolutiva autónoma — configure antes de lançar',
    'lc-pop-lbl': 'População Inicial', 'lc-mut-lbl': 'Pressão Evolutiva',
    'lc-food-lbl': 'Abundância Alimentar', 'lc-lifespan-lbl': 'Longevidade',
    'lc-barrier-lbl': 'Barreira de Espécie', 'btn-launch': '▶ Lançar Simulação',
  },
}

let _lang = localStorage.getItem('lifesim-lang') || 'en'

export function t(key) {
  return (DICT[_lang] && DICT[_lang][key]) || DICT.en[key] || key
}

export function setLang(lang) {
  if (!DICT[lang]) return
  _lang = lang
  localStorage.setItem('lifesim-lang', lang)
  applyTranslations()
}

export function getLang() { return _lang }

export function applyTranslations() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n
    const val = t(key)
    if (el.tagName === 'LABEL' && el.children.length === 0) {
      el.textContent = val
    } else if (el.tagName === 'BUTTON') {
      el.textContent = val
    } else {
      el.textContent = val
    }
  })
}
