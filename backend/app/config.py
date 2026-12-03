"""Validated access to the ENV setting.

ENV has no implicit default: an unset or unknown value is a configuration error,
because the "local" behaviours (default admin seed, wildcard CORS, debug route,
placeholder signing keys) must never be switched on by omission.
"""
import os

ACCEPTED_ENVS = ("local", "production", "test")


def get_env() -> str:
    """Returns ENV (trimmed, lowercased). Raises RuntimeError if unset or unknown."""
    raw = os.getenv("ENV")
    value = (raw or "").strip().lower()
    if value not in ACCEPTED_ENVS:
        shown = "unset" if raw is None else repr(raw)
        raise RuntimeError(
            f"ENV must be one of {', '.join(ACCEPTED_ENVS)} (current: {shown}). "
            "Set ENV=local on a personal machine and ENV=production on a server."
        )
    return value
