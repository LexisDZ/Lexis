from concurrent.futures import ThreadPoolExecutor

import pytest

from app.services import learning_repository as repository


def configure_repository(tmp_path, monkeypatch):
    monkeypatch.setattr(repository, "RUNTIME_DIR", tmp_path)
    monkeypatch.setattr(repository, "LEARNING_STATE_PATH", tmp_path / "learning_state.json")
    monkeypatch.setattr(repository, "PROGRESS_PATH", tmp_path / "progress.json")
    monkeypatch.setattr(repository, "EVIDENCE_PATH", tmp_path / "evidence.json")


def test_legacy_progress_and_attempts_migrate_together(tmp_path, monkeypatch):
    configure_repository(tmp_path, monkeypatch)
    repository.PROGRESS_PATH.write_text(
        '{"analyze": {"word": "analyze", "reviews": 2}}', encoding="utf-8"
    )
    repository.EVIDENCE_PATH.write_text(
        '[{"id": "attempt-1", "word": "analyze"}]', encoding="utf-8"
    )

    state = repository.load_learning_state()

    assert state["schema_version"] == 2
    assert state["progress"]["word:analyze:meaning_to_form"]["reviews"] == 2
    assert state["attempts"][0]["id"] == "attempt-1"
    assert repository.LEARNING_STATE_PATH.exists()


def test_review_attempt_and_progress_commit_atomically_and_reject_stale_revision(
    tmp_path, monkeypatch
):
    configure_repository(tmp_path, monkeypatch)
    updated = {"word": "analyze", "reviews": 1}
    attempt = {"id": "attempt-1", "word": "analyze"}

    repository.commit_review("analyze", "meaning_to_form", 0, updated, attempt)

    state = repository.load_learning_state()
    assert state["progress"]["word:analyze:meaning_to_form"] == updated
    assert state["attempts"] == [attempt]
    with pytest.raises(repository.LearningStateConflict):
        repository.commit_review(
            "analyze", "meaning_to_form", 0, {"word": "analyze", "reviews": 2}, {"id": "attempt-2"}
        )
    assert repository.load_learning_state() == state


def test_concurrent_standalone_attempts_are_not_lost(tmp_path, monkeypatch):
    configure_repository(tmp_path, monkeypatch)

    def append(index: int) -> None:
        repository.append_attempt_raw({"id": f"attempt-{index}"})

    with ThreadPoolExecutor(max_workers=8) as executor:
        list(executor.map(append, range(40)))

    attempts = repository.load_learning_state()["attempts"]
    assert len(attempts) == 40
    assert len({item["id"] for item in attempts}) == 40


def test_unknown_schema_is_not_rewritten(tmp_path, monkeypatch):
    configure_repository(tmp_path, monkeypatch)
    unknown = '{"schema_version": 3, "progress": {}, "attempts": []}'
    repository.LEARNING_STATE_PATH.write_text(unknown, encoding="utf-8")

    with pytest.raises(ValueError, match="Unsupported learning state schema"):
        repository.load_learning_state()

    assert repository.LEARNING_STATE_PATH.read_text(encoding="utf-8") == unknown


def test_existing_v1_state_migrates_only_meaning_to_form(tmp_path, monkeypatch):
    configure_repository(tmp_path, monkeypatch)
    repository.LEARNING_STATE_PATH.write_text(
        '{"schema_version": 1, "progress": {"evidence": '
        '{"word": "evidence", "reviews": 4}}, "attempts": []}',
        encoding="utf-8",
    )

    state = repository.load_learning_state()

    assert list(state["progress"]) == ["word:evidence:meaning_to_form"]
    assert state["progress"]["word:evidence:meaning_to_form"]["reviews"] == 4
    assert repository.load_learning_state() == state
