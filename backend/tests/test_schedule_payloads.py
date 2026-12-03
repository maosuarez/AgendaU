# schedule_data size limit on saved and shared schedules (harden-auth-and-api-limits)
import pytest

# Must be imported first: sets ENV=test and overrides get_db with SQLite StaticPool
from tests.test_database import client, TestingSessionLocal

from app.auth import create_access_token
from app.models.profile import Profile, UserRole
from app.models.saved_schedule import SavedSchedule
from app.models.shared_schedule import SharedSchedule

SENDER = "payload.sender@example.com"
RECIPIENT = "payload.recipient@example.com"

NORMAL = {"schedule_number": 1, "courses": [], "schedule_matrix": [["" for _ in range(6)] for _ in range(12)]}
OVERSIZED = {"blob": "x" * (64 * 1024 + 1)}


@pytest.fixture(autouse=True)
def auth_enabled(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)


def ensure_user(email):
    with TestingSessionLocal() as db:
        user = db.query(Profile).filter(Profile.email == email).first()
        if user is None:
            user = Profile(name="Payload User", email=email, role=UserRole.viewer)
            user.set_password("Password123")
            db.add(user)
            db.commit()
            db.refresh(user)
        return user.id


def headers_for(email):
    user_id = ensure_user(email)
    return {"Authorization": f"Bearer {create_access_token({'sub': email, 'user_id': user_id})}"}


def count(model):
    with TestingSessionLocal() as db:
        return db.query(model).count()


def test_saved_schedule_oversized_rejected():
    before = count(SavedSchedule)
    response = client.post(
        "/saved-schedules", json={"name": "Big", "schedule_data": OVERSIZED}, headers=headers_for(SENDER)
    )
    assert response.status_code == 422
    assert count(SavedSchedule) == before


def test_saved_schedule_normal_accepted():
    response = client.post(
        "/saved-schedules", json={"name": "Normal", "schedule_data": NORMAL}, headers=headers_for(SENDER)
    )
    assert response.status_code == 201


def test_shared_schedule_oversized_rejected():
    ensure_user(RECIPIENT)
    before = count(SharedSchedule)
    response = client.post(
        "/shared-schedules",
        json={"recipient_email": RECIPIENT, "schedule_data": OVERSIZED},
        headers=headers_for(SENDER),
    )
    assert response.status_code == 422
    assert count(SharedSchedule) == before


def test_shared_schedule_normal_accepted():
    ensure_user(RECIPIENT)
    response = client.post(
        "/shared-schedules",
        json={"recipient_email": RECIPIENT, "schedule_data": NORMAL},
        headers=headers_for(SENDER),
    )
    assert response.status_code == 201
