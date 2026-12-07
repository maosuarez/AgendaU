"""POST /electives/recommend and /electives/combinations (openspec add-elective-explorer).

Request bodies carry the student's context and are never stored or logged:
the error path below logs only that something failed.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import electives as el
from app.auth import get_current_user
from app.catalog import resolve_term
from app.database import get_db
from app.models.profile import Profile
from app.schemas.electives import (
    CombinationRequest, CombinationResponse, ElectiveRequest, Excluded, Proposal, RecommendationResponse,
)
from app.scheduling import WEEKDAYS

logger = logging.getLogger("app")

router = APIRouter(prefix="/electives", tags=["Electives"])


def _notice(ctx: el.Context) -> str:
    if not ctx.open_mode:
        return el.LIST_NOTICE
    if ctx.program is not None:
        return el.OPEN_NOTICE
    return el.STUDY_PLAN_NOTICE if ctx.study_plan is not None else el.NO_PROGRAM_NOTICE


@router.post("/recommend", response_model=RecommendationResponse)
def recommend(body: ElectiveRequest, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    """Electives that fit the selection and blocked time, ranked with reasons."""
    try:
        term = resolve_term(db, body.term)
        ctx = el.build_context(db, term.id, term.code, body, user_id=current_user.id)
        page = el.ranked_page(ctx.candidates, body.page, body.page_size)
        return RecommendationResponse(
            term=term.code, program=el.program_info(ctx.program), study_plan=ctx.study_plan,
            open_mode=ctx.open_mode, notice=_notice(ctx),
            total=len(ctx.candidates), page=body.page, page_size=body.page_size, excluded=Excluded(**ctx.excluded),
            items=[
                el.recommendation(c, c.options[0] if c.options else None, ctx.selected_days, ctx.missing_credits)
                for c in page
            ],
        )
    except HTTPException:
        raise
    except Exception:
        logger.error("Elective recommendation failed")  # never the request data
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/combinations", response_model=CombinationResponse)
def combinations(body: CombinationRequest, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_user)):
    """Conflict-free sets of fitting electives reaching ``target_credits`` (at most 2 over)."""
    try:
        term = resolve_term(db, body.term)
        # Bundles must be conflict-free: always only fitting subjects.
        ctx = el.build_context(db, term.id, term.code, body.model_copy(update={"only_fitting": True}), user_id=current_user.id)
        sets, truncated = el.combinations(ctx, body.target_credits)
        proposals = []
        for chosen in sets:
            days = set(ctx.selected_days)
            subjects = []
            for c, option in chosen:
                subjects.append(el.recommendation(c, option, days, body.target_credits))
                days |= el._days(option)
            proposals.append(Proposal(
                total_credits=sum(c.doc.credits for c, _ in chosen),
                new_days=[WEEKDAYS[d] for d in sorted(days - ctx.selected_days)],
                subjects=subjects,
            ))
        return CombinationResponse(
            term=term.code, program=el.program_info(ctx.program), study_plan=ctx.study_plan,
            open_mode=ctx.open_mode, notice=_notice(ctx),
            target_credits=body.target_credits, truncated=truncated, proposals=proposals,
        )
    except HTTPException:
        raise
    except Exception:
        logger.error("Elective combinations failed")  # never the request data
        raise HTTPException(status_code=500, detail="Internal server error")
