import pytest

# Must be imported first: sets ENV=test and overrides get_db with SQLite StaticPool
from tests.test_database import client, TestingSessionLocal

from app.auth import LOCAL_USER_EMAIL, assert_auth_mode_is_safe
from app.models.course import Course
from app.models.profile import Profile

SUPABASE_POOLER_URL = (
    "postgresql://postgres.abcdefgh:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres"
)
LOCAL_DOCKER_URL = "postgresql://agendau@db:5432/agendau"

COURSE_PAYLOAD = {
    "subject": "Calculus",
    "code": 98001,
    "teacher_name": "Ada Lovelace",
    "schedules": [
        {"day": "Thursday", "start_time": "07:00", "end_time": "10:00", "location": "A1"},
    ],
}


def count_local_profiles() -> int:
    db = TestingSessionLocal()
    try:
        return db.query(Profile).filter(Profile.email == LOCAL_USER_EMAIL).count()
    finally:
        db.close()


@pytest.fixture
def no_auth(monkeypatch):
    monkeypatch.setenv("AUTH_DISABLED", "true")


@pytest.fixture(autouse=True)
def auth_enabled_by_default(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)


# ---------- GET /auth/mode ----------

def test_mode_is_false_by_default():
    response = client.get("/auth/mode")
    assert response.status_code == 200
    assert response.json() == {"auth_disabled": False}


def test_mode_is_true_when_flag_is_set(no_auth):
    response = client.get("/auth/mode")
    assert response.status_code == 200
    assert response.json() == {"auth_disabled": True}


def test_mode_is_false_for_values_other_than_true(monkeypatch):
    monkeypatch.setenv("AUTH_DISABLED", "yes")
    assert client.get("/auth/mode").json() == {"auth_disabled": False}


# ---------- Bypass behavior ----------

def test_protected_route_without_token_in_no_auth_mode(no_auth):
    response = client.get("/auth/profile")
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == LOCAL_USER_EMAIL
    assert body["role"] == "creator"


def test_creator_route_without_token_in_no_auth_mode(no_auth):
    response = client.post("/courses", json=COURSE_PAYLOAD)
    try:
        assert response.status_code == 200, response.text
    finally:
        # The test DB is shared across test modules: remove the course so other tests
        # that assume an empty catalog are not affected.
        db = TestingSessionLocal()
        try:
            db.query(Course).filter(Course.code == COURSE_PAYLOAD["code"]).delete()
            db.commit()
        finally:
            db.close()


def test_local_profile_is_provisioned_once(no_auth):
    client.get("/auth/profile")
    client.get("/auth/profile")
    assert count_local_profiles() == 1


def test_protected_route_without_token_returns_401_in_normal_mode():
    response = client.get("/auth/profile")
    assert response.status_code == 401
    assert response.json()["detail"] == "Could not validate credentials"


def test_creator_route_without_token_returns_401_in_normal_mode():
    response = client.post("/courses", json=COURSE_PAYLOAD)
    assert response.status_code == 401


# ---------- Credential-bound actions ----------

def test_password_change_is_refused_in_no_auth_mode(no_auth):
    response = client.put(
        "/auth/profile/password",
        json={"old_password": "Whatever1", "new_password": "Another123"},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Not available when authentication is disabled"


def test_account_deletion_is_refused_in_no_auth_mode(no_auth):
    client.get("/auth/profile")  # make sure the local profile exists
    response = client.delete("/auth/profile")
    assert response.status_code == 400
    assert count_local_profiles() == 1


# ---------- assert_auth_mode_is_safe ----------

def test_guard_rejects_non_local_env():
    with pytest.raises(RuntimeError, match="ENV=local"):
        assert_auth_mode_is_safe("production", True, LOCAL_DOCKER_URL)


def test_guard_rejects_supabase_pooler_url():
    with pytest.raises(RuntimeError, match="Supabase"):
        assert_auth_mode_is_safe("local", True, SUPABASE_POOLER_URL)


def test_guard_accepts_local_docker_setup():
    assert_auth_mode_is_safe("local", True, LOCAL_DOCKER_URL)


@pytest.mark.parametrize("env", ["local", "production", "test"])
@pytest.mark.parametrize("url", [LOCAL_DOCKER_URL, SUPABASE_POOLER_URL, ""])
def test_guard_allows_everything_when_auth_is_enabled(env, url):
    assert_auth_mode_is_safe(env, False, url)
