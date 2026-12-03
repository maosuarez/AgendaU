"""Operator CLI: bootstrap an admin and reset passwords with direct database access.

Run it where the backend's environment (DATABASE_URL, DB_ENGINE, ENV) is set, e.g.
inside the container:

    docker compose exec backend python -m app.cli create-admin --email you@example.com
    docker compose exec backend python -m app.cli reset-password --email you@example.com

The password is read from AGENDAU_PASSWORD when set (for scripts), otherwise from an
interactive prompt. It is never accepted as an argument, so it stays out of shell
history and the process list. It must satisfy the same rules as signup.
"""

import argparse
import getpass
import os
import sys
from typing import Optional, Sequence

from pydantic import ValidationError

import app.models  # noqa: F401  (registers every model with SQLAlchemy)
from app.database import SessionLocal
from app.models.profile import Profile, UserRole
from app.schemas.profile import ProfileCreate

PASSWORD_ENV = "AGENDAU_PASSWORD"


class CliError(Exception):
    """A user-facing failure: printed as one line, exit status 1."""


def _first_error(exc: ValidationError) -> str:
    err = exc.errors()[0]
    msg = str(err.get("msg", "invalid value"))
    return msg.removeprefix("Value error, ")


def read_password() -> str:
    """Password from AGENDAU_PASSWORD, or prompted twice when interactive."""
    env_pwd = os.environ.get(PASSWORD_ENV)
    if env_pwd is not None:
        return env_pwd
    if not sys.stdin.isatty():
        raise CliError(f"No terminal for a password prompt: set {PASSWORD_ENV} or run with -it.")
    pwd = getpass.getpass("Password: ")
    if getpass.getpass("Repeat password: ") != pwd:
        raise CliError("Passwords do not match.")
    return pwd


def validate_new_account(name: str, email: str, password: str) -> ProfileCreate:
    """Applies the signup rules (name, email, password strength)."""
    try:
        return ProfileCreate(name=name, email=email, password=password)
    except ValidationError as exc:
        raise CliError(_first_error(exc)) from exc


def validate_password(password: str) -> None:
    validate_new_account("Operator", "operator@example.com", password)


def create_admin(email: str, name: str, promote: bool) -> str:
    email = email.strip()
    with SessionLocal() as db:
        existing = db.query(Profile).filter(Profile.email == email).first()
        if existing is not None:
            if not promote:
                raise CliError(
                    f"{email} already exists. Use --promote to make it a creator, "
                    "or reset-password to change its password."
                )
            if existing.role == UserRole.creator:
                return f"{email} is already a creator. Nothing changed."
            existing.role = UserRole.creator
            db.commit()
            return f"{email} is now a creator (password unchanged)."

        if promote:
            raise CliError(f"{email} does not exist, so it cannot be promoted.")
        data = validate_new_account(name, email, read_password())
        profile = Profile(name=data.name, email=str(data.email), role=UserRole.creator)
        profile.set_password(data.password)
        db.add(profile)
        db.commit()
        return f"Created creator {profile.email}. You can now log in with it."


def reset_password(email: str) -> str:
    email = email.strip()
    with SessionLocal() as db:
        profile = db.query(Profile).filter(Profile.email == email).first()
        if profile is None:
            raise CliError(f"{email} does not exist.")
        password = read_password()
        validate_password(password)
        profile.set_password(password)
        db.commit()
        return f"Password updated for {email}."


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)

    create = sub.add_parser("create-admin", help="Create a creator account (or promote one).")
    create.add_argument("--email", required=True)
    create.add_argument("--name", default="Admin")
    create.add_argument(
        "--promote",
        action="store_true",
        help="Make an existing account a creator instead of creating one (password unchanged).",
    )

    reset = sub.add_parser("reset-password", help="Set a new password for an account.")
    reset.add_argument("--email", required=True)
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.command == "create-admin":
            message = create_admin(args.email, args.name, args.promote)
        else:
            message = reset_password(args.email)
    except CliError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
