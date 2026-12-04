import pytest
from datetime import time

# Importar modelos y app
from app.models.course import Course
from app.models.teacher import Teacher
from app.models.course_schedule import CourseSchedule
from app.routers.schedule import ScheduleGenerator
from tests.test_database import TestingSessionLocal, client
from app.auth import create_access_token
from app.models.profile import Profile, UserRole

GENERATOR_EMAIL = "generator.viewer@example.com"


def auth_headers():
    """Bearer header for a viewer: /generate-schedules requires authentication."""
    with TestingSessionLocal() as db:
        user = db.query(Profile).filter(Profile.email == GENERATOR_EMAIL).first()
        if user is None:
            user = Profile(name="Generator Viewer", email=GENERATOR_EMAIL, role=UserRole.viewer)
            user.set_password("Password123")
            db.add(user)
            db.commit()
            db.refresh(user)
        token = create_access_token({"sub": user.email, "user_id": user.id})
    return {"Authorization": f"Bearer {token}"}

@pytest.fixture(scope="session")
def test_db():
    db = TestingSessionLocal()
    yield db
    db.close()

@pytest.fixture
def sample_teachers(test_db):
    teachers = [
        Teacher(full_name="Dr. Juan Pérez"),
        Teacher(full_name="Dra. María García"),
        Teacher(full_name="Dr. Carlos López")
    ]

    test_db.add_all(teachers)
    test_db.commit()

    # refrescar para acceder a IDs generados
    for t in teachers:
        test_db.refresh(t)

    return teachers


@pytest.fixture
def sample_courses(test_db, sample_teachers):
    teachers = sample_teachers

    courses = [
        Course(subject="Cálculo I", code=1001, teacher_id=teachers[0].id),
        Course(subject="Cálculo I", code=1002, teacher_id=teachers[1].id),

        Course(subject="Física I", code=2001, teacher_id=teachers[0].id),
        Course(subject="Física I", code=2002, teacher_id=teachers[2].id),

        Course(subject="Programación I", code=3001, teacher_id=teachers[1].id),
    ]

    test_db.add_all(courses)
    test_db.commit()

    # refrescar IDs reales
    for c in courses:
        test_db.refresh(c)

    # Horarios ya usando IDs reales
    schedules = [
        # Cálculo I opción 1
        CourseSchedule(course_id=courses[0].id, day="monday", start_time=time(7, 0), end_time=time(9, 0)),
        CourseSchedule(course_id=courses[0].id, day="wednesday", start_time=time(7, 0), end_time=time(9, 0)),

        # Cálculo I opción 2
        CourseSchedule(course_id=courses[1].id, day="tuesday", start_time=time(10, 0), end_time=time(12, 0)),
        CourseSchedule(course_id=courses[1].id, day="thursday", start_time=time(10, 0), end_time=time(12, 0)),

        # Física opción 1
        CourseSchedule(course_id=courses[2].id, day="monday", start_time=time(14, 0), end_time=time(16, 0)),
        CourseSchedule(course_id=courses[2].id, day="wednesday", start_time=time(14, 0), end_time=time(16, 0)),

        # Física opción 2
        CourseSchedule(course_id=courses[3].id, day="tuesday", start_time=time(7, 0), end_time=time(9, 0)),
        CourseSchedule(course_id=courses[3].id, day="thursday", start_time=time(7, 0), end_time=time(9, 0)),

        # Programación
        CourseSchedule(course_id=courses[4].id, day="friday", start_time=time(9, 0), end_time=time(13, 0)),
    ]

    test_db.add_all(schedules)
    test_db.commit()

    return courses


# Tests de ScheduleGenerator (interval engine, generalize-conflict-engine)
from app.routers.schedule import format_schedule
from app.schemas.schedule import FilteredCourses, SubjectPreference


def test_algo(sample_teachers, sample_courses):
    # sample_courses ya tiene cursos y horarios válidos
    assert True


def _codes(groups):
    return sorted(g.code for g in groups)


def _teachers(groups):
    return sorted(g.payload.teacher.full_name for g in groups)


def test_subject_groups_no_filters(test_db):
    groups = ScheduleGenerator(test_db).subject_groups("Cálculo I", SubjectPreference())
    assert _codes(groups) == [1001, 1002]


def test_subject_groups_with_teacher(test_db):
    groups = ScheduleGenerator(test_db).subject_groups("Cálculo I", SubjectPreference(profesores=["Dr. Juan Pérez"]))
    assert _teachers(groups) == ["Dr. Juan Pérez"]


def test_subject_groups_with_code(test_db):
    groups = ScheduleGenerator(test_db).subject_groups("Cálculo I", SubjectPreference(codes=[1002]))
    assert _codes(groups) == [1002]


def test_subject_groups_union(test_db):
    # Dr. Juan Pérez teaches 1001; 1002 is requested by code: UNION keeps both.
    groups = ScheduleGenerator(test_db).subject_groups(
        "Cálculo I", SubjectPreference(profesores=["Dr. Juan Pérez"], codes=[1002])
    )
    assert _codes(groups) == [1001, 1002]


def test_subject_groups_union_same_course(test_db):
    groups = ScheduleGenerator(test_db).subject_groups(
        "Cálculo I", SubjectPreference(profesores=["Dr. Juan Pérez"], codes=[1001])
    )
    assert _codes(groups) == [1001]


def test_subject_groups_union_no_overlap(test_db):
    groups = ScheduleGenerator(test_db).subject_groups(
        "Física I", SubjectPreference(profesores=["Dr. Juan Pérez"], codes=[2002])
    )
    assert _codes(groups) == [2001, 2002]


def test_lowercase_stored_days_are_understood(test_db):
    # The fixture stores "monday"/"wednesday": the engine reads days case-insensitively.
    groups = ScheduleGenerator(test_db).subject_groups("Cálculo I", SubjectPreference(codes=[1001]))
    assert {m.weekday for m in groups[0].meetings} == {0, 2}


def test_format_schedule(test_db):
    gen = ScheduleGenerator(test_db)
    groups = gen.subject_groups("Cálculo I", SubjectPreference(codes=[1001])) + gen.subject_groups(
        "Física I", SubjectPreference(codes=[2001])
    )
    matrix, hours, days = format_schedule(groups)
    assert hours == [f"{h}:00" for h in range(7, 19)]
    assert days == ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    assert matrix[0][0] == "Cálculo I" and matrix[1][0] == "Cálculo I"   # Mon 7-9
    assert matrix[7][2] == "Física I"                                    # Wed 14-16
    assert matrix[0][1] == ""


def _generate(test_db, prefs, freetime=None, count=10):
    filters = FilteredCourses(preferencias=prefs, freetime=freetime or {})
    combos, _ = ScheduleGenerator(test_db).generate(filters, max_results=count)
    return [[g for o in combo for g in o.groups] for combo in combos]


def test_generate_schedules_single_subject(test_db):
    combos = _generate(test_db, {"Programación I": SubjectPreference()})
    assert len(combos) == 1 and len(combos[0]) == 1


def test_generate_schedules_multiple_subjects(test_db):
    combos = _generate(test_db, {"Cálculo I": SubjectPreference(), "Física I": SubjectPreference()})
    assert len(combos) >= 2
    assert all(len(c) == 2 for c in combos)


def test_generate_schedules_with_teacher_preference(test_db):
    combos = _generate(test_db, {"Cálculo I": SubjectPreference(profesores=["Dr. Juan Pérez"])})
    assert len(combos) == 1
    assert combos[0][0].payload.teacher.full_name == "Dr. Juan Pérez"


def test_generate_schedules_with_code_preference(test_db):
    combos = _generate(test_db, {"Física I": SubjectPreference(codes=[2002])})
    assert len(combos) == 1 and combos[0][0].code == 2002


def test_generate_schedules_with_freetime(test_db):
    # Programación I is Friday 9-13; blocking those hours removes it.
    assert _generate(test_db, {"Programación I": SubjectPreference()}, {"friday": [9, 10, 11, 12]}) == []


def test_generate_schedules_freetime_not_affecting(test_db):
    combos = _generate(test_db, {"Cálculo I": SubjectPreference(codes=[1001])}, {"tuesday": [10, 11, 12]})
    assert len(combos) == 1


def test_generate_schedules_different_preferences_per_subject(test_db):
    combos = _generate(test_db, {
        "Cálculo I": SubjectPreference(profesores=["Dr. Juan Pérez"]),
        "Física I": SubjectPreference(codes=[2002]),
    })
    assert combos
    for combo in combos:
        by_subject = {g.subject: g for g in combo}
        assert by_subject["Cálculo I"].payload.teacher.full_name == "Dr. Juan Pérez"
        assert by_subject["Física I"].code == 2002


def test_generate_schedules_missing_subject(test_db):
    with pytest.raises(ValueError, match="No courses found for"):
        _generate(test_db, {"Materia Inexistente": SubjectPreference()})


def test_generate_schedules_no_valid_combinations(test_db):
    all_day = list(range(7, 19))
    freetime = {d: all_day for d in ("monday", "tuesday", "wednesday", "thursday", "friday")}
    assert _generate(test_db, {"Cálculo I": SubjectPreference()}, freetime) == []

# Tests del endpoint
def test_endpoint_basic_request():
    """Test endpoint con solicitud básica"""
    payload = {
        "preferencias": {
            "Cálculo I": {
                "profesores": [],
                "codes": []
            }
        },
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 200
    data = response.json()
    assert len(data) >= 1
    assert data[0]["schedule_number"] == 1
    assert len(data[0]["courses"]) >= 1

def test_endpoint_with_teacher_preference():
    """Test endpoint con preferencia de profesor"""
    payload = {
        "preferencias": {
            "Física I": {
                "profesores": ["Dr. Carlos López"],
                "codes": []
            }
        },
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 200
    data = response.json()
    
    for schedule in data:
        for course in schedule["courses"]:
            if course["subject"] == "Física I":
                assert course["teacher_name"] == "Dr. Carlos López"

def test_endpoint_with_code_preference():
    """Test endpoint con preferencia de código"""
    payload = {
        "preferencias": {
            "Cálculo I": {
                "profesores": [],
                "codes": [1002]
            }
        },
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 200
    data = response.json()
    
    for schedule in data:
        for course in schedule["courses"]:
            if course["subject"] == "Cálculo I":
                assert course["code"] == 1002

def test_endpoint_with_freetime():
    """Test endpoint con tiempo libre"""
    payload = {
        "preferencias": {
            "Programación I": {
                "profesores": [],
                "codes": []
            }
        },
        "freetime": {
            "friday": [9, 10, 11, 12]
        }
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    # Debería retornar 404 porque Programación I es viernes 9-13
    assert response.status_code == 404

def test_endpoint_multiple_subjects_different_preferences():
    """Test endpoint con múltiples materias y diferentes preferencias"""
    payload = {
        "preferencias": {
            "Cálculo I": {
                "profesores": ["Dr. Juan Pérez"],
                "codes": [1002]  # UNION: Dr. Juan Pérez O código 1002
            },
            "Física I": {
                "profesores": [],
                "codes": [2002]
            },
            "Programación I": {
                "profesores": [],
                "codes": []
            }
        },
        "freetime": {
            "monday": [12, 13]
        }
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 200
    data = response.json()
    
    # Verificar que todos los horarios cumplan las preferencias
    for schedule in data:
        assert len(schedule["courses"]) == 3
        
        calculo_found = False
        for course in schedule["courses"]:
            if course["subject"] == "Cálculo I":
                calculo_found = True
                # Debe ser Dr. Juan Pérez O código 1002
                is_valid = (
                    course["teacher_name"] == "Dr. Juan Pérez" or 
                    course["code"] == 1002
                )
                assert is_valid, f"Cálculo I debe cumplir: Dr. Juan Pérez O código 1002"
            elif course["subject"] == "Física I":
                assert course["code"] == 2002
        
        assert calculo_found, "Debe incluir Cálculo I"

def test_endpoint_invalid_subject():
    """Test endpoint con materia inexistente"""
    payload = {
        "preferencias": {
            "Materia Falsa": {
                "profesores": [],
                "codes": []
            }
        },
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 400
    assert "No courses found for" in response.json()["detail"]

def test_endpoint_empty_preferences():
    """Test endpoint sin preferencias"""
    payload = {
        "preferencias": {},
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    # Debería retornar 404 o 400
    assert response.status_code in [400, 404]

def test_endpoint_response_structure():
    """Test estructura completa de respuesta"""
    payload = {
        "preferencias": {
            "Cálculo I": {
                "profesores": [],
                "codes": []
            }
        },
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 200
    data = response.json()
    
    # Verificar estructura de cada horario
    for schedule in data:
        assert "schedule_number" in schedule
        assert "courses" in schedule
        assert "schedule_matrix" in schedule
        assert "hour_labels" in schedule
        assert "day_labels" in schedule
        
        # Verificar dimensiones de matriz
        assert len(schedule["schedule_matrix"]) == 12  # 12 horas
        assert len(schedule["schedule_matrix"][0]) == 6  # 5 días
        
        # Verificar labels
        assert len(schedule["hour_labels"]) == 12
        assert len(schedule["day_labels"]) == 6
        
        # Verificar estructura de cursos
        for course in schedule["courses"]:
            assert "subject" in course
            assert "code" in course
            assert "teacher_name" in course
            assert "schedules" in course
            
            for sched in course["schedules"]:
                assert "day" in sched
                assert "start_time" in sched
                assert "end_time" in sched

def test_endpoint_union_filter():
    """Test endpoint con filtro UNION (profesor O código)"""
    payload = {
        "preferencias": {
            "Física I": {
                "profesores": ["Dr. Juan Pérez"],
                "codes": [2002]  # UNION: cursos del Dr. Juan Pérez O código 2002
            }
        },
        "freetime": {}
    }
    
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    
    assert response.status_code == 200
    data = response.json()
    
    # Debería haber horarios con cualquiera de los dos cursos
    # Código 2001 (Dr. Juan Pérez) o código 2002 (Dr. Carlos López)
    codes_found = set()
    teachers_found = set()
    
    for schedule in data:
        for course in schedule["courses"]:
            if course["subject"] == "Física I":
                codes_found.add(course["code"])
                teachers_found.add(course["teacher_name"])
    
    # Debe incluir al menos uno de los dos
    assert 2001 in codes_found or 2002 in codes_found
    # Puede incluir ambos en diferentes horarios
    assert len(codes_found) >= 1

def test_health_check_endpoint():
    """Test endpoint de health check"""
    response = client.get("/health")
    
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"

# ---------- Authentication and input bounds (harden-auth-and-api-limits) ----------

BASIC_PAYLOAD = {"preferencias": {"Cálculo I": {"profesores": [], "codes": []}}, "freetime": {}}


def test_endpoint_requires_authentication(monkeypatch):
    monkeypatch.delenv("AUTH_DISABLED", raising=False)
    response = client.post("/generate-schedules", json=BASIC_PAYLOAD)
    assert response.status_code == 401


def test_endpoint_served_without_token_in_no_auth_mode(monkeypatch):
    monkeypatch.setenv("AUTH_DISABLED", "true")
    response = client.post("/generate-schedules", json=BASIC_PAYLOAD)
    assert response.status_code != 401


def test_endpoint_rejects_too_many_subjects(monkeypatch):
    from app.routers import schedule as schedule_router

    def fail(*args, **kwargs):
        raise AssertionError("no course lookup may happen for an oversized request")

    monkeypatch.setattr(schedule_router.ScheduleGenerator, "_subject_courses", fail)
    payload = {"preferencias": {f"Subject {i}": {"profesores": [], "codes": []} for i in range(13)}}
    response = client.post("/generate-schedules", json=payload, headers=auth_headers())
    assert response.status_code == 422


def test_endpoint_rejects_oversized_filter_lists():
    codes = {"preferencias": {"Cálculo I": {"profesores": [], "codes": list(range(1000, 1051))}}}
    assert client.post("/generate-schedules", json=codes, headers=auth_headers()).status_code == 422
    teachers = {"preferencias": {"Cálculo I": {"profesores": [f"T{i}" for i in range(51)], "codes": []}}}
    assert client.post("/generate-schedules", json=teachers, headers=auth_headers()).status_code == 422


def test_endpoint_rejects_long_subject_name_and_oversized_freetime():
    long_name = {"preferencias": {"x" * 256: {"profesores": [], "codes": []}}}
    assert client.post("/generate-schedules", json=long_name, headers=auth_headers()).status_code == 422
    too_many_days = dict(BASIC_PAYLOAD, freetime={f"day{i}": [7] for i in range(8)})
    assert client.post("/generate-schedules", json=too_many_days, headers=auth_headers()).status_code == 422
    too_many_hours = dict(BASIC_PAYLOAD, freetime={"monday": list(range(0, 24)) + [0]})
    assert client.post("/generate-schedules", json=too_many_hours, headers=auth_headers()).status_code == 422


def test_endpoint_rejects_spanish_or_out_of_range_freetime():
    spanish = dict(BASIC_PAYLOAD, freetime={"lunes": [7]})
    assert client.post("/generate-schedules", json=spanish, headers=auth_headers()).status_code == 422
    hour_24 = dict(BASIC_PAYLOAD, freetime={"monday": [24]})
    assert client.post("/generate-schedules", json=hour_24, headers=auth_headers()).status_code == 422


def test_endpoint_accepts_long_names_and_full_week_freetime():
    name = {"preferencias": {"x" * 255: {"profesores": [], "codes": []}},
            "freetime": {d: list(range(24)) for d in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")}}
    # Passes validation; the subject does not exist, so it is a domain error.
    assert client.post("/generate-schedules", json=name, headers=auth_headers()).status_code == 400


def test_endpoint_accepts_request_at_the_limits():
    prefs = {
        f"Subject {i}": {"profesores": [f"T{j}" for j in range(50)], "codes": list(range(1000, 1050))}
        for i in range(12)
    }
    response = client.post("/generate-schedules", json={"preferencias": prefs}, headers=auth_headers())
    # Validation passes; these subjects don't exist, so generation reports a domain error, not 422
    assert response.status_code not in (401, 422)
