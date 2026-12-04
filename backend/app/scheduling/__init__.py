"""Pure scheduling core: dated time intervals, conflicts and combinations.

No FastAPI or SQLAlchemy here, so the same rules serve schedule generation
and, later, fit evaluation (openspec changes generalize-conflict-engine and
add-fit-filter).
"""
from app.scheduling.core import (  # noqa: F401
    WEEKDAYS,
    Group,
    Meeting,
    Option,
    blocked_meetings,
    build_options,
    combine,
    meetings_conflict,
    parse_weekday,
    to_minutes,
)
