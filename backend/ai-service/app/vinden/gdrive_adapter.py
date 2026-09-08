"""Google Docs/Slides adapter. Two anonymous-friendly channels:

1. OWNERSHIP --- Drive API `files.get` with the HATCH-OWNED API key (never user
   OAuth): for "anyone with link" files it returns the real file owner's
   display name (and sometimes email) + true created/modified times. No key
   configured, or the call failing, degrades gracefully to byline-only.
2. CONTENT --- the public export endpoint (`.../export?format=pdf`), a plain
   anonymous GET. The exported bytes ride the existing PDF pipeline.

A doc that is not link-shared fails both channels => terminal 422
`file_not_accessible` (the gdrive twin of `repo_not_accessible`)."""
import re

import httpx

from ..config import settings
from .schemas import DriveMeta

DRIVE_API = "https://www.googleapis.com/drive/v3/files"

_GDRIVE_URL_RE = re.compile(
    r"^https?://docs\.google\.com/(document|presentation)/d/([A-Za-z0-9_-]{10,})(?:/.*)?$"
)


class InvalidGdriveUrl(Exception):
    """Not a docs.google.com document/presentation URL."""


def parse_gdrive_url(url: str) -> tuple[str, str]:
    """-> (kind: 'document'|'presentation', file_id)."""
    m = _GDRIVE_URL_RE.match(url.strip())
    if not m:
        raise InvalidGdriveUrl()
    return m.group(1), m.group(2)


def export_pdf_url(kind: str, file_id: str) -> str:
    # Both kinds accept format=pdf; presentation also supports /export/pdf.
    return f"https://docs.google.com/{kind}/d/{file_id}/export?format=pdf"


async def fetch_drive_metadata(file_id: str) -> DriveMeta | None:
    """Owner + true timestamps via the platform API key. None => no key, file
    not public, or any API hiccup --- callers fall back to byline-only."""
    if not settings.google_api_key:
        return None
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_s) as client:
            resp = await client.get(
                f"{DRIVE_API}/{file_id}",
                params={
                    "key": settings.google_api_key,
                    "fields": "name,createdTime,modifiedTime,owners(displayName,emailAddress)",
                },
            )
        if resp.status_code != 200:
            return None
        data = resp.json()
        owners = data.get("owners") or []
        owner = owners[0] if owners and isinstance(owners[0], dict) else {}
        return DriveMeta(
            name=data.get("name"),
            created_time=data.get("createdTime"),
            modified_time=data.get("modifiedTime"),
            owner_display_name=owner.get("displayName"),
            owner_email=owner.get("emailAddress"),
        )
    except httpx.HTTPError:
        return None
