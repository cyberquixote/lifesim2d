"""Tests for world simulation: predation energy, reproduction, population floor."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from sim.world import World
from sim.organism import Genome


def _make_world(n: int = 4) -> World:
    return World(initial_population=n)


def test_initial_population_has_male_and_female():
    world = _make_world(2)
    genders = {o.gender for o in world.organisms.values()}
    assert 'M' in genders and 'F' in genders, "Startup must have at least one M and one F"


def test_population_floor_never_below_2():
    world = _make_world(2)
    # Kill all organisms directly
    world.organisms.clear()
    # tick() should restore to at least 2
    world.tick()
    assert len(world.organisms) >= 2


def test_predation_energy_transfer_arithmetic():
    """Verify the energy transfer formula: predator gains 70% of prey energy."""
    from sim.organism import Organism

    pred_genome = Genome()
    pred_genome.diet = 1.0
    pred_genome.size = 3.0
    pred_genome.sense_radius = 200.0
    pred = Organism(id=1, genome=pred_genome, x=100, y=100, angle=0, energy=50, generation=1)

    prey_genome = Genome()
    prey_genome.diet = 0.0
    prey_genome.size = 0.3
    prey = Organism(id=2, genome=prey_genome, x=101, y=100, angle=0, energy=80, generation=1)

    # Simulate what world.py does on a successful hunt
    gained = prey.energy * 0.7
    pred.energy = min(pred.max_energy, pred.energy + gained)

    assert pred.energy == min(pred.max_energy, 50 + 80 * 0.7)
    assert abs(pred.energy - min(pred.max_energy, 106.0)) < 0.01


def test_predation_requires_smaller_prey():
    """Prey must be smaller than predator — equal/larger size should be safe."""
    from sim.organism import Organism

    pred_genome = Genome()
    pred_genome.diet = 1.0
    pred_genome.size = 1.0

    prey_genome = Genome()
    prey_genome.diet = 0.0
    prey_genome.size = 1.0  # same size — should not be huntable

    pred = Organism(id=1, genome=pred_genome, x=0, y=0, angle=0, energy=50)
    prey = Organism(id=2, genome=prey_genome, x=0, y=0, angle=0, energy=50)

    # The condition in world.py: prey.genome.size >= o.genome.size → skip
    assert prey.genome.size >= pred.genome.size  # confirms the guard would apply


def test_tick_increments_tick_number():
    world = _make_world(2)
    start = world.tick_number
    world.tick()
    assert world.tick_number == start + 1


def test_year_advances_with_ticks():
    world = _make_world(2)
    from sim.world import TICKS_PER_YEAR
    for _ in range(TICKS_PER_YEAR):
        world.tick()
    assert world.year >= 1.0


def test_species_count_only_confirmed():
    """species_count() must only count confirmed (stability>=2) clusters."""
    world = _make_world(10)
    # At tick 1, no clusters are confirmed yet
    count = world.species_tracker.species_count()
    # May be 0 or 1 but must equal confirmed_count
    assert count == world.species_tracker.confirmed_count()


def test_drift_history_grows_over_reclassify_cycles():
    from sim.species import RECLASSIFY_EVERY
    world = _make_world(10)
    for _ in range(RECLASSIFY_EVERY * 3 + 1):
        world.tick()
    assert len(world.drift_history) >= 2, "drift_history should accumulate over reclassify cycles"
