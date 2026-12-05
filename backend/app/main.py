import logging
import os
from fastapi import Depends, FastAPI
from sqlalchemy import text

from app.routers import comment, courses, schedule, auth
from app.routers import curricula, electives, me_curriculum, fit, programs, saved_schedules, shared_schedules, subjects, terms
from app.auth import (
    assert_auth_mode_is_safe,
    assert_secret_key_is_safe,
    auth_disabled,
    seed_default_admin,
)
from app.config import get_env
from app.database import Base, engine, SessionLocal
from fastapi.middleware.cors import CORSMiddleware
from app.database import get_db
from sqlalchemy.orm import Session

# Import all models so SQLAlchemy registers them
import app.models  # noqa: F401

# Fail closed: ENV must be set explicitly (no implicit "local" default).
ENV = get_env()

# Fail closed: no-auth mode must never start outside a local environment or on Supabase.
assert_auth_mode_is_safe(
    ENV,
    auth_disabled(),
    os.getenv("DATABASE_URL", ""),
)
# Fail closed: login cannot run with a missing (or, off-local, public) signing key.
assert_secret_key_is_safe(
    ENV,
    auth_disabled(),
    os.getenv("SECRET_KEY"),
)
if auth_disabled():
    logging.getLogger("app").warning(
        "AUTH_DISABLED=true: authentication is OFF and every request runs as the local "
        "creator. Use only on a personal machine."
    )

# Local schemas are brought to the latest migration. In Docker this already
# ran in entrypoint.sh (once, before workers start), so here it is a no-op at
# head; without Docker it upgrades ./data/dev.db. Tests build the schema
# directly from the models.
if ENV == "local":
    from app.db_upgrade import upgrade_database

    upgrade_database(engine)
elif ENV == "test":
    Base.metadata.create_all(bind=engine)

# Local auth mode: seed admin / admin on an empty database (no-op elsewhere).
if ENV == "local":
    with SessionLocal() as _db:
        if seed_default_admin(_db):
            logging.getLogger("app").warning(
                "Seeded default local admin (admin / admin). The first login forces a password change."
            )

app = FastAPI(
    title="Schedule Maker API",
    description="API with JWT authentication and database for schedule generation",
    version="1.0.0",
    redirect_slashes=False,
)

# ---------------------------------------------------------
# Dynamic CORS based on environment
# ---------------------------------------------------------

if ENV == "local":
    allow_origins = ["http://localhost:3000", "*"]
else:
    allow_origins = [
        os.getenv("FRONTEND_URL", "http://localhost:3000")
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class StripPathPrefixMiddleware:
    """Strips a path prefix before routing.

    Vercel's multi-service rewrite (see vercel.json) forwards the original,
    unmodified request path to this service -- the documented
    rewrite `destination.path` rewriting does not actually strip it. Requests
    arrive here as e.g. "/backend/auth/signup"; local dev (which talks to
    this app directly, with no prefix) is unaffected since this is a no-op
    when the prefix isn't present.
    """

    def __init__(self, app, prefix: str):
        self.app = app
        self.prefix = prefix

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith(self.prefix):
            scope = dict(scope)
            scope["path"] = scope["path"][len(self.prefix):] or "/"
        await self.app(scope, receive, send)


app.add_middleware(StripPathPrefixMiddleware, prefix="/backend")

# ---------------------------------------------------------
# Routes
# ---------------------------------------------------------

app.include_router(auth.router)
app.include_router(courses.router)
app.include_router(terms.router)
app.include_router(comment.router)
app.include_router(schedule.router)
app.include_router(fit.router)
app.include_router(subjects.router)
app.include_router(subjects.areas_router)
app.include_router(programs.router)
app.include_router(curricula.router)
app.include_router(me_curriculum.router)
app.include_router(electives.router)
app.include_router(saved_schedules.router)
app.include_router(shared_schedules.router)

@app.get("/health")
async def health_check():
    return {"status": "ok", "message": "API operating correctly"}

@app.get("/debug/routes-markdown")
def list_routes_markdown():
    if get_env() != "local":
        return {"content": "Unauthorized in non-local environment"}
    markdown = "# Available endpoints\n\n"
    for route in app.routes:
        markdown += f"- `{route.path}` → {', '.join(route.methods)}\n"
    return {"markdown": markdown}

@app.get("/health-db")
def health_db(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {
            "status": "ok",
            "database": "connected"
        }
    except Exception:
        # Log the real cause server-side; never return driver errors (they can
        # include hostnames or usernames) to an unauthenticated caller.
        logging.getLogger("app").exception("Database health check failed")
        return {"status": "error", "database": "unreachable"}

# ---------------------------------------------------------
# Uvicorn standalone mode
# ---------------------------------------------------------

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
