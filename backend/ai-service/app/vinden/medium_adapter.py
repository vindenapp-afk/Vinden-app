"""Medium adapter (Research.md "Medium", Sections A/B/E/F/I).

Medium is the most anti-bot-aggressive source Vinden touches: datacenter IPs
get 429s or login redirects after a handful of requests. So instead of one
channel there are THREE, tried in order, each degrading the evidence a little:

1. `?format=json` --- the undocumented internal endpoint. Richest payload
   (author id + name, createdAt/updatedAt in ms, tags, publication, reading
   time, claps, `isPaywalled`, full paragraph list). Body is XSSI-guarded with
   a `])}while(1);</x>` prefix that must be stripped before parsing.
2. HTML + JSON-LD --- the article page's `application/ld+json` `Article` block
   plus Open Graph meta. Loses claps/reading-time, keeps author + dates.
3. RSS --- `medium.com/feed/@handle`, matched to the post by slug. Last resort:
   author (`dc:creator`), `pubDate`, and the excerpt/full body Medium chooses
   to syndicate.

All three are anonymous GETs; no OAuth, no login, no headless browser (§I: the
JSON endpoint is reachable over plain HTTP once the prefix is stripped).

Only when all three fail is the post terminal-`medium_post_not_accessible`.
Paywalled member-only stories are NOT an error --- they truncate to ~500 words,
which the response flags via `is_paywalled` so Nest can score the thin evidence
honestly rather than pretending it read the whole article. Vinden never tries
to get behind the paywall.
"""
import json
import re
from html import unescape
from html.parser import HTMLParser
from xml.etree import ElementTree

import httpx

from ..config import settings
from .schemas import MediumMeta

# A descriptive UA (Research §H: identify the crawler rather than impersonate a
# browser) --- Medium's robots.txt permits public article paths.
USER_AGENT = "HatchVinden/1.0 (+https://hatch.co.in; verification bot)"

# Medium reserves these first path segments, so `medium.com/<seg>/<slug>` is
# only a publication post when <seg> is not one of them (§B).
RESERVED_SEGMENTS = {
    "feed",
    "tag",
    "tags",
    "m",
    "me",
    "search",
    "about",
    "business",
    "creators",
    "jobs",
    "membership",
    "partner-program",
    "policy",
    "settings",
    "topics",
    "_",
}

# Below this the article is not worth scoring --- matches the PDF adapter's bar.
MIN_TEXT_CHARS = 200

_USER_POST_RE = re.compile(
    r"^https?://(?:www\.)?medium\.com/@(?P<handle>[A-Za-z0-9_.\-]+)/(?P<slug>[^/?#]+)"
)
_SUBDOMAIN_POST_RE = re.compile(
    r"^https?://(?P<handle>[A-Za-z0-9\-]+)\.medium\.com/(?P<slug>[^/?#]+)"
)
_PUBLICATION_POST_RE = re.compile(
    r"^https?://(?:www\.)?medium\.com/(?P<pub>[A-Za-z0-9_\-]+)/(?P<slug>[^/?#]+)"
)


class InvalidMediumUrl(Exception):
    """Not a medium.com article URL (profile-only, custom domain, or garbage)."""


class MediumNotAccessible(Exception):
    """Every channel failed --- blocked, deleted, or never public."""


class MediumNoText(Exception):
    """Reached the post but there is nothing substantial to score."""


class ParsedMediumUrl:
    """Normalized article coordinates + the canonical URL to fetch."""

    def __init__(self, canonical: str, slug: str, handle: str | None, publication: str | None):
        self.canonical = canonical
        self.slug = slug
        self.handle = handle
        self.publication = publication

    def __eq__(self, other: object) -> bool:  # test ergonomics
        return isinstance(other, ParsedMediumUrl) and self.__dict__ == other.__dict__

    def __repr__(self) -> str:
        return f"ParsedMediumUrl({self.__dict__})"


def parse_medium_url(url: str) -> ParsedMediumUrl:
    """-> ParsedMediumUrl. Raises InvalidMediumUrl.

    A *custom domain* Medium publication (`blog.example.com/post`) is
    deliberately rejected: Research treats those as generic live websites, a
    different adapter with different ownership arms.
    """
    raw = (url or "").strip()

    m = _USER_POST_RE.match(raw)
    if m:
        handle, slug = m.group("handle"), m.group("slug")
        return ParsedMediumUrl(
            f"https://medium.com/@{handle}/{slug}", slug, handle, None
        )

    m = _SUBDOMAIN_POST_RE.match(raw)
    if m and m.group("handle") not in {"www", "help", "policy"}:
        handle, slug = m.group("handle"), m.group("slug")
        return ParsedMediumUrl(
            f"https://{handle}.medium.com/{slug}", slug, handle, None
        )

    m = _PUBLICATION_POST_RE.match(raw)
    if m and m.group("pub") not in RESERVED_SEGMENTS and not m.group("pub").startswith("@"):
        pub, slug = m.group("pub"), m.group("slug")
        return ParsedMediumUrl(f"https://medium.com/{pub}/{slug}", slug, None, pub)

    raise InvalidMediumUrl()


async def fetch_medium_post(parsed: ParsedMediumUrl) -> tuple[MediumMeta, str]:
    """Run the three-channel chain. Returns (meta, body_text).

    Raises MediumNotAccessible when no channel produced a post, MediumNoText
    when one did but the readable body is too thin to score.
    """
    async with httpx.AsyncClient(
        timeout=settings.http_timeout_s,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
    ) as client:
        result = await _try_json(client, parsed)
        if result is None:
            result = await _try_html(client, parsed)
        if result is None:
            result = await _try_rss(client, parsed)

    if result is None:
        raise MediumNotAccessible()

    meta, text = result
    text = text.strip()
    if len(text) < MIN_TEXT_CHARS:
        raise MediumNoText()

    meta.word_count = len(text.split())
    meta.outbound_links = _dedupe(meta.outbound_links)[:50]
    return meta, text


# ---- Channel 1: ?format=json --------------------------------------------


def strip_xssi(body: str) -> str:
    """Medium guards its JSON with an XSSI prefix (`])}while(1);</x>` today,
    `)]}while(1);` historically). Rather than hardcode either spelling, cut to
    the first brace --- both prefixes are brace-free."""
    idx = body.find("{")
    return body[idx:] if idx != -1 else body


async def _try_json(
    client: httpx.AsyncClient, parsed: ParsedMediumUrl
) -> tuple[MediumMeta, str] | None:
    try:
        resp = await client.get(parsed.canonical, params={"format": "json"})
    except httpx.HTTPError:
        return None
    # 429 / 403 = the datacenter-IP block Research §I warns about: fall through
    # to HTML rather than retrying into a harder block.
    if resp.status_code != 200:
        return None

    try:
        payload = json.loads(strip_xssi(resp.text))
    except (json.JSONDecodeError, ValueError):
        return None

    value = (((payload or {}).get("payload") or {}).get("value")) or {}
    if not isinstance(value, dict) or not value:
        return None

    content = value.get("content") or {}
    body_model = content.get("bodyModel") or {}
    paragraphs = body_model.get("paragraphs") or []
    if not isinstance(paragraphs, list):
        paragraphs = []

    texts: list[str] = []
    links: list[str] = []
    for p in paragraphs:
        if not isinstance(p, dict):
            continue
        t = p.get("text")
        if isinstance(t, str) and t.strip():
            texts.append(t.strip())
        # Paragraph markups carry inline anchors --- the cross-source arm.
        for mk in p.get("markups") or []:
            if isinstance(mk, dict) and isinstance(mk.get("href"), str):
                links.append(mk["href"])

    virtuals = value.get("virtuals") or {}
    creator = value.get("creator") or payload.get("payload", {}).get("references", {}).get(
        "User", {}
    )
    author_name, author_handle = _creator_identity(creator, parsed)

    meta = MediumMeta(
        post_id=value.get("id"),
        title=content.get("title") or value.get("title"),
        subtitle=content.get("subtitle"),
        author_name=author_name,
        author_handle=author_handle,
        author_url=f"https://medium.com/@{author_handle}" if author_handle else None,
        publication=parsed.publication,
        created_at=_ms_to_iso(value.get("createdAt") or value.get("firstPublishedAt")),
        updated_at=_ms_to_iso(value.get("updatedAt") or value.get("latestPublishedAt")),
        tags=_tag_names(virtuals.get("tags")),
        reading_time_minutes=_as_float(virtuals.get("readingTime")),
        claps=_as_int(virtuals.get("totalClapCount")),
        is_paywalled=bool(virtuals.get("isLockedPreviewOnly") or value.get("isLocked")),
        outbound_links=links,
        channel="json",
    )
    return meta, "\n\n".join(texts)


def _creator_identity(creator: object, parsed: ParsedMediumUrl) -> tuple[str | None, str | None]:
    """The creator object moves between payload shapes; accept either, and fall
    back to the handle already in the URL."""
    name = None
    handle = parsed.handle
    if isinstance(creator, dict):
        # `references.User` is keyed by user id --- unwrap a single entry.
        if creator and all(isinstance(v, dict) for v in creator.values()) and "name" not in creator:
            creator = next(iter(creator.values()), {})
        if isinstance(creator, dict):
            name = _clean(creator.get("name"))
            handle = _clean(creator.get("username")) or handle
    return name, handle


# ---- Channel 2: HTML + JSON-LD ------------------------------------------


class _ArticleHtmlParser(HTMLParser):
    """Minimal stdlib scrape: JSON-LD blocks, `<meta>` pairs, anchor hrefs, and
    visible text outside script/style/nav. No BeautifulSoup dependency."""

    SKIP = {"script", "style", "nav", "header", "footer", "noscript", "svg"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ld_blocks: list[str] = []
        self.metas: dict[str, str] = {}
        self.links: list[str] = []
        self.text_parts: list[str] = []
        self._skip_depth = 0
        self._in_ld = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: (v or "") for k, v in attrs}
        if tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._in_ld = True
        if tag in self.SKIP:
            self._skip_depth += 1
        if tag == "meta":
            key = a.get("property") or a.get("name")
            if key and a.get("content"):
                self.metas.setdefault(key.lower(), a["content"])
        if tag == "a" and a.get("href", "").startswith("http"):
            self.links.append(a["href"])

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self._in_ld:
            self._in_ld = False
        if tag in self.SKIP and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._in_ld:
            self.ld_blocks.append(data)
            return
        if self._skip_depth == 0 and data.strip():
            self.text_parts.append(data.strip())


async def _try_html(
    client: httpx.AsyncClient, parsed: ParsedMediumUrl
) -> tuple[MediumMeta, str] | None:
    try:
        resp = await client.get(parsed.canonical)
    except httpx.HTTPError:
        return None
    if resp.status_code != 200 or not resp.text:
        return None

    p = _ArticleHtmlParser()
    try:
        p.feed(resp.text)
    except Exception:
        return None

    article = _first_article_ld(p.ld_blocks)
    author = article.get("author") if isinstance(article.get("author"), dict) else {}
    author_url = _clean(author.get("url")) or _clean(p.metas.get("article:author"))

    meta = MediumMeta(
        post_id=None,
        title=_clean(article.get("headline")) or _clean(p.metas.get("og:title")),
        subtitle=_clean(p.metas.get("og:description") or p.metas.get("description")),
        author_name=_clean(author.get("name")) or _clean(p.metas.get("author")),
        author_handle=_handle_from_url(author_url) or parsed.handle,
        author_url=author_url,
        publication=parsed.publication or _clean(p.metas.get("og:site_name")),
        created_at=_clean(article.get("datePublished"))
        or _clean(p.metas.get("article:published_time")),
        updated_at=_clean(article.get("dateModified"))
        or _clean(p.metas.get("article:modified_time")),
        tags=_csv_tags(p.metas.get("article:tag") or p.metas.get("keywords")),
        reading_time_minutes=None,
        claps=None,
        # The HTML of a member-only story carries the paywall marker in meta.
        is_paywalled="member-only" in (p.metas.get("og:description") or "").lower(),
        outbound_links=p.links,
        channel="html",
    )
    return meta, "\n".join(p.text_parts)


def _first_article_ld(blocks: list[str]) -> dict:
    """First `Article`/`NewsArticle`/`BlogPosting` node across all JSON-LD
    blocks (a page may ship several, and `@graph` wraps them)."""
    wanted = {"article", "newsarticle", "blogposting"}
    for raw in blocks:
        try:
            data = json.loads(raw.strip())
        except (json.JSONDecodeError, ValueError):
            continue
        for node in _iter_ld_nodes(data):
            t = node.get("@type")
            types = [t] if isinstance(t, str) else (t if isinstance(t, list) else [])
            if any(isinstance(x, str) and x.lower() in wanted for x in types):
                return node
    return {}


def _iter_ld_nodes(data: object):
    if isinstance(data, dict):
        if "@graph" in data and isinstance(data["@graph"], list):
            for n in data["@graph"]:
                yield from _iter_ld_nodes(n)
        yield data
    elif isinstance(data, list):
        for n in data:
            yield from _iter_ld_nodes(n)


# ---- Channel 3: RSS ------------------------------------------------------


async def _try_rss(
    client: httpx.AsyncClient, parsed: ParsedMediumUrl
) -> tuple[MediumMeta, str] | None:
    feed_url = (
        f"https://medium.com/feed/@{parsed.handle}"
        if parsed.handle
        else f"https://medium.com/feed/{parsed.publication}"
    )
    try:
        resp = await client.get(feed_url)
    except httpx.HTTPError:
        return None
    if resp.status_code != 200 or not resp.text:
        return None

    try:
        root = ElementTree.fromstring(resp.text)
    except ElementTree.ParseError:
        return None

    ns = {
        "dc": "http://purl.org/dc/elements/1.1/",
        "content": "http://purl.org/rss/1.0/modules/content/",
    }
    for item in root.iter("item"):
        link = (item.findtext("link") or "").strip()
        # The feed carries tracking params; slug-match rather than URL-equality.
        if parsed.slug not in link:
            continue
        html_body = item.findtext("content:encoded", default="", namespaces=ns) or (
            item.findtext("description") or ""
        )
        text, links = _strip_html(html_body)
        meta = MediumMeta(
            post_id=None,
            title=_clean(item.findtext("title")),
            subtitle=None,
            author_name=_clean(item.findtext("dc:creator", namespaces=ns)),
            author_handle=parsed.handle,
            author_url=f"https://medium.com/@{parsed.handle}" if parsed.handle else None,
            publication=parsed.publication,
            created_at=_clean(item.findtext("pubDate")),
            # RSS carries publication time only --- no update time, so the
            # revision-gap activity arm simply goes unscored on this channel.
            updated_at=None,
            tags=[c.text.strip() for c in item.findall("category") if (c.text or "").strip()],
            reading_time_minutes=None,
            claps=None,
            is_paywalled=False,
            outbound_links=links,
            channel="rss",
        )
        return meta, text
    return None


_TAG_RE = re.compile(r"<[^>]+>")
_HREF_RE = re.compile(r'href=["\'](https?://[^"\']+)["\']', re.IGNORECASE)


def _strip_html(html: str) -> tuple[str, list[str]]:
    links = _HREF_RE.findall(html or "")
    text = unescape(_TAG_RE.sub(" ", html or ""))
    return re.sub(r"\s+", " ", text).strip(), links


# ---- Small helpers -------------------------------------------------------


def _clean(value: object) -> str | None:
    if value is None:
        return None
    s = str(value).strip()
    return s or None


def _ms_to_iso(ms: object) -> str | None:
    """Medium's internal timestamps are Unix milliseconds."""
    try:
        v = int(ms)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    if v <= 0:
        return None
    from datetime import datetime, timezone

    return datetime.fromtimestamp(v / 1000, tz=timezone.utc).isoformat()


def _tag_names(tags: object) -> list[str]:
    out: list[str] = []
    if isinstance(tags, list):
        for t in tags:
            if isinstance(t, dict):
                name = _clean(t.get("name") or t.get("slug"))
            else:
                name = _clean(t)
            if name:
                out.append(name)
    return out[:20]


def _csv_tags(raw: str | None) -> list[str]:
    if not raw:
        return []
    return [p.strip() for p in raw.split(",") if p.strip()][:20]


def _handle_from_url(url: str | None) -> str | None:
    if not url:
        return None
    m = re.search(r"medium\.com/@([A-Za-z0-9_.\-]+)", url)
    return m.group(1) if m else None


def _as_int(v: object) -> int | None:
    try:
        return int(v)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _as_float(v: object) -> float | None:
    try:
        return round(float(v), 2)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def _dedupe(values: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for v in values:
        if v not in seen:
            seen.add(v)
            out.append(v)
    return out
