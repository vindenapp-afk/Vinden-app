"""PDF adapter tests --- fixture PDFs generated in-memory with reportlab."""
import io

import pytest
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from app.vinden.pdf_adapter import (
    MIN_TEXT_CHARS,
    NoExtractableText,
    UnsupportedFormat,
    extract_pdf,
)

LONG_PARAGRAPH = (
    "This research report investigates the effects of asynchronous pipelines "
    "on verification latency in distributed systems. " * 5
)


def _make_pdf(pages: list[str], author: str | None = None, title: str | None = None) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    # reportlab defaults author to 'anonymous' --- blank it to model an authorless PDF.
    c.setAuthor(author or "")
    if title:
        c.setTitle(title)
    for page_text in pages:
        y = 750
        for line in page_text.split("\n"):
            # Naive wrap: reportlab drawString has no wrapping; chunk by 90 chars.
            for start in range(0, len(line), 90):
                c.drawString(40, y, line[start : start + 90])
                y -= 14
        c.showPage()
    c.save()
    return buf.getvalue()


def test_extracts_meta_and_text():
    data = _make_pdf(
        [LONG_PARAGRAPH, LONG_PARAGRAPH], author="A. Researcher", title="A Study"
    )
    meta, text = extract_pdf(data, "application/pdf")
    assert meta.author == "A. Researcher"
    assert meta.title == "A Study"
    assert meta.page_count == 2
    assert len(text) >= MIN_TEXT_CHARS
    assert "asynchronous pipelines" in text


def test_authorless_pdf_has_none_author():
    data = _make_pdf([LONG_PARAGRAPH])
    meta, _text = extract_pdf(data, "application/pdf")
    assert meta.author is None


def test_non_pdf_content_type_rejected():
    with pytest.raises(UnsupportedFormat):
        extract_pdf(b"%PDF-1.4 whatever", "application/msword")


def test_scanned_pdf_no_text_rejected():
    # A page with almost no text = a scanned-image PDF.
    data = _make_pdf(["x"])
    with pytest.raises(NoExtractableText):
        extract_pdf(data, "application/pdf")


def test_corrupt_bytes_rejected():
    with pytest.raises(NoExtractableText):
        extract_pdf(b"this is not a pdf at all", "application/pdf")
