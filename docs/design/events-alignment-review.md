# Events design alignment

Reviewed 2026-10-03 against `C:\Users\ASUS\Downloads\hatch all\Hatch_03_Events_Jobs\Events` and `Filter\Filter`.

## Implemented

- Discover and My Events headers, status chips, type dropdown, search, horizontal Hatch/Community event rails, View All, filter results, empty illustration and recommended events.
- Category, event type, price and community filter sheets, draft selection, dismissal, Reset/Apply and clear-filter count. API-backed filters update the list query; search matches titles in loaded pages.
- Square poster cards, rounded corners, title/date, actual attendance count, View Event/Attending and options.
- Detail header/share, poster, title, date/calendar and venue rows, attendee count/seats and attendee list, author/community links, expandable description, language/duration/category/type/price, speakers/tags, numbered guidelines and Events bottom navigation.
- RSVP with optimistic rollback and retry; withdrawal confirmation; save/unsave; report with reasons/details; host/admin edit, cancellation confirmation and draft publishing.
- New event and edit reuse the Community event form, with date/time, image upload, category, event type, free/paid, validation and draft saving. Editing retains additional speakers and existing poster media, and refreshes community cards and discovery sections.
- Event date/time labels use the event timezone when supplied. RSVP changes invalidate the attendee list as well as event detail and lists.

## Verification

Mobile typecheck, all 77 frontend regression tests, frontend production build, and Expo web/Android exports pass. The Community browser regression also passed after the shared create/edit form changes. Android was compiled without an emulator; Expo Go device behavior is not claimed tested.

Browser fixture flows passed at 360px, 393px and 1280px desktop widths. Checks cover the filter query parameters, search/empty state, recommendations, Discover/View All/My Events, detail, failed RSVP rollback/retry, attendees, calendar download, save/report, withdrawal, failed edit preserving input/retry, preserving additional speakers, cancelled button state, permission denial, standalone creation/draft/publish. Fixtures intercept all API writes and never change real events. Screenshots and request logs are in `.local/shots/event-alignment/`.

A real local-backend login/reload/Events navigation check passed with zero HTTP 401 responses and zero JavaScript page errors; screenshot `.local/shots/events-live.png`.

## Remaining reference differences

Inter is the approved Graphik substitute. Browser screenshots omit the native status and safe-area bars. This pass does not certify every element within 3pt of the exports.

The event DTO supplies a poster media ID but no public image URL or media lookup endpoint. The UI renders a supplied `posterUrl`; current responses use a title/date poster fallback. Reference poster artwork is used only in intercepted browser fixtures. List cards also lack attendee-avatar previews, creator and community names, so they show actual counts rather than invented people. Detail uses actual attendee previews; speaker photos are unavailable.

Filter enums differ from the reference (for example Workshop/AMA instead of Webinar/Meetup), and the backend accepts one value per filter group. Sheets use supported choices and single selections. The community picker lists joined communities. Rails group currently loaded API pages; Load more fetches additional pages. Title search applies to loaded pages because the API has no search parameter.

Calendar export downloads an ICS file on web; native shares calendar text without adding a calendar permission/dependency. Meeting links use the real URL and a location icon rather than assuming Google Meet. Date entry uses the existing explicit local-time sheet. Speaker editing exposes the first speaker and preserves additional existing speakers. The API has no payment collection; Paid is an event label only.

Backend source remains unchanged. Jobs, Work and Profile were outside this pass.




The final empty-state image sizing correction was visually checked again at all three widths, with screenshots captured after image loading. The rebuilt web and Android bundles and mobile typecheck also pass.
