# Login / signup rate limiting (spec: auth-rate-limiting)
from datetime import timedelta

import pytest

# Must be imported first: sets ENV=test and overrides get_db with SQLite StaticPool
from tests.test_database import client, TestingSessionLocal

from app import rate_limit
from app.models.auth_attempt import AuthAttempt

PASSWORD = "Password123"


@pytest.fixture(autouse=True)
def auth_enabled(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)


def signup(email, ip=None):
    headers = {"X-Forwarded-For": ip} if ip else {}
    return client.post(
        "/auth/signup",
        json={"name": "Rate User", "email": email, "password": PASSWORD},
        headers=headers,
    )


def login(username, password, ip="198.51.100.1"):
    return client.post(
        "/auth/login",
        data={"grant_type": "password", "username": username, "password": password},
        headers={"X-Forwarded-For": ip},
    )


def clear_attempts():
    with TestingSessionLocal() as db:
        db.query(AuthAttempt).delete()
        db.commit()


@pytest.fixture
def account():
    email = "rate.user@example.com"
    signup(email, ip="192.0.2.250")
    clear_attempts()  # the signup itself must not count against these tests
    return email


def age_attempts(minutes):
    """Moves every recorded attempt `minutes` into the past."""
    with TestingSessionLocal() as db:
        for row in db.query(AuthAttempt).all():
            row.created_at = row.created_at - timedelta(minutes=minutes)
        db.commit()


# ---------- Per-account login limit ----------

def test_sixth_attempt_blocked_even_with_correct_password(account):
    for _ in range(5):
        assert login(account, "WrongPass1").status_code == 401
    response = login(account, PASSWORD)
    assert response.status_code == 429
    assert "access_token" not in response.json()


def test_username_is_normalized(account):
    for _ in range(5):
        login(f"  {account.upper()} ", "WrongPass1")
    assert login(account, PASSWORD).status_code == 429


def test_window_expiry_unblocks(account):
    for _ in range(5):
        login(account, "WrongPass1")
    assert login(account, PASSWORD).status_code == 429
    age_attempts(16)
    assert login(account, PASSWORD).status_code == 200


def test_successful_logins_are_not_counted(account):
    for _ in range(6):
        assert login(account, PASSWORD).status_code == 200


def test_other_account_unaffected(account):
    other = "rate.other@example.com"
    signup(other, ip="192.0.2.251")
    clear_attempts()
    for _ in range(5):
        login(account, "WrongPass1")
    assert login(account, PASSWORD).status_code == 429
    assert login(other, PASSWORD).status_code == 200


# ---------- Per-IP login limit ----------

def test_ip_blocked_after_twenty_failures(account):
    ip = "203.0.113.7"
    for i in range(20):
        assert login(f"nobody{i}@example.com", "WrongPass1", ip=ip).status_code == 401
    assert login(account, PASSWORD, ip=ip).status_code == 429
    # The same account from another IP still works
    assert login(account, PASSWORD, ip="203.0.113.8").status_code == 200


# ---------- Signup limit ----------

def test_sixth_signup_from_one_ip_blocked():
    ip = "203.0.113.20"
    for i in range(5):
        assert signup(f"mass{i}@example.com", ip=ip).status_code == 201
    response = signup("mass5@example.com", ip=ip)
    assert response.status_code == 429
    from app.models.profile import Profile
    with TestingSessionLocal() as db:
        assert db.query(Profile).filter(Profile.email == "mass5@example.com").first() is None


def test_failed_signups_count_too():
    ip = "203.0.113.21"
    signup("dup.rate@example.com", ip="192.0.2.252")
    for _ in range(5):
        assert signup("dup.rate@example.com", ip=ip).status_code == 400
    assert signup("fresh.rate@example.com", ip=ip).status_code == 429


# ---------- Response contract ----------

def test_429_contract(account):
    for _ in range(5):
        login(account, "WrongPass1")
    response = login(account, PASSWORD)
    assert response.status_code == 429
    assert response.json() == {"detail": "Too many attempts. Try again later."}
    retry = int(response.headers["Retry-After"])
    assert 1 <= retry <= 15 * 60


def test_known_and_unknown_accounts_get_identical_429(account):
    for _ in range(5):
        login(account, "WrongPass1", ip="198.51.100.30")
        login("ghost@example.com", "WrongPass1", ip="198.51.100.31")
    known = login(account, "WrongPass1", ip="198.51.100.30")
    unknown = login("ghost@example.com", "WrongPass1", ip="198.51.100.31")
    assert known.status_code == unknown.status_code == 429
    assert known.json() == unknown.json()


# ---------- Client IP resolution ----------

class _Req:
    def __init__(self, headers, host="10.0.0.5"):
        self.headers = headers
        self.client = type("C", (), {"host": host})()


def test_client_ip_uses_last_forwarded_entry():
    assert rate_limit.client_ip(_Req({"x-forwarded-for": "1.2.3.4, 203.0.113.9"})) == "203.0.113.9"


def test_client_ip_falls_back_to_peer():
    assert rate_limit.client_ip(_Req({})) == "10.0.0.5"


def test_spoofed_leading_entry_is_counted_against_real_hop(account):
    for i in range(20):
        login(f"spoof{i}@example.com", "WrongPass1", ip=f"10.9.9.{i}, 203.0.113.40")
    assert login(account, PASSWORD, ip="1.1.1.1, 203.0.113.40").status_code == 429


# ---------- No-auth mode ----------

def test_no_limits_in_no_auth_mode(monkeypatch, account):
    monkeypatch.setenv("AUTH_DISABLED", "true")
    for _ in range(8):
        assert login(account, "WrongPass1").status_code != 429
    with TestingSessionLocal() as db:
        assert db.query(AuthAttempt).count() == 0
