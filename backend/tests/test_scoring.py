from app.services.ai_word_generator import load_ielts_source
from app.services.scoring_service import evaluate_response


def test_meaning_to_form_requires_a_complete_answer_not_a_substring():
    card = next(item for item in load_ielts_source() if item.word == "analyze")

    assert evaluate_response(card, "meaning_to_form", "analyze") == "correct"
    assert evaluate_response(card, "meaning_to_form", "I cannot analyze this") == "incorrect"


def test_form_to_meaning_grades_only_known_exact_meanings():
    card = next(item for item in load_ielts_source() if item.word == "evidence")

    assert evaluate_response(card, "form_to_meaning", "证据") == "correct"
    assert evaluate_response(card, "form_to_meaning", "something related") == "unknown"


def test_collocation_task_accepts_a_new_sentence_using_the_target_form():
    card = next(item for item in load_ielts_source() if item.word == "evidence")

    assert (
        evaluate_response(card, "collocation", "The study provides strong evidence for the claim.")
        == "correct"
    )
    assert evaluate_response(card, "collocation", "The result supports this claim.") == "partial"
