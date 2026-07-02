from __future__ import annotations
import math
import random
import numpy as np
from dataclasses import dataclass, field


@dataclass
class FoodPatch:
    x: float
    y: float
    quantity: float = 100.0
    max_quantity: float = 100.0
    regrow_rate: float = 0.3
    patch_type: int = 0  # 0=plant, 1=mineral, 2=corpse


class Environment:
    SIGNAL_RES = 200

    def __init__(self, world_w: float, world_h: float, num_patches: int = 150):
        self.world_w = world_w
        self.world_h = world_h
        self.food_patches: list[FoodPatch] = []
        self.signal_grid = np.zeros((self.SIGNAL_RES, self.SIGNAL_RES), dtype=np.float32)
        self.season_angle: float = 0.0
        self.temperature: float = 0.5
        self._tick = 0
        self.food_abundance: float = 1.0

        for _ in range(num_patches):
            self.food_patches.append(FoodPatch(
                x=random.uniform(0, world_w),
                y=random.uniform(0, world_h),
                quantity=random.uniform(20, 100),
                regrow_rate=random.uniform(0.1, 0.5),
            ))

    def tick(self):
        self._tick += 1
        self.season_angle = (self.season_angle + math.pi * 2 / 2000) % (math.pi * 2)
        self.temperature = 0.5 + 0.3 * math.sin(self.season_angle)

        season_factor = 0.5 + 0.5 * math.sin(self.season_angle)
        for patch in self.food_patches:
            if patch.patch_type == 2:  # corpse decays
                patch.max_quantity = max(0, patch.max_quantity - 0.5)
                if patch.max_quantity <= 0:
                    self.food_patches.remove(patch)
                    continue
            growth = patch.regrow_rate * season_factor * self.food_abundance * (1 - self.temperature * 0.3)
            patch.quantity = min(patch.max_quantity, patch.quantity + growth)

        # Diffuse and decay signal grid
        self.signal_grid *= 0.95
        # simple box blur diffusion
        shifted = (
            np.roll(self.signal_grid, 1, 0) + np.roll(self.signal_grid, -1, 0) +
            np.roll(self.signal_grid, 1, 1) + np.roll(self.signal_grid, -1, 1)
        ) * 0.05
        self.signal_grid = np.clip(self.signal_grid + shifted, 0, 1)

    def add_corpse(self, x: float, y: float, energy: float):
        self.food_patches.append(FoodPatch(
            x=x, y=y,
            quantity=min(energy * 0.5, 80),
            max_quantity=min(energy * 0.5, 80),
            regrow_rate=0.0,
            patch_type=2,
        ))

    def emit_signal(self, x: float, y: float, strength: float):
        gx = int(x / self.world_w * self.SIGNAL_RES) % self.SIGNAL_RES
        gy = int(y / self.world_h * self.SIGNAL_RES) % self.SIGNAL_RES
        self.signal_grid[gy, gx] = min(1.0, self.signal_grid[gy, gx] + strength * 0.1)

    def food_snapshot(self) -> list:
        return [[p.x, p.y, p.quantity / p.max_quantity if p.max_quantity > 0 else 0, p.patch_type]
                for p in self.food_patches]

    def signal_bytes(self) -> bytes:
        return self.signal_grid.astype(np.float16).tobytes()
