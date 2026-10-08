from __future__ import annotations

import json
import os
import tempfile
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from app.services.storage import EVIDENCE_PATH, PROGRESS_PATH, RUNTIME_DIR

LEARNING_STATE_PATH = RUNTIME_DIR / "learning_state.json"
SCHEMA_VERSION = 2
_thread_lock = threading.RLock()


class LearningStateConflict(RuntimeError):
    """Raised when a review was computed from a stale progress revision."""


def _read_legacy(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


@contextmanager
def _exclusive_file_lock() -> Iterator[None]:
    RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
    lock_path = RUNTIME_DIR / ".learning-state.lock"
    with _thread_lock, lock_path.open("a+b") as lock_file:
        lock_file.seek(0, os.SEEK_END)
        if lock_file.tell() == 0:
            lock_file.write(b"\0")
            lock_file.flush()
        lock_file.seek(0)
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(lock_file.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                lock_file.seek(0)
                msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


def _normalize_state(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("Learning state must be a JSON object")
    version = raw.get("schema_version")
    if version not in {1, SCHEMA_VERSION}:
        raise ValueError("Unsupported learning state schema")
    progress = raw.get("progress", {})
    attempts = raw.get("attempts", [])
    if not isinstance(progress, dict) or not isinstance(attempts, list):
        raise ValueError("Learning state has invalid progress or attempts collections")
    if version == 1:
        progress = {f"word:{word}:meaning_to_form": item for word, item in progress.items()}
    return {
        "schema_version": SCHEMA_VERSION,
        "progress": progress,
        "attempts": attempts,
    }


def _atomic_write(state: dict[str, Any]) -> None:
    RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(state, ensure_ascii=False, indent=2)
    temp_name: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=RUNTIME_DIR,
            prefix=".learning-state-",
            suffix=".tmp",
            delete=False,
        ) as temp_file:
            temp_name = temp_file.name
            temp_file.write(payload)
            temp_file.flush()
            os.fsync(temp_file.fileno())
        os.replace(temp_name, LEARNING_STATE_PATH)
    finally:
        if temp_name and os.path.exists(temp_name):
            os.unlink(temp_name)


def _load_locked() -> dict[str, Any]:
    if LEARNING_STATE_PATH.exists():
        try:
            raw = json.loads(LEARNING_STATE_PATH.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise ValueError("Learning state is unreadable; refusing to overwrite it") from exc
        state = _normalize_state(raw)
        if raw.get("schema_version") == 1:
            _atomic_write(state)
        return state

    # One-time non-destructive migration from the earlier split JSON files.
    state = _normalize_state(
        {
            "schema_version": 1,
            "progress": _read_legacy(PROGRESS_PATH, {}),
            "attempts": _read_legacy(EVIDENCE_PATH, []),
        }
    )
    _atomic_write(state)
    return state


def load_learning_state() -> dict[str, Any]:
    with _exclusive_file_lock():
        return _load_locked()


def load_progress_raw() -> dict[str, Any]:
    return load_learning_state()["progress"]


def save_progress_raw(progress: dict[str, Any]) -> None:
    with _exclusive_file_lock():
        state = _load_locked()
        state["progress"] = progress
        _atomic_write(state)


def load_attempts_raw() -> list[dict[str, Any]]:
    return load_learning_state()["attempts"]


def save_attempts_raw(attempts: list[dict[str, Any]]) -> None:
    with _exclusive_file_lock():
        state = _load_locked()
        state["attempts"] = attempts
        _atomic_write(state)


def append_attempt_raw(attempt: dict[str, Any], limit: int = 10_000) -> None:
    with _exclusive_file_lock():
        state = _load_locked()
        state["attempts"].append(attempt)
        state["attempts"] = state["attempts"][-limit:]
        _atomic_write(state)


def commit_review(
    word: str,
    task_type: str,
    expected_reviews: int,
    progress_record: dict[str, Any],
    attempt_record: dict[str, Any],
) -> None:
    """Atomically persist the attempt and its resulting schedule projection."""
    with _exclusive_file_lock():
        state = _load_locked()
        target_id = f"word:{word}:{task_type}"
        latest = state["progress"].get(target_id)
        latest_reviews = int(latest.get("reviews", 0)) if isinstance(latest, dict) else 0
        if latest_reviews != expected_reviews:
            raise LearningStateConflict("stale review: progress changed before commit")
        state["attempts"].append(attempt_record)
        state["attempts"] = state["attempts"][-10_000:]
        state["progress"][target_id] = progress_record
        _atomic_write(state)
