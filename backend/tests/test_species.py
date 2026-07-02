"""Tests for the greedy centroid species clustering algorithm."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from sim.species import SpeciesTracker, SPECIES_THRESHOLD
from sim.organism import Genome, Organism


def _make_organism(oid: int, diet: float = 0.3, size: float = 1.0, hue: float = 270.0) -> Organism:
    g = Genome()
    g.diet = diet
    g.size = size
    g.hue = hue
    return Organism(id=oid, genome=g, x=0, y=0, angle=0, energy=50)


def test_empty_reclassify_returns_zero():
    tracker = SpeciesTracker()
    result = tracker.reclassify({}, tick=1)
    assert result == 0


def test_single_organism_creates_one_cluster():
    tracker = SpeciesTracker()
    o = _make_organism(1)
    tracker.reclassify({1: o}, tick=1)
    assert len(tracker.active) == 1


def test_identical_organisms_same_species():
    tracker = SpeciesTracker()
    orgs = {i: _make_organism(i, diet=0.3, size=1.0, hue=270.0) for i in range(10)}
    tracker.reclassify(orgs, tick=1)
    assert len(tracker.active) == 1, "Identical genomes should cluster into 1 species"


def test_divergent_genomes_separate_species():
    tracker = SpeciesTracker()
    # diet 0.0 vs diet 1.0 — maximum diet distance, should exceed threshold
    herbivores = {i: _make_organism(i, diet=0.0, size=0.3, hue=0.0) for i in range(5)}
    carnivores = {i + 10: _make_organism(i + 10, diet=1.0, size=3.0, hue=180.0) for i in range(5)}
    orgs = {**herbivores, **carnivores}
    tracker.reclassify(orgs, tick=1)
    assert len(tracker.active) >= 2, "Maximally divergent genomes should form separate clusters"


def test_species_confirmed_after_two_cycles():
    tracker = SpeciesTracker()
    orgs = {i: _make_organism(i) for i in range(5)}
    tracker.reclassify(orgs, tick=1)
    assert tracker.confirmed_count() == 0, "Should not be confirmed after cycle 1 (stability=1)"
    # stability reaches 2 on the second reclassify → confirmed
    tracker.reclassify(orgs, tick=101)
    assert tracker.confirmed_count() == 1, "Should be confirmed after cycle 2 (stability>=2)"


def test_extinct_species_moved_to_extinct_list():
    tracker = SpeciesTracker()
    orgs_a = {i: _make_organism(i, diet=0.0, size=0.3, hue=0.0) for i in range(5)}
    orgs_b = {i + 10: _make_organism(i + 10, diet=1.0, size=3.0, hue=180.0) for i in range(5)}
    all_orgs = {**orgs_a, **orgs_b}
    for tick in [1, 101, 201]:
        tracker.reclassify(all_orgs, tick=tick)
    # Now remove one group entirely
    for tick in [301, 401]:
        tracker.reclassify(orgs_a, tick=tick)
    assert len(tracker.extinct) >= 1, "Disappeared cluster should be in extinct list"


def test_species_count_matches_confirmed():
    tracker = SpeciesTracker()
    orgs = {i: _make_organism(i) for i in range(5)}
    for tick in [1, 101, 201]:
        tracker.reclassify(orgs, tick=tick)
    assert tracker.species_count() == tracker.confirmed_count()


def test_snapshot_includes_extinct():
    tracker = SpeciesTracker()
    orgs_a = {i: _make_organism(i, diet=0.0, size=0.3, hue=0.0) for i in range(5)}
    orgs_b = {i + 10: _make_organism(i + 10, diet=1.0, size=3.0, hue=180.0) for i in range(5)}
    for tick in [1, 101, 201, 301]:
        tracker.reclassify({**orgs_a, **orgs_b}, tick=tick)
    # Kill off group b
    for tick in [401, 501]:
        tracker.reclassify(orgs_a, tick=tick)
    snap = tracker.snapshot()
    extinct_in_snap = [s for s in snap if s.get("extinct")]
    assert len(extinct_in_snap) >= 1
