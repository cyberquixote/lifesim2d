from __future__ import annotations
import asyncio
import math
import random
import time
from typing import Any, Callable, Coroutine

from .world import World


class SimulationEngine:
    world: World
    paused: bool
    speed: float
    boost: bool
    _broadcast_cb: Callable[[dict[str, Any]], Coroutine[Any, Any, None]] | None

    def __init__(self) -> None:
        self.world = World(initial_population=2)
        self.paused = True
        self.speed = 0.5
        self.boost = False
        self._broadcast_cb = None

    def set_broadcast(self, cb: Callable[[dict[str, Any]], Coroutine[Any, Any, None]]) -> None:
        self._broadcast_cb = cb

    def _tick_delay(self) -> float:
        if self.speed <= 0:
            return 0.5
        return max(0.001, 0.5 * (0.002 ** self.speed))

    async def run(self) -> None:
        full = True
        while True:
            if self.paused:
                await asyncio.sleep(0.1)
                continue

            t0 = time.monotonic()
            ticks = 50 if self.boost else 1
            for _ in range(ticks):
                self.world.tick()
                if self.world._auto_pause:
                    self.paused = True
                    self.world._auto_pause = False
                    break
            elapsed_ms = (time.monotonic() - t0) * 1000

            snapshot = self.world.serialize_snapshot(full=full)
            snapshot["stats"]["tick_ms"] = round(elapsed_ms / ticks, 1)
            full = False

            if self._broadcast_cb:
                await self._broadcast_cb(snapshot)

            await asyncio.sleep(self._tick_delay())

    def set_speed(self, speed: float) -> None:
        self.speed = max(0.0, min(1.0, speed))

    def set_variables(self, variables: dict[str, float | bool]) -> None:
        if "food_abundance" in variables:
            self.world.env.food_abundance = float(variables["food_abundance"])
        if "mutation_rate" in variables:
            self.world.mutation_rate = float(variables["mutation_rate"])
        if "temperature" in variables:
            self.world.env.temperature = float(variables["temperature"])
        if "species_barrier" in variables:
            self.world.species_barrier = float(variables["species_barrier"])
        if "lifespan_multiplier" in variables:
            self.world.lifespan_multiplier = float(variables["lifespan_multiplier"])
        if "pause_on_speciation" in variables:
            self.world.pause_on_speciation = bool(variables["pause_on_speciation"])
        if "pause_on_extinction" in variables:
            self.world.pause_on_extinction = bool(variables["pause_on_extinction"])

    def trigger_event(self, event_type: str, duration: int = 500) -> None:
        if event_type == "drought":
            self.world.env.food_abundance = 0.1
            asyncio.get_event_loop().call_later(duration * self._tick_delay(), self._end_drought)
        elif event_type == "boom":
            self.world.env.food_abundance = 5.0
            asyncio.get_event_loop().call_later(duration * self._tick_delay(), self._end_boom)
        elif event_type == "plague":
            ids = list(self.world.organisms.keys())
            kill = random.sample(ids, min(len(ids) // 3, len(ids)))
            for oid in kill:
                if oid in self.world.organisms:
                    self.world.organisms[oid].energy = -1.0

    def _end_drought(self) -> None:
        self.world.env.food_abundance = 1.0

    def _end_boom(self) -> None:
        self.world.env.food_abundance = 1.0
