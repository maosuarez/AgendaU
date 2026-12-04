"""Interval model for meetings and the combination search.

A meeting is ``(weekday, start_minute, end_minute, start_date, end_date)``.
Two meetings conflict when they share the weekday, their ``[start, end)``
times overlap and their date ranges share at least one date of that weekday.
A missing date range means the whole term. Meetings without weekday or time
("to be determined") never conflict.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import date, time, timedelta
from itertools import product
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
_WEEKDAY_INDEX = {name.lower(): i for i, name in enumerate(WEEKDAYS)}

SLOT_MINUTES = 5
SLOTS_PER_DAY = 24 * 60 // SLOT_MINUTES


def parse_weekday(name: Optional[str]) -> Optional[int]:
    """English weekday name (any case) -> 0..6, or None."""
    if name is None:
        return None
    return _WEEKDAY_INDEX.get(name.strip().lower())


def to_minutes(value: Optional[time]) -> Optional[int]:
    if value is None:
        return None
    return value.hour * 60 + value.minute


@dataclass(frozen=True)
class Meeting:
    weekday: Optional[int]
    start: Optional[int]          # minutes since 00:00
    end: Optional[int]
    start_date: Optional[date] = None
    end_date: Optional[date] = None

    @property
    def scheduled(self) -> bool:
        return self.weekday is not None and self.start is not None and self.end is not None and self.end > self.start


def _dates_share_weekday(a: Meeting, b: Meeting, weekday: int) -> bool:
    starts = [d for d in (a.start_date, b.start_date) if d is not None]
    ends = [d for d in (a.end_date, b.end_date) if d is not None]
    return _range_has_weekday(max(starts) if starts else None, min(ends) if ends else None, weekday)


def _range_has_weekday(lo: Optional[date], hi: Optional[date], weekday: int) -> bool:
    if lo is None or hi is None:
        return True  # open on one side (whole term): always contains that weekday
    if lo > hi:
        return False
    if (hi - lo).days >= 6:
        return True
    day = lo
    while day <= hi:
        if day.weekday() == weekday:
            return True
        day += timedelta(days=1)
    return False


def meetings_conflict(a: Meeting, b: Meeting) -> bool:
    if not (a.scheduled and b.scheduled):
        return False
    if a.weekday != b.weekday:
        return False
    if not (a.start < b.end and b.start < a.end):
        return False
    return _dates_share_weekday(a, b, a.weekday)


def _week_mask(meetings: Iterable[Meeting]) -> int:
    """Bit per 5-minute slot of the week, ignoring dates (quick rejection only)."""
    mask = 0
    for m in meetings:
        if not m.scheduled:
            continue
        first = m.weekday * SLOTS_PER_DAY + m.start // SLOT_MINUTES
        last = m.weekday * SLOTS_PER_DAY + -(-m.end // SLOT_MINUTES)  # ceil
        mask |= ((1 << (last - first)) - 1) << first
    return mask


def _meeting_sets_conflict(a: Sequence[Meeting], b: Sequence[Meeting]) -> bool:
    return any(meetings_conflict(x, y) for x in a for y in b)


@dataclass
class Group:
    """One course group (class number) of a subject."""
    code: int
    subject: str
    component: str
    meetings: Tuple[Meeting, ...]
    # Groups with a link only pair with groups of other components carrying
    # the same link. None = no stored link (any pairing allowed).
    link: Optional[str] = None
    payload: object = None
    mask: int = field(init=False)

    def __post_init__(self) -> None:
        self.mask = _week_mask(self.meetings)

    @property
    def pending(self) -> bool:
        return any(not m.scheduled for m in self.meetings)


@dataclass
class Option:
    """A choice for one subject: one group of each of its components."""
    subject: str
    groups: Tuple[Group, ...]
    mask: int = field(init=False)
    meetings: Tuple[Meeting, ...] = field(init=False)

    def __post_init__(self) -> None:
        self.mask = 0
        meetings: List[Meeting] = []
        for g in self.groups:
            self.mask |= g.mask
            meetings.extend(m for m in g.meetings if m.scheduled)
        self.meetings = tuple(meetings)

    def conflicts_with(self, mask: int, meetings: Sequence[Meeting]) -> bool:
        if not (self.mask & mask):
            return False
        return _meeting_sets_conflict(self.meetings, meetings)


def build_options(subject: str, groups: Sequence[Group]) -> List[Option]:
    """Cartesian product of one group per component, without internal conflicts.

    Stored links are honoured: two groups that both carry a link must carry
    the same one.
    """
    by_component: Dict[str, List[Group]] = {}
    for g in groups:
        by_component.setdefault(g.component or "", []).append(g)
    components = [by_component[c] for c in sorted(by_component)]
    options: List[Option] = []
    for combo in product(*components):
        links = {g.link for g in combo if g.link is not None}
        if len(links) > 1:
            continue
        if any(
            (combo[i].mask & combo[j].mask) and _meeting_sets_conflict(combo[i].meetings, combo[j].meetings)
            for i in range(len(combo))
            for j in range(i + 1, len(combo))
        ):
            continue
        options.append(Option(subject=subject, groups=tuple(combo)))
    return options


def blocked_meetings(freetime: Dict[str, Iterable[int]]) -> List[Meeting]:
    """Each blocked hour ``h`` is ``[h:00, h+1:00)`` on that weekday for the whole term."""
    blocked = []
    for day, hours in (freetime or {}).items():
        weekday = parse_weekday(day)
        if weekday is None:
            continue
        for h in sorted(set(hours)):
            blocked.append(Meeting(weekday, h * 60, (h + 1) * 60))
    return blocked


def combine(
    options_by_subject: Dict[str, List[Option]],
    blocked: Sequence[Meeting] = (),
    max_results: int = 10,
    rng: Optional[random.Random] = None,
) -> List[List[Option]]:
    """Up to ``max_results`` conflict-free combinations, one option per subject.

    Keeps the previous generator's behaviour: options are shuffled for variety,
    intermediate combinations are capped at ``max_results * 20``, and the final
    list is a random sample. Subjects with fewer options are combined first.
    Each combination is returned in the order of ``options_by_subject``.
    """
    rng = rng or random
    blocked_mask = _week_mask(blocked)
    order = list(options_by_subject)
    pools: Dict[str, List[Option]] = {}
    for subject in order:
        pool = [o for o in options_by_subject[subject] if not o.conflicts_with(blocked_mask, blocked)]
        rng.shuffle(pool)
        pools[subject] = pool

    cap = max_results * 20
    partial: List[Tuple[int, Tuple[Meeting, ...], Tuple[Option, ...]]] = [(0, (), ())]
    for subject in sorted(order, key=lambda s: len(pools[s])):
        nxt = []
        for mask, meetings, chosen in partial:
            for option in pools[subject]:
                if option.conflicts_with(mask, meetings):
                    continue
                nxt.append((mask | option.mask, meetings + option.meetings, chosen + (option,)))
            if len(nxt) >= cap:
                break
        partial = nxt[:cap]
        if not partial:
            return []

    results = [sorted(chosen, key=lambda o: order.index(o.subject)) for _, _, chosen in partial]
    if len(results) > max_results:
        results = rng.sample(results, max_results)
    return results
