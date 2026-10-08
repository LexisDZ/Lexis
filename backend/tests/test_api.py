from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_learning_queue_has_evidence_oriented_ordering():
    response = client.get("/api/v1/learning/queue?duration_minutes=20")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["items"]
    assert data["items"][0]["learning_objective"]
    assert data["items"][0]["card"]["quality_status"] == "unverified"
    assert data["items"][0]["task_type"] in {"meaning_to_form", "form_to_meaning", "collocation"}
    assert data["next_trigger"]


def test_word_generation_is_incremental():
    response = client.get("/api/v1/learning/queue?duration_minutes=15")
    assert response.status_code == 200
    data = response.json()["data"]
    generation_state = data["generation_state"]
    assert generation_state["batches"]
    assert all(
        len(batch["words"]) <= batch["target_size"] <= 8 for batch in generation_state["batches"]
    )
    assert "下一批" in generation_state["next_trigger"]


def test_review_word_updates_progress_and_evidence():
    response = client.post(
        "/api/v1/learning/reviews",
        json={
            "word": "analyze",
            "rating": "good",
            "task_type": "meaning_to_form",
            "recall_attempted": True,
            "recall_response": "analyze",
            "confidence": 4,
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["progress"]["word"] == "analyze"
    assert data["progress"]["recall_attempted"] is True
    assert data["evidence_quality"] == "objective_attempt"
    assert data["evidence_id"]
    assert data["reinforcement_task"]

    evidence = client.get("/api/v1/learning/evidence")
    assert evidence.status_code == 200
    assert any(item["word"] == "analyze" for item in evidence.json()["data"])


def test_objectively_incorrect_recall_overrides_easy_self_rating():
    response = client.post(
        "/api/v1/learning/reviews",
        json={
            "word": "analyze",
            "rating": "easy",
            "task_type": "meaning_to_form",
            "recall_response": "an unrelated answer",
            "confidence": 5,
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["correctness"] == "incorrect"
    assert data["next_interval_days"] == 0


def test_duplicate_review_from_one_queue_version_conflicts_without_extra_attempt():
    queue = client.get("/api/v1/learning/queue?duration_minutes=20").json()["data"]
    item = next(item for item in queue["items"] if item["card"]["word"] == "analyze")
    payload = {
        "word": "analyze",
        "rating": "good",
        "task_type": item["task_type"],
        "recall_response": "analyze",
        "expected_reviews": item["expected_reviews"],
    }

    first = client.post("/api/v1/learning/reviews", json=payload)
    second = client.post("/api/v1/learning/reviews", json=payload)

    assert first.status_code == 200
    assert second.status_code == 409
    evidence = client.get("/api/v1/learning/evidence").json()["data"]
    assert sum(item["attempts"] for item in evidence if item["word"] == "analyze") == 1


def test_same_word_skill_targets_have_independent_review_revisions():
    first = client.post(
        "/api/v1/learning/reviews",
        json={
            "word": "evidence",
            "rating": "good",
            "task_type": "meaning_to_form",
            "recall_response": "evidence",
            "expected_reviews": 0,
        },
    )
    second = client.post(
        "/api/v1/learning/reviews",
        json={
            "word": "evidence",
            "rating": "hard",
            "task_type": "form_to_meaning",
            "recall_response": "证据",
            "expected_reviews": 0,
        },
    )

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["data"]["progress"]["reviews"] == 1
    assert second.json()["data"]["progress"]["reviews"] == 1
    assert (
        client.post(
            "/api/v1/learning/reviews",
            json={
                "word": "evidence",
                "rating": "good",
                "task_type": "meaning_to_form",
                "expected_reviews": 0,
            },
        ).status_code
        == 409
    )


def test_explicit_attempt_endpoint_preserves_unknown_correctness():
    response = client.post(
        "/api/v1/learning/attempts",
        json={
            "word": "evidence",
            "task_type": "form_to_meaning",
            "response": "完全不相关的意思",
            "correctness": "correct",
            "confidence": 3,
        },
    )
    assert response.status_code == 200
    assert response.json()["data"]["correctness"] == "unknown"


def test_reading_explain_returns_interactive_help():
    response = client.post(
        "/api/v1/reading/explain",
        json={
            "passage_id": "ai-language-learning",
            "selected_text": (
                "evidence from cognitive science suggests that technology alone is not enough"
            ),
            "question": "这里的 evidence 怎么理解？",
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["useful_patterns"]
    assert data["follow_up_task"]


def test_reading_rejects_selection_outside_the_article():
    response = client.post(
        "/api/v1/reading/explain",
        json={"passage_id": "ai-language-learning", "selected_text": "unrelated invented text"},
    )
    assert response.status_code == 422


def test_reading_retelling_is_persisted_as_unscored_production_evidence():
    response = client.post(
        "/api/v1/reading/retell",
        json={
            "passage_id": "ai-language-learning",
            "selected_text": "technology alone is not enough",
            "response": "Tools cannot replace practice and meaningful language use.",
        },
    )
    assert response.status_code == 200
    attempt = response.json()["data"]
    assert attempt["task_type"] == "reading_retelling"
    assert attempt["target_id"] == "reading:ai-language-learning:reading_retelling"
    assert attempt["correctness"] == "unknown"

    evidence = client.get("/api/v1/learning/evidence").json()["data"]
    assert any(item["target_id"] == attempt["target_id"] for item in evidence)


def test_mistake_notebook_creates_ai_review_item():
    response = client.post(
        "/api/v1/mistakes",
        json={
            "source": "vocabulary",
            "prompt": "Use evidence in a sentence.",
            "user_answer": "This is a evidence.",
            "expected_answer": "This is evidence. / This is a piece of evidence.",
            "context": "article practice",
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["root_cause"]
    assert data["micro_drills"]


def test_ai_status_reports_provider():
    response = client.get("/api/v1/ai/status")
    assert response.status_code == 200
    data = response.json()["data"]
    assert "provider" in data
    assert "model" in data
    assert "is_live" in data
    assert isinstance(data["is_live"], bool)


def test_ai_client_from_env_defaults_to_mock():
    from app.services.ai_client import AiClient

    ai_client = AiClient.from_env()
    assert ai_client.provider == "mock"


def test_agent_plan_documents_constrained_tool_design():
    response = client.get("/api/v1/agents/plan")
    assert response.status_code == 200
    names = [role["name"] for role in response.json()["data"]["roles"]]
    assert "Content Compiler" in names
    assert "Feedback Interpreter" in names
    assert "Research Analyst" in names


def test_started_word_offers_unseen_skill_targets_in_next_queue():
    reviewed = client.post(
        "/api/v1/learning/reviews",
        json={
            "word": "analyze",
            "rating": "good",
            "task_type": "meaning_to_form",
            "recall_response": "analyze",
            "expected_reviews": 0,
        },
    )
    assert reviewed.status_code == 200

    queue = client.get("/api/v1/learning/queue?duration_minutes=30").json()["data"]
    tasks = {item["task_type"] for item in queue["items"] if item["card"]["word"] == "analyze"}
    assert {"form_to_meaning", "collocation"}.issubset(tasks)
    assert all(
        item["expected_reviews"] == 0
        for item in queue["items"]
        if item["card"]["word"] == "analyze"
        and item["task_type"] in {"form_to_meaning", "collocation"}
    )
