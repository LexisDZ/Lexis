import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))


@pytest.fixture(autouse=True)
def isolated_runtime(tmp_path, monkeypatch):
    from app.services import ai_word_generator, learning_repository, mistake_service, vector_memory

    runtime = tmp_path / "runtime"
    runtime.mkdir()
    monkeypatch.setattr(learning_repository, "RUNTIME_DIR", runtime)
    monkeypatch.setattr(learning_repository, "LEARNING_STATE_PATH", runtime / "learning_state.json")
    monkeypatch.setattr(learning_repository, "PROGRESS_PATH", runtime / "progress.json")
    monkeypatch.setattr(learning_repository, "EVIDENCE_PATH", runtime / "evidence.json")
    monkeypatch.setattr(ai_word_generator, "GENERATED_WORDS_PATH", runtime / "generated_words.json")
    monkeypatch.setattr(mistake_service, "MISTAKES_PATH", runtime / "mistakes.json")
    monkeypatch.setattr(vector_memory, "VECTOR_MEMORY_PATH", runtime / "vector_memory.json")
