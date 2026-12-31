"""Import the class roster: creates classes and students with numeric IDs.

Usage:  .venv/bin/python import_roster.py data/roster_2026.tsv [--start 1001]
IDs are assigned in file order, skipping IDs already in use and reserved ones.
Re-running is safe: a student with the same name and grade is not added twice.
"""
import argparse
import csv

from app import crud, models, schemas
from app.database import Base, SessionLocal, engine
from app.main import _add_missing_columns

RESERVED = {"1234", "1245", "1256"}

ap = argparse.ArgumentParser()
ap.add_argument("tsv")
ap.add_argument("--start", type=int, default=1001)
args = ap.parse_args()

Base.metadata.create_all(bind=engine)
_add_missing_columns()
db = SessionLocal()
classes = {c.name: c for c in crud.list_classes(db)}
used = {s.student_id for s in db.query(models.Student).all()}
next_id = args.start
added = skipped = 0
for row in csv.DictReader(open(args.tsv, encoding="utf-8"), delimiter="\t"):
    grade = row["grade"]
    if grade not in classes:
        classes[grade] = crud.create_class(db, schemas.ClassCreate(name=grade, grade=grade))
    dup = (
        db.query(models.Student)
        .filter_by(first_name=row["first_name"], last_name=row["last_name"], grade=grade)
        .first()
    )
    if dup:
        skipped += 1
        continue
    while str(next_id) in used or str(next_id) in RESERVED:
        next_id += 1
    sid = str(next_id)
    used.add(sid)
    crud.create_student(db, schemas.StudentCreate(
        student_id=sid, first_name=row["first_name"], last_name=row["last_name"],
        preferred_name=row["preferred_name"], hebrew_name=row["hebrew_name"],
        grade=grade, class_id=classes[grade].id,
    ))
    added += 1
crud.log_action(db, None, "import_roster", f"{args.tsv}: added {added}, skipped {skipped}")
db.close()
print(f"added {added}, already present {skipped}")
