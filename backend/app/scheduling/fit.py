"""Fit verdicts: does a group or a subject fit around a selection and blocked time?

Same rules as schedule generation (``core``): a group conflicts when one of its
scheduled meetings conflicts with every valid combination of the current
selection or with a blocked hour; a subject fits when one group of every
component can be chosen together without conflicts (openspec change
add-fit-filter / unify-subjects-week-and-discovery).
"""
from dataclasses import dataclass, field
from typing import Dict, Hashable, Iterable, List, Optional, Sequence, Tuple

from app.scheduling.core import Group, Meeting, Option, _meeting_sets_conflict, _week_mask, build_options, meetings_conflict

FITS = "fits"
CONFLICTS = "conflicts"
PENDING = "pending"

MAX_BASE_STATES = 256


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
    """What is already taken: flexible Generator courses, fixed groups, and blocked hours.

    ``subject_options`` maps each selected subject key to its valid ``Option``
    combinations (already filtered by professor/code preferences).
    ``selected`` is supported as a convenience for fixed-group selections (each
    group treated as a single-group option for its subject). When a subject is
    evaluated, its own entry is excluded so its alternative options/groups can
    still be tested against the rest of the selection.
    """

    def __init__(
        self,
        selected: Sequence[Group],
        blocked: Sequence[Meeting],
        subject_key=lambda g: g.subject,
        subject_options: Optional[Dict[Hashable, List[Option]]] = None,
    ):
        self.subject_key = subject_key
        self.selected = list(selected)
        self.blocked: List[Meeting] = [m for m in blocked if m.scheduled]
        self._blocked_mask = _week_mask(self.blocked)

        self.subject_options: Dict[Hashable, List[Option]] = {}
        if subject_options:
            for k, opts in subject_options.items():
                self.subject_options[k] = [
                    o for o in opts if not o.conflicts_with(self._blocked_mask, self.blocked)
                ]
        # Merge any fixed `selected` groups not already supplied in `subject_options`.
        by_subj: Dict[Hashable, List[Group]] = {}
        for g in self.selected:
            k = subject_key(g)
            if k not in self.subject_options:
                by_subj.setdefault(k, []).append(g)
        for k, gs in by_subj.items():
            opts = [Option(subject=str(k), groups=tuple(gs))]
            self.subject_options[k] = [
                o for o in opts if not o.conflicts_with(self._blocked_mask, self.blocked)
            ]

        self._base_cache: Dict[Optional[Hashable], Tuple[bool, List[Tuple[int, Tuple[Meeting, ...], Tuple[Group, ...]]]]] = {}

    def _base_states(
        self, exclude_key: Optional[Hashable] = None
    ) -> Tuple[bool, List[Tuple[int, Tuple[Meeting, ...], Tuple[Group, ...]]]]:
        cache_key = exclude_key if exclude_key in self.subject_options else None
        if cache_key in self._base_cache:
            return self._base_cache[cache_key]

        pools = [(k, opts) for k, opts in self.subject_options.items() if k != exclude_key]
        if not pools:
            res = (True, [(0, (), ())])
            self._base_cache[cache_key] = res
            return res

        if any(not opts for _, opts in pools):
            res = (False, [])
            self._base_cache[cache_key] = res
            return res

        pools.sort(key=lambda item: len(item[1]))
        partial: List[Tuple[int, Tuple[Meeting, ...], Tuple[Group, ...]]] = [(0, (), ())]
        for _, opts in pools:
            nxt: List[Tuple[int, Tuple[Meeting, ...], Tuple[Group, ...]]] = []
            seen_sigs = set()
            for mask, meetings, groups in partial:
                for opt in opts:
                    if opt.conflicts_with(mask, meetings):
                        continue
                    new_mask = mask | opt.mask
                    new_meetings = meetings + opt.meetings
                    sig = (new_mask, tuple(sorted((m.weekday, m.start, m.end, m.start_date, m.end_date) for m in new_meetings)))
                    if sig in seen_sigs:
                        continue
                    seen_sigs.add(sig)
                    nxt.append((new_mask, new_meetings, groups + opt.groups))
                    if len(nxt) >= MAX_BASE_STATES:
                        break
                if len(nxt) >= MAX_BASE_STATES:
                    break
            if not nxt:
                res = (False, [])
                self._base_cache[cache_key] = res
                return res
            partial = nxt

        res = (True, partial)
        self._base_cache[cache_key] = res
        return res

    def base_states(self, exclude_key: Optional[Hashable] = None) -> Tuple[bool, List[Tuple[int, Tuple[Meeting, ...], Tuple[Group, ...]]]]:
        """Valid partial combinations of the selection (excluding ``exclude_key``)."""
        return self._base_states(exclude_key)

    def _clashes_for_meetings(
        self, meetings: Sequence[Meeting], rep_groups: Sequence[Group]
    ) -> List[Clash]:
        clashes: List[Clash] = []
        for m in meetings:
            if not m.scheduled:
                continue
            for b in self.blocked:
                if meetings_conflict(m, b):
                    clashes.append(Clash(m, b, None))
            for g in rep_groups:
                for om in g.meetings:
                    if om.scheduled and meetings_conflict(m, om):
                        clashes.append(Clash(m, om, g))
        return clashes

    def _option_fits_states(
        self, opt: Option, states: List[Tuple[int, Tuple[Meeting, ...], Tuple[Group, ...]]]
    ) -> bool:
        if opt.conflicts_with(self._blocked_mask, self.blocked):
            return False
        for mask, meetings, _ in states:
            if not opt.conflicts_with(mask, meetings):
                return True
        return False

    def evaluate_group(self, group: Group, ignore_subject: Optional[Hashable] = None) -> GroupVerdict:
        key = self.subject_key(group) if ignore_subject is None else ignore_subject
        # Check blocked free time first.
        if group.mask & self._blocked_mask:
            blocked_clashes = [
                Clash(m, b, None)
                for m in group.meetings if m.scheduled
                for b in self.blocked
                if meetings_conflict(m, b)
            ]
            if blocked_clashes:
                return GroupVerdict(group, CONFLICTS, blocked_clashes)

        ok, states = self._base_states(key)
        if not ok:
            # Current Generator selection already has no valid combination.
            other_groups = [
                opts[0].groups[0]
                for k, opts in self.subject_options.items()
                if k != key and opts and opts[0].groups
            ]
            return GroupVerdict(group, CONFLICTS, self._clashes_for_meetings(group.meetings, other_groups))

        scheduled = [m for m in group.meetings if m.scheduled]
        for mask, meetings, _ in states:
            if not ((group.mask & mask) and _meeting_sets_conflict(scheduled, meetings)):
                return GroupVerdict(group, PENDING if group.pending else FITS)

        rep_groups = states[0][2] if states else ()
        return GroupVerdict(group, CONFLICTS, self._clashes_for_meetings(group.meetings, rep_groups))

    def option_fits(self, opt: Option, exclude_key: Optional[Hashable] = None) -> bool:
        """True if ``opt`` fits blocked time and at least one base combination."""
        ok, states = self._base_states(exclude_key)
        if not ok:
            return False
        return self._option_fits_states(opt, states)

    def evaluate_subject(self, groups: Sequence[Group]) -> SubjectVerdict:
        """``fits`` when an option of fitting groups exists against at least one
        base combination; ``pending`` when one exists only with unscheduled groups;
        else ``conflicts``."""
        if not groups:
            raise ValueError("a subject needs at least one group")
        key = self.subject_key(groups[0])
        verdicts = [self.evaluate_group(g, key) for g in groups]
        components = {g.component or "" for g in groups}
        ok, states = self._base_states(key)

        def has_option(allowed: Tuple[str, ...]) -> bool:
            if not ok:
                return False
            usable = [v.group for v in verdicts if v.verdict in allowed]
            if {g.component or "" for g in usable} != components:
                return False  # some component has no usable group
            options = build_options(str(key), usable)
            return any(self._option_fits_states(opt, states) for opt in options)

        if has_option((FITS,)):
            verdict = FITS
        elif has_option((FITS, PENDING)):
            verdict = PENDING
        else:
            verdict = CONFLICTS
        return SubjectVerdict(key, verdict, verdicts)
