"""Operator CLI for study plan files (openspec add-curricula).

Run it where the backend's environment (ENV, DB_ENGINE, DATABASE_URL) is set:

    python -m app.curriculum_import validate tools/curricula/plan-2025-1.json
    python -m app.curriculum_import import   tools/curricula/plan-2025-1.json

``validate`` runs the whole import, prints the report and rolls back;
``import`` commits it, replacing a stored plan with the same program code and
version. Exit code 1 on an invalid file.
"""
import argparse
import json
import sys
from typing import Optional, Sequence, TextIO

from pydantic import ValidationError

import app.models  # noqa: F401  (registers every model with SQLAlchemy)
from app.curricula import CurriculumError, import_curriculum, import_report
from app.database import SessionLocal
from app.schemas.curriculum import CurriculumImportReport, CurriculumIn

LIST_LIMIT = 40


def load_file(path: str) -> CurriculumIn:
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        raise CurriculumError(f"Cannot read {path}: {exc}")
    try:
        return CurriculumIn.model_validate(data)
    except ValidationError as exc:
        first = exc.errors()[0]
        where = ".".join(str(p) for p in first["loc"])
        raise CurriculumError(f"{where}: {first['msg']} ({exc.error_count()} error(s) in the file)")


def print_report(report: CurriculumImportReport, out: TextIO) -> None:
    c = report.curriculum
    print(f"{c.program_name} ({c.program_code}) plan {c.version}: {c.semester_count} semesters, {report.items} items", file=out)
    total = f"{report.computed_total} credits"
    if report.declared_total is not None and report.declared_total != report.computed_total:
        total += f" (the document declares {report.declared_total})"
    print(f"Total: {total}", file=out)
    print(f"Matched to the catalog: {report.matched}", file=out)
    for label, rows in (("Not in the catalog", report.unmatched), ("Name shared by several catalog subjects", report.ambiguous)):
        if not rows:
            continue
        print(f"{label}: {len(rows)}", file=out)
        for row in rows[:LIST_LIMIT]:
            code = f" [{row.catalog_code}]" if row.catalog_code else ""
            print(f"  - semester {row.semester}: {row.name}{code}", file=out)
        if len(rows) > LIST_LIMIT:
            print(f"  … and {len(rows) - LIST_LIMIT} more", file=out)


def run(command: str, path: str, out: TextIO = sys.stdout) -> CurriculumImportReport:
    body = load_file(path)
    with SessionLocal() as db:
        try:
            report = import_report(import_curriculum(db, body))
            if command == "import":
                db.commit()
            else:
                db.rollback()
        except Exception:
            db.rollback()
            raise
    print_report(report, out)
    print("Imported." if command == "import" else "Valid (nothing was saved).", file=out)
    return report


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.curriculum_import", description="Validate or import a study plan file.")
    parser.add_argument("command", choices=("validate", "import"))
    parser.add_argument("file", help="Path to the plan JSON file")
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        run(args.command, args.file)
    except CurriculumError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
