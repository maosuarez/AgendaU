from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Dict, Optional, Tuple
from datetime import time
import logging
import random
import numpy as np

logger = logging.getLogger("app")

from app.auth import get_current_user
from app.catalog import resolve_term
from app.models.profile import Profile
from app.schemas.schedule import SubjectPreference, FilteredCourses, CourseInfo, CourseScheduleInfo, ScheduleResponse

# Utilities
def time_to_index(t: time) -> int:
    """Converts hour to index (0-11 represents 7am-6pm)"""
    return t.hour - 7

def index_to_hour(idx: int) -> str:
    """Converts index to hour label"""
    hour = idx + 7
    return f"{hour}:00"

def day_to_index(day: str) -> int:
    """Converts day name to column index (0-5)"""
    days = {
        "monday": 0, "lunes": 0,
        "tuesday": 1, "martes": 1,
        "wednesday": 2, "miercoles": 2, "miércoles": 2,
        "thursday": 3, "jueves": 3,
        "friday": 4, "viernes": 4,
        "saturday": 5, "sabado": 5, "sábado": 5
    }
    return days.get(day.lower(), -1)

def index_to_day(idx: int) -> str:
    """Converts index to day name"""
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    return days[idx] if 0 <= idx < 6 else ""

# Schedule generation logic
class NoCoursesForSubjectError(ValueError):
    """A requested subject has no course matching the user's preferences.

    Its message is safe to return to the client; other ValueErrors are not.
    """


class ScheduleGenerator:
    def __init__(self, db: Session, term_id: Optional[int] = None):
        self.db = db
        # Only groups of this term are considered (spec: academic-terms).
        self.term_id = term_id
    
    def get_filtered_courses_by_subject(
        self, 
        subject: str, 
        preference: SubjectPreference
    ) -> List[Tuple[int, Dict, str]]:
        """
        Gets filtered courses for a specific subject.
        If both teachers AND codes are specified, performs UNION (OR) of both filters.
        If only one is specified, filters by that criterion.
        Returns: [(code, schedules_dict, teacher_name), ...]
        """
        from app.models.course import Course
        from app.models.course_schedule import CourseSchedule
        from app.models.teacher import Teacher
        from sqlalchemy import or_
        
        base_query = self.db.query(Course).join(Teacher).filter(
            Course.subject == subject, Course.is_active.is_(True)
        )
        if self.term_id is not None:
            base_query = base_query.filter(Course.term_id == self.term_id)
        
        # If both filters are present, perform UNION (OR)
        if preference.profesores and preference.codes:
            query = base_query.filter(
                or_(
                    Teacher.full_name.in_(preference.profesores),
                    Course.code.in_(preference.codes)
                )
            )
        # If only teacher filter is present
        elif preference.profesores:
            query = base_query.filter(Teacher.full_name.in_(preference.profesores))
        # If only code filter is present
        elif preference.codes:
            query = base_query.filter(Course.code.in_(preference.codes))
        # Without filters, all courses for the subject
        else:
            query = base_query
        
        courses = query.all()
        
        result = []
        for course in courses:
            # Create schedules dictionary
            schedules_dict = {}
            for schedule in course.schedules:
                day = schedule.day.lower()
                if day not in schedules_dict:
                    schedules_dict[day] = []
                schedules_dict[day].append((schedule.start_time, schedule.end_time))
            
            result.append((course.code, schedules_dict, course.teacher.full_name))
        
        return result
    
    def course_to_matrix(self, code: int, schedules_dict: Dict) -> np.ndarray:
        """Converts a course to schedule matrix (12x6)"""
        matrix = np.zeros((12, 6), dtype=int)
        
        for day, time_slots in schedules_dict.items():
            day_idx = day_to_index(day)
            if day_idx == -1:
                continue
            
            for start_time, end_time in time_slots:
                start_idx = time_to_index(start_time)
                end_idx = time_to_index(end_time)
                
                for hour_idx in range(start_idx, end_idx):
                    if 0 <= hour_idx < 12:
                        matrix[hour_idx][day_idx] = code
        
        return matrix
    
    def create_freetime_matrix(self, freetime: Dict[str, List[int]]) -> np.ndarray:
        """
        Creates a matrix representing required free times.
        Values of 1 indicate that hour must remain free.
        """
        matrix = np.zeros((12, 6), dtype=int)
        
        for day, hours in freetime.items():
            day_idx = day_to_index(day)
            if day_idx == -1:
                continue
            
            for hour in hours:
                hour_idx = hour - 7  # Convert absolute hour to index
                if 0 <= hour_idx < 12:
                    matrix[hour_idx][day_idx] = 1
        
        return matrix
    
    def check_freetime_constraint(
        self, 
        schedule_matrix: np.ndarray, 
        freetime_matrix: np.ndarray
    ) -> bool:
        """
        Verifies that the schedule respects free time windows.
        Returns True if there are no conflicts.
        """
        # Where freetime_matrix is 1 (must be free), 
        # schedule_matrix must be 0 (not occupied)
        conflicts = (freetime_matrix == 1) & (schedule_matrix != 0)
        return not np.any(conflicts)
    
    def has_conflict(self, matrix1: np.ndarray, matrix2: np.ndarray) -> bool:
        """Verifies whether two schedule matrices conflict"""
        return np.any((matrix1 != 0) & (matrix2 != 0))
    
    def generate_schedules(
        self,
        filters: FilteredCourses,
        max_results: int = 10,
    ) -> List[Tuple[np.ndarray, List]]:
        """
        Generates up to `max_results` valid randomized schedule combinations.

        Strategy:
        - Shuffles courses of each subject before combining -> variety between calls.
        - Caps intermediate combinations at `max_results * 20` to avoid combinatorial
          explosion with many subjects and conflict-free courses.
        - Returns exactly `max_results` results at the end (or fewer if not enough exist).

        Returns: [(schedule_matrix, [(subject, code, teacher), ...]), ...]
        """
        # Obtain courses for each subject with their specific preferences
        matrices_by_subject: List[List[np.ndarray]] = []
        codes_by_subject: List[List[Tuple]] = []

        for subject, preference in filters.preferencias.items():
            courses = self.get_filtered_courses_by_subject(subject, preference)

            if not courses:
                raise NoCoursesForSubjectError(
                    f"No courses found for '{subject}' "
                    f"with the specified preferences"
                )

            subject_matrices = []
            subject_codes = []

            for code, schedules_dict, teacher_name in courses:
                matrix = self.course_to_matrix(code, schedules_dict)
                subject_matrices.append(matrix)
                subject_codes.append((subject, code, teacher_name))

            # Shuffle to obtain different results on each call
            combined = list(zip(subject_matrices, subject_codes))
            random.shuffle(combined)
            subject_matrices, subject_codes = zip(*combined) if combined else ([], [])

            matrices_by_subject.append(list(subject_matrices))
            codes_by_subject.append(list(subject_codes))

        # Create free time matrix
        freetime_matrix = self.create_freetime_matrix(filters.freetime)

        # Intermediate cap: avoids combinatorial explosion with many conflict-free courses
        intermediate_cap = max_results * 20

        # Generate combinations using iterative approach with early pruning
        possible_schedules = [np.zeros((12, 6), dtype=int)]
        schedule_codes: List[List] = [[]]

        for subject_idx in range(len(matrices_by_subject)):
            new_schedules: List[np.ndarray] = []
            new_codes: List[List] = []

            for schedule_idx in range(len(possible_schedules)):
                current_matrix = possible_schedules[schedule_idx]
                current_codes = schedule_codes[schedule_idx]

                for course_idx in range(len(matrices_by_subject[subject_idx])):
                    course_matrix = matrices_by_subject[subject_idx][course_idx]

                    if not self.has_conflict(current_matrix, course_matrix):
                        combined_matrix = current_matrix + course_matrix

                        if self.check_freetime_constraint(combined_matrix, freetime_matrix):
                            new_schedules.append(combined_matrix)
                            new_codes.append(
                                current_codes + [codes_by_subject[subject_idx][course_idx]]
                            )

                # Early pruning: stop if intermediate cap is reached.
                # Intermediates are already shuffled thanks to initial shuffle.
                if len(new_schedules) >= intermediate_cap:
                    break

            possible_schedules = new_schedules[:intermediate_cap]
            schedule_codes = new_codes[:intermediate_cap]

            if not possible_schedules:
                break

        results = list(zip(possible_schedules, schedule_codes))

        # Return exactly max_results (random sample if more)
        if len(results) > max_results:
            results = random.sample(results, max_results)

        return results
    
    def format_schedule_matrix(
        self, 
        matrix: np.ndarray, 
        codes: List[Tuple[str, int, str]]
    ) -> List[List[str]]:
        """Converts numerical matrix to text matrix with subject names"""
        schedule_matrix = []
        
        # Create code -> subject dictionary for fast lookup
        code_to_subject = {code: subject for subject, code, _ in codes}
        
        for hour_idx in range(12):
            row = []
            for day_idx in range(6):
                code = matrix[hour_idx][day_idx]
                if code == 0:
                    row.append("")
                else:
                    subject = code_to_subject.get(code, str(code))
                    row.append(subject)
            schedule_matrix.append(row)
        
        return schedule_matrix

from fastapi import APIRouter, Query
from app.database import get_db

# FastAPI endpoint
router = APIRouter(prefix="/generate-schedules", tags=["Generate Schedules"])

@router.post("", response_model=List[ScheduleResponse])
async def generate_schedules(
    filters: FilteredCourses,
    count: int = Query(
        default=10,
        ge=1,
        le=50,
        description="Number of random schedules to return. Range: 1-50.",
    ),
    db: Session = Depends(get_db),
    current_user: Profile = Depends(get_current_user),
):
    """
    Generates up to `count` **randomized** combinations of valid schedules.

    **Requires authentication** (resolves to the local creator in no-auth mode).
    Input is bounded: at most 12 subjects, 50 professors and 50 codes per subject.

    Each call can return different results thanks to internal course shuffling.
    Useful for exploring different options without generating all possible
    combinations (which would be slow with many subjects).

    **Query params:**
    - **count** *(int, 1–50, default 10)*: how many schedules to return.

    **Body Parameters:**
    - **preferencias**: subjects with optional teacher and code filters.
      - Filter logic: if both have values → OR; if one → only that; if none → all.
    - **freetime**: hours that must remain free per day (7–18).

    **Example:**
    ```json
    {
      "preferencias": {
        "Calculus I": { "profesores": ["Dr. John Doe"], "codes": [1001] },
        "Physics I":  { "profesores": [], "codes": [2001, 2002] }
      },
      "freetime": { "monday": [12, 13, 14], "friday": [16, 17, 18] }
    }
    ```
    """
    try:
        if not filters.preferencias:
            raise HTTPException(
                status_code=400,
                detail="No valid preferences were provided",
            )

        term = resolve_term(db, filters.term)
        generator = ScheduleGenerator(db, term_id=term.id)
        schedules = generator.generate_schedules(filters, max_results=count)

        if not schedules:
            raise HTTPException(
                status_code=404,
                detail="No valid schedule combinations were found for the given preferences",
            )

        # Format response
        response = []
        hour_labels = [index_to_hour(i) for i in range(12)]
        day_labels = [index_to_day(i) for i in range(6)]

        for idx, (matrix, codes) in enumerate(schedules, 1):
            schedule_matrix = generator.format_schedule_matrix(matrix, codes)

            courses_info = []
            for subject, code, teacher_name in codes:
                from app.models.course import Course
                course = db.query(Course).filter(
                    Course.code == code, Course.term_id == term.id
                ).first()

                schedules_list = []
                for schedule in course.schedules:
                    schedules_list.append(CourseScheduleInfo(
                        day=schedule.day,
                        start_time=schedule.start_time.strftime("%H:%M"),
                        end_time=schedule.end_time.strftime("%H:%M"),
                        location=schedule.location,
                    ))

                courses_info.append(CourseInfo(
                    subject=subject,
                    code=code,
                    teacher_name=teacher_name,
                    schedules=schedules_list,
                ))

            response.append(ScheduleResponse(
                schedule_number=idx,
                courses=courses_info,
                schedule_matrix=schedule_matrix,
                hour_labels=hour_labels,
                day_labels=day_labels,
            ))

        return response

    except HTTPException:
        raise
    except NoCoursesForSubjectError as e:
        # Our own message (names the subject the user picked); other ValueErrors
        # fall through to the generic 500 so internals are never echoed.
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.exception("Unhandled internal error")
        raise HTTPException(status_code=500, detail="Internal server error")
