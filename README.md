# LifeSim2D

**Browser-based autonomous evolutionary life simulation.**

Start with one organism. Watch life evolve.

Species diverge, predators emerge, colonies form, complexity grows — all without a script. Natural selection operates purely through survival pressure. No outcomes are predetermined.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Python](https://img.shields.io/badge/python-3.10%2B-blue)
![Docker](https://img.shields.io/badge/docker-ready-2496ed)

---

## Features

- **Emergent speciation** — genome drift produces distinct lineages, tracked with a live phylogenetic tree (extinct species shown as faded/crossed nodes)
- **Ecological stratification** — herbivores, omnivores, and carnivores emerge from a single continuous gene
- **Social behavior** — kin recognition drives flocking; communication enables tribal food memory (visualized as gold markers on canvas)
- **Predation** — carnivores hunt nearby herbivores; kills produce a brief red flash at the hunt location
- **Genetic drift chart** — tracks how far the gene pool has traveled from the primordial genome baseline
- **Oldest organism crown** — the longest-surviving organism is highlighted with a gold halo on the canvas
- **Seasonal cycles** — temperature oscillates, shifting food abundance and organism metabolism
- **AI narration** — local LLM (Ollama) provides scientific commentary, annual reports, AI-generated species names, and tribal belief systems; narrator is stateful (last 2 narrations used as context)
- **Multi-user** — multiple browser tabs connect simultaneously as observers; no conflicts
- **Real-time controls** — adjust food, mutation rate, temperature, species barrier, lifespan and trigger events (Drought, Plague, Boom) while the simulation runs
- **Screenshot export** — save the current canvas as PNG with one click
- **Auto-pause on event** — optionally pause automatically on speciation or extinction events

---

## Quick Start

### Option 1 — Docker (recommended, no setup required)

```bash
git clone https://github.com/cyberquixote/lifesim2d.git
cd lifesim2d
docker compose up
```

Open **http://localhost:8000**.

That's it. No Python, no Node.js required.

#### With Ollama AI narration

```bash
# Install Ollama: https://ollama.com
ollama pull gemma3
ollama pull mistral

docker compose up
# Ollama on your machine is auto-detected via host.docker.internal
```

To use a remote Ollama server:

```bash
OLLAMA_BASE_URL=http://your-server:11434 docker compose up
```

---

### Option 2 — Local (Python + Node.js)

```bash
git clone https://github.com/YOUR_USERNAME/lifesim2d.git
cd lifesim2d

make install    # installs Python deps + builds frontend (one-time)
make run        # starts on http://localhost:8000
```

#### Development mode (hot reload)

```bash
make dev        # backend reloads on Python changes; frontend on :5173 with HMR
```

---

## How to Use

The simulation starts **paused** with a configuration screen. Set your parameters and click **▶ Launch Simulation**.

| Parameter | Default | Effect |
|---|---|---|
| Initial Population | 2 | Starting organisms — always begins with one ♂ + one ♀ |
| Evolutionary Pressure | 0.10× | Mutation rate — low = realistic slow evolution |
| Food Abundance | 1.0 | Environmental richness |
| Longevity | 1.0× | Organism lifespan multiplier |
| Species Barrier | Off | Reproductive isolation — Off = free mating; 100% = strict same-species only |

### Controls

| Control | What it does |
|---|---|
| **⏸ / ▶** | Pause / Resume |
| **⏭ Step** | Advance one tick while paused |
| **⚡ Boost** | Toggle 50-ticks-per-loop mode (~50× throughput) |
| **Speed slider** | Logarithmic — left = slow observation, right = fast-forward |
| **Bottom sliders** | Food, mutation, temperature, species barrier, longevity |
| **🔥 Drought / 🌿 Boom / ☠️ Plague** | Environmental events |

### Reading the Canvas

| Element | Meaning |
|---|---|
| Colored circles | Organisms — color = species |
| Gold halo + spikes | Oldest living organism |
| Brief red flash | Predation event at that location |
| Faint gold circles | Tribal food memories (high-communication species) |
| Large green dots | Food patches — size = remaining quantity |
| Brown dots | Corpses (briefly visible) |
| Background color | Season — blue-black winter, amber summer |

### Sidebar

- **Population** — live count chart
- **Species Gallery** — portraits with real-time counts; click any card for genome breakdown; 🏷 button for AI-generated species name
- **Ecology** — diet distribution and body-plan stage bars
- **Phylogeny** — SVG species lineage tree with extinct species (faded/crossed)
- **Genetic Drift** — distance of gene pool from primordial baseline over time
- **Selected Creature** — genome, behavior, ancestry, follow-tracking
- **Narrator** — AI analysis; **📋 Annual Report** for year-in-review
- **Tools** — 📷 Screenshot export; auto-pause on speciation/extinction checkboxes

---

## Architecture

```
lifesim2d/
├── backend/
│   ├── main.py              # FastAPI — REST endpoints + WebSocket broadcast
│   └── sim/
│       ├── engine.py        # asyncio tick loop, speed/boost
│       ├── world.py         # World state — organisms, food, seasons, predation
│       ├── organism.py      # Genome, movement, metabolism
│       ├── species.py       # Greedy centroid clustering, phylogenetic tracking
│       ├── environment.py   # Food patches, pheromone grid, climate
│       ├── ollama_narrator.py  # AI narration via Ollama
│       └── persistence.py   # Save/load (pickle)
├── frontend/
│   └── src/
│       ├── main.js          # WebSocket client, UI wiring
│       ├── renderer.js      # Pixi.js v8 WebGL — organisms, food, heatmap
│       ├── stats.js         # Charts, species gallery, phylogeny SVG
│       ├── ui.js            # Controls → REST calls
│       └── decode.js        # msgpack decode + delta merge
├── docs/                    # User guides (EN/ES/PT), paper, roadmap
├── Dockerfile               # Multi-stage: Node build → Python runtime
├── docker-compose.yml
├── Makefile
└── run_lifesim.sh           # Direct launch (non-Docker)
```

**Stack:** FastAPI + asyncio · Pixi.js v8 (WebGL) · Chart.js · scipy KDTree · msgpack WebSocket · Ollama

---

## Genome

Each organism carries 13 continuous genes. All mutate at reproduction via Gaussian noise.

| Gene | Range | Effect |
|---|---|---|
| `size` | 0.2–3.0 | Body radius |
| `speed` | 0.1–3.0 | Movement per tick |
| `diet` | 0–1 | 0 = herbivore · 1 = carnivore |
| `aggression` | 0–1 | Predatory drive |
| `kin_recognition` | 0–1 | Flocking strength |
| `communication` | 0–1 | Tribal food-memory sharing |
| `complexity` | 0–1 | Body plan stage (ratchet — never decreases) |
| `sense_radius` | 10–200 | Perception range |
| `metabolism_rate` | 0.005–0.2 | Energy cost per tick |

---

## Configuration

Copy `.env.example` to `.env` and edit:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|---|---|---|
| `OLLAMA_BASE_URL` | `http://host.docker.internal:11434` | Ollama instance URL |
| `PORT` | `8000` | Port to expose |

---

---

## License

[MIT](LICENSE)
