from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_learning_queue_has_scientific_ordering():
    response = client.get("/api/v1/learning/queue?duration_minutes=20")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["items"]
    assert "AI" in data["items"][0]["reason"] or data["items"][0]["status"] == "review"
    assert data["next_trigger"]


def test_word_generation_is_incremental():
    response = client.get("/api/v1/learning/queue?duration_minutes=15")
    assert response.status_code == 200
    data = response.json()["data"]
    generation_state = data["generation_state"]
    assert generation_state["batches"]
    assert all(len(batch["words"]) <= batch["target_size"] <= 8 for batch in generation_state["batches"])
    assert "AI Wordlist Agent" in generation_state["next_trigger"]



def test_review_word_updates_progress():
    response = client.post("/api/v1/learning/reviews", json={"word": "analyze", "rating": "good"})
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["progress"]["word"] == "analyze"
    assert data["reinforcement_task"]


def test_reading_explain_returns_interactive_help():
    response = client.post(
        "/api/v1/reading/explain",
        json={
            "passage_id": "ai-language-learning",
            "selected_text": "evidence from cognitive science suggests that technology alone is not enough",
            "question": "这里的 evidence 怎么理解？",
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["useful_patterns"]
    assert data["follow_up_task"]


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

    client = AiClient.from_env()
    assert client.provider == "mock"


def test_agent_plan_documents_team_design():
    response = client.get("/api/v1/agents/plan")
    assert response.status_code == 200
    names = [role["name"] for role in response.json()["data"]["roles"]]
    assert "IELTS Wordlist Agent" in names
    assert "AI Mistake Notebook Agent" in names
