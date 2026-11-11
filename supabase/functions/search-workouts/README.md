# Explore Workouts setup

Enable YouTube Data API v3 in a Google Cloud project. Create a server-side API key restricted to that API, set it as the Supabase secret `YOUTUBE_API_KEY`, and deploy `search-workouts` with JWT verification enabled. Never place the key in an EXPO_PUBLIC variable.

The source includes per-instance throttling and a five-minute metadata cache. Before public rollout, configure durable gateway rate limiting and Google Cloud quota alerts; per-instance limits alone are not a global quota control. Search is not paywalled. Video playback opens the original YouTube watch page, preserving creator attribution and YouTube controls.

Search uses default relevance, 25 results per page, then fetches actual durations and views from videos.list. Duration buckets filter loaded results; Load more retrieves further matches. Other filters are creator-metadata search hints, not verified exercise labels. Options within a group use YouTube's OR operator; different groups refine search. The YouTube fallback opens the query but does not enforce precise duration buckets.

Filter taxonomy references reviewed November 11, 2026:
- Yoga Alliance: https://yogaalliance.org/what-is-yoga/
- ACE stretching: https://contentcdn.eacefitness.com/assets/education-resources/lifestyle/fitfacts/pdfs/fitfacts/itemid_2682.pdf
- NHS Pilates: https://www.nhs.uk/live-well/exercise/pilates-and-yoga/pilates-for-beginners/
- NHS running: https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/
- Zumba formats: https://www.zumba.com/en-US/sitemap/trainings-by-type
- YouTube search parameters: https://developers.google.com/youtube/v3/docs/search/list
- Video metadata: https://developers.google.com/youtube/v3/docs/videos/list

The filter selection is a product design based on these references, not an endorsement or a medical suitability assessment. No native dependency was added. Source changes can load in an existing development client; live in-app results require the deployed function and key.
