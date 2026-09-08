"""PDF adapter: bytes -> metadata + text via pypdf. Scanned/encrypted
documents (no extractable text) are terminal 422s --- V1 has no OCR.
Metadata dates are the PDF path's weak timeline signal."""
import io

from pypdf import PdfReader

from .schemas import PdfMeta


class UnsupportedFormat(Exception):
    """Non-PDF content type (V1 verifies application/pdf only)."""


class NoExtractableText(Exception):
    """Empty / near-empty text --- e.g. a scanned-image or encrypted PDF."""


MIN_TEXT_CHARS = 200

PDF_TYPES = {"application/pdf"}


def extract_pdf(data: bytes, content_type: str) -> tuple[PdfMeta, str]:
    """Returns (meta, text). Raises UnsupportedFormat / NoExtractableText."""
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct not in PDF_TYPES:
        raise UnsupportedFormat(ct or "unknown")

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            # Try the empty password (common for "print-protected" PDFs)...
            try:
                if not reader.decrypt(""):
                    raise NoExtractableText()
            except Exception:
                raise NoExtractableText()

        parts: list[str] = []
        for page in reader.pages:
            parts.append(page.extract_text() or "")
        text = "\n".join(parts).strip()

        info = reader.metadata
        meta = PdfMeta(
            author=_clean(info.author if info else None),
            title=_clean(info.title if info else None),
            created=_date_str(info.creation_date if info else None),
            modified=_date_str(info.modification_date if info else None),
            page_count=len(reader.pages),
        )
    except NoExtractableText:
        raise
    except Exception:
        # Corrupt / unparseable PDF bytes.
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
