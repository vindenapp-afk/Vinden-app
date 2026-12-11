"""bytes -> text extraction. PDF via pypdf, DOCX via python-docx. Legacy .doc and
scanned-image PDFs (too little text) are terminal failures (WS8.3)."""
import io


class UnsupportedFormat(Exception):
    """Legacy .doc or any non-PDF/DOCX content type."""


class NoExtractableText(Exception):
    """Empty / near-empty text --- e.g. a scanned-image PDF."""


MIN_TEXT_CHARS = 200

PDF_TYPES = {"application/pdf"}
DOCX_TYPES = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


def extract_text(data: bytes, content_type: str) -> str:
    ct = (content_type or "").split(";")[0].strip().lower()
    if ct in PDF_TYPES:
        reader = _extract_pdf
    elif ct in DOCX_TYPES:
        reader = _extract_docx
    else:
        raise UnsupportedFormat(ct or "unknown")

    try:
        text = reader(data)
    except Exception as exc:
        # A corrupt or truncated file is the user's file problem, not an outage:
        # answer like an empty document so the worker does not retry it.
        raise NoExtractableText() from exc

    text = text.strip()
    if len(text) < MIN_TEXT_CHARS:
        raise NoExtractableText()
    return text


def _extract_pdf(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    parts: list[str] = []
    for page in reader.pages:
        parts.append(page.extract_text() or "")
    return "\n".join(parts)


def _extract_docx(data: bytes) -> str:
    import docx

    document = docx.Document(io.BytesIO(data))
    return "\n".join(p.text for p in document.paragraphs)
