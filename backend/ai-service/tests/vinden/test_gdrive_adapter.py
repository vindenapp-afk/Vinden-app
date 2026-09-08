"""Google Drive adapter tests --- URL parsing + metadata fetch (respx-mocked)."""
import asyncio

import httpx
import pytest
import respx

from app.config import settings
from app.vinden.gdrive_adapter import (
    InvalidGdriveUrl,
    export_pdf_url,
    fetch_drive_metadata,
    parse_gdrive_url,
)

FILE_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789"


@pytest.mark.parametrize(
    "url,expected",
    [
        (
            f"https://docs.google.com/document/d/{FILE_ID}/edit",
            ("document", FILE_ID),
        ),
        (
            f"https://docs.google.com/presentation/d/{FILE_ID}/edit#slide=id.p",
            ("presentation", FILE_ID),
        ),
        (f"https://docs.google.com/document/d/{FILE_ID}", ("document", FILE_ID)),
    ],
)
def test_parse_gdrive_url_valid(url, expected):
    assert parse_gdrive_url(url) == expected


@pytest.mark.parametrize(
    "url",
    [
        "https://docs.google.com/spreadsheets/d/abc123456789/edit",  # sheets: not in V1 cut
        "https://drive.google.com/file/d/abc123456789/view",
        "https://docs.google.com/document/d/short",  # id too short
        "https://evil.com/document/d/abc123456789",
        "not a url",
    ],
)
def test_parse_gdrive_url_invalid(url):
    with pytest.raises(InvalidGdriveUrl):
        parse_gdrive_url(url)


def test_export_pdf_url():
    assert export_pdf_url("document", "X") == "https://docs.google.com/document/d/X/export?format=pdf"


def test_fetch_metadata_without_key_returns_none(monkeypatch):
    monkeypatch.setattr(settings, "google_api_key", "")
    assert asyncio.run(fetch_drive_metadata(FILE_ID)) is None


@respx.mock
def test_fetch_metadata_returns_owner(monkeypatch):
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    respx.get(f"https://www.googleapis.com/drive/v3/files/{FILE_ID}").mock(
        return_value=httpx.Response(
            200,
            json={
                "name": "Q3 Strategy",
                "createdTime": "2026-01-05T10:00:00.000Z",
                "modifiedTime": "2026-03-01T09:00:00.000Z",
                "owners": [{"displayName": "Harsh Jha", "emailAddress": "h@example.com"}],
            },
        )
    )
    meta = asyncio.run(fetch_drive_metadata(FILE_ID))
    assert meta is not None
    assert meta.owner_display_name == "Harsh Jha"
    assert meta.owner_email == "h@example.com"
    assert meta.name == "Q3 Strategy"


@respx.mock
def test_fetch_metadata_non_public_returns_none(monkeypatch):
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    respx.get(f"https://www.googleapis.com/drive/v3/files/{FILE_ID}").mock(
        return_value=httpx.Response(404, json={"error": {"code": 404}})
    )
    assert asyncio.run(fetch_drive_metadata(FILE_ID)) is None
