# tests/test_scheduling_fit.py
"""Fit verdicts (add-fit-filter) on the generator's shared fixtures."""
import itertools
import random

import pytest

from app.scheduling import Group, Meeting, blocked_meetings, build_options, combine, parse_weekday
from app.scheduling.fit import CONFLICTS, FITS, PENDING, FitContext
from tests.fixtures.scheduling import EDGE_CASES, WEEKLY_IN_RANGE, parse_hm


def to_minutes(value):
    t = parse_hm(value)
    return None if t is None else t.hour * 60 + t.minute


def groups_of(rows):
    out = {}
    for subject, code, component, _teachers, blocks in rows:
        meetings = tuple(
            Meeting(parse_weekday(day) if day else None, to_minutes(s) if s else None, to_minutes(e) if e else None, d0, d1)
            for day, s, e, d0, d1, _loc in blocks
        )
        out.setdefault(subject, []).append(Group(code=code, subject=subject, component=component, meetings=meetings))
    return out


WEEKLY = groups_of(WEEKLY_IN_RANGE)
EDGE = groups_of(EDGE_CASES)


def by_code(groups, code):
    return next(g for gs in groups.values() for g in gs if g.code == code)


# ---- spec scenarios ------------------------------------------------------------

def test_conflicting_group_names_the_selected_group_and_time():
    ctx = FitContext([by_code(WEEKLY, 1001)], [])          # Cálculo Mon/Wed 07-09
    v = ctx.evaluate_group(by_code(WEEKLY, 2001))           # Física Mon 08-10
    assert v.verdict == CONFLICTS
    clash = v.clashes[0]
    assert clash.group.code == 1001 and not clash.blocked
    assert (clash.meeting.weekday, clash.meeting.start, clash.other.start) == (0, 8 * 60, 7 * 60)


def test_blocked_time_only():
    ctx = FitContext([], blocked_meetings({"monday": [8]}))
    v = ctx.evaluate_group(by_code(WEEKLY, 2001))
    assert v.verdict == CONFLICTS and all(c.blocked for c in v.clashes)


def test_fits_and_pending():
    ctx = FitContext([by_code(WEEKLY, 1001)], [])
    assert ctx.evaluate_group(by_code(WEEKLY, 2002)).verdict == FITS
    assert ctx.evaluate_group(by_code(EDGE, 8001)).verdict == PENDING


def test_lecture_fits_but_no_laboratory_does():
    # Labs: 7101 Mon 11-13, 7102 Fri 07-09; lectures 7001 Mon 10-12, 7002 Wed 14-16.
    ctx = FitContext([], blocked_meetings({"monday": [12], "friday": [8]}))
    labs = [g for g in EDGE["Biología"] if g.component == "LAB"]
    assert all(ctx.evaluate_group(g).verdict == CONFLICTS for g in labs)
    v = ctx.evaluate_subject(EDGE["Biología"])
    assert v.verdict == CONFLICTS
    assert any(gv.verdict == FITS for gv in v.groups if gv.group.component == "LEC")


def test_subject_with_only_pending_choice_is_pending():
    assert FitContext([], []).evaluate_subject(EDGE["Proyecto"]).verdict == PENDING


def test_own_selected_group_is_ignored_for_its_alternatives():
    # 1001 selected; 1003 is an alternative of the same subject, not an addition.
    ctx = FitContext([by_code(WEEKLY, 1001)], blocked_meetings({"friday": [16]}))
    v = ctx.evaluate_subject(WEEKLY["Cálculo"])
    verdicts = {gv.group.code: gv.verdict for gv in v.groups}
    assert verdicts == {1001: FITS, 1002: FITS, 1003: CONFLICTS}
    assert v.verdict == FITS


def test_split_dates_fit():
    ctx = FitContext([by_code(EDGE, 6001)], [])
    assert ctx.evaluate_subject(EDGE["Seminario B"]).verdict == FITS


# ---- agreement with the generator -----------------------------------------------

def generator_finds(selection, subject_groups, blocked):
    opts = {f"sel{g.code}": [build_options(f"sel{g.code}", [g])[0]] for g in selection}
    opts["target"] = build_options("target", subject_groups)
    if not opts["target"]:
        return False
    return bool(combine(opts, blocked, max_results=1, rng=random.Random(0)))


FREETIMES = [{}, {"monday": [7, 8]}, {"tuesday": [10], "friday": [17]}, {"thursday": [9]}]


@pytest.mark.parametrize("pool", [WEEKLY, EDGE], ids=["weekly", "edge"])
def test_subject_verdict_agrees_with_generator(pool):
    """Every selection of up to 2 groups from other subjects, every free time:
    the subject 'fits' (or is 'pending') exactly when the generator finds a schedule."""
    all_groups = [g for gs in pool.values() for g in gs]
    checked = 0
    for subject, groups in pool.items():
        others = [g for g in all_groups if g.subject != subject]
        for size in (0, 1, 2):
            for selection in itertools.combinations(others, size):
                if len({g.subject for g in selection}) < size:
                    continue
                for ft in FREETIMES:
                    blocked = blocked_meetings(ft)
                    if selection and not generator_finds(list(selection[:-1]), [selection[-1]], blocked):
                        continue  # the selection already clashes or hits blocked time
                    verdict = FitContext(list(selection), blocked).evaluate_subject(groups).verdict
                    assert (verdict != CONFLICTS) == generator_finds(list(selection), groups, blocked), (subject, [g.code for g in selection], ft)
                    checked += 1
    assert checked > 100
