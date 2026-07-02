from __future__ import annotations
import random
import math
import numpy as np
from scipy.spatial import KDTree

from .organism import Organism, Genome, BehaviorMode
from .environment import Environment, FoodPatch
from .species import SpeciesTracker, RECLASSIFY_EVERY, _distance as _sp_dist

TICKS_PER_DAY = 10
DAYS_PER_YEAR = 365
TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR   # 3650

# Fixed anchor positions for species territories — 4×3 grid across the world.
# Species are assigned by species_id % len(_ANCHORS).
# Organisms feel a gentle pull toward their anchor, creating visible clustering.
_W, _H = 4000.0, 4000.0
_ANCHORS = [
    (_W * 0.12, _H * 0.12), (_W * 0.38, _H * 0.12), (_W * 0.62, _H * 0.12), (_W * 0.88, _H * 0.12),
    (_W * 0.12, _H * 0.38), (_W * 0.38, _H * 0.38), (_W * 0.62, _H * 0.38), (_W * 0.88, _H * 0.38),
    (_W * 0.12, _H * 0.62), (_W * 0.38, _H * 0.62), (_W * 0.62, _H * 0.62), (_W * 0.88, _H * 0.62),
    (_W * 0.12, _H * 0.88), (_W * 0.38, _H * 0.88), (_W * 0.62, _H * 0.88), (_W * 0.88, _H * 0.88),
]
# Pull strength: how many units per tick the organism drifts toward its anchor.
# Gentle enough that food/movement still dominates locally.
_ANCHOR_STRENGTH = 0.12  # gentle — biases direction without fighting movement


class World:
    WIDTH = 4000.0
    HEIGHT = 4000.0

    def __init__(self, initial_population: int = 1):
        self.tick_number = 0
        self.env = Environment(self.WIDTH, self.HEIGHT)
        self.organisms: dict[int, Organism] = {}
        self._next_id = 1
        self.mutation_rate: float = 1.0
        self.species_barrier: float = 0.0  # 0=free mating, 1=strict species isolation
        self.lifespan_multiplier: float = 1.0  # global scalar on every organism's max_lifespan gene
        # Tribal memory: species_id → list of (x, y) food locations (shared by high-comm organisms)
        self._tribal_food_memory: dict[int, list] = {}
        # Genetic drift: track distance of avg genome from primordial centroid over time
        self._primordial_centroid: list | None = None
        self.drift_history: list[dict] = []  # [{tick, drift}] kept last 200
        self._dead_ids: list[int] = []
        self._changed_ids: set[int] = set()
        # Lineage store: id → {parent_id, generation, genome_snapshot}
        self.lineage: dict[int, dict] = {}
        # Sentience events log (last 50)
        self.events: list[dict] = []
        # Manual behavior override (None = auto)
        self.behavior_override: BehaviorMode | None = None
        # Cumulative notable mutation count
        self.mutation_count: int = 0
        # Live species clustering
        self.species_tracker = SpeciesTracker()
        # Predation events this tick — sent to frontend for flash effect
        self._predation_events: list[tuple] = []
        # Auto-pause on significant events
        self.pause_on_speciation: bool = False
        self.pause_on_extinction: bool = False
        self._auto_pause: bool = False  # set True by tick(); engine checks and pauses

        # Always seed with one male + one female so sexual reproduction can start immediately
        if initial_population >= 1:
            o = self._spawn_random(); o.gender = 'M'
        if initial_population >= 2:
            o = self._spawn_random(); o.gender = 'F'
        for _ in range(max(0, initial_population - 2)):
            self._spawn_random()  # remaining get random gender

        # Initial classification so all organisms start in species 0
        # and the renderer has a hue map from tick 1
        self.species_tracker.reclassify(self.organisms, 0)

    @property
    def year(self) -> float:
        return self.tick_number / TICKS_PER_YEAR

    @property
    def day(self) -> int:
        return (self.tick_number // TICKS_PER_DAY) % DAYS_PER_YEAR

    def spawn_apex_predator(self) -> Organism:
        """Spawn a fixed gray apex predator — large, fast, eats food + organisms, immortal."""
        oid = self._next_id
        self._next_id += 1
        g = Genome()
        g.size = 2.5
        g.speed = 2.0
        g.diet = 0.85        # mostly carnivore but eats food patches too
        g.sense_radius = 150.0
        g.aggression = 0.9
        g.complexity = 0.6   # stage 4 body plan
        g.limb_count = 0.8
        g.symmetry = 0.8
        g.metabolism_rate = 0.04
        g.max_lifespan = 999999
        g.hue = 0.0          # unused for display (rendered gray)
        g.fertility = 0.0
        o = Organism(
            id=oid, genome=g,
            x=random.uniform(0, self.WIDTH),
            y=random.uniform(0, self.HEIGHT),
            angle=random.uniform(0, math.pi * 2),
            energy=g.size * 80,
            generation=0, parent_id=-1, ancestry=[],
            gender='M', is_apex=True,
        )
        o.species_id = -2   # sentinel so they never join a species cluster
        self.organisms[oid] = o
        self._log_event("apex_predator", {
            "id": oid, "x": round(o.x), "y": round(o.y),
            "tick": self.tick_number, "year": round(self.year, 2),
        })
        return o

    def _spawn_random(self) -> Organism:
        oid = self._next_id
        self._next_id += 1
        o = Organism(
            id=oid,
            genome=Genome.random(),
            x=random.uniform(0, self.WIDTH),
            y=random.uniform(0, self.HEIGHT),
            angle=random.uniform(0, math.pi * 2),
            energy=random.uniform(30, 80),
            generation=0,
            parent_id=-1,
            ancestry=[],
            gender=random.choice(['M', 'F']),
        )
        self.organisms[oid] = o
        self.lineage[oid] = {"parent_id": -1, "generation": 0, "hue": o.genome.hue}
        return o

    # Thresholds for "notable" mutation per gene (fraction of range)
    _MUTATION_THRESHOLDS = {
        "size": (0.2, 3.0), "speed": (0.1, 3.0), "diet": (0.0, 1.0),
        "aggression": (0.0, 1.0), "kin_recognition": (0.0, 1.0),
        "metabolism_rate": (0.005, 0.2), "communication": (0.0, 1.0),
    }
    _NOTABLE_FRACTION = 0.15  # 15% of gene range = notable mutation

    def _detect_notable_mutations(self, parent: Organism, child_genome) -> list[str]:
        changed = []
        pg = parent.genome
        for gene, (lo, hi) in self._MUTATION_THRESHOLDS.items():
            delta = abs(getattr(child_genome, gene) - getattr(pg, gene))
            if delta / (hi - lo) >= self._NOTABLE_FRACTION:
                changed.append(gene)
        # Hue shift > 30 degrees is notable
        hue_delta = abs(child_genome.hue - pg.hue) % 360
        if hue_delta > 30:
            changed.append("hue")
        return changed

    def _find_mate(self, org: Organism) -> 'Organism | None':
        """Find nearest opposite-gender organism within mating range.
        Respects species barrier: if > 0, prefers same-species with that probability."""
        best = None
        best_dist = float('inf')
        for other in self.organisms.values():
            if other.id == org.id or other.gender == org.gender:
                continue
            if self.species_barrier > 0 and other.species_id != org.species_id:
                if random.random() < self.species_barrier:
                    continue
            dist = math.hypot(other.x - org.x, other.y - org.y)
            if dist < 300 and dist < best_dist:
                best_dist = dist
                best = other
        return best

    def _spawn_child(self, parent: Organism, mate: 'Organism | None' = None) -> Organism:
        oid = self._next_id
        self._next_id += 1
        if mate is not None:
            child_genome = parent.genome.crossover(mate.genome, self.mutation_rate)
        else:
            child_genome = parent.genome.mutate(self.mutation_rate)
        # Ancestry chain: last 5 ancestors
        ancestry = (parent.ancestry + [parent.id])[-5:]
        child = Organism(
            id=oid,
            genome=child_genome,
            x=parent.x + random.gauss(0, 20),
            y=parent.y + random.gauss(0, 20),
            angle=random.uniform(0, math.pi * 2),
            energy=parent.max_energy * 0.4,
            generation=parent.generation + 1,
            parent_id=parent.id,
            ancestry=ancestry,
            gender=random.choice(['M', 'F']),
        )
        child.x %= self.WIDTH
        child.y %= self.HEIGHT
        parent.energy -= parent.max_energy * 0.4
        self.organisms[oid] = child
        self.lineage[oid] = {
            "parent_id": parent.id,
            "generation": child.generation,
            "hue": child.genome.hue,
        }

        # Check for notable mutations
        changed = self._detect_notable_mutations(parent, child_genome)
        if changed:
            self.mutation_count += 1
            self._log_event("mutation", {
                "org_id": child.id,
                "parent_id": parent.id,
                "generation": child.generation,
                "genes": changed,
            })

        return child


    def _log_event(self, event_type: str, data: dict):
        entry = {"tick": self.tick_number, "year": round(self.year, 2), "type": event_type, **data}
        self.events.append(entry)
        if len(self.events) > 50:
            self.events.pop(0)

    def tick(self):
        self.tick_number += 1
        self._dead_ids = []
        self._changed_ids = set()
        self._auto_pause = False
        self._predation_events = []

        self.env.tick()

        # Compute environmental pressure metrics for behavior auto-switch
        total_food = sum(p.quantity for p in self.env.food_patches)
        max_food = sum(p.max_quantity for p in self.env.food_patches)
        food_abundance = total_food / max_food if max_food > 0 else 0.5
        pop_pressure = min(1.0, len(self.organisms) / 2000.0)

        # Build food KDTree
        food_list = self.env.food_patches
        if food_list:
            food_coords = np.array([[p.x, p.y] for p in food_list])
            food_tree = KDTree(food_coords)
        else:
            food_tree = None

        # Single organism KDTree snapshot (built once, shared by flocking + predation)
        org_list_snap = list(self.organisms.values())
        do_flock = self.tick_number % 3 == 0  # flocking every 3 ticks is imperceptible to observers
        if len(org_list_snap) > 1:
            _snap_coords = np.array([[o.x, o.y] for o in org_list_snap])
            _snap_tree = KDTree(_snap_coords)
        else:
            _snap_tree = None

        to_reproduce = []
        to_die = []
        max_sentience_this_tick = 0.0
        max_sentience_org = None

        for o in list(self.organisms.values()):
            # Behavior mode
            if self.behavior_override:
                o.behavior_mode = self.behavior_override
            else:
                o.auto_behavior(food_abundance, pop_pressure)

            # Kin flocking every 3 ticks — imperceptible delay, big perf win
            if do_flock and _snap_tree is not None and o.genome.kin_recognition > 0.15:
                sense_r = min(o.genome.sense_radius * 0.8, 200)
                nearby_idxs = _snap_tree.query_ball_point([o.x, o.y], r=sense_r)
                coh_x = coh_y = sep_x = sep_y = align_sin = align_cos = 0.0
                kin_count = sep_count = 0
                for idx in nearby_idxs:
                    nb = org_list_snap[idx]
                    if nb.id == o.id or nb.species_id != o.species_id:
                        continue
                    d = math.hypot(nb.x - o.x, nb.y - o.y)
                    # Cohesion: pull toward centroid of kin
                    coh_x += nb.x; coh_y += nb.y; kin_count += 1
                    # Alignment: match headings
                    align_sin += math.sin(nb.angle); align_cos += math.cos(nb.angle)
                    # Separation: push away if too close
                    if d < 25 and d > 0:
                        sep_x -= (nb.x - o.x) / d
                        sep_y -= (nb.y - o.y) / d
                        sep_count += 1

                kr = o.genome.kin_recognition
                if kin_count > 0:
                    # Cohesion toward centroid
                    cx, cy = coh_x / kin_count, coh_y / kin_count
                    dist_c = math.hypot(cx - o.x, cy - o.y)
                    if dist_c > 30:
                        coh_angle = math.atan2(cy - o.y, cx - o.x)
                        o.angle = o.angle * (1 - kr * 0.4) + coh_angle * (kr * 0.4)
                    # Alignment
                    avg_heading = math.atan2(align_sin / kin_count, align_cos / kin_count)
                    o.angle = o.angle * (1 - kr * 0.2) + avg_heading * (kr * 0.2)
                if sep_count > 0:
                    # Separation overrides if crowded
                    sep_angle = math.atan2(sep_y / sep_count, sep_x / sep_count)
                    o.angle = o.angle * 0.5 + sep_angle * 0.5

            # Tribal memory: high-comm organisms bias toward their species' known food locations
            if o.genome.communication > 0.6 and o.species_id in self._tribal_food_memory:
                memories = self._tribal_food_memory[o.species_id]
                if memories:
                    mx, my = min(memories, key=lambda p: math.hypot(p[0]-o.x, p[1]-o.y))
                    dist_mem = math.hypot(mx-o.x, my-o.y)
                    if dist_mem > 50:
                        bias = math.atan2(my-o.y, mx-o.x)
                        o.angle = o.angle * 0.75 + bias * 0.25

            o.move(self.WIDTH, self.HEIGHT)

            # Territory anchor pull — only active when multiple species exist (prevents
            # single-species simulations from having all organisms stuck in one corner)
            if o.species_id >= 0 and self.species_tracker.species_count() > 1:
                ax, ay = _ANCHORS[o.species_id % len(_ANCHORS)]
                dx, dy = ax - o.x, ay - o.y
                dist = math.hypot(dx, dy)
                if dist > 150:
                    pull = min(_ANCHOR_STRENGTH, _ANCHOR_STRENGTH * dist / 800)
                    o.x += (dx / dist) * pull
                    o.y += (dy / dist) * pull
                    o.x %= self.WIDTH
                    o.y %= self.HEIGHT

            o.metabolize(self.env.temperature)

            # Eat nearest food
            if food_tree is not None:
                dist, idx = food_tree.query([o.x, o.y])
                if dist < o.radius + 10:
                    patch = food_list[idx]
                    eat = min(patch.quantity, 10.0 * o.genome.size)
                    patch.quantity -= eat
                    o.energy = min(o.max_energy, o.energy + eat)
                    # Tribal memory: remember this food location for the species
                    if eat > 5 and o.genome.communication > 0.6:
                        mem = self._tribal_food_memory.setdefault(o.species_id, [])
                        mem.append((patch.x, patch.y))
                        if len(mem) > 10:
                            mem.pop(0)

            # Pheromone emission
            if o.genome.communication > 0.5:
                self.env.emit_signal(o.x, o.y, o.genome.communication)

            # Sentience
            s = o.compute_sentience()
            if s > max_sentience_this_tick:
                max_sentience_this_tick = s
                max_sentience_org = o

            if o.is_apex:
                pass  # apex predators never age out or reproduce
            elif o.is_dead(self.lifespan_multiplier):
                to_die.append(o)
            elif o.energy >= o.max_energy * o.genome.fertility and random.random() < 0.005:
                to_reproduce.append(o)

            self._changed_ids.add(o.id)

        for o in to_die:
            self.env.add_corpse(o.x, o.y, o.energy)
            del self.organisms[o.id]
            self._dead_ids.append(o.id)

        # Predation — reuses the shared _snap_tree built before movement.
        # We snapshot prey IDs from the tree up front so kills mid-loop don't
        # cause index/pointer mismatches (staleness fix).
        self._predation_events = []   # [(predator_x, predator_y, prey_x, prey_y)]
        if _snap_tree is not None and len(self.organisms) > 5:
            snap_ids = [o.id for o in org_list_snap]
            for o in org_list_snap:
                if o.genome.diet < 0.55:
                    continue
                if o.id not in self.organisms:   # predator died this tick
                    continue
                if random.random() > (0.03 if o.is_apex else 0.015):
                    continue
                idxs = _snap_tree.query_ball_point([o.x, o.y], r=min(o.genome.sense_radius, 120 if o.is_apex else 80))
                for idx in idxs:
                    prey_id = snap_ids[idx]
                    if prey_id == o.id or prey_id not in self.organisms:
                        continue
                    prey = self.organisms[prey_id]
                    if prey.is_apex:
                        continue  # apex predators don't eat each other
                    if not o.is_apex and (prey.genome.diet > 0.4 or prey.genome.size >= o.genome.size):
                        continue
                    # Successful hunt
                    o.energy = min(o.max_energy, o.energy + prey.energy * 0.7)
                    self._predation_events.append((round(o.x), round(o.y), round(prey.x), round(prey.y)))
                    self.env.add_corpse(prey.x, prey.y, prey.energy)
                    del self.organisms[prey_id]
                    if prey_id not in self._dead_ids:
                        self._dead_ids.append(prey_id)
                    break

        for o in to_reproduce:
            if o.id in self.organisms:
                # Sexual reproduction: seek an opposite-gender mate; fall back to asexual at 20%
                mate = self._find_mate(o)
                if mate is None and random.random() < 0.5:
                    continue  # no mate — 50% chance skip (less strict than before)
                child = self._spawn_child(o, mate)
                # Log milestone generations
                if child.generation in (10, 50, 100, 250, 500, 1000):
                    self._log_event("generation_milestone", {
                        "generation": child.generation,
                        "org_id": child.id,
                        "hue": round(child.genome.hue),
                        "complexity": round(child.genome.complexity, 3),
                    })

        # Maintain minimum population (need at least one of each gender)
        while len(self.organisms) < 2:
            self._spawn_random()

        # Gender balance correction — if one gender is completely absent, flip one organism.
        # (Analogous to sequential hermaphroditism in clownfish / wrasses.)
        orgs = list(self.organisms.values())
        has_m = any(o.gender == 'M' for o in orgs)
        has_f = any(o.gender == 'F' for o in orgs)
        if not has_m:
            orgs[0].gender = 'M'
        elif not has_f:
            orgs[0].gender = 'F'

        # Species reclassification (every N ticks)
        if self.tick_number % RECLASSIFY_EVERY == 0:
            prev_confirmed = self.species_tracker.confirmed_count()
            newly_confirmed = self.species_tracker.reclassify(self.organisms, self.tick_number)
            confirmed_count = self.species_tracker.confirmed_count()

            # Genetic drift: measure how far the gene pool has wandered from the start
            active = self.species_tracker.active
            if active:
                # Use the overall average centroid across all active species
                all_centroids = [sp.centroid for sp in active.values()]
                dim = len(all_centroids[0])
                avg_centroid = [sum(c[i] for c in all_centroids) / len(all_centroids) for i in range(dim)]
                if self._primordial_centroid is None:
                    self._primordial_centroid = avg_centroid[:]
                drift = _sp_dist(avg_centroid, self._primordial_centroid)
                self.drift_history.append({"tick": self.tick_number, "drift": round(drift, 4)})
                if len(self.drift_history) > 200:
                    self.drift_history.pop(0)
            if newly_confirmed > 0:
                self._log_event("new_species", {
                    "species_count": confirmed_count,
                    "new": newly_confirmed,
                })
                if self.pause_on_speciation:
                    self._auto_pause = True
            elif confirmed_count < prev_confirmed and prev_confirmed > 1:
                self._log_event("extinction", {
                    "species_count": confirmed_count,
                    "lost": prev_confirmed - confirmed_count,
                })
                if self.pause_on_extinction:
                    self._auto_pause = True

        # Sentience milestone events
        if max_sentience_org and max_sentience_this_tick > 0.0:
            thresh = [0.1, 0.25, 0.5, 0.75, 1.0]
            for t in thresh:
                if abs(max_sentience_this_tick - t) < 0.002:
                    self._log_event("sentience_milestone", {
                        "sentience": round(max_sentience_this_tick, 3),
                        "org_id": max_sentience_org.id,
                        "generation": max_sentience_org.generation,
                        "behavior": max_sentience_org.behavior_mode.value,
                    })

    def max_generation(self) -> int:
        if not self.organisms:
            return 0
        return max(o.generation for o in self.organisms.values())

    def serialize_snapshot(self, full: bool = False) -> dict:
        if full:
            org_ids = set(self.organisms.keys())
        else:
            org_ids = self._changed_ids

        orgs = []
        for oid in org_ids:
            if oid in self.organisms:
                o = self.organisms[oid]
                orgs.append([
                    o.id, round(o.x, 1), round(o.y, 1),
                    round(o.angle, 3), round(o.energy_pct(), 3),
                    round(o.genome.hue, 1), round(o.radius, 1),
                    o.tribe_id, o.species_id,
                    o.generation,
                    round(o.sentience, 3),
                    o.behavior_mode.value,
                    round(o.genome.complexity, 3),
                    round(o.genome.limb_count, 3),
                    round(o.genome.symmetry, 3),
                    round(o.genome.diet, 2),   # index 15
                    1 if o.is_apex else 0,     # index 16
                ])

        oldest = max(self.organisms.values(), key=lambda o: o.age, default=None)
        stats = {
            "population": len(self.organisms),
            "mutation_count": self.mutation_count,
            "species_count": self.species_tracker.species_count(),
            "avg_complexity": 0,
            "food_total": int(sum(p.quantity for p in self.env.food_patches)),
            "tick_ms": 0,
            "year": round(self.year, 2),
            "day": self.day,
            "max_generation": self.max_generation(),
            "oldest_age": oldest.age if oldest else 0,
            "oldest_id": oldest.id if oldest else -1,
            "drift": self.drift_history[-1]["drift"] if self.drift_history else 0.0,
        }

        return {
            "tick": self.tick_number,
            "organisms": orgs,
            "food_patches": self.env.food_snapshot() if full or self.tick_number % 10 == 0 else [],
            "signal_grid": self.env.signal_bytes(),
            "stats": stats,
            "climate": {
                "temperature": round(self.env.temperature, 3),
                "season": round(self.env.season_angle, 3),
            },
            "dead_ids": self._dead_ids,
            "events": self.events[-5:] if self.events else [],
            "species": self.species_tracker.snapshot() if (self.tick_number % RECLASSIFY_EVERY == 0 or self.tick_number <= 1) else [],
            "drift_history": self.drift_history if self.tick_number % RECLASSIFY_EVERY == 0 else [],
            "predation_events": self._predation_events,
            "tribal_memory": {str(k): v for k, v in self._tribal_food_memory.items()},
            "auto_pause": self._auto_pause,
        }
