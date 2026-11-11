# Explore Workouts catalog

The first version contains 80 shortlisted YouTube videos: 10 each for Yoga, Stretch & Flex, Strength Training, Cardio, Running, Pilates, Zumba, and Calisthenics. The catalog lives in `src/data/curatedWorkouts.ts`; each entry's source is `https://www.youtube.com/watch?v=VIDEO_ID`.

## Source review

Researched November 11, 2026 using creator-published YouTube titles and descriptions. All 80 video IDs, creator names, and corresponding original titles were confirmed against YouTube's official oEmbed endpoint on that date. Display titles are concise editorial labels, not verbatim copies of every original title. No video files were downloaded or rehosted.

This is an initial metadata-based editorial shortlist. Full video viewing, instructor credential checks, exercise-demonstration quality review, and device playback verification have not been completed. Do not describe the list as clinically reviewed, certified, or objectively the best. Review these aspects before making such claims. One calisthenics entry has Spanish guidance and is labeled accordingly.

Selection balances foundational sessions, longer practices, targeted work, tutorials, and equipment options. Sources include Yoga With Adriene, Yoga with Kassandra, SarahBethYoga, Charlie Follows, Tom Merrick, Mady Morrison, FitnessBlender, Caroline Girvan, HASfit, Body Project, growwithjo, MadFit, Sunny Health & Fitness, The Running Channel, The Run Experience, IBX Running, Move With Nicole, Jessica Valant, Trifecta Pilates, Pilates & Fitness TV, Zumba, Zumba Sulu, Yiren Wang, We Keep Moving, TaNa ZUMBA, FitnessFAQs, Tom Peto Training, Hybrid Calisthenics, and Jéssica Martín Moreno.

## Behavior

- Search checks the title, creator, description, and tags within the selected category only. It never searches the wider YouTube catalog.
- Filters match any selected option within a group and combine different groups. Empty groups mean all. Only options represented in the current category appear, so unsupported choices are not advertised.
- Session length comes from a creator's advertised length and is approximate, not an exact playback duration. Unknown lengths remain null and are excluded when a duration filter is active. Boundary values belong to the following bucket: 20 minutes is in 20–30.
- Tags are conservative editorial classifications from source metadata; absent tags mean unclassified, not an assertion that a property is absent. Equipment filters describe matching equipment, not that the workout needs only that equipment. Mixed-equipment requirements are stated in descriptions.
- Thumbnail and Play occupy the left 40% of each card. Details occupy the remainder. Playback opens the original YouTube watch URL. Failed thumbnails retain a visible Play control.
- Browsing and filtering need no API key, backend, or new development build. Thumbnails and playback require internet access. There are no live search requests, view counts, or background video downloads.

## Maintenance

Recheck links and metadata periodically. Replace unavailable videos, preserve unique IDs, and keep at least 10 videos in each category. Review descriptions and tags when replacing a video. Prefer a useful range of formats over view count alone. A single creator's title or marketing claim is not independently verified exercise advice.
