from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = ROOT_DIR / "data"
RUNTIME_DIR = DATA_DIR / "runtime"
WORDLIST_PATH = DATA_DIR / "wordlists" / "ielts_seed.json"
PROGRESS_PATH = RUNTIME_DIR / "progress.json"
MISTAKES_PATH = RUNTIME_DIR / "mistakes.json"
VECTOR_MEMORY_PATH = RUNTIME_DIR / "vector_memory.json"
GENERATED_WORDS_PATH = RUNTIME_DIR / "generated_words.json"
EVIDENCE_PATH = RUNTIME_DIR / "evidence.json"


def ensure_runtime() -> None:
    RUNTIME_DIR.mkdir(parents=True, exist_ok=True)


def read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value: Any) -> None:
    ensure_runtime()
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
