from __future__ import annotations
import math
import random
from dataclasses import dataclass, field
from enum import Enum


class BehaviorMode(Enum):
    NEUTRAL = "neutral"
    EXPANSIONIST = "expansionist"
    DEFENSIVE = "defensive"
    COOPERATIVE = "cooperative"
    SURVIVAL = "survival"
    SPIRITUAL = "spiritual"  # high-sentience mode


@dataclass
class Genome:
    size: float = 1.0
    speed: float = 1.0
    sense_radius: float = 80.0
    metabolism_rate: float = 0.05
    max_lifespan: int = 3000
    hue: float = 0.0          # 0–360
    diet: float = 0.0         # 0=herbivore, 1=carnivore
    fertility: float = 0.6
    kin_recognition: float = 0.5
    aggression: float = 0.3
    communication: float = 0.3
    # morphology genes (grow with evolution)
    complexity: float = 0.0   # 0–1, drives visual body plan
    limb_count: float = 0.0   # 0–1, maps to 0–6 appendages
    symmetry: float = 0.5     # bilateral vs radial

    @classmethod
    def random(cls) -> Genome:
        # All organisms start from a near-identical primordial genome.
        # Species divergence emerges purely through mutation over generations.
        # Tiny Gaussian noise (σ=2%) gives just enough variation to avoid
        # perfectly clonal behaviour while keeping everyone in one initial cluster.
        def g(base, sigma): return max(0.0, base + random.gauss(0, base * sigma))
        return cls(
            size=g(1.0, 0.02),
            speed=g(0.8, 0.02),
            sense_radius=g(80.0, 0.02),
            metabolism_rate=g(0.05, 0.02),
            max_lifespan=int(g(3000, 0.02)),
            hue=random.gauss(270.0, 4.0) % 360,  # start purple; avoids food colors (green/blue/brown)
            diet=g(0.3, 0.02),
            fertility=g(0.55, 0.02),
            kin_recognition=g(0.3, 0.02),
            aggression=g(0.2, 0.02),
            communication=g(0.2, 0.02),
            complexity=0.0,
            limb_count=0.0,
            symmetry=g(0.5, 0.02),
        )

    def crossover(self, other: Genome, mutation_rate: float = 1.0) -> Genome:
        """Sexual reproduction: uniform crossover then mutate.
        Each gene independently taken from either parent with equal probability."""
        def pick(a, b): return a if random.random() < 0.5 else b
        blended = Genome(
            size=pick(self.size, other.size),
            speed=pick(self.speed, other.speed),
            sense_radius=pick(self.sense_radius, other.sense_radius),
            metabolism_rate=pick(self.metabolism_rate, other.metabolism_rate),
            max_lifespan=pick(self.max_lifespan, other.max_lifespan),
            hue=pick(self.hue, other.hue),
            diet=pick(self.diet, other.diet),
            fertility=pick(self.fertility, other.fertility),
            kin_recognition=pick(self.kin_recognition, other.kin_recognition),
            aggression=pick(self.aggression, other.aggression),
            communication=pick(self.communication, other.communication),
            complexity=max(self.complexity, other.complexity),  # ratchet: take more evolved
            limb_count=max(self.limb_count, other.limb_count),
            symmetry=pick(self.symmetry, other.symmetry),
        )
        return blended.mutate(mutation_rate)

    def mutate(self, mutation_rate: float = 1.0) -> Genome:
        sigma = 0.05 * mutation_rate
        def m(v, lo, hi):
            return max(lo, min(hi, v + random.gauss(0, sigma * (hi - lo))))
        return Genome(
            size=m(self.size, 0.2, 3.0),
            speed=m(self.speed, 0.1, 3.0),
            sense_radius=m(self.sense_radius, 20.0, 200.0),
            metabolism_rate=m(self.metabolism_rate, 0.005, 0.2),
            max_lifespan=int(m(self.max_lifespan, 500, 8000)),
            hue=(self.hue + random.gauss(0, 15 * mutation_rate)) % 360,
            diet=m(self.diet, 0.0, 1.0),
            fertility=m(self.fertility, 0.2, 0.95),
            kin_recognition=m(self.kin_recognition, 0.0, 1.0),
            aggression=m(self.aggression, 0.0, 1.0),
            communication=m(self.communication, 0.0, 1.0),
            # complexity and limb_count only increase, never decrease (ratchet effect)
            complexity=min(1.0, self.complexity + abs(random.gauss(0, 0.005 * mutation_rate))),
            limb_count=min(1.0, self.limb_count + abs(random.gauss(0, 0.003 * mutation_rate))),
            symmetry=m(self.symmetry, 0.0, 1.0),
        )

    def body_plan_stage(self) -> int:
        """0=dot, 1=microbe, 2=multicell, 3=proto-worm, 4=arthropod, 5=vertebrate"""
        c = self.complexity
        if c < 0.05: return 0
        if c < 0.15: return 1
        if c < 0.30: return 2
        if c < 0.50: return 3
        if c < 0.75: return 4
        return 5


@dataclass
class Organism:
    id: int
    genome: Genome
    x: float
    y: float
    angle: float
    energy: float
    age: int = 0
    alive: bool = True
    tribe_id: int = -1
    species_id: int = -1
    generation: int = 0
    parent_id: int = -1
    behavior_mode: BehaviorMode = BehaviorMode.NEUTRAL
    sentience: float = 0.0    # 0–1, grows with generation × complexity
    gender: str = 'M'         # 'M' or 'F', random at birth — determines mating pairs
    is_apex: bool = False      # apex predator: fixed gray, eats food + organisms, no reproduction
    # lineage: list of ancestor IDs (kept short — last 5 only)
    ancestry: list = field(default_factory=list)

    @property
    def radius(self) -> float:
        return 3.0 + self.genome.size * 3.0

    @property
    def max_energy(self) -> float:
        return 100.0 * self.genome.size

    def energy_pct(self) -> float:
        return max(0.0, min(1.0, self.energy / self.max_energy))

    def compute_sentience(self) -> float:
        """Sentience grows as generation × complexity × communication"""
        raw = (self.generation / 500.0) * self.genome.complexity * self.genome.communication
        self.sentience = min(1.0, raw)
        return self.sentience

    def auto_behavior(self, food_abundance: float, population_pressure: float):
        """Auto-set behavior mode based on environmental conditions."""
        if self.sentience > 0.7:
            self.behavior_mode = BehaviorMode.SPIRITUAL
        elif food_abundance < 0.3:
            self.behavior_mode = BehaviorMode.SURVIVAL
        elif population_pressure > 0.8:
            self.behavior_mode = BehaviorMode.EXPANSIONIST
        elif self.genome.aggression < 0.3 and self.genome.kin_recognition > 0.6:
            self.behavior_mode = BehaviorMode.COOPERATIVE
        elif self.genome.aggression > 0.7:
            self.behavior_mode = BehaviorMode.EXPANSIONIST
        else:
            self.behavior_mode = BehaviorMode.NEUTRAL

    def move(self, world_w: float, world_h: float):
        # Behavior-modulated random walk
        mode = self.behavior_mode
        if mode == BehaviorMode.SURVIVAL:
            turn_sigma = 0.05   # purposeful movement toward food
        elif mode == BehaviorMode.EXPANSIONIST:
            turn_sigma = 0.15   # faster, more directed
        elif mode == BehaviorMode.COOPERATIVE:
            turn_sigma = 0.3    # circling behavior
        elif mode == BehaviorMode.SPIRITUAL:
            turn_sigma = 0.1    # slow, deliberate
        else:
            turn_sigma = 0.2    # neutral random walk

        speed_mult = {
            BehaviorMode.SURVIVAL: 1.4,
            BehaviorMode.EXPANSIONIST: 1.6,
            BehaviorMode.DEFENSIVE: 0.6,
            BehaviorMode.COOPERATIVE: 0.8,
            BehaviorMode.SPIRITUAL: 0.5,
            BehaviorMode.NEUTRAL: 1.0,
        }.get(mode, 1.0)

        self.angle += random.gauss(0, turn_sigma)
        # Minimum speed floor so no organism is ever truly stuck,
        # regardless of how low the speed gene evolved.
        speed = max(0.8, self.genome.speed * 1.5 * speed_mult)
        self.x = (self.x + math.cos(self.angle) * speed) % world_w
        self.y = (self.y + math.sin(self.angle) * speed) % world_h

    def metabolize(self, temperature: float = 0.5):
        cost = self.genome.metabolism_rate * self.genome.size * self.genome.speed * (0.8 + temperature * 0.4)
        self.energy -= cost
        self.age += 1

    def is_dead(self, lifespan_multiplier: float = 1.0) -> bool:
        return self.energy <= 0 or self.age >= int(self.genome.max_lifespan * lifespan_multiplier)
