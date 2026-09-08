import io

import pytest

from app.resume.extractor import (
    NoExtractableText,
    UnsupportedFormat,
    extract_text,
)

DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF_TYPE = "application/pdf"


def _make_docx(text: str) -> bytes:
    import docx

    document = docx.Document()
    for line in text.split("\n"):
        document.add_paragraph(line)
    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


def _make_pdf(text: str) -> bytes:
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 800
    for line in text.split("\n"):
        c.drawString(72, y, line)
        y -= 14
    c.save()
    return buf.getvalue()


LONG_TEXT = (
    "Senior Backend Engineer with 6 years building distributed systems in "
    "Python, TypeScript, PostgreSQL and Redis. Led migration to Kubernetes and "
    "designed event-driven pipelines with Kafka. AWS certified solutions architect."
)


def test_docx_extraction_returns_text():
    data = _make_docx(LONG_TEXT)
    out = extract_text(data, DOCX_TYPE)
    assert "python" in out.lower()
    assert "postgresql" in out.lower()


def test_pdf_extraction_returns_text():
    data = _make_pdf(LONG_TEXT)
    out = extract_text(data, PDF_TYPE)
    assert "backend" in out.lower()


def test_legacy_doc_is_unsupported():
    with pytest.raises(UnsupportedFormat):
        extract_text(b"\xd0\xcf\x11\xe0", "application/msword")


def test_empty_docx_raises_no_extractable_text():
    data = _make_docx("hi")
    with pytest.raises(NoExtractableText):
        extract_text(data, DOCX_TYPE)


def test_content_type_with_charset_suffix_is_handled():
    data = _make_docx(LONG_TEXT)
    out = extract_text(data, f"{DOCX_TYPE}; charset=utf-8")
    assert len(out) >= 200
