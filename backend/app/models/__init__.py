# Import all models so SQLAlchemy registers them before create_all
from app.models.profile import Profile  # noqa: F401
from app.models.teacher import Teacher  # noqa: F401
from app.models.term import Term  # noqa: F401
from app.models.subject import Subject, SubjectCatalogCode, SubjectKeyword  # noqa: F401
from app.models.course import Course  # noqa: F401
from app.models.schedule_instructor import ScheduleInstructor  # noqa: F401
from app.models.course_schedule import CourseSchedule  # noqa: F401
from app.models.comment import Comment  # noqa: F401
from app.models.saved_schedule import SavedSchedule  # noqa: F401
from app.models.shared_schedule import SharedSchedule  # noqa: F401
from app.models.auth_attempt import AuthAttempt  # noqa: F401
from app.models.catalog_publication import CatalogPublication  # noqa: F401
import app.catalog  # noqa: E402,F401  (registers the before_flush listener)
from app.models.program import Program, ProgramElective  # noqa: F401
from app.models.curriculum import Curriculum, CurriculumItem, CurriculumSemester  # noqa: F401
from app.models.profile_curriculum import ProfileCurriculum  # noqa: F401
