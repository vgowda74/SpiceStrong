# Body-scan estimator alternatives
Research date: 2026-11-27. Source review and public primary-source research only. No personal photos uploaded, vendor contacted, account created, SDK installed or application executed.

Subsequent user choice: the body-scan source is now prepared for OpenAI through the dedicated `body-scan-openai` backend, pinned to `gpt-5.4-2026-03-05`. Both the first-photo check and final estimate use this route with no Anthropic fallback. Consent and saved-result provenance were updated. This source change has not been deployed or evaluated for accuracy; it does not establish the provider used by an already installed app. The historical findings below describe the initial research snapshot.

## SpiceStrong pipeline at the time of initial research

- `services/bodyScanAnalysisService.ts` sends JPEGs through `services/anthropicService.ts` / Supabase `anthropic-proxy` to **Claude Sonnet 4.6**, a general vision-language model. This is not a dedicated, locally validated body-composition estimator.
- Active automatic mode assigns four stills: front, first side, back, opposite side. `BodyScanScreen.tsx` resizes each image to width 1000, JPEG quality 0.8, and supplies available age, gender, height and weight. Front-photo preflight separately uses the same model with no profile data.
- Model checks orientation/outline visibility and returns a point, low/high bounds, qualitative confidence and visual descriptors. `resultValidation.ts` checks completeness, legal values and ordered bounds; it does not calibrate them against DXA. No independent segmentation/anthropometry-to-body-fat validation is evident in these files.
- Automatic results currently emphasize one rounded point and a visual-estimate caption. Low/high bounds remain in saved estimates and the legacy result UI; history's compact rows show points. The bounds/confidence are model-generated, not statistical accuracy intervals.
- Consent names Anthropic and explicitly describes the first-photo check followed by four-photo submission. A different vendor/capture/retention flow needs corresponding consent and data-handling changes.

A reported 18% and an expected 23% do not establish which is closer to a reference. Do not add five points, tune prompts toward 23%, average arbitrary providers, or select the result nearest an expectation.

## Integration candidates

| Service | What is actually offered | Can our four existing photos be reused? |
| --- | --- | --- |
| **Bodygram Platform** | Server REST API; required age, binary male/female field, height in mm, weight in g, front and right-side raw-base64 JPEGs; returns body-fat percentage and other outputs. Keep credentials server-side. [Endpoint contract](https://docs.bodygram.com/platform/endpoints) | Potentially two original photos, only if their actual poses and dimensions meet the protocol. Front A-pose requires arms about 25–35 degrees away; right-side feet together/arms down. JPEG <=3 MB and 720×1280 or 1080×1920. Our width-1000 API payloads are not compliant as-is; recapture/original-file evaluation is preferable to pretending resizing restores information. [Capture rules](https://docs.bodygram.com/platform/pose-guidelines) |
| **Spren** | Business body-composition SDK/API, explicitly advertises iOS, Android, React Native and Flutter support. Front+side capture. [Product](https://www.spren.com/business/body-composition), [developer portal](https://docs.spren.com/) | No public arbitrary-photo-upload body-composition endpoint was verified. Treat a partner-approved SDK capture as required until a specific contract confirms existing-image ingestion. |
| **Size Stream / MeThreeSixty** | iOS/Android scanning SDK plus results API; two-pose mobile experience and body-composition outputs. [Official integration description](https://www.sizestream.com/technology/api-sdk/) | Public pages describe vendor capture and retrieving processed scans, not arbitrary four-JPEG ingestion. Confirm exact SDK/model version and React Native bridge before choosing. |
| **Prism Labs; current Fit3D SNAP uses Prism** | Native iOS/Android/Web SDK guides capture of a **short rotation video**, uploads it, and exposes results via API. [Developer workflow](https://www.prismlabs.tech/developers), [Fit3D attribution](https://www.fit3d.com/clinical-partner-kit) | No: four stills do not replace the validated multi-frame rotation protocol. Requires a different capture experience/native integration. Distinguish current SNAP from legacy Fit3D scanning hardware. |
| **3DLOOK FitXpress** | Commercial two-photo SDK/API with body-fat output. [Official plans/integration](https://3dlook.ai/pricing/) | Vendor-guided capture is documented; arbitrary-photo ingestion was not verified. Public accuracy framework labels relevant clinical-support evidence as internal, not third-party/peer-reviewed. Circumference accuracy percentages are not body-fat accuracy. [Evidence boundary](https://3dlook.ai/content-hub/mobile-body-scanning-accuracy/) |

## Bodygram API pricing

Checked 2026-11-27: current official documentation offers five free scans on signup and directs customers to sales for additional usage. No current public dollar-per-scan rate or monthly minimum was verified. A production quote needs the expected scan volume, body-composition entitlement, minimum spend and overage terms. No account was created and no sales message was sent. [Official getting-started offer](https://docs.bodygram.com/platform).

## What primary validation actually establishes

All errors below are **body-fat percentage points**, not relative percent error. MAE is a mean absolute error, RMSE weights larger errors more heavily, bias is a signed average, and limits of agreement describe individual differences. High correlation or repeated identical readings is not proof of individual accuracy.

**Independent 2026 comparison, MeThreeSixty/Bodygram/ZOZO Fit:** 57 healthy adults, 30 men/27 women, mean age 28, BMI 18.8–32.2, 91% White; Bodygram had only 43 usable records. Same-day controlled tripod captures used two views for MeThreeSixty/Bodygram and twelve for ZOZO. All were repeatable, but none demonstrated mean equivalence within ±2 points of DXA. Full-text Table 3 reports:

| App | Mean bias (app minus DXA) | 95% agreement limits |
| --- | --- | --- |
| MeThreeSixty | -2.33 | -9.33 to +4.67 |
| Bodygram | -2.13 | -9.99 to +5.73 |
| ZOZO Fit | -1.47 | -7.35 to +4.41 |

These app-version results cannot establish today's commercial SDK accuracy. The abstract and full-text bias figures differ; the table's MeThreeSixty RMSE also appears inconsistent with its signed-error SD, so do not rank vendors using that RMSE figure. [Original paper, DOI 10.1016/j.clnesp.2026.103391](https://doi.org/10.1016/j.clnesp.2026.103391), [PubMed](https://pubmed.ncbi.nlm.nih.gov/42303133/).

**MeThreeSixty, 2023 peer-reviewed 4-compartment comparison:** 102 adults, 63 women/39 men, ages 18–75, front+side photos, fixed waist-height tripod about 1.8–2.1 m away. BF RMSE was 5.02–5.07 points with near-zero overall mean bias and roughly ±10-point agreement limits. Higher-fat participants, particularly women, showed underestimation. It tested developmental software against a rapid 4-compartment reference incorporating DXA and bioimpedance, not today's exact SDK. [Original study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10198803/).

**Prism, 2024 peer-reviewed study:** 131 adults, 73 men/58 women, mean age 33.7/BMI 27.3; healthy participants with several medical/body-altering conditions excluded. Tripod-mounted iPhones captured an A-pose rotation at about 1.7 m, not four photos. Two equations had MAE 3.4–3.5 points, RMSE 4.5, biases -0.2/+1.3, and agreement-band halfwidths around those biases of roughly 8.6–8.8 points despite group equivalence. These are not guaranteed error bounds. Funding included Prism; this is stronger evidence than unsupported vision prompting, not a guarantee for one user or a different deployed version. [Original study](https://www.frontiersin.org/journals/medicine/articles/10.3389/fmed.2024.1485450/full).

**Prism 2026 vendor report caution:** standard COCO2: n=273 DXA subset, MAE 3.96, RMSE 4.82, bias -0.99, limits -10.26 to +8.28. Its better advertised adaptive MAE 3.24 selects the correction using known DXA error; the report says automatic scan-only selection is still in development. This is not prospective proof of that advertised adaptive accuracy for a new user. [Vendor methods and tables](https://www.prismlabs.tech/white-papers/body-composition-dxa-alternative-2026).

**Spren 2024 vendor-hosted original report:** 84 subjects, 46 women/38 men; main analysis excludes five whose three DXA readings differed by >7 points. Remaining 79: age 23–78, BMI 17.4–48.5, mostly White, only two South Asian participants. The abstract reports MAE 2.6 points against the average of three DXA machines, while the table reports 2.67. Controlled captures, commercial authors and no journal/peer-review identification in this document limit interpretation. Numeric RMSE/agreement bounds were not verified from its text; do not substitute r=0.95 for them. Other studies linked as underlying methods do not automatically validate the current Spren SDK. [Official study index](https://help.spren.com/article/614-published-studies), [original report](https://spren.link/validation-study-heymsfield-2024).

## Privacy and retention differences

- **Bodygram:** Platform policy says images automatically deleted within at most 30 days, other scan data may last for the contract, and client deletion API exists. Older Platform Agreement wording allows photo retention for contract duration/until deletion: reconcile the applicable agreement/DPA before integration; do not promise immediate deletion. [Platform privacy](https://www.bodygram.com/en/policies/bodygram-platform-privacy-policy), [agreement](https://www.bodygram.com/en/policies/terms-bodygram-platform-agreement).
- **Spren:** help text says photos are deleted after processing if research sharing is unchecked. Broader current privacy policy allows longer health-data/business retention and anonymized/aggregated use after account termination. Confirm partner-specific image TTL, research opt-out and deletion scope. [Photo help](https://help.spren.com/article/564-what-are-my-body-scan-images-used-for), [privacy](https://www.spren.com/privacy-policy).
- **MeThreeSixty:** official consumer FAQ says original images become silhouettes on device and are not uploaded. Confirm this for the exact commercial SDK; do not transfer a consumer-app promise automatically to a B2B deployment. [Official FAQ](https://www.sizestream.com/faqs/).
- **Prism:** uploads video/images and profile data; optional separate research consent. Current policy includes biometric face geometry and deletion on purpose completion/customer request or within three years of last scan for that customer's application; other data can follow different retention. No universal immediate raw-media deletion promise was verified. [Privacy](https://www.prismlabs.tech/privacy-policy).

## Recommendation for SpiceStrong

1. Replace general-model body-fat estimation only after selecting a dedicated estimator with a documented current model, capture contract, individual-error evidence and satisfactory retention terms. Keep the current result explicitly a visual estimate meanwhile; quality guidance alone does not validate the number.
2. For the smallest capture redesign, shortlist **Bodygram for a server-side two-photo feasibility prototype** and **Spren/Size Stream for a controlled two-pose SDK evaluation**. This ranks integration options, not proven accuracy superiority. Bodygram is the clearest verified existing-image API.
3. For a reconstructed rotation scan backed by a clear original peer-reviewed validation, evaluate **Prism** separately; its protocol/native SDK is a larger change. Fit3D SNAP is not an independent estimator comparison to Prism.
4. Evaluate fixed production versions against the same standardized reference and population, checking signed bias, MAE/RMSE, individual agreement, repeatability, failures and relevant sex/BMI/ethnicity subgroups. Do not calibrate from one person's expected percentage. A standardized DXA assessment, if the user wants an independent personal benchmark, gives a more meaningful comparison than shopping for a preferred AI number; DXA itself varies by device/protocol.
5. No provider switch or photo submission is authorized by this research note. No public evidence reviewed proves that any candidate would turn this user's 18% into a correct 23%.

