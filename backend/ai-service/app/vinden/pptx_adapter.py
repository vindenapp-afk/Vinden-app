"""PPTX adapter: bytes -> metadata + text via python-pptx. Mirrors the PDF
adapter's contract so the whole downstream pipeline (classify / analyze /
score_skills / Nest scorePdf) is reused unchanged: `page_count` carries the
slide count. Legacy .ppt (binary) is a terminal 422 --- python-pptx reads the
OOXML format only."""
import io

from pptx import Presentation

from .pdf_adapter import NoExtractableText, UnsupportedFormat
from .schemas import PdfMeta

MIN_TEXT_CHARS = 100  # decks are sparser than documents

PPTX_TYPES = {
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}


def extract_pptx(data: bytes, content_type: str) -> tuple[PdfMeta, str]:
    """Returns (meta, text). Raises UnsupportedFormat / NoExtractableText."""
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct not in PPTX_TYPES:
        raise UnsupportedFormat(ct or "unknown")

    try:
        prs = Presentation(io.BytesIO(data))

        parts: list[str] = []
        for i, slide in enumerate(prs.slides, start=1):
            lines = [f"[Slide {i}]"]
            for shape in slide.shapes:
                if shape.has_text_frame and shape.text_frame.text.strip():
                    lines.append(shape.text_frame.text.strip())
            if slide.has_notes_slide:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    lines.append(f"[Speaker notes] {notes}")
            parts.append("\n".join(lines))
        text = "\n\n".join(parts).strip()

        core = prs.core_properties
        meta = PdfMeta(
            # author only --- last_modified_by often carries template noise
            # (python-pptx's default template literally says "Steve Canny").
            author=_clean(core.author),
            title=_clean(core.title),
            created=_date_str(core.created),
            modified=_date_str(core.modified),
            page_count=len(prs.slides),
        )
    except (UnsupportedFormat, NoExtractableText):
        raise
    except Exception:
        # Corrupt / non-OOXML bytes (e.g. a renamed legacy .ppt).
        raise NoExtractableText()

    if len(text) < MIN_TEXT_CHARS:
        raise NoExtractableText()
    return meta, text


def _clean(value) -> str | None:
    if not value:
        return None
    s = str(value).strip()
    return s or None


def _date_str(value) -> str | None:
    if not value:
        return None
    try:
        return value.isoformat()
    except (AttributeError, ValueError):
        return None
