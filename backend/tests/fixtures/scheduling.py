"""Shared scheduling fixtures (generalize-conflict-engine).

Plain data, no database: each group is
``(subject, code, component, [instructors], [(day, "HH:MM", "HH:MM", start_date, end_date, location)])``.
Helpers load them into the test database for API-level tests.
"""
from datetime import date, time

# Weekly, whole hours, Monday-Saturday, 07:00-19:00: what the 12x6 model handled.
WEEKLY_IN_RANGE = [
    ("Cálculo", 1001, "LEC", ["Ana"], [("Monday", "07:00", "09:00", None, None, "A1"), ("Wednesday", "07:00", "09:00", None, None, "A1")]),
    ("Cálculo", 1002, "LEC", ["Luis"], [("Tuesday", "09:00", "11:00", None, None, "A2")]),
    ("Cálculo", 1003, "LEC", ["Ana"], [("Friday", "16:00", "18:00", None, None, "A3")]),
    ("Física", 2001, "LEC", ["Marta"], [("Monday", "08:00", "10:00", None, None, "B1")]),
    ("Física", 2002, "LEC", ["Pedro"], [("Tuesday", "10:00", "12:00", None, None, "B2")]),
    ("Física", 2003, "LEC", ["Marta"], [("Thursday", "14:00", "16:00", None, None, "B3")]),
    ("Química", 3001, "LEC", ["Sara"], [("Monday", "07:00", "08:00", None, None, "C1"), ("Saturday", "10:00", "12:00", None, None, "C1")]),
    ("Química", 3002, "LEC", ["Sara"], [("Wednesday", "11:00", "13:00", None, None, "C2")]),
    ("Química", 3003, "LEC", ["Juan"], [("Friday", "17:00", "19:00", None, None, "C3")]),
]

# Cases on WEEKLY_IN_RANGE: (preferencias, freetime). Golden = every valid set of codes.
GOLDEN_CASES = {
    "three_subjects": (
        {"Cálculo": {}, "Física": {}, "Química": {}},
        {},
    ),
    "with_freetime": (
        {"Cálculo": {}, "Física": {}, "Química": {}},
        {"monday": [7], "friday": [17]},
    ),
    "teacher_filter": (
        {"Cálculo": {"profesores": ["Ana"]}, "Física": {}},
        {},
    ),
    "code_and_teacher_union": (
        {"Cálculo": {"profesores": ["Luis"], "codes": [1003]}, "Química": {"codes": [3002, 3003]}},
        {},
    ),
}

T1 = (date(2027, 1, 25), date(2027, 3, 20))   # first half of the term
T2 = (date(2027, 3, 22), date(2027, 6, 2))    # second half

# Real-offering shapes the matrix could not express.
EDGE_CASES = [
    # Half hours (10:30) and back-to-back.
    ("Estadística", 4001, "LEC", ["Rosa"], [("Monday", "09:00", "10:30", None, None, "D1")]),
    ("Estadística", 4002, "LEC", ["Rosa"], [("Monday", "11:00", "12:30", None, None, "D1")]),
    # Evening and Sunday.
    ("Ética", 5001, "LEC", ["Tomás"], [("Tuesday", "20:00", "22:00", None, None, "E1")]),
    ("Ética", 5002, "LEC", ["Tomás"], [("Sunday", "08:00", "10:00", None, None, "E2")]),
    ("Taller Nocturno", 5101, "TAL", ["Inés"], [("Tuesday", "21:00", "22:30", None, None, "E3")]),
    # Split date ranges: same slot, different halves of the term.
    ("Seminario A", 6001, "SEM", ["Olga"], [("Thursday", "09:00", "11:00", *T1, "F1")]),
    ("Seminario B", 6101, "SEM", ["Olga"], [("Thursday", "09:00", "11:00", *T2, "F2")]),
    # LEC + LAB with several instructors on the lab.
    ("Biología", 7001, "LEC", ["Nora"], [("Monday", "10:00", "12:00", None, None, "G1")]),
    ("Biología", 7002, "LEC", ["Nora"], [("Wednesday", "14:00", "16:00", None, None, "G1")]),
    ("Biología", 7101, "LAB", ["Nora", "Iván"], [("Monday", "11:00", "13:00", None, None, "LAB1")]),
    ("Biología", 7102, "LAB", ["Iván", "Ema"], [("Friday", "07:00", "09:00", None, None, "LAB2")]),
    # Unscheduled ("Por Determinar") block next to a scheduled one.
    ("Proyecto", 8001, "LEC", ["Raúl"], [("Saturday", "08:00", "10:00", None, None, "H1"), (None, None, None, None, None, None)]),
]


def parse_hm(value):
    if value is None:
        return None
    h, m = value.split(":")
    return time(int(h), int(m))
