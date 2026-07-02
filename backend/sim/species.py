"""
Live species clustering.
Every N ticks, measure genome distance between organisms and group them into species.
No mating restrictions — species are purely observational labels.
"""
from __future__ import annotations
import math
from dataclasses import dataclass, field

# Genes used for distance, with their (min, max) ranges for normalization
_GENES = {
    "size":            (0.2, 3.0),
    "speed":           (0.1, 3.0),
    "diet":            (0.0, 1.0),
    "aggression":      (0.0, 1.0),
    "kin_recognition": (0.0, 1.0),
    "metabolism_rate": (0.005, 0.2),
    "communication":   (0.0, 1.0),
    "hue":             (0.0, 360.0),
    "complexity":      (0.0, 1.0),
}

# Two organisms are the same species if their normalized genome distance < this.
# Higher = broader species (fewer clusters); lower = stricter (more splits).
SPECIES_THRESHOLD = 0.22

# Recalculate every N ticks
RECLASSIFY_EVERY = 100

# Fixed hues for up to 12 species (cycling after that).
# Avoids: ~15-35° (corpse brown), ~110-160° (plant green), ~170-225° (mineral blue).
SPECIES_HUES = [0, 45, 60, 240, 260, 270, 285, 300, 315, 330, 350, 80]


def _normalize(genome) -> list[float]:
    vec = []
    for gene, (lo, hi) in _GENES.items():
        v = getattr(genome, gene, 0.0)
        # hue wraps — use sin/cos to avoid 0/360 discontinuity
        if gene == "hue":
            rad = math.radians(v)
            vec.append(math.sin(rad))
            vec.append(math.cos(rad))
        else:
            vec.append((v - lo) / (hi - lo))
    return vec


def _distance(a: list[float], b: list[float]) -> float:
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))


_AVG_KEYS = ['size', 'speed', 'diet', 'aggression', 'complexity', 'limb_count', 'symmetry']

@dataclass
class SpeciesInfo:
    id: int
    centroid: list[float]
    population: int = 0
    hue: float = 0.0
    first_tick: int = 0
    last_seen_tick: int = 0
    avg_genome: dict = field(default_factory=dict)
    avg_hue: float = 0.0     # true average hue (for gallery portrait)
    stability: int = 0       # reclassification cycles survived; confirmed after >= 2
    parent_species_id: int = -1  # which species this branched from (-1 = primordial)


class SpeciesTracker:
    def __init__(self):
        self._next_species_id = 0
        self.active: dict[int, SpeciesInfo] = {}   # id → SpeciesInfo
        self.extinct: list[SpeciesInfo] = []
        # Population history for chart: list of {tick, counts: {species_id: pop}}
        self.history: list[dict] = []

    def reclassify(self, organisms: dict, tick: int) -> int:
        """Greedy centroid clustering. Returns newly confirmed species count."""
        if not organisms:
            return 0

        # Build normalized genome vectors
        org_vecs = {oid: _normalize(o.genome) for oid, o in organisms.items()}

        # Reset population counts
        for sp in self.active.values():
            sp.population = 0

        assignments: dict[int, int] = {}  # org_id → species_id

        for oid, vec in org_vecs.items():
            best_sid = None
            best_dist = float("inf")
            for sid, sp in self.active.items():
                d = _distance(vec, sp.centroid)
                if d < best_dist:
                    best_dist = d
                    best_sid = sid

            if best_sid is not None and best_dist < SPECIES_THRESHOLD:
                assignments[oid] = best_sid
                self.active[best_sid].population += 1
                self.active[best_sid].last_seen_tick = tick
            else:
                # New embryonic species cluster — must persist 2 cycles before confirmed
                # Find the nearest existing species to record as phylogenetic parent
                parent_sid = -1
                if self.active:
                    parent_sid = min(self.active.keys(),
                                     key=lambda s: _distance(vec, self.active[s].centroid))
                sid = self._next_species_id
                self._next_species_id += 1
                hue = SPECIES_HUES[sid % len(SPECIES_HUES)]
                self.active[sid] = SpeciesInfo(
                    id=sid, centroid=vec[:], population=1,
                    hue=hue, first_tick=tick, last_seen_tick=tick,
                    stability=0, parent_species_id=parent_sid,
                )
                assignments[oid] = sid

        # Update centroids (mean of member vectors)
        centroid_sums: dict[int, list[float]] = {}
        centroid_counts: dict[int, int] = {}
        dim = len(next(iter(org_vecs.values())))

        for oid, sid in assignments.items():
            vec = org_vecs[oid]
            if sid not in centroid_sums:
                centroid_sums[sid] = [0.0] * dim
                centroid_counts[sid] = 0
            for i, v in enumerate(vec):
                centroid_sums[sid][i] += v
            centroid_counts[sid] += 1

        for sid, total in centroid_sums.items():
            count = centroid_counts[sid]
            self.active[sid].centroid = [x / count for x in total]

        # Apply species_id back to organisms + compute avg genomes
        genome_sums: dict[int, dict] = {}
        genome_counts: dict[int, int] = {}
        hue_sums: dict[int, float] = {}

        for oid, sid in assignments.items():
            if oid not in organisms:
                continue
            organisms[oid].species_id = sid
            g = organisms[oid].genome
            if sid not in genome_sums:
                genome_sums[sid] = {k: 0.0 for k in _AVG_KEYS}
                genome_counts[sid] = 0
                hue_sums[sid] = 0.0
            for k in _AVG_KEYS:
                genome_sums[sid][k] += getattr(g, k, 0.0)
            hue_sums[sid] += g.hue
            genome_counts[sid] += 1

        for sid, sums in genome_sums.items():
            count = genome_counts[sid]
            if sid in self.active:
                self.active[sid].avg_genome = {k: round(v / count, 3) for k, v in sums.items()}
                self.active[sid].avg_hue = round(hue_sums[sid] / count, 1)

        # Increment stability for all species that survived this cycle
        newly_confirmed = 0
        for sp in self.active.values():
            if sp.last_seen_tick == tick:
                prev = sp.stability
                sp.stability += 1
                if prev < 2 and sp.stability >= 2:
                    newly_confirmed += 1

        # Retire extinct species (not seen this tick)
        gone = [sid for sid, sp in self.active.items() if sp.last_seen_tick < tick]
        for sid in gone:
            self.extinct.append(self.active.pop(sid))

        # Record history snapshot (keep last 300 entries)
        self.history.append({
            "tick": tick,
            "counts": {sid: sp.population for sid, sp in self.active.items()},
        })
        if len(self.history) > 300:
            self.history.pop(0)

        return newly_confirmed

    def confirmed_count(self) -> int:
        """Species confirmed for at least 2 reclassification cycles."""
        return sum(1 for sp in self.active.values() if sp.stability >= 2)

    def species_count(self) -> int:
        return self.confirmed_count()

    def snapshot(self) -> list[dict]:
        active = [
            {
                "id": sp.id,
                "hue": sp.hue,
                "avg_hue": sp.avg_hue,
                "population": sp.population,
                "first_tick": sp.first_tick,
                "avg_genome": sp.avg_genome,
                "parent_species_id": sp.parent_species_id,
                "extinct": False,
            }
            for sp in sorted(self.active.values(), key=lambda s: -s.population)
        ]
        extinct = [
            {
                "id": sp.id,
                "hue": sp.hue,
                "avg_hue": sp.avg_hue,
                "population": 0,
                "first_tick": sp.first_tick,
                "last_seen_tick": sp.last_seen_tick,
                "avg_genome": sp.avg_genome,
                "parent_species_id": sp.parent_species_id,
                "extinct": True,
            }
            for sp in self.extinct[-10:]  # last 10 extinctions only
        ]
        return active + extinct
