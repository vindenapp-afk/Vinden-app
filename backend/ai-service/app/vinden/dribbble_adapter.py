"""Dribbble adapter (Research.md "Dribbble", Sections A/B/C/E/I).

READ THIS FIRST --- the shot page is NOT the source of evidence.

Research §I predicted "simple HTTP GET requests typically return content
without needing JS". A live check on 2026-08-03 disproved that: every request
to `dribbble.com/shots/*` comes back

    HTTP/1.1 202 Accepted
    x-amzn-waf-action: challenge
    Content-Length: 0

for *every* user agent (browser strings, Twitterbot, our own). Dribbble puts
`/shots/*` and `/search/*` behind AWS WAF Bot Control, which answers with a
JavaScript challenge no server-side HTTP client can pass. `robots.txt` happily
ALLOWS `/shots/{id}-{slug}`, so this is a bot-management wall, not a policy
one --- and Vinden does not try to climb it. Solving the challenge would be
circumventing an access control, which is out of bounds no matter how
convenient.

What DOES serve anonymously (200, full server-rendered HTML, no challenge):

    /{username}          --- the designer's profile + their shot grid
    /{username}?page=N   --- 25 shots per page
    /robots.txt, /sitemap.xml

So the profile page is the channel, and it turns out to be *better* evidence
than the byline Research §C2 assumed. Each shot in the grid is emitted as

    <li data-thumbnail-id="27475441" ...>
      <img alt="{title} {tag} {tag} ...">
      <a class="shot-thumbnail-link" href="/shots/27475441-{slug}">
      <div class="shot-title">{title}</div>

which gives the title and tags per shot AND --- the part that matters ---
proves the claimed shot is published under the claimed account. A byline can
be read off anyone's shot; presence in someone's own grid cannot. That is
Research §G's fraud vector #1 ("attacker pastes a stolen shot URL") closed.

The shot page is still attempted first, so this adapter lights up with the
richer description/timestamps the moment Dribbble drops the WAF rule --- it
just never fails the verification when the challenge comes back.
"""
import re
from html.parser import HTMLParser

import httpx

from ..config import settings
from .schemas import DribbbleProfile, DribbbleShot

# Research §H: identify the crawler rather than impersonate a browser. Verified
# to be served identically to a Chrome UA on profile pages.
USER_AGENT = "HatchVinden/1.0 (+https://hatch.co.in; verification bot)"

# The grid is 25 shots per page. Five pages covers the 125 most recent shots,
# which is the whole portfolio for the overwhelming majority of designers and a
# bounded ~1.5MB of fetching for the rest.
MAX_PROFILE_PAGES = 5

# Dribbble is a VISUAL medium (§E) --- a title plus tags is a legitimate,
# complete shot. The PDF/Medium 200-char floor would reject nearly every real
# shot, so the bar here is only "something to read at all".
MIN_TEXT_CHARS = 40

# `dribbble.com/{first}` is only a profile when {first} is not a system route.
RESERVED_USERNAMES = {
    "shots",
    "search",
    "tags",
    "jobs",
    "designers",
    "teams",
    "stories",
    "blog",
    "about",
    "pro",
    "resources",
    "learn",
    "hiring",
    "signup",
    "session",
    "sessions",
    "account",
    "settings",
    "following",
    "followers",
    "goods",
    "marketplace",
    "playbooks",
    "courses",
    "talent",
    "advertise",
    "colors",
    "uploads",
    "messages",
    "sitemap",
    "robots.txt",
}

_SHOT_URL_RE = re.compile(
    r"^https?://(?:www\.)?dribbble\.com/shots/(?P<id>\d+)(?:-(?P<slug>[^/?#]+))?"
)
_SHOT_PATH_RE = re.compile(r"^/shots/(?P<id>\d+)(?:-(?P<slug>[^/?#]+))?")
_SHORT_URL_RE = re.compile(r"^https?://drbl\.in/(?P<token>[A-Za-z0-9]+)")
_PROFILE_URL_RE = re.compile(
    r"^https?://(?:www\.)?dribbble\.com/(?P<username>[A-Za-z0-9_.\-]+)(?:/about)?/?(?:[?#].*)?$"
)

# Dribbble appends this to every profile <meta description>; it is boilerplate
# about Dribbble, not about the designer, and must not reach the scorer.
_BIO_BOILERPLATE_RE = re.compile(
    r"\s*\|?\s*Connect with (?:them|him|her) on Dribbble.*$", re.IGNORECASE | re.DOTALL
)


class InvalidDribbbleUrl(Exception):
    """Not a dribbble.com shot URL."""


class InvalidDribbbleProfileUrl(Exception):
    """Not a dribbble.com profile URL."""


class DribbbleProfileNotAccessible(Exception):
    """The profile page could not be read --- 404, deleted, or blocked."""


class DribbbleNoText(Exception):
    """Reached the profile but there is nothing readable to score."""


class ParsedShotUrl:
    """Normalized shot coordinates."""

    def __init__(self, shot_id: str, slug: str | None):
        self.id = shot_id
        self.slug = slug
        self.canonical = (
            f"https://dribbble.com/shots/{shot_id}-{slug}"
            if slug
            else f"https://dribbble.com/shots/{shot_id}"
        )

    def __eq__(self, other: object) -> bool:  # test ergonomics
        return isinstance(other, ParsedShotUrl) and self.__dict__ == other.__dict__

    def __repr__(self) -> str:
        return f"ParsedShotUrl({self.__dict__})"


class ParsedProfileUrl:
    def __init__(self, username: str):
        self.username = username
        self.canonical = f"https://dribbble.com/{username}"

    def __eq__(self, other: object) -> bool:
        return isinstance(other, ParsedProfileUrl) and self.__dict__ == other.__dict__

    def __repr__(self) -> str:
        return f"ParsedProfileUrl({self.__dict__})"


def parse_shot_url(url: str) -> ParsedShotUrl:
    """-> ParsedShotUrl. Raises InvalidDribbbleUrl.

    The slug is optional: `/shots/1234567` and `/shots/1234567-Some-Title` are
    both valid and the numeric id is what identifies the shot (§B).
    """
    raw = (url or "").strip()
    m = _SHOT_URL_RE.match(raw)
    if not m:
        raise InvalidDribbbleUrl()
    return ParsedShotUrl(m.group("id"), m.group("slug"))


def parse_profile_url(url: str) -> ParsedProfileUrl:
    """-> ParsedProfileUrl. Raises InvalidDribbbleProfileUrl.

    Accepts a bare username too, so "nizamuddin" and
    "https://dribbble.com/nizamuddin/about" both land on the same profile.
    """
    raw = (url or "").strip()
    if raw and "/" not in raw and ":" not in raw and "." not in raw:
        if raw.lower() in RESERVED_USERNAMES:
            raise InvalidDribbbleProfileUrl()
        return ParsedProfileUrl(raw)

    m = _PROFILE_URL_RE.match(raw)
    if not m:
        raise InvalidDribbbleProfileUrl()
    username = m.group("username")
    if username.lower() in RESERVED_USERNAMES:
        raise InvalidDribbbleProfileUrl()
    return ParsedProfileUrl(username)


async def resolve_short_url(url: str) -> str:
    """`drbl.in/abcd` -> the canonical shot URL it redirects to (§B).

    Only the redirect Location is read, so this costs one request and never
    touches the WAF-challenged shot page itself. Returns the input unchanged
    when it is not a shortener or the redirect cannot be followed.
    """
    if not _SHORT_URL_RE.match((url or "").strip()):
        return url
    try:
        async with httpx.AsyncClient(
            timeout=settings.http_timeout_s,
            follow_redirects=False,
            headers={"User-Agent": USER_AGENT},
        ) as client:
            resp = await client.get(url.strip())
        location = resp.headers.get("location")
        return location if location else url
    except httpx.HTTPError:
        return url


async def fetch_dribbble(
    shot: ParsedShotUrl, profile: ParsedProfileUrl
) -> tuple[DribbbleProfile, DribbbleShot, str]:
    """Run the profile scan (+ best-effort shot page). Returns
    (profile_meta, shot_meta, text_for_scoring).

    Raises DribbbleProfileNotAccessible when the profile itself cannot be read
    --- the only terminal condition, since the profile is the whole evidence
    base --- and DribbbleNoText when it is readable but empty.
    """
    async with httpx.AsyncClient(
        timeout=settings.http_timeout_s,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
    ) as client:
        metas: dict[str, str] = {}
        matched: dict | None = None
        shots_seen = 0
        pages_scanned = 0
        reached_end = False

        for page in range(1, MAX_PROFILE_PAGES + 1):
            html = await _get_profile_page(client, profile.username, page)
            if html is None:
                # Page 1 unreachable = no evidence at all. A later page failing
                # just ends the scan with what we already have.
                if page == 1:
                    raise DribbbleProfileNotAccessible()
                break

            parser = _ProfileHtmlParser()
            try:
                parser.feed(html)
            except Exception:
                if page == 1:
                    raise DribbbleProfileNotAccessible()
                break

            pages_scanned = page
            if page == 1:
                metas = parser.metas
            if not parser.shots:
                # An empty grid means we ran off the end of the portfolio, so a
                # miss from here on is a real "not theirs", not a budget miss.
                reached_end = True
                break

            shots_seen += len(parser.shots)
            matched = next((s for s in parser.shots if s["id"] == shot.id), None)
            if matched:
                break
        # Falling out of the loop without `reached_end` means the page budget
        # ran out first --- "not found" is then inconclusive, not a denial.

        rich = await _try_shot_page(client, shot)

    profile_meta = _profile_meta(metas, profile, shots_seen, pages_scanned, reached_end)

    title = (matched or {}).get("title") or (rich or {}).get("title") or _title_from_slug(shot.slug)
    tags = _dedupe(list((matched or {}).get("tags") or []) + list((rich or {}).get("tags") or []))
    description = (rich or {}).get("description")

    shot_meta = DribbbleShot(
        id=shot.id,
        slug=shot.slug,
        url=shot.canonical,
        title=title,
        description=description,
        tags=tags[:20],
        published_at=(rich or {}).get("published_at"),
        listed_on_profile=matched is not None,
        channel="shot_page" if rich else "profile",
    )

    # §E: a shot's scoreable text is its title, its tags, whatever description
    # survived, and the designer's own bio --- all of it thin by nature.
    text = "\n".join(
        p
        for p in [
            title,
            description,
            " ".join(tags) if tags else None,
            profile_meta.bio,
        ]
        if p
    ).strip()
    if len(text) < MIN_TEXT_CHARS:
        raise DribbbleNoText()

    return profile_meta, shot_meta, text


async def _get_profile_page(
    client: httpx.AsyncClient, username: str, page: int
) -> str | None:
    url = f"https://dribbble.com/{username}"
    params = {"page": page} if page > 1 else None
    try:
        resp = await client.get(url, params=params)
    except httpx.HTTPError:
        return None
    if resp.status_code != 200 or not resp.text:
        return None
    if _is_waf_challenge(resp):
        return None
    return resp.text


def _is_waf_challenge(resp: httpx.Response) -> bool:
    """AWS WAF Bot Control answers with 202 + an empty body + this header."""
    return bool(resp.headers.get("x-amzn-waf-action")) or (
        resp.status_code == 202 and not resp.text.strip()
    )


async def _try_shot_page(client: httpx.AsyncClient, shot: ParsedShotUrl) -> dict | None:
    """The rich channel: description, tags and datePublished straight from the
    shot page. Currently always blocked by the WAF challenge, which is why this
    returns None instead of raising --- the profile scan carries the report on
    its own, and this upgrades it for free if the block ever lifts."""
    try:
        resp = await client.get(shot.canonical)
    except httpx.HTTPError:
        return None
    if resp.status_code != 200 or not resp.text.strip() or _is_waf_challenge(resp):
        return None

    parser = _ShotHtmlParser()
    try:
        parser.feed(resp.text)
    except Exception:
        return None

    metas = parser.metas
    return {
        "title": _clean(metas.get("og:title")),
        "description": _clean(metas.get("og:description") or metas.get("description")),
        "tags": _csv_tags(metas.get("article:tag") or metas.get("keywords")),
        "published_at": _clean(metas.get("article:published_time")),
    }


def _profile_meta(
    metas: dict[str, str],
    profile: ParsedProfileUrl,
    shots_seen: int,
    pages_scanned: int,
    reached_end: bool,
) -> DribbbleProfile:
    og_url = _clean(metas.get("og:url"))
    return DribbbleProfile(
        # og:url carries the canonical capitalization of the handle, which the
        # user-typed URL often gets wrong ("orizon" vs "Orizon").
        username=_username_from_url(og_url) or profile.username,
        display_name=_clean(metas.get("og:title")),
        profile_url=og_url or profile.canonical,
        bio=_bio(metas.get("description"), _clean(metas.get("og:title"))),
        twitter_handle=_clean(metas.get("twitter:creator")),
        shots_seen=shots_seen,
        pages_scanned=pages_scanned,
        reached_end=reached_end,
    )


def _bio(raw: str | None, display_name: str | None) -> str | None:
    """Profile <meta description> is "{name} | {bio} | Connect with them on
    Dribbble; ...". Strip both the name prefix and the Dribbble boilerplate so
    only the designer's own words are scored."""
    text = _clean(raw)
    if not text:
        return None
    text = _BIO_BOILERPLATE_RE.sub("", text).strip(" |")
    if display_name and text.lower().startswith(display_name.lower()):
        text = text[len(display_name) :].strip(" |")
    return text or None


# ---- HTML parsing --------------------------------------------------------


class _ProfileHtmlParser(HTMLParser):
    """Pulls `<meta>` pairs and the shot grid out of a profile page. Each shot
    is an `<li data-thumbnail-id>` holding an `<img alt="{title} {tags...}">`,
    a `/shots/{id}-{slug}` link, and a `<div class="shot-title">`."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.metas: dict[str, str] = {}
        self.shots: list[dict] = []
        self._cur: dict | None = None
        self._li_depth = 0
        self._in_title = False
        self._title_div_depth = 0
        self._title_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: (v or "") for k, v in attrs}

        if tag == "meta":
            key = a.get("property") or a.get("name")
            if key and a.get("content"):
                self.metas.setdefault(key.lower(), a["content"])
            return

        if tag == "li":
            shot_id = a.get("data-thumbnail-id")
            if shot_id and self._cur is None:
                self._cur = {"id": shot_id, "slug": None, "title": None, "alt": None}
                self._li_depth = 1
            elif self._cur is not None:
                self._li_depth += 1
            return

        if self._cur is None:
            return

        if tag == "img" and a.get("alt") and not self._cur["alt"]:
            self._cur["alt"] = a["alt"]
        elif tag == "a" and not self._cur["slug"]:
            m = _SHOT_PATH_RE.match(a.get("href", ""))
            if m and m.group("id") == self._cur["id"]:
                self._cur["slug"] = m.group("slug")
        elif tag == "div":
            if self._in_title:
                self._title_div_depth += 1
            elif "shot-title" in a.get("class", "").split():
                self._in_title = True
                self._title_div_depth = 0
                self._title_parts = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "div" and self._in_title:
            if self._title_div_depth > 0:
                self._title_div_depth -= 1
            else:
                self._in_title = False
                if self._cur is not None:
                    self._cur["title"] = _collapse(" ".join(self._title_parts))
            return

        if tag == "li" and self._cur is not None:
            self._li_depth -= 1
            if self._li_depth <= 0:
                self._finish()

    def handle_data(self, data: str) -> None:
        if self._in_title and data.strip():
            self._title_parts.append(data.strip())

    def _finish(self) -> None:
        cur = self._cur
        self._cur = None
        self._li_depth = 0
        self._in_title = False
        if not cur:
            return
        title = cur["title"] or _title_from_slug(cur["slug"])
        self.shots.append(
            {
                "id": cur["id"],
                "slug": cur["slug"],
                "title": title,
                "tags": _tags_from_alt(cur["alt"], title),
            }
        )


class _ShotHtmlParser(HTMLParser):
    """`<meta>` pairs only --- everything the shot page would give us that the
    profile grid does not is in Open Graph."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.metas: dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "meta":
            return
        a = {k: (v or "") for k, v in attrs}
        key = a.get("property") or a.get("name")
        if key and a.get("content"):
            self.metas.setdefault(key.lower(), a["content"])


# ---- Small helpers -------------------------------------------------------


def _tags_from_alt(alt: str | None, title: str | None) -> list[str]:
    """The thumbnail alt is "{title} {tag} {tag} ...". Dropping the title
    prefix leaves the tags.

    Dribbble flattens multi-word tags into that string ("landing page" arrives
    as two tokens), so these come back as a token bag rather than exact tag
    names --- good enough as topic evidence, which is all §E asks of them.
    """
    text = _collapse(alt or "")
    if not text:
        return []
    prefix = _collapse(title or "")
    if prefix and text.lower().startswith(prefix.lower()):
        text = text[len(prefix) :]
    return _dedupe([t for t in text.lower().split() if len(t) > 1])[:20]


def _title_from_slug(slug: str | None) -> str | None:
    if not slug:
        return None
    return _collapse(slug.replace("-", " ")) or None


def _username_from_url(url: str | None) -> str | None:
    if not url:
        return None
    m = re.search(r"dribbble\.com/([A-Za-z0-9_.\-]+)", url)
    if not m or m.group(1).lower() in RESERVED_USERNAMES:
        return None
    return m.group(1)


def _csv_tags(raw: str | None) -> list[str]:
    if not raw:
        return []
    return [p.strip() for p in raw.split(",") if p.strip()][:20]


def _clean(value: object) -> str | None:
    if value is None:
        return None
    s = str(value).strip()
    return s or None


def _collapse(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def _dedupe(values: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for v in values:
        if v not in seen:
            seen.add(v)
            out.append(v)
    return out
