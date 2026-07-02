"""
Ollama-based narrative layer for LifeSim.
- gemma3:latest  → fast event ticker (~15s)
- gemma4:31b     → deep narrative: species naming, belief systems (streamed to avoid timeout)
- mistral:7b     → fallback deep model if gemma4 is unresponsive
"""
from __future__ import annotations
import asyncio
import json
import urllib.request
import urllib.error
from typing import Optional
import requests as _requests

import os
OLLAMA_BASE = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
FAST_MODEL = "gemma3:latest"   # 4.3B — fast event narration (~15-20s)
DEEP_MODEL = "mistral:7b"      # 7B — belief systems, species naming (~30s)


def _ollama_available() -> bool:
    try:
        urllib.request.urlopen(f"{OLLAMA_BASE}/api/tags", timeout=3)
        return True
    except Exception:
        return False


def _generate_sync(model: str, prompt: str, max_tokens: int = 120) -> str:
    """Non-streaming call — suitable for small/fast models (gemma3, mistral)."""
    payload = json.dumps({
        "model": model,
        "prompt": prompt,
        "stream": False,
        "options": {"num_predict": max_tokens, "temperature": 0.85},
    }).encode()
    req = urllib.request.Request(
        f"{OLLAMA_BASE}/api/generate",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            result = json.loads(resp.read())
            return result.get("response", "").strip()
    except Exception as e:
        return f"[narrator offline: {e}]"


def _generate_streaming_sync(model: str, prompt: str, max_tokens: int = 200) -> str:
    """Streaming call using requests — supports split connect/read timeouts.
    connect_timeout=120s covers large model cold-start (VRAM loading).
    read_timeout=30s covers inter-token gaps once generation begins."""
    payload = {
        "model": model,
        "prompt": prompt,
        "stream": True,
        "options": {"num_predict": max_tokens, "temperature": 0.85},
    }
    try:
        parts = []
        with _requests.post(
            f"{OLLAMA_BASE}/api/generate",
            json=payload,
            stream=True,
            timeout=(120, 90),   # (connect/first-byte, inter-chunk read — 90s for thinking models)
        ) as resp:
            resp.raise_for_status()
            for raw_line in resp.iter_lines():
                if not raw_line:
                    continue
                try:
                    chunk = json.loads(raw_line)
                    parts.append(chunk.get("response", ""))
                    if chunk.get("done"):
                        break
                except json.JSONDecodeError:
                    continue
        return "".join(parts).strip()
    except Exception as e:
        return f"[narrator offline: {e}]"


async def generate(model: str, prompt: str, max_tokens: int = 120, stream: bool = False) -> str:
    loop = asyncio.get_event_loop()
    if stream:
        return await loop.run_in_executor(None, _generate_streaming_sync, model, prompt, max_tokens)
    return await loop.run_in_executor(None, _generate_sync, model, prompt, max_tokens)


class Narrator:
    def __init__(self):
        self.available = False
        self.base_url = OLLAMA_BASE
        self.fast_model = FAST_MODEL
        self.deep_model = DEEP_MODEL
        self._last_event_tick = 0
        self._belief_systems: dict[int, str] = {}
        self._species_names: dict[int, str] = {}
        self._narration_lock = asyncio.Lock()  # prevent overlapping requests
        self._recent_narrations: list[str] = []  # last 2 narrations for context

    def set_base_url(self, url: str):
        self.base_url = url.rstrip("/")
        import sim.ollama_narrator as _mod
        _mod.OLLAMA_BASE = self.base_url
        self._belief_systems.clear()

    async def check_availability(self):
        loop = asyncio.get_event_loop()
        self.available = await loop.run_in_executor(None, _ollama_available)
        return self.available

    async def narrate_event(self, event: dict, world_stats: dict) -> str:
        if not self.available:
            return ""
        etype = event.get("type", "unknown")
        year = event.get("year", 0)
        pop = world_stats.get("population", "?")
        sp_count = world_stats.get("species_count", "?")
        max_gen = world_stats.get("max_generation", "?")
        mutations = world_stats.get("mutation_count", "?")

        base = (
            f"[LifeSim | Year {year:.1f} | Pop {pop} | {sp_count} species | "
            f"MaxGen {max_gen} | {mutations} mutations total]\n"
        )

        if etype == "generation_milestone":
            gen = event.get("generation")
            complexity = event.get("complexity", 0)
            body_stages = ["dot", "microbe", "multicell", "worm", "arthropod", "vertebrate"]
            stage = ["dot","microbe","multicell","worm","arthropod","vertebrate"][min(5, int(complexity * 6))]
            prompt = (
                f"{base}"
                f"EVOLUTIONARY MILESTONE: Generation {gen} reached. "
                f"Body complexity index: {complexity:.3f} ({stage} stage). "
                f"This lineage has survived {gen} reproductive cycles. "
                f"As a computational ecologist, write one precise sentence (max 30 words) "
                f"analyzing what this milestone indicates about selection pressure and genome stability."
            )
        elif etype == "sentience_milestone":
            s = event.get("sentience", 0)
            gen = event.get("generation", 0)
            behavior = event.get("behavior", "unknown")
            prompt = (
                f"{base}"
                f"COGNITION EVENT: Organism of generation {gen} reached sentience index {s:.3f}/1.0. "
                f"Current behavior mode: {behavior}. "
                f"Sentience is a function of generation × complexity × communication genes. "
                f"Write one analytical sentence (max 30 words) describing what neural threshold "
                f"this represents and what emergent behaviors might follow."
            )
        elif etype == "new_species":
            new = event.get("new", 1)
            total = event.get("species_count", "?")
            prompt = (
                f"{base}"
                f"SPECIATION EVENT: {new} new species confirmed after 2+ reclassification cycles. "
                f"Total confirmed species: {total}. Speciation occurs when genetic distance "
                f"(across size/speed/diet/aggression/kin_recognition/metabolism/communication/hue/complexity) "
                f"exceeds threshold from all existing centroids. "
                f"Write 1-2 precise sentences (max 40 words) analyzing what drove this split — "
                f"e.g. diet divergence, hue drift, size specialization. Be specific and scientific."
            )
        elif etype == "extinction":
            lost = event.get("lost", 1)
            remaining = event.get("species_count", "?")
            prompt = (
                f"{base}"
                f"EXTINCTION EVENT: {lost} species lost this cycle. {remaining} confirmed species remain. "
                f"Extinction here means the genetic cluster dissolved — members drifted back "
                f"into another species or population collapsed to zero. "
                f"Write one analytical sentence (max 30 words) about what competitive or "
                f"environmental pressure likely caused this extinction."
            )
        elif etype == "mutation":
            genes = event.get("genes", [])
            gen = event.get("generation", "?")
            prompt = (
                f"{base}"
                f"NOTABLE MUTATION: Generation {gen} organism. Genes that shifted >15% of range: {', '.join(genes)}. "
                f"This may or may not lead to speciation depending on heritability and selection. "
                f"Write one sentence (max 25 words) about the likely phenotypic consequence of these gene changes."
            )
        else:
            prompt = (
                f"{base}"
                f"EVENT: {etype}. Write one analytical sentence (max 20 words) about this event."
            )

        if self._narration_lock.locked():
            return ""  # skip if a narration is already in-flight
        async with self._narration_lock:
            # Inject last 2 narrations as context for continuity
            context = ""
            if self._recent_narrations:
                context = "Previous observations: " + " | ".join(self._recent_narrations[-2:]) + "\n"
            result = await generate(self.fast_model, context + prompt, max_tokens=80, stream=False)
            if result and not result.startswith("[narrator"):
                self._recent_narrations.append(result)
                if len(self._recent_narrations) > 2:
                    self._recent_narrations.pop(0)
            return result

    async def narrate_world_state(self, stats: dict, species_snap: list) -> str:
        """Technical world analysis for the auto-narrator (runs every minute)."""
        if not self.available:
            return ""

        year = stats.get("year", 0)
        pop = stats.get("population", 0)
        sp_count = stats.get("species_count", 0)
        max_gen = stats.get("max_generation", 0)
        mutations = stats.get("mutation_count", 0)
        temp_f = round(32 + stats.get("temperature", 0.5) * 90)

        # Build species summary
        sp_lines = []
        for sp in species_snap[:5]:  # top 5 by population
            g = sp.get("avg_genome", {})
            diet_str = "carnivore" if g.get("diet", 0) > 0.6 else "herbivore" if g.get("diet", 0) < 0.3 else "omnivore"
            sp_lines.append(
                f"  Sp.{sp['id']}: {sp['population']} org, "
                f"size={g.get('size', 0):.2f}, speed={g.get('speed', 0):.2f}, "
                f"complexity={g.get('complexity', 0):.3f}, aggression={g.get('aggression', 0):.2f}, {diet_str}"
            )
        sp_summary = "\n".join(sp_lines) if sp_lines else "  (no confirmed species)"

        prompt = (
            f"LIFESIM AUTO-REPORT | Year {year:.1f}\n"
            f"Population: {pop} | Species: {sp_count} | Max generation: {max_gen} | "
            f"Cumulative mutations: {mutations} | Environment: {temp_f}°F\n\n"
            f"Top species by population:\n{sp_summary}\n\n"
            f"You are a computational ecologist monitoring this digital evolution experiment. "
            f"Write a 2-3 sentence technical status report analyzing: "
            f"(1) the current state of speciation and genetic diversity, "
            f"(2) what the dominant species' genome values suggest about selection pressure, "
            f"(3) any notable trends (convergence, divergence, arms race dynamics, complexity ratchet). "
            f"Be precise — reference actual numbers from the data. Max 60 words."
        )

        if self._narration_lock.locked():
            return ""
        async with self._narration_lock:
            result = await generate(self.fast_model, prompt, max_tokens=120, stream=False)
            if result and not result.startswith("[narrator"):
                self._recent_narrations.append(result)
                if len(self._recent_narrations) > 2:
                    self._recent_narrations.pop(0)
            return result

    async def generate_belief_system(self, tribe_id: int, generation: int, sentience: float, year: float) -> str:
        """Deep model via streaming — handles large models like gemma4:31b."""
        if not self.available or tribe_id in self._belief_systems:
            return self._belief_systems.get(tribe_id, "")

        prompt = (
            f"You are describing the emergent beliefs of a tribe of digital creatures in a life simulation. "
            f"They have existed for {year:.0f} years, reached generation {generation}, "
            f"and have developed sentience level {sentience:.2f} out of 1.0. "
            f"They have no language yet, only instincts and patterns of behavior. "
            f"Describe in 3-4 sentences: what concept of a 'creator' or 'higher force' might they have developed? "
            f"What rituals or behaviors might express this? Be creative, strange, and alien."
        )
        text = await generate(self.deep_model, prompt, max_tokens=200)
        self._belief_systems[tribe_id] = text
        return text

    async def name_species(self, species_id: int, genome_snapshot: dict, generation: int) -> str:
        if species_id in self._species_names:
            return self._species_names[species_id]

        diet = "carnivore" if genome_snapshot.get("diet", 0) > 0.6 else "herbivore" if genome_snapshot.get("diet", 0) < 0.3 else "omnivore"
        size = "large" if genome_snapshot.get("size", 1) > 1.8 else "small" if genome_snapshot.get("size", 1) < 0.6 else "medium"
        stage = genome_snapshot.get("body_stage", 0)
        stage_names = ["primordial", "microbial", "colonial", "vermicular", "arthropodal", "vertebral"]
        stage_str = stage_names[min(stage, len(stage_names) - 1)]

        prompt = (
            f"Invent a scientific-sounding species name (genus + species) for a {size} {diet} "
            f"{stage_str} creature at generation {generation} in a digital evolution simulation. "
            f"Respond with ONLY the Latin name, nothing else."
        )
        name = await generate(self.fast_model, prompt, max_tokens=20)
        self._species_names[species_id] = name.strip()
        return self._species_names[species_id]


# Singleton
narrator = Narrator()
