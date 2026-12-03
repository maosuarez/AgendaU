import logging
from typing import Dict, List, Tuple
from fastapi import APIRouter, Depends, HTTPException, Path, Query
from typing import Annotated
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.exc import SQLAlchemyError
from datetime import time, datetime
from sqlalchemy import func

from app.models.course import Course
from app.models.course_schedule import CourseSchedule
from app.models.teacher import Teacher
from app.schemas.course import CourseCreate, CourseUpdate, CodeOption, TeacherOption, SubjectOption, TeacherNameSuggestion, LocationSuggestion
from app.schemas.course_schedule import CourseSchedule as SchemaSchedule
from app.database import get_db
from app.auth import get_current_creator
from app.models.profile import Profile
from app.text_search import matches

# Route prefix
logger = logging.getLogger("app")

router = APIRouter(prefix="/courses", tags=["Courses"])

# Max suggestions returned by the typeahead search endpoints
SEARCH_LIMIT = 20

# ------------------------------
# Route Helper Functions
# ------------------------------

# Function to find or create a teacher
def get_or_create_teacher(db: Session, full_name: str):
    """
    Function to find or create a teacher
    given their name
    """
    # Start transaction block
    try:
        # Query to filter by name
        teacher = (
            db.query(Teacher)
            .filter(Teacher.full_name == full_name)
            .first()
        )

        # Check existence
        if teacher:
            return teacher
        
        # Create new teacher
        full_name = ' '.join(full_name.strip().split())
        teacher = Teacher(full_name=full_name)
        db.add(teacher)
        db.flush()  # avoids premature commit; ensures ID

        # Return freshly created teacher
        return teacher
    
    # Error requiring rollback
    except SQLAlchemyError as e:
        # Rollback
        db.rollback()
        raise e

# ------------------------------
# Routes
# ------------------------------
# Create a new course
@router.post("")
def create_course(
    data: CourseCreate,
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    try:
        # -----------------------------
        # Basic field validations
        # -----------------------------
        if not data.code or len(str(data.code)) not in (4, 5):
            raise HTTPException(status_code=400, detail="Code must be a 4- or 5-digit number.")

        if not data.teacher_name or data.teacher_name.strip() == "":
            raise HTTPException(status_code=400, detail="A teacher name must be provided.")

        if not data.subject or data.subject.strip() == "":
            raise HTTPException(status_code=400, detail="A subject must be provided.")

        if not data.schedules or len(data.schedules) == 0:
            raise HTTPException(status_code=400, detail="At least one schedule block must be provided.")

        # Validate days
        valid_days = {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"}
        for s in data.schedules:
            if s.day not in valid_days:
                raise HTTPException(
                    status_code=400,
                    detail=f"The day '{s.day}' is not valid. Use: {', '.join(valid_days)}."
                )

        # Normalize teacher name
        teacher_name = data.teacher_name.strip()

        # -----------------------------
        # Get or create teacher
        # -----------------------------
        teacher = get_or_create_teacher(db, teacher_name)

        if not teacher:
            raise HTTPException(
                status_code=500,
                detail="Teacher could not be created properly"
            )
        
        schedule_teacher = (
            db.query(Course)
            .options(joinedload(Course.schedules))  # eager load
            .filter(Course.teacher_id == teacher.id)
            .all()
        )

        por_sche: Dict[str, List[Tuple[time, time]]] = {}
        for c in schedule_teacher:
            for s in c.schedules:
                por_sche.setdefault(s.day, []).append((
                    s.start_time,
                    s.end_time
                ))
        for day in por_sche:
            por_sche[day].sort(key=lambda x: x[0])

        # -----------------------------
        # Validate Unique Code
        # -----------------------------
        existing = (
            db.query(Course)
            .filter(Course.code == data.code)
            .first()
        )

        if existing:
            raise HTTPException(
                status_code=400,
                detail="Course code already exists"
            )

        # -----------------------------
        # Create course
        # -----------------------------
        course = Course(
            subject=data.subject.strip(),
            code=data.code,
            teacher_id=teacher.id,
        )

        db.add(course)
        db.flush()  # get course.id before creating schedules

        # -----------------------------
        # Create schedules
        # -----------------------------
        # Allowed range
        START_MIN = time(7, 0)   # 7:00 AM
        START_MAX = time(18, 0)  # 6:00 PM

        END_MIN = time(8, 0)     # 8:00 AM
        END_MAX = time(19, 0)    # 7:00 PM

        # Internal overlap validation
        por_dia: Dict[str, List[Tuple[time, time, SchemaSchedule]]] = {}

        for s in data.schedules:

            # Validate day
            if s.day not in valid_days:
                raise HTTPException(
                    400,
                    f"The day '{s.day}' is not valid. Must be: {', '.join(valid_days)}"
                )

            # -------------------------
            # Validate time format
            # -------------------------
            try:
                start_t = datetime.strptime(s.start_time, "%H:%M").time()
                end_t   = datetime.strptime(s.end_time, "%H:%M").time()
            except Exception:
                raise HTTPException(
                    400,
                    f"Invalid time format: '{s.start_time}' -> '{s.end_time}'. Must be 'HH:MM'."
                )
            
            # -------------------------
            # Validate no overlap with same teacher
            # -------------------------
            for (s_exist, e_exist) in por_sche.get(s.day, []):
                # Overlap if max(start) < min(end) — [start, end) semantics
                if max(start_t, s_exist) < min(end_t, e_exist):
                    raise HTTPException(
                        400,
                        f"Overlap with the teacher's existing schedule."
                    )

            # -------------------------
            # Validate allowed range
            # -------------------------
            if not (START_MIN <= start_t <= START_MAX):
                raise HTTPException(
                    400,
                    f"Start time '{s.start_time}' is outside the allowed range (07:00 - 18:00)."
                )

            if not (END_MIN <= end_t <= END_MAX):
                raise HTTPException(
                    400,
                    f"End time '{s.end_time}' is outside the allowed range (08:00 - 19:00)."
                )

            # -------------------------
            # Validate consistency (end > start)
            # -------------------------
            if end_t <= start_t:
                raise HTTPException(
                    400,
                    f"End time '{s.end_time}' must be greater than start time '{s.start_time}'."
                )
            
            # -------------------------
            # Validate no overlap across multiple blocks
            # -------------------------
            por_dia.setdefault(s.day, []).append((start_t, end_t, s))
            
            # -------------------------
            # Store converted datetime.time
            # -------------------------
            course.schedules.append(
                CourseSchedule(
                    day=s.day,
                    start_time=start_t,
                    end_time=end_t,
                    location=s.location,
                )
            )

        # Check each day
        for _, slots in por_dia.items():
            # Sort by start time
            slots.sort(key=lambda x: x[0])

            # Check adjacent overlaps
            for i in range(1, len(slots)):
                _ , prev_end, _ = slots[i - 1]
                curr_start, _ , _ = slots[i]

                # Overlap condition for intervals [a,b) and [c,d):
                # overlap if curr_start < prev_end (since sorted by curr_start >= prev_start)
                if curr_start < prev_end:
                    raise HTTPException(
                        400,
                        f"Overlap between the course's own schedule blocks."
                    )
        # -----------------------------
        # Save all
        # -----------------------------
        db.commit()
        db.refresh(course)

        # Final response HTTP 200 with updated object
        return JSONResponse(
            status_code=200,
            content={
                "message": "Schedules updated successfully",
                "course": {
                    "id": course.id,
                    "subject": course.subject,
                    "code": course.code,
                    "teacher_full_name": teacher.full_name,
                    "schedules": [
                        {
                            "id": s.id,
                            "day": s.day,
                            "start_time": str(s.start_time),
                            "end_time": str(s.end_time),
                            "location": s.location,
                        }
                        for s in course.schedules
                    ]
                }
            }
        )

    except HTTPException as e:
        db.rollback()
        raise e

    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")

# ------------------------------
# Helper compartido: validar + construir un curso (sin commit)
# ------------------------------
# Shared helper: validate + build a course (without commit)
# ------------------------------
def _build_course(db: Session, data: CourseCreate) -> Course:
    """
    Validates course data and builds it (with its schedules) in the session,
    flushing to DB. Does NOT commit: caller decides when to persist.
    Raises HTTPException on any invalid data.

    Shares same rules as ``create_course`` so that single creation
    and bulk import (``/bulk``) behave identically.
    """
    if not data.code or len(str(data.code)) not in (4, 5):
        raise HTTPException(status_code=400, detail="Code must be a 4- or 5-digit number.")
    if not data.teacher_name or data.teacher_name.strip() == "":
        raise HTTPException(status_code=400, detail="A teacher name must be provided.")
    if not data.subject or data.subject.strip() == "":
        raise HTTPException(status_code=400, detail="A subject must be provided.")
    if not data.schedules or len(data.schedules) == 0:
        raise HTTPException(status_code=400, detail="At least one schedule block must be provided.")

    valid_days = {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"}
    for s in data.schedules:
        if s.day not in valid_days:
            raise HTTPException(status_code=400, detail=f"The day '{s.day}' is not valid. Use: {', '.join(valid_days)}.")

    teacher = get_or_create_teacher(db, data.teacher_name.strip())
    if not teacher:
        raise HTTPException(status_code=500, detail="Teacher could not be created properly")

    schedule_teacher = (
        db.query(Course)
        .options(joinedload(Course.schedules))
        .filter(Course.teacher_id == teacher.id)
        .all()
    )
    por_sche: Dict[str, List[Tuple[time, time]]] = {}
    for c in schedule_teacher:
        for s in c.schedules:
            por_sche.setdefault(s.day, []).append((s.start_time, s.end_time))
    for day in por_sche:
        por_sche[day].sort(key=lambda x: x[0])

    existing = db.query(Course).filter(Course.code == data.code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Course code already exists")

    course = Course(subject=data.subject.strip(), code=data.code, teacher_id=teacher.id)
    db.add(course)
    db.flush()

    START_MIN = time(7, 0)
    START_MAX = time(18, 0)
    END_MIN = time(8, 0)
    END_MAX = time(19, 0)
    por_dia: Dict[str, List[Tuple[time, time, SchemaSchedule]]] = {}

    for s in data.schedules:
        try:
            start_t = datetime.strptime(s.start_time, "%H:%M").time()
            end_t = datetime.strptime(s.end_time, "%H:%M").time()
        except Exception:
            raise HTTPException(400, f"Invalid time format: '{s.start_time}' -> '{s.end_time}'. Must be 'HH:MM'.")

        for (s_exist, e_exist) in por_sche.get(s.day, []):
            if max(start_t, s_exist) < min(end_t, e_exist):
                raise HTTPException(400, "Overlap with the teacher's existing schedule.")

        if not (START_MIN <= start_t <= START_MAX):
            raise HTTPException(400, f"Start time '{s.start_time}' is outside the allowed range (07:00 - 18:00).")
        if not (END_MIN <= end_t <= END_MAX):
            raise HTTPException(400, f"End time '{s.end_time}' is outside the allowed range (08:00 - 19:00).")
        if end_t <= start_t:
            raise HTTPException(400, f"End time '{s.end_time}' must be greater than start time '{s.start_time}'.")

        por_dia.setdefault(s.day, []).append((start_t, end_t, s))
        course.schedules.append(
            CourseSchedule(day=s.day, start_time=start_t, end_time=end_t, location=s.location)
        )

    for _, slots in por_dia.items():
        slots.sort(key=lambda x: x[0])
        for i in range(1, len(slots)):
            _, prev_end, _ = slots[i - 1]
            curr_start, _, _ = slots[i]
            if curr_start < prev_end:
                raise HTTPException(400, "Overlap between the course's own schedule blocks.")

    db.flush()
    return course


BULK_UNEXPECTED_ROW_ERROR = "Unexpected error while importing this row."


@router.post("/bulk")
def bulk_create_courses(
    items: List[CourseCreate],
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_creator),
):
    """
    Bulk course import (creator only).

    Receives a list of courses with the same format as ``POST /courses``.
    Each row is validated independently: valid rows are created and invalid
    rows are reported with their error, without aborting the whole batch.
    """
    if not items:
        raise HTTPException(status_code=400, detail="No courses were submitted for import.")
    if len(items) > 500:
        raise HTTPException(status_code=400, detail="Maximum 500 courses per import.")

    created = []
    errors = []

    for idx, data in enumerate(items):
        sp = db.begin_nested()  # SAVEPOINT per row
        try:
            course = _build_course(db, data)
            sp.commit()
            created.append({"code": course.code, "subject": course.subject})
        except HTTPException as e:
            sp.rollback()
            errors.append({"index": idx, "code": getattr(data, "code", None), "detail": e.detail})
        except Exception:
            sp.rollback()
            # Never return exception text (driver/SQL details); log it server-side.
            logger.exception("Unexpected error importing bulk row %s", idx)
            errors.append({
                "index": idx,
                "code": getattr(data, "code", None),
                "detail": BULK_UNEXPECTED_ROW_ERROR,
            })

    db.commit()
    return {
        "created_count": len(created),
        "error_count": len(errors),
        "created": created,
        "errors": errors,
    }


@router.put("/{course_id}")
def update_course(course_id: Annotated[int, Path(title="Course ID", description="Must be a positive integer", ge=1)], data: CourseUpdate, db: Session = Depends(get_db), current_user: Profile = Depends(get_current_creator)):
    try:
        course = (
            db.query(Course)
            .options(joinedload(Course.teacher), joinedload(Course.schedules))
            .filter(Course.id == course_id)
            .first()
        )
        if not course:
            raise HTTPException(404, "Course not found")

        # -----------------------------
        # Basic validations
        # -----------------------------
        if data.subject is not None and data.subject != course.subject:
            if data.subject.strip() == "":
                raise HTTPException(400, "Subject cannot be empty.")
            course.subject = data.subject.strip()

        if data.code is not None and data.code != course.code:
            code_str = str(data.code)
            if not code_str.isdigit() or len(code_str) not in (4, 5):
                raise HTTPException(400, "Code must be a 4- or 5-digit number.")

            # Validate unique code (avoid collision with other courses)
            existing = (
                db.query(Course)
                .filter(Course.code == data.code, Course.id != course_id)
                .first()
            )
            if existing:
                raise HTTPException(400, "Course code is already used by another course")

            course.code = data.code

        # -----------------------------
        # Update teacher
        # -----------------------------
        if data.teacher_name is not None:
            name = data.teacher_name.strip()
            if name == "":
                raise HTTPException(400, "Teacher name cannot be empty.")

            teacher = get_or_create_teacher(db, name)
            course.teacher_id = teacher.id

        try:
            # Get current schedules from DB
            old_schedules = (
                db.query(CourseSchedule)
                .filter(CourseSchedule.course_id == course_id)
                .all()
            )

            def normalize_time_any(t):
                # Accepts datetime.time or string
                if isinstance(t, str):
                    h, m = t.split(":")[:2]
                    return f"{h.zfill(2)}:{m.zfill(2)}"

                # Is datetime.time
                return f"{str(t.hour).zfill(2)}:{str(t.minute).zfill(2)}"

            # Normalize old schedules
            old_list = [
                (s.day,
                normalize_time_any(s.start_time),
                normalize_time_any(s.end_time))
                for s in old_schedules
            ]

            # Normalize new schedules (from data)
            new_list = [
                (s.day,
                normalize_time_any(s.start_time),
                normalize_time_any(s.end_time))
                for s in data.schedules
            ]

            # Sorted comparison to avoid false positives
            old_list_sorted = sorted(old_list)
            new_list_sorted = sorted(new_list)

            schedules_changed = old_list_sorted != new_list_sorted

        except:
            schedules_changed = True

        # -----------------------------
        # Update schedules
        # -----------------------------
        if data.schedules is not None and schedules_changed:

            # Teacher's schedules already established
            schedule_teacher = (
                db.query(Course)
                .options(joinedload(Course.schedules))  # eager load
                .filter(Course.teacher_id == course.teacher_id)
                .filter(Course.id != course.id)
                .all()
            )

            por_sche: Dict[str, List[Tuple[time, time]]] = {}
            for c in schedule_teacher:
                for s in c.schedules:
                    por_sche.setdefault(s.day, []).append((
                        s.start_time,
                        s.end_time
                    ))
            for day in por_sche:
                por_sche[day].sort(key=lambda x: x[0])

            valid_days = {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"}

            START_MIN = time(7, 0)
            START_MAX = time(18, 0)
            END_MIN   = time(8, 0)
            END_MAX   = time(19, 0)

            # Delete old schedules properly
            db.query(CourseSchedule).filter(CourseSchedule.course_id == course_id).delete()
            db.flush()

            # Internal overlap validation
            por_dia: Dict[str, List[Tuple[time, time, SchemaSchedule]]] = {}

            for s in data.schedules:

                # Validate day
                if s.day not in valid_days:
                    raise HTTPException(
                        400,
                        f"The day '{s.day}' is not valid. Must be: {', '.join(valid_days)}"
                    )

                # Validate format HH:MM
                try:
                    start_t = datetime.strptime(s.start_time, "%H:%M").time()
                    end_t   = datetime.strptime(s.end_time, "%H:%M").time()
                except:
                    raise HTTPException(
                        400,
                        f"Invalid time format: '{s.start_time}' -> '{s.end_time}'. Must be 'HH:MM'."
                    )
                
                # -------------------------
                # Validate no overlap with same teacher
                # -------------------------
                for (s_exist, e_exist) in por_sche.get(s.day, []):
                    # Overlap if max(start) < min(end) — [start, end) semantics
                    if max(start_t, s_exist) < min(end_t, e_exist):
                        raise HTTPException(
                            400,
                            f"Overlap with the teacher's existing schedule."
                        )

                # Validate range
                if not (START_MIN <= start_t <= START_MAX):
                    raise HTTPException(
                        400,
                        f"Start time '{s.start_time}' is outside the allowed range (07:00 - 18:00)."
                    )

                if not (END_MIN <= end_t <= END_MAX):
                    raise HTTPException(
                        400,
                        f"End time '{s.end_time}' is outside the allowed range (08:00 - 19:00)."
                    )

                # Validate consistency
                if end_t <= start_t:
                    raise HTTPException(
                        400,
                        f"End time '{s.end_time}' must be greater than start time '{s.start_time}'."
                    )
                
                # -------------------------
                # Validate no overlap across multiple blocks
                # -------------------------
                por_dia.setdefault(s.day, []).append((start_t, end_t, s))

                # Save
                course.schedules.append(
                    CourseSchedule(
                        day=s.day,
                        start_time=start_t,
                        end_time=end_t,
                        location=s.location,
                    )
                )
            # Check each day
            for _, slots in por_dia.items():
                # Sort by start time
                slots.sort(key=lambda x: x[0])

                # Check adjacent overlaps
                for i in range(1, len(slots)):
                    _ , prev_end, _ = slots[i - 1]
                    curr_start, _ , _ = slots[i]

                    # Overlap condition for intervals [a,b) and [c,d):
                    # overlap if curr_start < prev_end (since sorted by curr_start >= prev_start)
                    if curr_start < prev_end:
                        raise HTTPException(
                            400,
                            f"Overlap between the course's own schedule blocks."
                        )

        # Save changes and reload relationships
        db.commit()
        db.refresh(course)
        teacher_full_name = course.teacher.full_name if course.teacher else None

        return {
            "message": "Course updated successfully",
            "course": {
                "id": course.id,
                "subject": course.subject,
                "code": course.code,
                "teacher_full_name": teacher_full_name,
                "schedules": [
                    {
                        "id": s.id,
                        "day": s.day,
                        "start_time": str(s.start_time),
                        "end_time": str(s.end_time),
                        "location": s.location,
                    }
                    for s in course.schedules
                ]
            }
        }

    except HTTPException as e:
        db.rollback()
        raise e
    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(500, "Internal server error")

@router.get("/all")
def get_all_courses(db: Session = Depends(get_db)):
    try:
        # Query with eager loads
        courses = (
            db.query(Course)
            .options(
                joinedload(Course.teacher),
                joinedload(Course.schedules)
            )
            .all()
        )

        payload = []
        for course in courses:
            # Safe teacher name
            teacher_full_name = course.teacher.full_name if course.teacher else None

            # Safe schedules
            schedules = []
            for s in (course.schedules or []):
                schedules.append({
                    "day": s.day,
                    "start_time": s.start_time,
                    "end_time": s.end_time,
                    "location": s.location,
                })

            payload.append({
                "id": course.id,
                "subject": course.subject,
                "code": course.code,
                "teacher_full_name": teacher_full_name,
                "schedules": schedules
            })

        return JSONResponse(content=jsonable_encoder(payload), status_code=200)

    except SQLAlchemyError:
        raise HTTPException(
            status_code=500,
            detail="Database error while querying courses"
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Internal server error"
        )

@router.get("/{course_id}")
def get_course(course_id: Annotated[int, Path(title="Course ID", description="Must be a positive integer", ge=1)], db: Session = Depends(get_db)):
    try:
        # Query with eager loads
        course = (
            db.query(Course)
            .options(
                joinedload(Course.teacher),
                joinedload(Course.schedules)
            )
            .filter(Course.id == course_id)
            .first()
        )

        if not course:
            raise HTTPException(status_code=404, detail="Course not found")

        # Safe teacher field handling
        teacher_full_name = None
        if course.teacher:
            teacher_full_name = course.teacher.full_name

        # Safe schedule handling
        schedules = []
        for s in (course.schedules or []):
            schedules.append({
                "day": s.day,
                "start_time": s.start_time,
                "end_time": s.end_time,
                "location": s.location,
            })

        payload = {
            "id": course.id,
            "subject": course.subject,
            "code": course.code,
            "teacher_full_name": teacher_full_name,
            "schedules": schedules
        }

        return JSONResponse(content=jsonable_encoder(payload), status_code=200)

    except HTTPException:
        # Re-raise expected errors (e.g. 404)
        raise

    except SQLAlchemyError:
        # Database errors
        raise HTTPException(
            status_code=500,
            detail="Database error while querying the course"
        )

    except Exception as e:
        # Any unexpected error: serialization, null attributes, etc.
        raise HTTPException(
            status_code=500,
            detail="Internal server error"
        )

# Delete course by ID
@router.delete("/{course_id}")
def delete_course(course_id: Annotated[int, Path(title="Course ID", description="Must be a positive integer", ge=1)], db: Session = Depends(get_db), current_user: Profile = Depends(get_current_creator)):
    try:
        course = db.query(Course).filter(Course.id == course_id).first()
        if not course:
            raise HTTPException(404, "Course not found")

        db.delete(course)
        db.commit()

        return {"detail": "Course deleted successfully"}

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.exception("Unhandled internal error")
        raise HTTPException(500, "Internal server error")


@router.get("/search/subjects", response_model=List[SubjectOption])
def search_subjects(
    query: str = Query(..., min_length=1, description="Partial text to search subjects"),
    db: Session = Depends(get_db)
):
    """
    Typeahead search for subjects (prefix match, ignoring case and accents:
    "calculo" finds "Cálculo"). Matching runs in Python; see app/text_search.py.
    """
    try:
        rows = (
            db.query(Course.subject, func.count(Course.id).label("count"))
            .group_by(Course.subject)
            .order_by(Course.subject)
            .all()
        )
        hits = [r for r in rows if matches(r[0], query, prefix=True)][:SEARCH_LIMIT]
        return [SubjectOption(subject=r[0], count=r[1]) for r in hits]

    except SQLAlchemyError:
        logger.exception("Database error while searching subjects")
        raise HTTPException(status_code=500, detail="Internal error while searching subjects")


@router.get("/search/codes", response_model=List[CodeOption])
def get_codes_by_subject(
    subject: str = Query(..., description="Selected subject"),
    db: Session = Depends(get_db)
):
    """
    Gets all available course codes for a specific subject.
    Does not use typeahead search, returns all options.
    """
    try:
        courses = db.query(Course).filter(
            Course.subject == subject
        ).order_by(Course.code).all()

        if not courses:
            raise HTTPException(status_code=404, detail="No courses found for this subject")

        return [CodeOption(code=int(c.code), course_id=int(c.id)) for c in courses]

    except SQLAlchemyError:
        raise HTTPException(status_code=500, detail="Internal error while querying course codes")
    except HTTPException:
        raise


@router.get("/search/teachers", response_model=List[TeacherOption])
def get_teachers_by_subject(
    subject: str = Query(..., description="Selected subject"),
    db: Session = Depends(get_db)
):
    """
    Gets all teachers who teach a specific subject.
    Does not use typeahead search, returns all options.
    """
    try:
        teachers = db.query(Teacher).join(Course).filter(
            Course.subject == subject
        ).distinct().order_by(Teacher.full_name).all()

        if not teachers:
            raise HTTPException(status_code=404, detail="No teachers found for this subject")

        return [TeacherOption(id=t.id, full_name=t.full_name) for t in teachers]

    except SQLAlchemyError:
        raise HTTPException(status_code=500, detail="Internal error while querying teachers")
    except HTTPException:
        raise


@router.get("/search/teacher-names", response_model=List[TeacherNameSuggestion])
def search_teacher_names(
    query: str = Query(..., min_length=1, description="Partial text to search teachers"),
    db: Session = Depends(get_db)
):
    """
    Typeahead search for teacher names (for autocomplete in form).
    Substring match ignoring case and accents.
    """
    try:
        names = db.query(Teacher.full_name).order_by(Teacher.full_name).all()
        hits = [r[0] for r in names if matches(r[0], query, prefix=False)][:SEARCH_LIMIT]
        return [TeacherNameSuggestion(full_name=n) for n in hits]

    except SQLAlchemyError:
        logger.exception("Database error while searching teachers")
        raise HTTPException(status_code=500, detail="Internal error while searching teachers")


@router.get("/search/locations", response_model=List[LocationSuggestion])
def search_locations(
    query: str = Query(..., min_length=1, description="Partial text to search locations"),
    db: Session = Depends(get_db)
):
    """
    Typeahead search for locations/classrooms (for autocomplete in form).
    Distinct locations containing the input text, ignoring case and accents.
    """
    try:
        rows = (
            db.query(CourseSchedule.location)
            .filter(CourseSchedule.location.isnot(None), CourseSchedule.location != "")
            .distinct()
            .order_by(CourseSchedule.location)
            .all()
        )
        hits = [r[0] for r in rows if matches(r[0], query, prefix=False)][:SEARCH_LIMIT]
        return [LocationSuggestion(location=loc) for loc in hits]

    except SQLAlchemyError:
        logger.exception("Database error while searching locations")
        raise HTTPException(status_code=500, detail="Internal error while searching locations")
