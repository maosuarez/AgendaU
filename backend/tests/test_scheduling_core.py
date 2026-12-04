# tests/test_scheduling_core.py
"""Pure conflict core (app/scheduling), one test per delta-spec scenario."""
import random
from datetime import date

from app.scheduling import Group, Meeting, blocked_meetings, build_options, combine, meetings_conflict

MON, TUE, THU, SUN = 0, 1, 3, 6


def m(day, start, end, d0=None, d1=None):
    h = lambda s: int(s.split(":")[0]) * 60 + int(s.split(":")[1])  # noqa: E731
    return Meeting(day, h(start), h(end), d0, d1)


T1 = (date(2027, 1, 25), date(2027, 3, 20))
T2 = (date(2027, 3, 22), date(2027, 6, 2))


def test_same_time_on_different_date_ranges():
    assert not meetings_conflict(m(MON, "09:00", "11:00", *T1), m(MON, "09:00", "11:00", *T2))


def test_overlapping_date_ranges_conflict():
    assert meetings_conflict(m(MON, "09:00", "11:00", *T1), m(MON, "10:00", "12:00", date(2027, 3, 1), date(2027, 4, 1)))


def test_date_overlap_without_that_weekday():
    # Overlap is Tue 2027-03-02 .. Thu 2027-03-04: no Monday inside.
    a = m(MON, "09:00", "11:00", date(2027, 2, 1), date(2027, 3, 4))
    b = m(MON, "09:00", "11:00", date(2027, 3, 2), date(2027, 4, 1))
    assert not meetings_conflict(a, b)


def test_missing_dates_mean_whole_term():
    assert meetings_conflict(m(MON, "09:00", "11:00"), m(MON, "09:00", "11:00", *T2))


def test_back_to_back():
    assert not meetings_conflict(m(MON, "09:00", "11:00"), m(MON, "11:00", "12:00"))


def test_half_hour_overlap():
    assert meetings_conflict(m(MON, "09:00", "10:30"), m(MON, "10:00", "11:00"))


def test_evening_meeting():
    assert meetings_conflict(m(TUE, "20:00", "22:00"), m(TUE, "21:00", "22:30"))


def test_different_weekdays():
    assert not meetings_conflict(m(MON, "09:00", "11:00"), m(TUE, "09:00", "11:00"))


def test_unscheduled_never_conflicts():
    pending = Meeting(None, None, None)
    assert not meetings_conflict(pending, m(MON, "09:00", "11:00"))
    assert not meetings_conflict(pending, pending)


def g(code, component, *meetings, subject="Bio", link=None):
    return Group(code=code, subject=subject, component=component, meetings=tuple(meetings), link=link)


def test_lecture_and_laboratory():
    lec1 = g(1, "LEC", m(MON, "10:00", "12:00"))
    lec2 = g(2, "LEC", m(THU, "14:00", "16:00"))
    lab1 = g(11, "LAB", m(MON, "11:00", "13:00"))   # clashes with lec1
    lab2 = g(12, "LAB", m(SUN, "07:00", "09:00"))
    pairs = {tuple(x.code for x in o.groups) for o in build_options("Bio", [lec1, lec2, lab1, lab2])}
    # Components sorted alphabetically: LAB then LEC.
    assert pairs == {(12, 1), (11, 2), (12, 2)}


def test_no_compatible_pair():
    lec = g(1, "LEC", m(MON, "10:00", "12:00"))
    lab = g(11, "LAB", m(MON, "11:00", "13:00"))
    assert build_options("Bio", [lec, lab]) == []


def test_links_are_honoured():
    lec1 = g(1, "LEC", m(MON, "08:00", "09:00"), link="A")
    lec2 = g(2, "LEC", m(TUE, "08:00", "09:00"), link="B")
    lab1 = g(11, "LAB", m(THU, "08:00", "09:00"), link="A")
    pairs = {tuple(x.code for x in o.groups) for o in build_options("Bio", [lec1, lec2, lab1])}
    assert pairs == {(11, 1)}


def test_blocked_hour_excludes_partial_overlap():
    blocked = blocked_meetings({"monday": [10]})
    groups = {"Bio": build_options("Bio", [g(1, "LEC", m(MON, "10:30", "12:00")), g(2, "LEC", m(MON, "11:00", "12:00"))])}
    result = combine(groups, blocked, max_results=10, rng=random.Random(0))
    assert [[x.groups[0].code for x in combo] for combo in result] == [[2]]


def test_combine_excludes_conflicts_and_keeps_subject_order():
    a = build_options("A", [g(1, "LEC", m(MON, "09:00", "10:00"), subject="A"), g(2, "LEC", m(TUE, "09:00", "10:00"), subject="A")])
    b = build_options("B", [g(3, "LEC", m(MON, "09:30", "10:30"), subject="B")])
    result = combine({"A": a, "B": b}, max_results=10, rng=random.Random(1))
    assert [[o.subject for o in combo] for combo in result] == [["A", "B"]]
    assert [[o.groups[0].code for o in combo] for combo in result] == [[2, 3]]


def test_pending_group_is_eligible():
    pending = g(5, "LEC", Meeting(None, None, None), m(MON, "09:00", "10:00"))
    other = build_options("X", [g(6, "LEC", m(MON, "10:00", "11:00"), subject="X")])
    result = combine({"Bio": build_options("Bio", [pending]), "X": other}, max_results=5, rng=random.Random(0))
    assert len(result) == 1 and result[0][0].groups[0].pending


def test_mask_rounds_odd_minutes_conservatively():
    # 09:02-09:58 and 09:58-10:30 touch the same 5-minute slot but do not overlap.
    a = build_options("A", [g(1, "LEC", Meeting(MON, 9 * 60 + 2, 9 * 60 + 58), subject="A")])
    b = build_options("B", [g(2, "LEC", Meeting(MON, 9 * 60 + 58, 10 * 60 + 30), subject="B")])
    assert len(combine({"A": a, "B": b}, max_results=5)) == 1
