# Mandatory ENV: no implicit default, only known values.
import pytest

import tests.test_database  # noqa: F401  (sets ENV=test before app imports)
from app.config import get_env


@pytest.mark.parametrize("value", [None, "", "   ", "prod", "staging", "lcoal"])
def test_get_env_rejects_unset_blank_or_unknown(monkeypatch, value):
    if value is None:
        monkeypatch.delenv("ENV", raising=False)
    else:
        monkeypatch.setenv("ENV", value)
    with pytest.raises(RuntimeError, match="local, production, test"):
        get_env()


@pytest.mark.parametrize(
    "value,expected",
    [("local", "local"), ("production", "production"), ("test", "test"), (" Production ", "production")],
)
def test_get_env_accepts_known_values(monkeypatch, value, expected):
    monkeypatch.setenv("ENV", value)
    assert get_env() == expected
