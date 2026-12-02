import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

# Must be imported first: sets ENV=test and overrides get_db with SQLite StaticPool
from tests.test_database import client, TestingSessionLocal

from app.auth import DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD, seed_default_admin
from app.database import Base
from app.models.profile import Profile, UserRole

NEW_PASSWORD = "NuevaClave1"


# ---------- Seeding (isolated empty database) ----------

@pytest.fixture
def empty_db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    db = sessionmaker(bind=engine)()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def auth_enabled(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)


def test_seed_creates_admin_on_empty_local_db(empty_db, monkeypatch):
    monkeypatch.setenv("ENV", "local")
    assert seed_default_admin(empty_db) is True
    admin = empty_db.query(Profile).filter(Profile.email == DEFAULT_ADMIN_EMAIL).one()
    assert admin.role == UserRole.creator
    assert admin.check_password(DEFAULT_ADMIN_PASSWORD)


def test_seed_is_idempotent(empty_db, monkeypatch):
    monkeypatch.setenv("ENV", "local")
    seed_default_admin(empty_db)
    assert seed_default_admin(empty_db) is False
    assert empty_db.query(Profile).count() == 1


@pytest.mark.parametrize("env", ["production", "test"])
def test_seed_skipped_outside_local(empty_db, monkeypatch, env):
    monkeypatch.setenv("ENV", env)
    assert seed_default_admin(empty_db) is False
    assert empty_db.query(Profile).count() == 0


def test_seed_skipped_in_no_auth_mode(empty_db, monkeypatch):
    monkeypatch.setenv("ENV", "local")
    monkeypatch.setenv("AUTH_DISABLED", "true")
    assert seed_default_admin(empty_db) is False
    assert empty_db.query(Profile).count() == 0


def test_seed_skipped_when_profiles_exist(empty_db, monkeypatch):
    monkeypatch.setenv("ENV", "local")
    other = Profile(name="Someone", email="someone@example.com", role=UserRole.viewer)
    other.set_password("Clave123")
    empty_db.add(other)
    empty_db.commit()
    assert seed_default_admin(empty_db) is False
    assert empty_db.query(Profile).filter(Profile.email == DEFAULT_ADMIN_EMAIL).count() == 0


# ---------- Login alias and forced password change (shared test DB) ----------

@pytest.fixture
def default_admin():
    """Ensures admin@agendau.local exists with the default password, removed afterwards."""
    db = TestingSessionLocal()
    try:
        db.query(Profile).filter(Profile.email == DEFAULT_ADMIN_EMAIL).delete()
        admin = Profile(name="Admin", email=DEFAULT_ADMIN_EMAIL, role=UserRole.creator)
        admin.set_password(DEFAULT_ADMIN_PASSWORD)
        db.add(admin)
        db.commit()
        yield
        db.query(Profile).filter(Profile.email == DEFAULT_ADMIN_EMAIL).delete()
        db.commit()
    finally:
        db.close()


def login(username: str, password: str):
    return client.post("/auth/login", data={"username": username, "password": password})


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_alias_login_in_local(default_admin, monkeypatch):
    monkeypatch.setenv("ENV", "local")
    response = login("  Admin ", DEFAULT_ADMIN_PASSWORD)
    assert response.status_code == 200
    assert response.json()["must_change_password"] is True


def test_alias_rejected_outside_local(default_admin, monkeypatch):
    monkeypatch.setenv("ENV", "production")
    assert login("admin", DEFAULT_ADMIN_PASSWORD).status_code == 401


def test_default_password_token_is_locked(default_admin):
    token = login(DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD).json()["access_token"]

    # Creator-only route is blocked
    blocked = client.get("/auth/users", headers=bearer(token))
    assert blocked.status_code == 403
    assert blocked.json()["detail"] == "Password change required"

    # Profile is readable and reports the pending change
    profile = client.get("/auth/profile", headers=bearer(token))
    assert profile.status_code == 200
    assert profile.json()["must_change_password"] is True


def test_password_change_unlocks_account(default_admin):
    token = login(DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD).json()["access_token"]

    changed = client.put(
        "/auth/profile/password",
        json={"old_password": DEFAULT_ADMIN_PASSWORD, "new_password": NEW_PASSWORD},
        headers=bearer(token),
    )
    assert changed.status_code == 200

    # Old default password no longer works
    assert login(DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD).status_code == 401

    relogin = login(DEFAULT_ADMIN_EMAIL, NEW_PASSWORD)
    assert relogin.status_code == 200
    assert relogin.json()["must_change_password"] is False
    new_token = relogin.json()["access_token"]

    assert client.get("/auth/users", headers=bearer(new_token)).status_code == 200
    profile = client.get("/auth/profile", headers=bearer(new_token)).json()
    assert profile["must_change_password"] is False


def test_cannot_change_back_to_default(default_admin):
    token = login(DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD).json()["access_token"]
    response = client.put(
        "/auth/profile/password",
        json={"old_password": DEFAULT_ADMIN_PASSWORD, "new_password": DEFAULT_ADMIN_PASSWORD},
        headers=bearer(token),
    )
    assert response.status_code == 422


def test_regular_login_has_no_pending_change():
    client.post(
        "/auth/signup",
        json={"name": "Regular", "email": "regular.da@example.com", "password": "Clave123"},
    )
    response = login("regular.da@example.com", "Clave123")
    assert response.status_code == 200
    assert response.json()["must_change_password"] is False
