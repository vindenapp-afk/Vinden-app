"""PPTX adapter tests --- fixture decks generated in-memory with python-pptx."""
import io
from datetime import datetime, timezone

import pytest
from pptx import Presentation
from pptx.util import Inches

from app.vinden.pdf_adapter import NoExtractableText, UnsupportedFormat
from app.vinden.pptx_adapter import extract_pptx

PPTX_CT = "application/vnd.openxmlformats-officedocument.presentationml.presentation"

SLIDE_BODY = (
    "Quarterly growth strategy: expand the verification pipeline to new "
    "sources and double weekly active creators through community loops."
)


def _make_pptx(
    slides: list[tuple[str, str]],
    author: str | None = "Deck Author",
    notes: str | None = None,
) -> bytes:
    prs = Presentation()
    blank = prs.slide_layouts[6]
    for title, body in slides:
        slide = prs.slides.add_slide(blank)
        box = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(8), Inches(2))
        box.text_frame.text = f"{title}\n{body}"
        if notes:
            slide.notes_slide.notes_text_frame.text = notes
    core = prs.core_properties
    core.author = author or ""
    core.created = datetime(2026, 1, 5, tzinfo=timezone.utc)
    core.modified = datetime(2026, 3, 1, tzinfo=timezone.utc)
    core.title = "Growth Deck"
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def test_extracts_meta_slides_and_notes():
    data = _make_pptx(
        [("Vision", SLIDE_BODY), ("Roadmap", SLIDE_BODY)],
        notes="Presenter: emphasize retention numbers.",
    )
    meta, text = extract_pptx(data, PPTX_CT)
    assert meta.author == "Deck Author"
    assert meta.title == "Growth Deck"
    assert meta.page_count == 2
    assert meta.created and meta.created.startswith("2026-01-05")
    assert "[Slide 1]" in text
    assert "Roadmap" in text
    assert "[Speaker notes] Presenter: emphasize retention numbers." in text


def test_authorless_deck_has_none_author():
    data = _make_pptx([("T", SLIDE_BODY)], author=None)
    meta, _text = extract_pptx(data, PPTX_CT)
    assert meta.author is None


def test_wrong_content_type_rejected():
    with pytest.raises(UnsupportedFormat):
        extract_pptx(b"anything", "application/pdf")


def test_corrupt_bytes_rejected():
    with pytest.raises(NoExtractableText):
        extract_pptx(b"not a zip archive at all", PPTX_CT)


def test_near_empty_deck_rejected():
    data = _make_pptx([("Hi", "ok")])
    with pytest.raises(NoExtractableText):
        extract_pptx(data, PPTX_CT)
