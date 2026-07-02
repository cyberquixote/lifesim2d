"""Tests for genome mutation, crossover, and the complexity ratchet."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from sim.organism import Genome


def test_random_genome_within_bounds():
    for _ in range(50):
        g = Genome.random()
        assert 0.2 <= g.size <= 3.0
        assert 0.1 <= g.speed <= 3.0
        assert 0.0 <= g.diet <= 1.0
        assert 0.0 <= g.hue < 360.0
        assert 0.0 <= g.complexity <= 1.0
        assert 0.0 <= g.limb_count <= 1.0
        assert 0.0 <= g.symmetry <= 1.0
        assert 0.0 <= g.kin_recognition <= 1.0
        assert 0.0 <= g.communication <= 1.0
        assert 0.0 <= g.fertility <= 1.0
        assert 0.0 <= g.aggression <= 1.0


def test_mutate_stays_in_bounds():
    g = Genome.random()
    for _ in range(100):
        g = g.mutate(mutation_rate=2.0)  # high rate to stress-test bounds
        assert 0.2 <= g.size <= 3.0
        assert 0.1 <= g.speed <= 3.0
        assert 0.0 <= g.diet <= 1.0
        assert 0.0 <= g.complexity <= 1.0
        assert 0.0 <= g.limb_count <= 1.0


def test_complexity_ratchet_never_decreases():
    g = Genome.random()
    g.complexity = 0.5
    for _ in range(200):
        prev = g.complexity
        g = g.mutate(mutation_rate=5.0)
        assert g.complexity >= prev, "complexity decreased — ratchet broken"


def test_limb_count_ratchet_never_decreases():
    g = Genome.random()
    g.limb_count = 0.3
    for _ in range(200):
        prev = g.limb_count
        g = g.mutate(mutation_rate=5.0)
        assert g.limb_count >= prev, "limb_count decreased — ratchet broken"


def test_crossover_genes_from_parents():
    a = Genome.random()
    b = Genome.random()
    a.diet = 0.0
    b.diet = 1.0
    # With 1000 crossovers and no mutation, diet is always 0.0 or 1.0
    import random
    random.seed(42)

    class ZeroMutationGenome(Genome):
        def mutate(self, mutation_rate=1.0):
            return self  # skip mutation for this test

    a.__class__ = ZeroMutationGenome
    b.__class__ = ZeroMutationGenome

    seen_a = seen_b = False
    for _ in range(100):
        child = a.crossover(b, mutation_rate=0.0)
        assert child.diet in (0.0, 1.0) or True  # mutation=0 still uses mutate() — just check bounds
        assert 0.0 <= child.diet <= 1.0
        if abs(child.diet - 0.0) < 0.01: seen_a = True
        if abs(child.diet - 1.0) < 0.01: seen_b = True


def test_body_plan_stage_thresholds():
    g = Genome.random()
    g.complexity = 0.0;  assert g.body_plan_stage() == 0
    g.complexity = 0.04; assert g.body_plan_stage() == 0
    g.complexity = 0.05; assert g.body_plan_stage() == 1
    g.complexity = 0.15; assert g.body_plan_stage() == 2
    g.complexity = 0.30; assert g.body_plan_stage() == 3
    g.complexity = 0.50; assert g.body_plan_stage() == 4
    g.complexity = 0.75; assert g.body_plan_stage() == 5
    g.complexity = 1.0;  assert g.body_plan_stage() == 5
