"""Fit verdicts: does a group or a subject fit around a selection and blocked time?

Same rules as schedule generation (``core``): a group conflicts when one of its
scheduled meetings conflicts with a selected group's meeting or a blocked hour;
a subject fits when one group of every component can be chosen without
conflicts (openspec change add-fit-filter, capability schedule-fit).
"""
from dataclasses import dataclass, field
from typing import Hashable, List, Optional, Sequence, Tuple

from app.scheduling.core import Group, Meeting, _week_mask, build_options, meetings_conflict

FITS = "fits"
CONFLICTS = "conflicts"
PENDING = "pending"


@dataclass(frozen=True)
class Clash:
    """One meeting of the evaluated group against what it clashes with."""
    meeting: Meeting
    other: Meeting
    # None = blocked free time; otherwise the selected group it clashes with.
    group: Optional[Group] = None

    @property
    def blocked(self) -> bool:
        return self.group is None


@dataclass
class GroupVerdict:
    group: Group
    verdict: str
    clashes: List[Clash] = field(default_factory=list)


@dataclass
class SubjectVerdict:
    key: Hashable
    verdict: str
    groups: List[GroupVerdict]


@dataclass
class _Fixed:
    meeting: Meeting
    group: Optional[Group]
    subject_key: Optional[Hashable]


class FitContext:
    """What is already taken: the selected groups plus the blocked hours.

    ``subject_key(group)`` identifies a group's subject. When a subject is
    evaluated, its own selected groups are ignored: its other groups are
    alternatives to them, not additions.
    """

    def __init__(self, selected: Sequence[Group], blocked: Sequence[Meeting], subject_key=lambda g: g.subject):
        self.subject_key = subject_key
        self.selected = list(selected)
        self._fixed: List[_Fixed] = [_Fixed(m, None, None) for m in blocked if m.scheduled]
        for g in self.selected:
            self._fixed.extend(_Fixed(m, g, subject_key(g)) for m in g.meetings if m.scheduled)
        self._mask_all = _week_mask(f.meeting for f in self._fixed)
        self._selected_subjects = {subject_key(g) for g in self.selected}
        self._mask_cache = {}

    def _mask_without(self, key: Hashable) -> int:
        if key not in self._selected_subjects:
            return self._mask_all
        if key not in self._mask_cache:
            self._mask_cache[key] = _week_mask(f.meeting for f in self._fixed if f.subject_key != key)
        return self._mask_cache[key]

    def evaluate_group(self, group: Group, ignore_subject: Optional[Hashable] = None) -> GroupVerdict:
        key = self.subject_key(group) if ignore_subject is None else ignore_subject
        clashes: List[Clash] = []
        if group.mask & self._mask_without(key):
            for m in group.meetings:
                if not m.scheduled:
                    continue
                for f in self._fixed:
                    if f.subject_key is not None and f.subject_key == key:
                        continue
                    if meetings_conflict(m, f.meeting):
                        clashes.append(Clash(m, f.meeting, f.group))
        if clashes:
            return GroupVerdict(group, CONFLICTS, clashes)
        return GroupVerdict(group, PENDING if group.pending else FITS)

    def evaluate_subject(self, groups: Sequence[Group]) -> SubjectVerdict:
        """``fits`` when an option of fitting groups exists; ``pending`` when
        one exists only with groups lacking a scheduled time; else ``conflicts``."""
        if not groups:
            raise ValueError("a subject needs at least one group")
        key = self.subject_key(groups[0])
        verdicts = [self.evaluate_group(g, key) for g in groups]
        components = {g.component or "" for g in groups}

        def has_option(allowed: Tuple[str, ...]) -> bool:
            usable = [v.group for v in verdicts if v.verdict in allowed]
            if {g.component or "" for g in usable} != components:
                return False  # some component has no usable group
            return bool(build_options(str(key), usable))

        if has_option((FITS,)):
            verdict = FITS
        elif has_option((FITS, PENDING)):
            verdict = PENDING
        else:
            verdict = CONFLICTS
        return SubjectVerdict(key, verdict, verdicts)
