import pytest

# Must be imported first: sets ENV=test and overrides get_db with SQLite StaticPool
from tests.test_database import TestingSessionLocal

from app.models.auth_attempt import AuthAttempt


@pytest.fixture(autouse=True)
def clear_auth_attempts():
    """Rate-limit counters must not leak between tests (all requests share one IP)."""
    with TestingSessionLocal() as db:
        db.query(AuthAttempt).delete()
        db.commit()
    yield
