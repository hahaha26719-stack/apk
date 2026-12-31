"""Write a PDF listing every student's ID with their English and Hebrew name, by grade.

Usage:  python roster_pdf.py out.pdf   (needs: reportlab, python-bidi, a Hebrew TTF)
"""
import os
import sys

from bidi.algorithm import get_display
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib.styles import ParagraphStyle

from app import models
from app.database import SessionLocal

FONT_DIR = os.environ.get("FONT_DIR", os.path.dirname(os.path.abspath(__file__)))
pdfmetrics.registerFont(TTFont("DV", os.path.join(FONT_DIR, "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DVB", os.path.join(FONT_DIR, "DejaVuSans-Bold.ttf")))
ORDER = ["Nursery", "Pre-K", "Kindergarten"] + [f"Grade {i}" for i in range(1, 9)]
NAVY = colors.HexColor("#1a2b4a")
GOLD = colors.HexColor("#c8a04e")

db = SessionLocal()
students = db.query(models.Student).filter(models.Student.hebrew_name.isnot(None)).all()
db.close()
by_grade = {}
for s in students:
    by_grade.setdefault(s.grade or "Other", []).append(s)

out = sys.argv[1] if len(sys.argv) > 1 else "student_ids.pdf"
doc = SimpleDocTemplate(out, pagesize=letter, leftMargin=0.6 * inch, rightMargin=0.6 * inch,
                        topMargin=0.5 * inch, bottomMargin=0.5 * inch,
                        title="Ohr Temimim Student IDs")
h = ParagraphStyle("h", fontName="DVB", fontSize=13, textColor=NAVY, spaceBefore=10, spaceAfter=4)
story = []
logo = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app", "static", "img", "logo.png")
title = Table([[Image(logo, width=1.1 * inch, height=0.85 * inch),
                Paragraph("<b>Ohr Temimim School</b><br/>Student ID list", ParagraphStyle(
                    "t", fontName="DVB", fontSize=16, leading=21, textColor=NAVY)),
                Paragraph(get_display("אור תמימים"), ParagraphStyle(
                    "th", fontName="DVB", fontSize=16, textColor=GOLD, alignment=2))]],
              colWidths=[1.3 * inch, 3.9 * inch, 2.1 * inch])
title.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                           ("LINEBELOW", (0, 0), (-1, 0), 1.5, GOLD)]))
story += [title, Spacer(1, 6)]
for g in ORDER + sorted(k for k in by_grade if k not in ORDER):
    rows = sorted(by_grade.get(g, []), key=lambda s: int(s.student_id) if s.student_id.isdigit() else 0)
    if not rows:
        continue
    data = [["ID", "Name", get_display("שם")]] + [
        [s.student_id, s.full_name + (f"  ({s.preferred_name})" if s.preferred_name and s.preferred_name not in s.first_name.split() else ""),
         get_display(s.hebrew_name)] for s in rows]
    t = Table(data, colWidths=[0.8 * inch, 3.9 * inch, 2.6 * inch], repeatRows=1)
    t.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, -1), "DV"), ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("FONTNAME", (0, 0), (-1, 0), "DVB"), ("FONTNAME", (0, 1), (0, -1), "DVB"),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef1f6")), ("TEXTCOLOR", (0, 0), (-1, 0), NAVY),
        ("ALIGN", (2, 0), (2, -1), "RIGHT"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#fafbfe")]),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.HexColor("#e3e8f0")),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(KeepTogether([Paragraph(g, h), t]))
doc.build(story)
print(f"wrote {out}: {len(students)} students")
