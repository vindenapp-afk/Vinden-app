"""Dribbble adapter tests --- URL grammar + the profile-grid channel
(respx-mocked).

The thing under test is not "can we scrape a page" but "can we tell whether
this shot belongs to this person". Dribbble WAF-blocks shot pages, so that
question is answered entirely from the owner's profile grid, and the three
outcomes (found / scanned-everything-and-absent / ran-out-of-pages) must stay
distinguishable --- conflating the last two would accuse honest users with deep
back-catalogues of claiming someone else's work.
"""
import asyncio

import httpx
import pytest
import respx

from app.vinden.dribbble_adapter import (
    DribbbleNoText,
    DribbbleProfileNotAccessible,
    InvalidDribbbleProfileUrl,
    InvalidDribbbleUrl,
    _ProfileHtmlParser,
    fetch_dribbble,
    parse_profile_url,
    parse_shot_url,
    resolve_short_url,
)

SHOT_ID = "27582993"
SLUG = "Qonsul-Business-consulting-Website"
TITLE = "Qonsul - Business consulting Website"
TAGS = "branding consulting landing page ui uidesign web website"
BIO = (
    "Nizam is a product designer building considered interfaces for early-stage "
    "teams, mostly around fintech dashboards and consulting sites."
)


# ---- fixtures ------------------------------------------------------------


def _shot_li(shot_id: str, slug: str, title: str, tags: str = TAGS) -> str:
    """Mirrors Dribbble's real grid markup, nested <li class="shot-action">
    included --- that nesting is exactly what the parser's depth tracking has
    to survive."""
    return f"""
<li id="screenshot-{shot_id}" data-thumbnail-id="{shot_id}"
    class="shot-thumbnail js-thumbnail shot-thumbnail-container">
  <div class="js-thumbnail-base shot-thumbnail-base dribbble-shot">
    <figure class="shot-thumbnail-placeholder">
      <noscript><img src="https://cdn.dribbble.com/x.png" alt="{title} {tags}"></noscript>
      <img alt="{title} {tags}" src="https://cdn.dribbble.com/x.png">
    </figure>
    <a class="shot-thumbnail-link dribbble-link js-shot-link"
       data-shot-thumbnail-link="{shot_id}" href="/shots/{shot_id}-{slug}">
      <span class="accessibility-text">View {title}</span>
    </a>
    <div class="shot-thumbnail-overlay">
      <div class="shot-thumbnail-overlay-content">
        <div class="shot-title">
          {title}
        </div>
        <ul class="js-dribbble-shot-actions shot-actions-container">
          <li class="shot-action"><a title="Get in touch" href="#">Message</a></li>
          <li class="shot-action"><a title="Save shot" href="#">Save</a></li>
        </ul>
      </div>
    </div>
  </div>
</li>"""


def _profile_html(shots: list[tuple[str, str, str]], name: str = "Nizam") -> str:
    grid = "\n".join(_shot_li(i, s, t) for i, s, t in shots)
    return f"""<!doctype html><html><head>
<meta property="og:type" content="profile" />
<meta property="og:title" content="{name}" />
<meta property="og:url" content="https://dribbble.com/nizamuddin" />
<meta name="twitter:creator" content="@nizam_designs" />
<meta name="description" content="{name} | {BIO} | Connect with them on Dribbble; the global community for designers and creative professionals." />
</head><body><ol class="shots-grid">{grid}</ol></body></html>"""


def _profile_route(pages: dict[int, str]):
    """Serve page N of the profile; anything past the dict is an empty grid."""

    def handler(request: httpx.Request) -> httpx.Response:
        page = int(request.url.params.get("page", 1))
        return httpx.Response(200, text=pages.get(page, _profile_html([])))

    return handler


def _waf_challenge(request: httpx.Request) -> httpx.Response:
    """AWS WAF Bot Control's actual response: 202, empty body, action header."""
    return httpx.Response(202, text="", headers={"x-amzn-waf-action": "challenge"})


def _block_shot_page() -> None:
    respx.get(host="dribbble.com", path__startswith="/shots/").mock(
        side_effect=_waf_challenge
    )


ONE_PAGE = {1: _profile_html([(SHOT_ID, SLUG, TITLE)])}


# ---- URL grammar (Research §B) ------------------------------------------


@pytest.mark.parametrize(
    "url,shot_id,slug",
    [
        (f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}", SHOT_ID, SLUG),
        (f"https://www.dribbble.com/shots/{SHOT_ID}-{SLUG}", SHOT_ID, SLUG),
        (f"https://dribbble.com/shots/{SHOT_ID}", SHOT_ID, None),
        (f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}?utm_source=x", SHOT_ID, SLUG),
    ],
)
def test_parse_shot_url_valid(url, shot_id, slug):
    parsed = parse_shot_url(url)
    assert parsed.id == shot_id
    assert parsed.slug == slug


@pytest.mark.parametrize(
    "url",
    [
        "https://dribbble.com/nizamuddin",  # a profile, not a shot
        "https://dribbble.com/shots/not-a-number",
        "https://behance.net/gallery/123/x",
        "",
    ],
)
def test_parse_shot_url_rejects(url):
    with pytest.raises(InvalidDribbbleUrl):
        parse_shot_url(url)


@pytest.mark.parametrize(
    "url,username",
    [
        ("https://dribbble.com/nizamuddin", "nizamuddin"),
        ("https://dribbble.com/nizamuddin/about", "nizamuddin"),
        ("https://www.dribbble.com/nizamuddin/", "nizamuddin"),
        ("nizamuddin", "nizamuddin"),  # bare handle
    ],
)
def test_parse_profile_url_valid(url, username):
    assert parse_profile_url(url).username == username


@pytest.mark.parametrize(
    "url",
    [
        f"https://dribbble.com/shots/{SHOT_ID}",  # reserved segment
        "https://dribbble.com/designers",
        "shots",
        "https://example.com/nizamuddin",
        "",
    ],
)
def test_parse_profile_url_rejects(url):
    with pytest.raises(InvalidDribbbleProfileUrl):
        parse_profile_url(url)


# ---- grid parsing --------------------------------------------------------


def test_parser_extracts_title_and_tags_from_the_grid():
    p = _ProfileHtmlParser()
    p.feed(_profile_html([(SHOT_ID, SLUG, TITLE)]))

    assert len(p.shots) == 1
    shot = p.shots[0]
    assert shot["id"] == SHOT_ID
    assert shot["slug"] == SLUG
    # The clean title comes from .shot-title, not the mangled URL slug.
    assert shot["title"] == TITLE
    # The alt is "{title} {tags}" --- the title prefix must not leak into tags.
    assert "qonsul" not in shot["tags"]
    assert shot["tags"][:3] == ["branding", "consulting", "landing"]


def test_parser_survives_the_nested_action_list_items():
    """Each shot <li> contains more <li>s. Losing depth tracking would end the
    shot record early and drop its title."""
    p = _ProfileHtmlParser()
    p.feed(_profile_html([("1", "a", "Alpha"), ("2", "b", "Beta")]))

    assert [s["id"] for s in p.shots] == ["1", "2"]
    assert [s["title"] for s in p.shots] == ["Alpha", "Beta"]


# ---- ownership: is the shot on the profile? -----------------------------


@respx.mock
def test_shot_found_on_profile_is_the_ownership_signal():
    respx.get(host="dribbble.com", path="/nizamuddin").mock(
        side_effect=_profile_route(ONE_PAGE)
    )
    _block_shot_page()

    profile, shot, text = asyncio.run(
        fetch_dribbble(
            parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
            parse_profile_url("https://dribbble.com/nizamuddin"),
        )
    )

    assert shot.listed_on_profile is True
    assert shot.title == TITLE
    assert "branding" in shot.tags
    assert profile.display_name == "Nizam"
    assert profile.username == "nizamuddin"
    assert profile.twitter_handle == "@nizam_designs"
    # Bio keeps the designer's words and drops Dribbble's boilerplate + the
    # duplicated name prefix.
    assert profile.bio == BIO
    assert "Connect with them on Dribbble" not in text


@respx.mock
def test_absent_after_scanning_the_whole_portfolio_is_a_real_denial():
    respx.get(host="dribbble.com", path="/nizamuddin").mock(
        side_effect=_profile_route({1: _profile_html([("999", "other", "Someone Else")])})
    )
    _block_shot_page()

    profile, shot, _ = asyncio.run(
        fetch_dribbble(
            parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
            parse_profile_url("nizamuddin"),
        )
    )

    assert shot.listed_on_profile is False
    # Page 2 came back empty ⇒ we saw everything ⇒ the shot really isn't theirs.
    assert profile.reached_end is True


@respx.mock
def test_running_out_of_pages_is_inconclusive_not_a_denial():
    """A designer with a deep back-catalogue must not be accused of theft just
    because the shot sits past our page budget."""
    full = {n: _profile_html([(f"90{n}", "x", f"Shot {n}")]) for n in range(1, 9)}
    respx.get(host="dribbble.com", path="/nizamuddin").mock(side_effect=_profile_route(full))
    _block_shot_page()

    profile, shot, _ = asyncio.run(
        fetch_dribbble(
            parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
            parse_profile_url("nizamuddin"),
        )
    )

    assert shot.listed_on_profile is False
    assert profile.reached_end is False
    assert profile.pages_scanned == 5  # MAX_PROFILE_PAGES, then it gave up


@respx.mock
def test_shot_found_on_a_later_page():
    pages = {
        1: _profile_html([("111", "a", "Older One")]),
        2: _profile_html([(SHOT_ID, SLUG, TITLE)]),
    }
    respx.get(host="dribbble.com", path="/nizamuddin").mock(side_effect=_profile_route(pages))
    _block_shot_page()

    profile, shot, _ = asyncio.run(
        fetch_dribbble(
            parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
            parse_profile_url("nizamuddin"),
        )
    )

    assert shot.listed_on_profile is True
    assert profile.pages_scanned == 2
    assert profile.shots_seen == 2


# ---- failure modes -------------------------------------------------------


@respx.mock
def test_profile_404_is_terminal():
    respx.get(host="dribbble.com", path="/nizamuddin").mock(return_value=httpx.Response(404))
    _block_shot_page()

    with pytest.raises(DribbbleProfileNotAccessible):
        asyncio.run(
            fetch_dribbble(
                parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
                parse_profile_url("nizamuddin"),
            )
        )


@respx.mock
def test_waf_challenge_on_the_profile_is_terminal():
    """202 + empty body + x-amzn-waf-action is a challenge, not a good page ---
    treating it as HTML would silently produce an empty report."""
    respx.get(host="dribbble.com", path="/nizamuddin").mock(side_effect=_waf_challenge)
    _block_shot_page()

    with pytest.raises(DribbbleProfileNotAccessible):
        asyncio.run(
            fetch_dribbble(
                parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
                parse_profile_url("nizamuddin"),
            )
        )


@respx.mock
def test_waf_challenge_on_the_shot_page_is_NOT_terminal():
    """The expected everyday case: the shot page is blocked and the profile
    carries the whole report anyway."""
    respx.get(host="dribbble.com", path="/nizamuddin").mock(
        side_effect=_profile_route(ONE_PAGE)
    )
    _block_shot_page()

    _, shot, _ = asyncio.run(
        fetch_dribbble(
            parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
            parse_profile_url("nizamuddin"),
        )
    )

    assert shot.channel == "profile"
    assert shot.description is None
    assert shot.listed_on_profile is True


@respx.mock
def test_a_readable_shot_page_upgrades_the_report():
    """If Dribbble ever drops the WAF rule this path lights up on its own."""
    respx.get(host="dribbble.com", path="/nizamuddin").mock(
        side_effect=_profile_route(ONE_PAGE)
    )
    respx.get(host="dribbble.com", path__startswith="/shots/").mock(
        return_value=httpx.Response(
            200,
            text="""<html><head>
            <meta property="og:title" content="Qonsul - Business consulting Website" />
            <meta property="og:description" content="A consulting site built around trust signals." />
            <meta property="article:published_time" content="2026-07-01T10:00:00Z" />
            <meta property="article:tag" content="ui, branding" />
            </head><body></body></html>""",
        )
    )

    _, shot, _ = asyncio.run(
        fetch_dribbble(
            parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"),
            parse_profile_url("nizamuddin"),
        )
    )

    assert shot.channel == "shot_page"
    assert shot.description == "A consulting site built around trust signals."
    assert shot.published_at == "2026-07-01T10:00:00Z"


@respx.mock
def test_empty_profile_with_nothing_readable_raises_no_text():
    bare = '<html><head><meta property="og:url" content="https://dribbble.com/x" /></head><body></body></html>'
    respx.get(host="dribbble.com", path="/x").mock(return_value=httpx.Response(200, text=bare))
    _block_shot_page()

    with pytest.raises(DribbbleNoText):
        asyncio.run(
            fetch_dribbble(
                parse_shot_url(f"https://dribbble.com/shots/{SHOT_ID}"),
                parse_profile_url("x"),
            )
        )


# ---- drbl.in shortener (Research §B) ------------------------------------


@respx.mock
def test_short_url_resolves_to_the_canonical_shot():
    target = f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"
    respx.get("https://drbl.in/abcd").mock(
        return_value=httpx.Response(302, headers={"location": target})
    )

    assert asyncio.run(resolve_short_url("https://drbl.in/abcd")) == target


@respx.mock
def test_non_short_url_passes_through_untouched():
    url = f"https://dribbble.com/shots/{SHOT_ID}-{SLUG}"
    assert asyncio.run(resolve_short_url(url)) == url
