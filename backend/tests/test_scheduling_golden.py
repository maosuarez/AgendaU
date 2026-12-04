# tests/test_scheduling_golden.py
"""Golden outputs of the schedule generator (generalize-conflict-engine task 1.1).

Captured from the 12x6 matrix generator before it was replaced, on weekly,
whole-hour, in-range data. The interval engine must return exactly the same
valid sets for these cases.
"""
import pytest

from tests.test_database import TestingSessionLocal, client
from tests.fixtures.scheduling import GOLDEN_CASES, WEEKLY_IN_RANGE
from tests.scheduling_helpers import load_groups, wipe_catalog

from app.main import app
from app.auth import get_current_user
from app.models.profile import Profile

GOLDEN = {
    "three_subjects": [(1001, 2002, 3002), (1001, 2002, 3003), (1001, 2003, 3002), (1001, 2003, 3003), (1002, 2001, 3001), (1002, 2001, 3002), (1002, 2001, 3003), (1002, 2003, 3001), (1002, 2003, 3002), (1002, 2003, 3003), (1003, 2001, 3001), (1003, 2001, 3002), (1003, 2002, 3001), (1003, 2002, 3002), (1003, 2003, 3001), (1003, 2003, 3002)],
    "with_freetime": [(1002, 2001, 3002), (1002, 2003, 3002)],
    "teacher_filter": [(1001, 2002), (1001, 2003), (1003, 2001), (1003, 2002), (1003, 2003)],
    "code_and_teacher_union": [(1002, 3002), (1002, 3003), (1003, 3002)],
}


@pytest.fixture(scope="module", autouse=True)
def weekly_catalog():
    app.dependency_overrides[get_current_user] = lambda: Profile(id=1, email="v@x.com", role="viewer")
    with TestingSessionLocal() as db:
        wipe_catalog(db)
        load_groups(db, WEEKLY_IN_RANGE)
    yield
    with TestingSessionLocal() as db:
        wipe_catalog(db)
    app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.parametrize("case", sorted(GOLDEN_CASES))
def test_generator_matches_golden(case):
    prefs, freetime = GOLDEN_CASES[case]
    r = client.post("/generate-schedules?count=50", json={"preferencias": prefs, "freetime": freetime})
    assert r.status_code == 200, r.text
    combos = sorted(tuple(sorted(c["code"] for c in s["courses"])) for s in r.json())
    assert combos == GOLDEN[case]


def test_labels_unchanged_for_weekly_in_range():
    prefs, freetime = GOLDEN_CASES["three_subjects"]
    first = client.post("/generate-schedules?count=1", json={"preferencias": prefs, "freetime": freetime}).json()[0]
    assert first["hour_labels"] == [f"{h}:00" for h in range(7, 19)]
    assert first["day_labels"] == ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    assert len(first["schedule_matrix"]) == 12 and all(len(row) == 6 for row in first["schedule_matrix"])
