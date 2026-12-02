# Explore video catalog

900 new distinct YouTube links: 100 in each of nine underlying catalog categories.
The original 88 entries remain to preserve scheduled videos and removals.
The existing eight-card main Explore layout is unchanged; this expansion does not add category cards.

New links were discovered from public YouTube search metadata and their titles and
creator names checked with YouTube oEmbed on December 2, 2026. Recorded public view
counts determine descending order. These are snapshot counts, not downloads or a
claim to be the globally highest-viewed videos. Unknown counts appear last.

Selection restricts results to named fitness/mindfulness creator channels, rejects
music videos, children's content, irrelevant results and sensational claims, and
reserves filter coverage before filling remaining slots by views. Filter tags are
derived conservatively from source titles, not merely from search queries. Existing
account-specific hiding/removal and scheduling behavior remains in place.

Metadata verification does not mean every full session was watched or that videos
will remain playable in every country. Availability, embedding and creator content
can change. Playback/device testing has not been performed in this source-only task.

`candidates.json`, `verified.json`, `selected-review-manifest.json`, `summary.json`
and `metadata/` retain the curation evidence. The two scripts under `scripts/` are
manual development utilities; they are not called by the app. No API key, paid
service, video hosting, or runtime search was introduced.
