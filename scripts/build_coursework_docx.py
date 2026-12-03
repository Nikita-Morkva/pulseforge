"""Build PulseForge_Coursework_Note.docx formatted strictly to NU Lviv Polytechnic ASU guidelines."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

import httpx
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Mm, Pt, RGBColor
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
COURSEWORK_DIR = ROOT / "docs" / "coursework"
DIAGRAMS_DIR = COURSEWORK_DIR / "diagrams"
OUTPUT_DOCX = COURSEWORK_DIR / "PulseForge_Coursework_Note.docx"


def set_cell_shading(cell, fill_hex: str) -> None:
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_table_borders(table) -> None:
    tbl_pr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
        '<w:left w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
        '<w:right w:val="single" w:sz="6" w:space="0" w:color="000000"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
        "</w:tblBorders>"
    )
    tbl_pr.append(borders)


def add_page_number_top_right(section) -> None:
    section.different_first_page_header_footer = True
    header = section.header
    p = header.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)

    run = p.add_run()
    run.font.name = "Times New Roman"
    run.font.size = Pt(14)

    fld_begin = parse_xml(r'<w:fldChar %s w:fldCharType="begin"/>' % nsdecls("w"))
    instr = parse_xml(r'<w:instrText %s xml:space="preserve"> PAGE </w:instrText>' % nsdecls("w"))
    fld_sep = parse_xml(r'<w:fldChar %s w:fldCharType="separate"/>' % nsdecls("w"))
    fld_end = parse_xml(r'<w:fldChar %s w:fldCharType="end"/>' % nsdecls("w"))

    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_sep)
    run._r.append(fld_end)


def enable_auto_update_fields(doc: Document) -> None:
    settings = doc.settings.element
    update_fields = OxmlElement("w:updateFields")
    update_fields.set(qn("w:val"), "true")
    settings.append(update_fields)


def configure_styles(doc: Document) -> None:
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(14)
    normal.font.color.rgb = RGBColor(0, 0, 0)
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.first_line_indent = Cm(1.25)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    for level, size in [(1, 14), (2, 14), (3, 14)]:
        h = doc.styles[f"Heading {level}"]
        h.font.name = "Times New Roman"
        h.font.size = Pt(size)
        h.font.bold = True
        h.font.color.rgb = RGBColor(0, 0, 0)


def add_p(
    doc: Document,
    text: str = "",
    *,
    bold: bool = False,
    italic: bool = False,
    size: int = 14,
    align: WD_ALIGN_PARAGRAPH = WD_ALIGN_PARAGRAPH.JUSTIFY,
    indent: float = 1.25,
    spacing: float = 1.5,
    space_before: int = 0,
    space_after: int = 0,
) -> None:
    p = doc.add_paragraph()
    p.alignment = align
    p.paragraph_format.first_line_indent = Cm(indent)
    p.paragraph_format.line_spacing = spacing
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(space_after)
    if text:
        add_formatted_runs(p, text, base_bold=bold, base_italic=italic, size=size)
    return p


_LATEX_SYMBOLS = {
    r"\alpha": "α",
    r"\beta": "β",
    r"\sigma": "σ",
    r"\mu": "μ",
    r"\epsilon": "ε",
    r"\ge": "≥",
    r"\le": "≤",
    r"\neq": "≠",
    r"\times": "×",
    r"\cdot": "·",
    r"\land": "∧",
    r"\lor": "∨",
    r"\forall": "∀",
    r"\in": "∈",
    r"\dots": "…",
    r"\ldots": "…",
    r"\sum": "∑",
    r"\quad": "  ",
    r"\qquad": "    ",
    r"\;": " ",
    r"\!": "",
    r"\,": " ",
    r"\mathbb{I}": "I",
    r"\mathbb{Z}": "ℤ",
    r"\lfloor": "⌊",
    r"\rfloor": "⌋",
    r"\left(": "(",
    r"\right)": ")",
    r"\left[": "[",
    r"\right]": "]",
}

_SUBSCRIPTS = str.maketrans("0123456789ijknt", "₀₁₂₃₄₅₆₇₈₉ᵢⱼₖₙₜ")


def latex_to_unicode(text: str) -> str:
    """Convert inline/display LaTeX math fragments to clean Unicode for Word."""
    def _convert_math(expr: str) -> str:
        s = expr.strip()
        s = s.replace(r"\begin{cases}", "").replace(r"\end{cases}", "")
        s = re.sub(r"\\\\(?:\[\d+pt\])?", ";  ", s)
        s = s.replace("&", " ")
        # Replace \frac and \dfrac
        for _ in range(3):
            s = re.sub(r"\\d?frac\{([^{}]+)\}\{([^{}]+)\}", r"(\1) / (\2)", s)
        # Replace \sqrt{...}
        s = re.sub(r"\\sqrt\{([^{}]+)\}", r"√(\1)", s)
        # Replace \hat{x} and \bar{x}
        s = re.sub(r"\\hat\{([^{}]+)\}", lambda m: m.group(1) + "\u0302", s)
        s = re.sub(r"\\bar\{([^{}]+)\}", lambda m: m.group(1) + "\u0304", s)
        # Replace \text{...}
        s = re.sub(r"\\text\{([^{}]*)\}", r"\1", s)
        # Replace known symbols
        for k, v in _LATEX_SYMBOLS.items():
            s = s.replace(k, v)
        # Clean simple subscripts like _0, _1, _t, _{t-1}
        s = re.sub(r"_\{([^{}]+)\}", lambda m: m.group(1).translate(_SUBSCRIPTS) if re.fullmatch(r"[0-9ijknt]+", m.group(1)) else f"_{m.group(1)}", s)
        s = re.sub(r"_([0-9ijknt])", lambda m: m.group(1).translate(_SUBSCRIPTS), s)
        s = re.sub(r"\^\{([^{}]+)\}", r"^(\1)", s)
        s = s.replace("{", "").replace("}", "")
        s = re.sub(r"\s{2,}", " ", s)
        return s.strip()

    # Convert $$...$$ or $...$ segments
    text = re.sub(r"\$\$(.+?)\$\$", lambda m: _convert_math(m.group(1)), text)
    text = re.sub(r"\$([^$]+?)\$", lambda m: _convert_math(m.group(1)), text)
    return text


def add_formatted_runs(p, text: str, *, base_bold: bool = False, base_italic: bool = False, size: int = 14) -> None:
    # Clean inline markdown links [label](url) -> label
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    # Convert LaTeX math delimiters cleanly to Unicode
    text = latex_to_unicode(text)
    parts = re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text)
    for part in parts:
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            r = p.add_run(part[2:-2])
            r.bold = True
            r.italic = base_italic
            r.font.name = "Times New Roman"
            r.font.size = Pt(size)
        elif part.startswith("`") and part.endswith("`"):
            r = p.add_run(part[1:-1])
            r.bold = base_bold
            r.italic = base_italic
            r.font.name = "Courier New"
            r.font.size = Pt(max(11, size - 2))
        else:
            r = p.add_run(part)
            r.bold = base_bold
            r.italic = base_italic
            r.font.name = "Times New Roman"
            r.font.size = Pt(size)


def add_structural_heading(doc: Document, title: str, page_break: bool = True) -> None:
    if page_break:
        doc.add_page_break()
    p = doc.add_paragraph(style="Heading 1")
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.line_spacing = 1.5
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(14)
    r = p.add_run(title.upper())
    r.font.name = "Times New Roman"
    r.font.size = Pt(14)
    r.bold = True


def add_chapter_heading(doc: Document, num: int, title: str) -> None:
    doc.add_page_break()
    p1 = doc.add_paragraph(style="Heading 1")
    p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p1.paragraph_format.first_line_indent = Cm(0)
    p1.paragraph_format.line_spacing = 1.5
    p1.paragraph_format.space_before = Pt(0)
    p1.paragraph_format.space_after = Pt(0)
    r1 = p1.add_run(f"РОЗДІЛ {num}")
    r1.font.name = "Times New Roman"
    r1.font.size = Pt(14)
    r1.bold = True

    p2 = doc.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.first_line_indent = Cm(0)
    p2.paragraph_format.line_spacing = 1.5
    p2.paragraph_format.space_before = Pt(0)
    p2.paragraph_format.space_after = Pt(14)
    r2 = p2.add_run(title.upper())
    r2.font.name = "Times New Roman"
    r2.font.size = Pt(14)
    r2.bold = True


def add_subsection_heading(doc: Document, title: str) -> None:
    p = doc.add_paragraph(style="Heading 2")
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.first_line_indent = Cm(1.25)
    p.paragraph_format.line_spacing = 1.5
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(title.rstrip("."))
    r.font.name = "Times New Roman"
    r.font.size = Pt(14)
    r.bold = True


def add_title_page(doc: Document) -> None:
    lines = [
        ("МІНІСТЕРСТВО ОСВІТИ І НАУКИ УКРАЇНИ", True, 14),
        ("НАЦІОНАЛЬНИЙ УНІВЕРСИТЕТ «ЛЬВІВСЬКА ПОЛІТЕХНІКА»", True, 14),
        ("Інститут комп’ютерних наук та інформаційних технологій", False, 14),
        ("Кафедра автоматизованих систем управління", False, 14),
    ]
    for text, b, sz in lines:
        add_p(doc, text, bold=b, size=sz, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.15)

    for _ in range(4):
        add_p(doc, "", indent=0, spacing=1.15)

    add_p(doc, "КУРСОВА РОБОТА", bold=True, size=16, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5)
    add_p(doc, "(ПОЯСНЮВАЛЬНА ЗАПИСКА)", bold=True, size=14, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5)
    add_p(doc, "з дисципліни «Веб-технології та веб-дизайн»", size=14, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.5)
    add_p(
        doc,
        "на тему: «Веб-орієнтована інформаційна система конструювання дашбордів моніторингу (PulseForge)»",
        bold=True,
        size=14,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        indent=0,
        spacing=1.5,
    )

    for _ in range(3):
        add_p(doc, "", indent=0, spacing=1.15)

    info_lines = [
        "Студента ___ курсу групи ________",
        "спеціальності 122 «Комп’ютерні науки»",
        "Морква Н. С.",
        "(прізвище, ім’я, по батькові)",
        "",
        "Керівник: __________________________",
        "Дата захисту: «___» ___________ 2026 р.",
        "Національна шкала _________________",
        "Кількість балів _____________________",
        "Оцінка ECTS _______________________",
    ]
    for text in info_lines:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.left_indent = Cm(7.5)
        p.paragraph_format.first_line_indent = Cm(0)
        p.paragraph_format.line_spacing = 1.15
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        r.font.name = "Times New Roman"
        r.font.size = Pt(14 if "(прізвище" not in text else 11)

    for _ in range(2):
        add_p(doc, "", indent=0, spacing=1.15)

    add_p(doc, "Львів – 2026", size=14, align=WD_ALIGN_PARAGRAPH.CENTER, indent=0, spacing=1.15)


def add_toc_page(doc: Document) -> None:
    add_structural_heading(doc, "ЗМІСТ", page_break=True)
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Cm(0)
    run = p.add_run()
    run.font.name = "Times New Roman"
    run.font.size = Pt(14)
    fld_begin = parse_xml(r'<w:fldChar %s w:fldCharType="begin"/>' % nsdecls("w"))
    instr = parse_xml(r'<w:instrText %s xml:space="preserve"> TOC \o "1-2" \h \z \u </w:instrText>' % nsdecls("w"))
    fld_sep = parse_xml(r'<w:fldChar %s w:fldCharType="separate"/>' % nsdecls("w"))
    fld_end = parse_xml(r'<w:fldChar %s w:fldCharType="end"/>' % nsdecls("w"))
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_sep)
    hint = p.add_run("Оновіть поле змісту у Word (ПКМ → Оновити поле / Update Field).")
    hint.font.name = "Times New Roman"
    hint.font.size = Pt(12)
    hint.italic = True
    run_end = p.add_run()
    run_end._r.append(fld_end)


def render_mermaid_png(code: str, out_name: str) -> Path | None:
    DIAGRAMS_DIR.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(code.encode("utf-8")).hexdigest()[:10]
    png_path = DIAGRAMS_DIR / f"{out_name}_{digest}.png"
    if png_path.exists() and png_path.stat().st_size > 500:
        return png_path
    for attempt in range(2):
        try:
            resp = httpx.post(
                "https://kroki.io/mermaid/png",
                content=code.encode("utf-8"),
                headers={"Content-Type": "text/plain"},
                timeout=30.0,
            )
            if resp.status_code == 200 and resp.content[:4] == b"\x89PNG":
                png_path.write_bytes(resp.content)
                return png_path
            print(f"[WARN] Mermaid {out_name} HTTP {resp.status_code}: {resp.text[:200]}")
        except Exception as exc:
            print(f"[WARN] Mermaid {out_name} attempt {attempt + 1} error: {exc}")
    return None


def add_figure(doc: Document, img_path: Path | None, caption: str, chapter_num: int, fig_idx: int) -> None:
    if img_path and img_path.exists():
        with Image.open(img_path) as im:
            w_px, h_px = im.size
        max_w_cm = 16.0
        max_h_cm = 18.0
        aspect = h_px / max(1, w_px)
        target_w = max_w_cm
        target_h = target_w * aspect
        if target_h > max_h_cm:
            target_h = max_h_cm
            target_w = target_h / max(0.01, aspect)

        p_img = doc.add_paragraph()
        p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_img.paragraph_format.first_line_indent = Cm(0)
        p_img.paragraph_format.space_before = Pt(8)
        p_img.paragraph_format.space_after = Pt(4)
        p_img.paragraph_format.keep_with_next = True
        p_img.add_run().add_picture(str(img_path), width=Cm(round(target_w, 2)))
    else:
        add_p(
            doc,
            f"[Зображення {chapter_num}.{fig_idx} недоступне]",
            italic=True,
            size=12,
            align=WD_ALIGN_PARAGRAPH.CENTER,
            indent=0,
        )

    clean_cap = latex_to_unicode(caption.strip().rstrip("."))
    add_p(
        doc,
        f"Рисунок {chapter_num}.{fig_idx} – {clean_cap}",
        size=14,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        indent=0,
        space_before=2,
        space_after=10,
    )


def add_markdown_table(
    doc: Document,
    table_lines: list[str],
    chapter_num: int,
    table_idx: int,
    table_title: str = "",
) -> None:
    rows = []
    for line in table_lines:
        stripped = line.strip().strip("|")
        cells = [c.strip() for c in stripped.split("|")]
        if all(re.fullmatch(r":?-+:?", c) for c in cells):
            continue
        rows.append(cells)
    if not rows:
        return

    p_num = doc.add_paragraph()
    p_num.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p_num.paragraph_format.first_line_indent = Cm(0)
    p_num.paragraph_format.space_before = Pt(8)
    p_num.paragraph_format.space_after = Pt(4)
    p_num.paragraph_format.keep_with_next = True
    title_suffix = f" – {table_title}" if table_title else ""
    r_num = p_num.add_run(f"Таблиця {chapter_num}.{table_idx}{title_suffix}")
    r_num.font.name = "Times New Roman"
    r_num.font.size = Pt(14)

    table = doc.add_table(rows=len(rows), cols=len(rows[0]))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(table)

    for r_i, row_data in enumerate(rows):
        tr_pr = table.rows[r_i]._tr.get_or_add_trPr()
        tr_pr.append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
        if r_i == 0:
            tr_pr.append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))

        for c_i, val in enumerate(row_data):
            if c_i >= len(table.rows[r_i].cells):
                continue
            cell = table.rows[r_i].cells[c_i]
            if r_i == 0:
                set_cell_shading(cell, "E8ECF2")
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.first_line_indent = Cm(0)
            p.paragraph_format.line_spacing = 1.0
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(2)
            add_formatted_runs(p, val, base_bold=(r_i == 0), size=12)

    add_p(doc, "", indent=0, spacing=1.0, space_after=6)


def add_equation(doc: Document, formula_txt: str, chapter_num: int, eq_idx: int) -> None:
    """Render a display equation centered with a right-aligned (X.Y) number."""
    tbl = doc.add_table(rows=1, cols=2)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    # Remove all borders on equation layout table
    tbl_pr = tbl._tbl.tblPr
    tbl_pr.append(parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        '<w:top w:val="none"/><w:bottom w:val="none"/>'
        '<w:left w:val="none"/><w:right w:val="none"/>'
        '<w:insideH w:val="none"/><w:insideV w:val="none"/>'
        "</w:tblBorders>"
    ))
    c0, c1 = tbl.rows[0].cells[0], tbl.rows[0].cells[1]
    c0.width = Cm(15.5)
    c1.width = Cm(2.5)

    p0 = c0.paragraphs[0]
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.first_line_indent = Cm(0)
    p0.paragraph_format.space_before = Pt(4)
    p0.paragraph_format.space_after = Pt(4)
    r0 = p0.add_run(latex_to_unicode(f"$${formula_txt}$$"))
    r0.italic = True
    r0.font.name = "Times New Roman"
    r0.font.size = Pt(14)

    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.first_line_indent = Cm(0)
    p1.paragraph_format.space_before = Pt(4)
    p1.paragraph_format.space_after = Pt(4)
    r1 = p1.add_run(f"({chapter_num}.{eq_idx})")
    r1.font.name = "Times New Roman"
    r1.font.size = Pt(14)


def parse_markdown_body(
    doc: Document,
    md_text: str,
    *,
    chapter_num: int = 1,
    skip_top_h1: bool = True,
) -> None:
    lines = md_text.splitlines()
    i = 0
    fig_idx = 0
    tbl_idx = 0
    eq_idx = 0
    pending_table_title = ""
    first_h1_skipped = False

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if not stripped or stripped == "---":
            i += 1
            continue

        # Capture pending table caption (*Таблиця X.Y — Назва*)
        tbl_cap_m = re.match(r"^\*Таблиця\s+[\d.]+\s*[—–-]\s*(.+?)\*$", stripped)
        if tbl_cap_m:
            pending_table_title = tbl_cap_m.group(1).strip()
            i += 1
            continue

        # Standalone markdown image ![caption](path)
        img_m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", stripped)
        if img_m:
            fig_idx += 1
            caption_txt = img_m.group(1).strip() or "Ілюстрація"
            rel_path = img_m.group(2).strip()
            img_path = (COURSEWORK_DIR / rel_path).resolve()
            add_figure(doc, img_path, caption_txt, chapter_num, fig_idx)
            i += 1
            continue

        # Code block (mermaid or code)
        if stripped.startswith("```"):
            lang = stripped[3:].strip().lower()
            code_lines = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            i += 1
            code_str = "\n".join(code_lines).strip()
            if lang == "mermaid":
                fig_idx += 1
                caption_txt = "Схема компонентів та потоків даних"
                # Look ahead for *Рисунок X.Y — ...*
                j = i
                while j < len(lines) and not lines[j].strip():
                    j += 1
                if j < len(lines):
                    fig_cap_m = re.match(r"^\*Рисунок\s+[\d.]+\s*[—–-]\s*(.+?)\*$", lines[j].strip())
                    if fig_cap_m:
                        caption_txt = fig_cap_m.group(1).strip()
                        i = j + 1
                png = render_mermaid_png(code_str, f"ch{chapter_num}_fig{fig_idx}")
                add_figure(doc, png, caption_txt, chapter_num, fig_idx)
            else:
                for cl in code_lines:
                    p_c = doc.add_paragraph()
                    p_c.alignment = WD_ALIGN_PARAGRAPH.LEFT
                    p_c.paragraph_format.first_line_indent = Cm(0.5)
                    p_c.paragraph_format.line_spacing = 1.0
                    r = p_c.add_run(cl)
                    r.font.name = "Courier New"
                    r.font.size = Pt(11)
            continue

        # Markdown Table
        if stripped.startswith("|") and i + 1 < len(lines) and lines[i + 1].strip().startswith("|"):
            tbl_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                tbl_lines.append(lines[i])
                i += 1
            tbl_idx += 1
            add_markdown_table(doc, tbl_lines, chapter_num, tbl_idx, pending_table_title)
            pending_table_title = ""
            continue

        # Headings
        if stripped.startswith("# ") and not stripped.startswith("## "):
            if skip_top_h1 and not first_h1_skipped:
                first_h1_skipped = True
                i += 1
                continue
            add_structural_heading(doc, stripped[2:].strip(), page_break=True)
            i += 1
            continue

        if stripped.startswith("## "):
            add_subsection_heading(doc, stripped[3:].strip())
            i += 1
            continue

        if stripped.startswith("### "):
            p_h3 = add_p(doc, stripped[4:].strip(), bold=True, size=14, align=WD_ALIGN_PARAGRAPH.LEFT, indent=1.25, space_before=6, space_after=4)
            p_h3.paragraph_format.keep_with_next = True
            i += 1
            continue

        # Display math $$...$$
        if stripped.startswith("$$"):
            math_buf = [stripped.strip("$")]
            if not stripped.endswith("$$") or len(stripped) <= 4:
                i += 1
                while i < len(lines) and "$$" not in lines[i]:
                    math_buf.append(lines[i].strip())
                    i += 1
                if i < len(lines):
                    math_buf.append(lines[i].strip().strip("$"))
            formula_txt = " ".join(x for x in math_buf if x)
            eq_idx += 1
            add_equation(doc, formula_txt, chapter_num, eq_idx)
            i += 1
            continue

        # Bullet / numbered list
        if re.match(r"^[-*]\s+", stripped):
            item_txt = "– " + re.sub(r"^[-*]\s+", "", stripped)
            add_p(doc, item_txt, indent=1.25)
            i += 1
            continue

        if re.match(r"^\d+\.\s+", stripped):
            add_p(doc, stripped, indent=1.25)
            i += 1
            continue

        # Regular paragraph
        add_p(doc, stripped, indent=1.25)
        i += 1


def main() -> None:
    doc = Document()
    section = doc.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.left_margin = Mm(20)
    section.right_margin = Mm(10)
    section.top_margin = Mm(20)
    section.bottom_margin = Mm(20)

    configure_styles(doc)
    enable_auto_update_fields(doc)
    add_page_number_top_right(section)

    # 1. Title Page
    add_title_page(doc)

    # 2. Table of Contents
    add_toc_page(doc)

    # 3. Abbreviations & Intro
    intro_file = COURSEWORK_DIR / "00-abbreviations-and-intro.md"
    if intro_file.exists():
        parse_markdown_body(doc, intro_file.read_text(encoding="utf-8"), chapter_num=0, skip_top_h1=False)

    # 4. Chapters 1, 2, 3
    chapters = [
        (1, "ТЕОРЕТИЧНИЙ АНАЛІЗ ОСОБЛИВОСТЕЙ ПРЕДМЕТНОЇ ОБЛАСТІ ДОСЛІДЖЕННЯ", "01-theory-and-analogs.md"),
        (2, "ПРОЄКТУВАННЯ ТА РЕАЛІЗАЦІЯ ВЕБ-ОРІЄНТОВАНОЇ СИСТЕМИ", "02-design-and-math.md"),
        (3, "ІНТЕРФЕЙС ТА ПОРЯДОК РОБОТИ З ВЕБ-ОРІЄНТОВАНОЮ СИСТЕМОЮ", "03-manual-and-testing.md"),
    ]
    for num, title, fname in chapters:
        fpath = COURSEWORK_DIR / fname
        if fpath.exists():
            add_chapter_heading(doc, num, title)
            parse_markdown_body(doc, fpath.read_text(encoding="utf-8"), chapter_num=num, skip_top_h1=True)

    # 5. Conclusions
    concl_file = COURSEWORK_DIR / "04-conclusions.md"
    if concl_file.exists():
        parse_markdown_body(doc, concl_file.read_text(encoding="utf-8"), chapter_num=4, skip_top_h1=False)

    # 6. References
    ref_file = COURSEWORK_DIR / "references.md"
    if ref_file.exists():
        parse_markdown_body(doc, ref_file.read_text(encoding="utf-8"), chapter_num=5, skip_top_h1=False)

    # 7. Appendix A: Technical Specification (ТЗ)
    tz_file = COURSEWORK_DIR / "00-tz.md"
    if tz_file.exists():
        add_structural_heading(doc, "ДОДАТОК А\nТехнічне завдання на курсову роботу", page_break=True)
        parse_markdown_body(doc, tz_file.read_text(encoding="utf-8"), chapter_num=6, skip_top_h1=True)

    # 8. Appendices B, C, D: Key Source Code Listings
    listings = [
        ("ДОДАТОК Б\nЛістинг математичного рушія (math_engine.py)", ROOT / "apps" / "api" / "app" / "services" / "math_engine.py"),
        ("ДОДАТОК В\nЛістинг API обробки метрик та інжесту (metrics.py)", ROOT / "apps" / "api" / "app" / "api" / "v1" / "metrics.py"),
        ("ДОДАТОК Г\nЛістинг компонента візуалізації часових рядів (TimeseriesWidget.tsx)", ROOT / "apps" / "web" / "src" / "components" / "widgets" / "TimeseriesWidget.tsx"),
    ]
    for title, src_path in listings:
        if src_path.exists():
            add_structural_heading(doc, title, page_break=True)
            for line in src_path.read_text(encoding="utf-8").splitlines():
                p_c = doc.add_paragraph()
                p_c.alignment = WD_ALIGN_PARAGRAPH.LEFT
                p_c.paragraph_format.first_line_indent = Cm(0)
                p_c.paragraph_format.line_spacing = 1.0
                r = p_c.add_run(line)
                r.font.name = "Courier New"
                r.font.size = Pt(9.5)

    doc.save(str(OUTPUT_DOCX))
    print(f"Generated: {OUTPUT_DOCX} ({OUTPUT_DOCX.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
