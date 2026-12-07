"""Stage 4C / F6: the resume location is source-grounded: only what the
resume states is kept, an inferred country is dropped."""
import json
from types import SimpleNamespace

import pytest

from app.resume import keywords as resume


def stub_client(answer: dict):
    completion = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(answer)), finish_reason="stop")],
        usage=None,
    )
    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **_: completion)))


# ---- F6: resume location --------------------------------------------------------

RESUME_CITY = "Asha Rao\nSenior Backend Engineer\nBengaluru\nasha@example.test\nSkills: Python, Go, PostgreSQL"
RESUME_CITY_COUNTRY = "Asha Rao\nSenior Backend Engineer\nBengaluru, India\nSkills: Python, Go"
RESUME_NO_LOCATION = "Asha Rao\nSenior Backend Engineer\nSkills: Python, Go, PostgreSQL, Kubernetes"


@pytest.mark.parametrize("model_says,text,expected", [
    ("Bengaluru", RESUME_CITY, "Bengaluru"),
    ("Bengaluru, India", RESUME_CITY, "Bengaluru"),  # inferred country dropped
    ("Bengaluru, Karnataka, India", RESUME_CITY, "Bengaluru"),
    ("Bengaluru, India", RESUME_CITY_COUNTRY, "Bengaluru, India"),
    ("bengaluru, india", "Based in BENGALURU · INDIA", "bengaluru, india"),
    ("Bengaluru, India", RESUME_NO_LOCATION, None),  # nothing stated: nothing returned
    ("Mumbai", RESUME_CITY, None),  # not in the resume at all
    ("Bangalore", RESUME_CITY, None),  # a synonym is still not what the resume says
    (None, RESUME_CITY, None),
    ("", RESUME_CITY, None),
    (", ,", RESUME_CITY, None),
])
def test_location_is_grounded_in_the_resume(model_says, text, expected):
    assert resume._ground_location(model_says, text) == expected


def test_country_elsewhere_in_the_resume_is_not_attached_to_the_city():
    text = "Bengaluru\nWorked at Acme India Pvt Ltd"
    assert resume._ground_location("Bengaluru, India", text) == "Bengaluru"


def test_a_part_must_match_whole_words():
    assert resume._ground_location("Pune", "Experience with Puneet's team") is None


def resume_answer(location, role="Senior Backend Engineer", years=6):
    return {
        "keywords": ["python", "go", "postgresql", "kubernetes", "backend"],
        "profile": {"role": role, "location": location, "years_experience": years},
    }


@pytest.mark.parametrize("text,model_location,expected", [
    (RESUME_CITY, "Bengaluru, India", "Bengaluru"),
    (RESUME_CITY_COUNTRY, "Bengaluru, India", "Bengaluru, India"),
    (RESUME_NO_LOCATION, None, None),
    (RESUME_NO_LOCATION, "India", None),
])
def test_extract_resume_returns_only_stated_location(text, model_location, expected):
    keywords, profile = resume.extract_resume(text, client=stub_client(resume_answer(model_location)))
    assert profile.location == expected
    # The rest of the parse is unchanged.
    assert keywords == ["python", "go", "postgresql", "kubernetes", "backend"]
    assert profile.role == "Senior Backend Engineer" and profile.years_experience == 6


def test_parse_profile_stays_backward_compatible_without_text():
    # Without text nothing can be grounded, so no location is claimed.
    assert resume._parse_profile(resume_answer("Bengaluru")).location is None
    assert resume._parse_profile({"profile": "nope"}) == resume.ParsedProfile()


def test_prompt_no_longer_asks_for_city_and_country():
    assert "city and country" not in resume.SYSTEM_PROMPT
    assert "never add a city, state or country" in resume.SYSTEM_PROMPT
