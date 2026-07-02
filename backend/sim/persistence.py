"""
Save and load world state using pickle.
Saves go to ./saves/ directory relative to the backend.
"""
from __future__ import annotations
import os
import pickle
import time
from pathlib import Path

SAVES_DIR = Path(__file__).parent.parent / "saves"


def ensure_saves_dir():
    SAVES_DIR.mkdir(exist_ok=True)


def save_world(world, label: str = "") -> str:
    ensure_saves_dir()
    ts = time.strftime("%Y%m%d_%H%M%S")
    suffix = f"_{label}" if label else ""
    filename = f"lifesim_{ts}{suffix}.pkl"
    path = SAVES_DIR / filename
    with open(path, "wb") as f:
        pickle.dump(world, f, protocol=pickle.HIGHEST_PROTOCOL)
    return filename


def load_world(filename: str):
    path = SAVES_DIR / filename
    with open(path, "rb") as f:
        return pickle.load(f)


def list_saves() -> list[dict]:
    ensure_saves_dir()
    saves = []
    for p in sorted(SAVES_DIR.glob("*.pkl"), key=lambda x: x.stat().st_mtime, reverse=True):
        stat = p.stat()
        saves.append({
            "filename": p.name,
            "size_kb": round(stat.st_size / 1024, 1),
            "modified": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(stat.st_mtime)),
        })
    return saves[:20]  # most recent 20
