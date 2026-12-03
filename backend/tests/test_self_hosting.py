import pytest

# Must be imported first: sets ENV=test and overrides get_db with SQLite StaticPool
from tests.test_database import client, TestingSessionLocal

import app.cli as cli
from app.auth import assert_secret_key_is_safe
from app.models.profile import Profile, UserRole

STRONG = "Str0ngPass"
LONG_KEY = "x" * 48


# ---------------------------------------------------------------------------
# SECRET_KEY startup check
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("env", ["production", "local"])
@pytest.mark.parametrize("key", [None, "", "   "])
def test_missing_key_refused_when_login_enabled(env, key):
    with pytest.raises(RuntimeError, match="SECRET_KEY is required"):
        assert_secret_key_is_safe(env, False, key)


@pytest.mark.parametrize("key", ["local-dev-not-secret", "CHANGE-ME", "secret"])
def test_placeholder_refused_off_local(key):
    with pytest.raises(RuntimeError, match="public placeholder"):
        assert_secret_key_is_safe("production", False, key)


def test_placeholder_allowed_locally():
    assert_secret_key_is_safe("local", False, "local-dev-not-secret")


def test_no_auth_mode_needs_no_key():
    assert_secret_key_is_safe("local", True, None)


def test_test_env_skips_check():
    assert_secret_key_is_safe("test", False, None)


def test_short_key_only_warns(caplog):
    assert_secret_key_is_safe("production", False, "short-but-private")
    assert "shorter than" in caplog.text


def test_long_random_key_is_accepted(caplog):
    assert_secret_key_is_safe("production", False, LONG_KEY)
    assert "shorter than" not in caplog.text


# ---------------------------------------------------------------------------
# Operator CLI
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def cli_db(monkeypatch):
    """Point the CLI at the test database and start each test without profiles."""
    monkeypatch.setattr(cli, "SessionLocal", TestingSessionLocal)
    monkeypatch.delenv(cli.PASSWORD_ENV, raising=False)
    db = TestingSessionLocal()
    db.query(Profile).delete()
    db.commit()
    db.close()
    yield


def get_profile(email):
    db = TestingSessionLocal()
    try:
        return db.query(Profile).filter(Profile.email == email).first()
    finally:
        db.close()


def add_profile(email, role=UserRole.viewer, password=STRONG):
    db = TestingSessionLocal()
    p = Profile(name="Someone", email=email, role=role)
    p.set_password(password)
    db.add(p)
    db.commit()
    db.close()


def login(email, password):
    return client.post("/auth/login", data={"username": email, "password": password})


def test_create_admin_then_login(monkeypatch, capsys):
    monkeypatch.setenv(cli.PASSWORD_ENV, STRONG)
    assert cli.main(["create-admin", "--email", "owner@example.com", "--name", "Owner"]) == 0
    profile = get_profile("owner@example.com")
    assert profile.role == UserRole.creator
    assert profile.name == "Owner"
    assert login("owner@example.com", STRONG).status_code == 200
    assert "Created creator" in capsys.readouterr().out


@pytest.mark.parametrize("weak", ["nouppercase1", "NoDigitsHere", "Ab1"])
def test_weak_password_creates_nothing(monkeypatch, capsys, weak):
    monkeypatch.setenv(cli.PASSWORD_ENV, weak)
    assert cli.main(["create-admin", "--email", "owner@example.com"]) == 1
    assert get_profile("owner@example.com") is None
    assert capsys.readouterr().err.startswith("error: ")


def test_existing_email_without_promote_changes_nothing(monkeypatch):
    add_profile("viewer@example.com")
    monkeypatch.setenv(cli.PASSWORD_ENV, "Other0Pass")
    assert cli.main(["create-admin", "--email", "viewer@example.com"]) == 1
    assert get_profile("viewer@example.com").role == UserRole.viewer
    assert login("viewer@example.com", STRONG).status_code == 200


def test_promote_keeps_password():
    add_profile("viewer@example.com")
    assert cli.main(["create-admin", "--email", "viewer@example.com", "--promote"]) == 0
    assert get_profile("viewer@example.com").role == UserRole.creator
    assert login("viewer@example.com", STRONG).status_code == 200


def test_promote_unknown_email_fails():
    assert cli.main(["create-admin", "--email", "ghost@example.com", "--promote"]) == 1
    assert get_profile("ghost@example.com") is None


def test_reset_password(monkeypatch):
    add_profile("owner@example.com", role=UserRole.creator)
    monkeypatch.setenv(cli.PASSWORD_ENV, "N3wPassword")
    assert cli.main(["reset-password", "--email", "owner@example.com"]) == 0
    assert login("owner@example.com", "N3wPassword").status_code == 200
    assert login("owner@example.com", STRONG).status_code == 401


def test_reset_password_unknown_email(monkeypatch):
    monkeypatch.setenv(cli.PASSWORD_ENV, "N3wPassword")
    assert cli.main(["reset-password", "--email", "ghost@example.com"]) == 1


def test_reset_password_weak_keeps_old(monkeypatch):
    add_profile("owner@example.com")
    monkeypatch.setenv(cli.PASSWORD_ENV, "weak")
    assert cli.main(["reset-password", "--email", "owner@example.com"]) == 1
    assert login("owner@example.com", STRONG).status_code == 200


def test_no_password_source_without_tty(monkeypatch):
    monkeypatch.setattr(cli.sys.stdin, "isatty", lambda: False)
    assert cli.main(["create-admin", "--email", "owner@example.com"]) == 1
    assert get_profile("owner@example.com") is None
