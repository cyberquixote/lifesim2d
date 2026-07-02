from __future__ import annotations
import asyncio
import msgpack
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Optional
import os

from sim.engine import SimulationEngine
from sim.organism import BehaviorMode
from sim.ollama_narrator import narrator, generate as ollama_generate
from sim.persistence import save_world, load_world, list_saves
from sim.world import World

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

engine = SimulationEngine()
_connections: list[WebSocket] = []


async def broadcast(snapshot: dict):
    data = msgpack.packb(snapshot, use_bin_type=True)
    dead = []
    for ws in _connections:
        try:
            await ws.send_bytes(data)
        except Exception:
            dead.append(ws)
    for ws in dead:
        _connections.remove(ws)


@app.on_event("startup")
async def startup():
    engine.set_broadcast(broadcast)
    asyncio.create_task(engine.run())
    # Check Ollama availability in background
    asyncio.create_task(narrator.check_availability())


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    _connections.append(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        if ws in _connections:
            _connections.remove(ws)


# --- Control endpoints ---

class SpeedBody(BaseModel):
    speed: float

class VariablesBody(BaseModel):
    food_abundance: Optional[float] = None
    mutation_rate: Optional[float] = None
    temperature: Optional[float] = None
    predation_boost: Optional[float] = None
    species_barrier: Optional[float] = None
    lifespan_multiplier: Optional[float] = None
    pause_on_speciation: Optional[bool] = None
    pause_on_extinction: Optional[bool] = None

class EventBody(BaseModel):
    type: str
    duration: int = 500

class BehaviorBody(BaseModel):
    mode: Optional[str] = None  # None = auto


@app.get("/control/status")
def status():
    return {
        "paused": engine.paused,
        "tick": engine.world.tick_number,
        "population": len(engine.world.organisms),
    }

@app.post("/control/pause")
def pause():
    engine.paused = not engine.paused
    if engine.paused:
        filename = save_world(engine.world, label="autopause")
        return {"paused": True, "autosaved": filename}
    return {"paused": False}

@app.post("/control/boost")
def toggle_boost():
    engine.boost = not engine.boost
    return {"boost": engine.boost}

@app.post("/control/step")
def step():
    """Advance exactly one tick (useful while paused)."""
    was_paused = engine.paused
    engine.paused = False
    engine.world.tick()
    engine.paused = True if was_paused else False
    return {"tick": engine.world.tick_number}

@app.post("/control/speed")
def set_speed(body: SpeedBody):
    engine.set_speed(body.speed)
    return {"speed": engine.speed}

@app.post("/control/variables")
def set_variables(body: VariablesBody):
    engine.set_variables(body.dict(exclude_none=True))
    return {"ok": True}

@app.post("/control/event")
def trigger_event(body: EventBody):
    engine.trigger_event(body.type, body.duration)
    return {"ok": True}

@app.post("/control/behavior")
def set_behavior(body: BehaviorBody):
    if body.mode is None or body.mode == "auto":
        engine.world.behavior_override = None
    else:
        try:
            engine.world.behavior_override = BehaviorMode(body.mode)
        except ValueError:
            return {"error": f"Unknown mode: {body.mode}"}
    return {"mode": body.mode}


# --- Info endpoints ---

@app.get("/organism/{oid}")
def get_organism(oid: int):
    o = engine.world.organisms.get(oid)
    if not o:
        return {"error": "not found"}
    return {
        "id": o.id,
        "age": o.age,
        "energy": o.energy,
        "generation": o.generation,
        "parent_id": o.parent_id,
        "ancestry": o.ancestry,
        "sentience": round(o.sentience, 3),
        "behavior_mode": o.behavior_mode.value,
        "gender": o.gender,
        "species_id": o.species_id,
        "genome": {k: v for k, v in o.genome.__dict__.items()},
        "body_plan_stage": o.genome.body_plan_stage(),
    }

@app.get("/lineage/{oid}")
def get_lineage(oid: int):
    """Return ancestry chain data for an organism."""
    chain = []
    current = oid
    for _ in range(20):  # max depth 20
        entry = engine.world.lineage.get(current)
        if not entry:
            break
        chain.append({"id": current, **entry})
        current = entry.get("parent_id", -1)
        if current == -1:
            break
    return {"chain": chain}

@app.get("/events")
def get_events():
    return {"events": engine.world.events}

@app.get("/ollama/status")
async def ollama_status():
    available = await narrator.check_availability()
    return {"available": available, "fast_model": narrator.fast_model, "deep_model": narrator.deep_model}

@app.post("/ollama/narrate")
async def narrate_latest():
    """Narrate the most recent event."""
    events = engine.world.events
    if not events:
        return {"text": "The primordial soup stirs quietly."}
    event = events[-1]
    text = await narrator.narrate_event(event, engine.world.serialize_snapshot()["stats"])
    return {"text": text, "event": event}

@app.post("/ollama/narrate-world")
async def narrate_world():
    """Auto-narrator: technical world state analysis, runs every minute."""
    world = engine.world
    stats = world.serialize_snapshot()["stats"]
    species_snap = world.species_tracker.snapshot()
    text = await narrator.narrate_world_state(stats, species_snap)
    return {"text": text}

@app.post("/ollama/belief/{tribe_id}")
async def get_belief(tribe_id: int):
    """Generate or retrieve belief system for a tribe."""
    world = engine.world
    # Find a representative high-sentience organism of this tribe
    candidates = [o for o in world.organisms.values() if o.tribe_id == tribe_id and o.sentience > 0.1]
    if not candidates:
        candidates = list(world.organisms.values())[:1]
    if not candidates:
        return {"text": "No organisms found."}
    org = max(candidates, key=lambda o: o.sentience)
    text = await narrator.generate_belief_system(tribe_id, org.generation, org.sentience, world.year)
    return {"text": text, "sentience": org.sentience, "generation": org.generation}

@app.post("/ollama/yearly-report")
async def yearly_report():
    """Generate a structured annual report of what happened this simulation year."""
    world = engine.world
    stats = world.serialize_snapshot()["stats"]
    species_snap = world.species_tracker.snapshot()
    year = round(world.year, 1)

    # Build prompt grounded in actual data
    sp_lines = "\n".join(
        f"  Sp.{sp['id']} pop:{sp['population']} diet:{sp['avg_genome'].get('diet', '?'):.2f} "
        f"complexity:{sp['avg_genome'].get('complexity', '?'):.2f}"
        for sp in species_snap[:8]
    ) if species_snap else "  (no species data)"

    extinct_count = len(world.species_tracker.extinct)
    prompt = (
        f"You are a scientific narrator for an evolutionary simulation. "
        f"Write a concise Annual Report for Year {year:.0f}. "
        f"Current state: population={stats.get('population',0)}, "
        f"species={stats.get('species_count',0)}, "
        f"extinctions so far={extinct_count}, "
        f"oldest organism age={stats.get('oldest_age','?')} ticks, "
        f"avg complexity={stats.get('avg_complexity','?')}, "
        f"total mutations={stats.get('mutation_count','?')}.\n"
        f"Species breakdown:\n{sp_lines}\n"
        f"Write 3–5 bullet points covering: major evolutionary trends, ecological pressures, "
        f"notable species divergences, and a one-sentence outlook for next year. "
        f"Be concise and scientific. No fiction."
    )
    text = await ollama_generate(narrator.deep_model, prompt, max_tokens=300)
    return {"year": year, "text": text or "Ollama unavailable — cannot generate report."}

@app.post("/ollama/name_species/{species_id}")
async def name_species(species_id: int):
    candidates = [o for o in engine.world.organisms.values() if o.species_id == species_id]
    if not candidates:
        return {"name": "Unknown species"}
    org = candidates[0]
    genome_snap = {
        "diet": org.genome.diet,
        "size": org.genome.size,
        "body_stage": org.genome.body_plan_stage(),
    }
    name = await narrator.name_species(species_id, genome_snap, org.generation)
    return {"name": name}


# --- Save / Load / Restart ---

class SaveBody(BaseModel):
    label: str = ""

class LoadBody(BaseModel):
    filename: str

class OllamaConfigBody(BaseModel):
    base_url: str
    fast_model: Optional[str] = None
    deep_model: Optional[str] = None


@app.get("/saves")
def get_saves():
    return {"saves": list_saves()}

@app.post("/saves/save")
def manual_save(body: SaveBody):
    was_paused = engine.paused
    engine.paused = True
    filename = save_world(engine.world, label=body.label or "manual")
    engine.paused = was_paused
    return {"filename": filename}

@app.post("/saves/load")
async def manual_load(body: LoadBody):
    engine.paused = True
    try:
        world = load_world(body.filename)
        engine.world = world
        return {"ok": True, "tick": world.tick_number, "year": round(world.year, 2)}
    except Exception as e:
        return {"error": str(e)}
    finally:
        engine.paused = False

class LaunchBody(BaseModel):
    initial_population: int = 1
    mutation_rate: float = 0.1
    food_abundance: float = 1.0
    lifespan_multiplier: float = 1.0

@app.post("/control/launch")
def launch(body: LaunchBody):
    """Configure and start (or restart) the simulation."""
    engine.paused = True
    engine.world = World(initial_population=max(2, body.initial_population))
    engine.world.mutation_rate = body.mutation_rate
    engine.world.env.food_abundance = body.food_abundance
    engine.world.lifespan_multiplier = body.lifespan_multiplier
    engine.paused = False
    return {"ok": True}

@app.post("/control/spawn_predator")
def spawn_predator():
    o = engine.world.spawn_apex_predator()
    return {"ok": True, "id": o.id, "x": round(o.x), "y": round(o.y)}

@app.post("/control/restart")
def restart():
    engine.paused = True
    engine.world = World(initial_population=2)
    engine.paused = False
    return {"ok": True}

@app.get("/config/ollama")
def get_ollama_config():
    return {
        "base_url": narrator.base_url,
        "fast_model": narrator.fast_model,
        "deep_model": narrator.deep_model,
        "available": narrator.available,
    }

@app.post("/config/ollama")
async def set_ollama_config(body: OllamaConfigBody):
    narrator.set_base_url(body.base_url)
    if body.fast_model:
        narrator.fast_model = body.fast_model
    if body.deep_model:
        narrator.deep_model = body.deep_model
    available = await narrator.check_availability()
    return {"ok": True, "available": available, "base_url": narrator.base_url}


# --- Static files (built frontend) ---

DIST_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.isdir(DIST_DIR):
    app.mount("/assets", StaticFiles(directory=os.path.join(DIST_DIR, "assets")), name="assets")

    @app.get("/")
    def serve_index():
        return FileResponse(os.path.join(DIST_DIR, "index.html"))
