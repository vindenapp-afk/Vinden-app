"""Medium adapter tests --- URL grammar + the three-channel fallback chain
(respx-mocked). The chain is the whole point of the adapter: Medium blocks
datacenter IPs, so each channel has to degrade into the next rather than fail.
"""
import asyncio
import json

import httpx
import pytest
import respx

from app.vinden.medium_adapter import (
    InvalidMediumUrl,
    MediumNoText,
    MediumNotAccessible,
    fetch_medium_post,
    parse_medium_url,
    strip_xssi,
)

SLUG = "image-processing-in-nodejs-174f39336153"
BODY = (
    "Building a resilient ingestion pipeline in Rust taught me more about backpressure "
    "than any book did. We started with a naive channel per worker and watched the "
    "queue depth explode under load. The fix was a bounded channel plus an explicit "
    "shed policy, which kept p99 latency flat while throughput doubled. "
) * 4


# ---- URL grammar (Research §B) ------------------------------------------


@pytest.mark.parametrize(
    "url,canonical,handle,pub",
    [
        (
            f"https://medium.com/@harshjha/{SLUG}",
            f"https://medium.com/@harshjha/{SLUG}",
            "harshjha",
            None,
        ),
        (
            f"https://www.medium.com/@harshjha/{SLUG}?source=rss",
            f"https://medium.com/@harshjha/{SLUG}",
            "harshjha",
            None,
        ),
        (
            f"https://harshjha.medium.com/{SLUG}",
            f"https://harshjha.medium.com/{SLUG}",
            "harshjha",
            None,
        ),
        (
            f"https://medium.com/better-programming/{SLUG}",
            f"https://medium.com/better-programming/{SLUG}",
            None,
            "better-programming",
        ),
    ],
)
def test_parse_medium_url_valid(url, canonical, handle, pub):
    parsed = parse_medium_url(url)
    assert parsed.canonical == canonical
    assert parsed.slug == SLUG
    assert parsed.handle == handle
    assert parsed.publication == pub


@pytest.mark.parametrize(
    "url",
    [
        "https://medium.com/@harshjha",  # profile, not an article
        "https://medium.com/tag/rust",  # reserved segment
        "https://medium.com/feed/@harshjha",  # feed, not an article
        "https://blog.example.com/my-post",  # custom domain -> live-website adapter
        "https://evil.com/@harshjha/post",
        "not a url",
        "",
    ],
)
def test_parse_medium_url_invalid(url):
    with pytest.raises(InvalidMediumUrl):
        parse_medium_url(url)


# ---- XSSI prefix ---------------------------------------------------------


@pytest.mark.parametrize(
    "raw",
    [
        '])}while(1);</x>{"success":true}',
        ')]}while(1);{"success":true}',
        '{"success":true}',
    ],
)
def test_strip_xssi_handles_both_prefix_spellings(raw):
    assert json.loads(strip_xssi(raw)) == {"success": True}


# ---- Channel 1: ?format=json --------------------------------------------


def _json_payload(paywalled: bool = False) -> str:
    payload = {
        "success": True,
        "payload": {
            "value": {
                "id": "174f39336153",
                "title": "Backpressure in Rust",
                "createdAt": 1751328000000,
                "updatedAt": 1753920000000,
                "creator": {"name": "Harsh Jha", "username": "harshjha"},
                "content": {
                    "subtitle": "What a bounded channel taught me",
                    "bodyModel": {
                        "paragraphs": [
                            {"type": 3, "text": "Backpressure in Rust"},
                            {
                                "type": 1,
                                "text": BODY,
                                "markups": [
                                    {"href": "https://github.com/harshjha/ingest"},
                                    {"type": 1},
                                ],
                            },
                        ]
                    },
                },
                "virtuals": {
                    "tags": [{"name": "Rust"}, {"name": "Backend"}],
                    "readingTime": 6.4,
                    "totalClapCount": 1200,
                    "isLockedPreviewOnly": paywalled,
                },
            }
        },
    }
    return "])}while(1);</x>" + json.dumps(payload)


@respx.mock
def test_json_channel_is_preferred_and_fully_populated():
    parsed = parse_medium_url(f"https://medium.com/@harshjha/{SLUG}")
    route = respx.get(parsed.canonical, params={"format": "json"}).mock(
        return_value=httpx.Response(200, text=_json_payload())
    )

    meta, text = asyncio.run(fetch_medium_post(parsed))

    assert route.called
    assert meta.channel == "json"
    assert meta.title == "Backpressure in Rust"
    assert meta.subtitle == "What a bounded channel taught me"
    assert meta.author_name == "Harsh Jha"
    assert meta.author_handle == "harshjha"
    assert meta.author_url == "https://medium.com/@harshjha"
    assert meta.tags == ["Rust", "Backend"]
    assert meta.reading_time_minutes == 6.4
    assert meta.claps == 1200
    assert meta.is_paywalled is False
    assert meta.created_at.startswith("2025-07-01")
    assert meta.updated_at.startswith("2025-07-31")
    # Inline anchors feed Nest's cross-source arm; non-link markups are dropped.
    assert meta.outbound_links == ["https://github.com/harshjha/ingest"]
    assert meta.word_count > 50
    assert "backpressure" in text.lower()


@respx.mock
def test_paywalled_story_is_flagged_not_rejected():
    parsed = parse_medium_url(f"https://medium.com/@harshjha/{SLUG}")
    respx.get(parsed.canonical, params={"format": "json"}).mock(
        return_value=httpx.Response(200, text=_json_payload(paywalled=True))
    )
    meta, _ = asyncio.run(fetch_medium_post(parsed))
    assert meta.is_paywalled is True


# ---- Channel 2: HTML + JSON-LD ------------------------------------------


HTML_PAGE = """
<html><head>
<meta property="og:title" content="Backpressure in Rust">
<meta property="og:description" content="What a bounded channel taught me">
<meta property="article:tag" content="Rust, Backend">
<script type="application/ld+json">
{"@type":"NewsArticle","headline":"Backpressure in Rust",
 "datePublished":"2026-07-01T00:00:00Z","dateModified":"2026-07-31T00:00:00Z",
 "author":{"@type":"Person","name":"Harsh Jha","url":"https://medium.com/@harshjha"}}
</script>
</head><body>
<nav>Sign in Get started</nav>
<article><p>__BODY__</p>
<a href="https://github.com/harshjha/ingest">the repo</a></article>
</body></html>
""".replace("__BODY__", BODY)


@respx.mock
def test_html_channel_takes_over_when_json_is_rate_limited():
    parsed = parse_medium_url(f"https://medium.com/@harshjha/{SLUG}")
    # The §I datacenter-IP block: JSON 429s, HTML still serves.
    respx.get(parsed.canonical, params={"format": "json"}).mock(
        return_value=httpx.Response(429, text="rate limited")
    )
    respx.get(parsed.canonical).mock(return_value=httpx.Response(200, text=HTML_PAGE))

    meta, text = asyncio.run(fetch_medium_post(parsed))

    assert meta.channel == "html"
    assert meta.title == "Backpressure in Rust"
    assert meta.author_name == "Harsh Jha"
    assert meta.author_handle == "harshjha"
    assert meta.created_at == "2026-07-01T00:00:00Z"
    assert meta.tags == ["Rust", "Backend"]
    assert "https://github.com/harshjha/ingest" in meta.outbound_links
    # Chrome/nav boilerplate is excluded from the scored body.
    assert "Get started" not in text
    assert "backpressure" in text.lower()


# ---- Channel 3: RSS ------------------------------------------------------


RSS_FEED = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<item>
  <title>Some other post</title>
  <link>https://medium.com/@harshjha/unrelated-abc123</link>
  <dc:creator>Harsh Jha</dc:creator>
  <content:encoded><![CDATA[<p>different article</p>]]></content:encoded>
</item>
<item>
  <title>Backpressure in Rust</title>
  <link>https://medium.com/@harshjha/__SLUG__?source=rss----abc</link>
  <dc:creator>Harsh Jha</dc:creator>
  <pubDate>Wed, 01 Jul 2026 00:00:00 GMT</pubDate>
  <category>Rust</category>
  <category>Backend</category>
  <content:encoded><![CDATA[<p>__BODY__</p>
    <a href="https://github.com/harshjha/ingest">repo</a>]]></content:encoded>
</item>
</channel></rss>
""".replace("__SLUG__", SLUG).replace("__BODY__", BODY)


@respx.mock
def test_rss_channel_is_the_last_resort_and_matches_by_slug():
    parsed = parse_medium_url(f"https://medium.com/@harshjha/{SLUG}")
    respx.get(parsed.canonical, params={"format": "json"}).mock(
        return_value=httpx.Response(403)
    )
    respx.get(parsed.canonical).mock(return_value=httpx.Response(403))
    respx.get("https://medium.com/feed/@harshjha").mock(
        return_value=httpx.Response(200, text=RSS_FEED)
    )

    meta, text = asyncio.run(fetch_medium_post(parsed))

    assert meta.channel == "rss"
    assert meta.title == "Backpressure in Rust"
    assert meta.author_name == "Harsh Jha"
    assert meta.tags == ["Rust", "Backend"]
    assert "https://github.com/harshjha/ingest" in meta.outbound_links
    # It picked the right <item> despite the feed's tracking params.
    assert "different article" not in text
    assert "backpressure" in text.lower()


# ---- Terminal outcomes ---------------------------------------------------


@respx.mock
def test_all_channels_blocked_is_terminal():
    parsed = parse_medium_url(f"https://medium.com/@harshjha/{SLUG}")
    respx.get(parsed.canonical, params={"format": "json"}).mock(
        return_value=httpx.Response(429)
    )
    respx.get(parsed.canonical).mock(return_value=httpx.Response(404))
    respx.get("https://medium.com/feed/@harshjha").mock(return_value=httpx.Response(404))

    with pytest.raises(MediumNotAccessible):
        asyncio.run(fetch_medium_post(parsed))


@respx.mock
def test_reachable_but_empty_body_is_no_text():
    parsed = parse_medium_url(f"https://medium.com/@harshjha/{SLUG}")
    payload = {
        "payload": {
            "value": {
                "id": "x",
                "content": {"bodyModel": {"paragraphs": [{"type": 3, "text": "Hi"}]}},
                "virtuals": {},
            }
        }
    }
    respx.get(parsed.canonical, params={"format": "json"}).mock(
        return_value=httpx.Response(200, text="])}while(1);</x>" + json.dumps(payload))
    )

    with pytest.raises(MediumNoText):
        asyncio.run(fetch_medium_post(parsed))


@respx.mock
def test_network_error_on_every_channel_is_terminal():
    parsed = parse_medium_url(f"https://harshjha.medium.com/{SLUG}")
    respx.get(parsed.canonical, params={"format": "json"}).mock(
        side_effect=httpx.ConnectError("boom")
    )
    respx.get(parsed.canonical).mock(side_effect=httpx.ConnectError("boom"))
    respx.get("https://medium.com/feed/@harshjha").mock(
        side_effect=httpx.ConnectError("boom")
    )

    with pytest.raises(MediumNotAccessible):
        asyncio.run(fetch_medium_post(parsed))
