# Guest exercise demonstrations

This source adds a bounded guest playback path for onboarding. It does not make
the `movekit-videos` bucket public, change its storage policies, create users,
or alter the existing signed-in video cache/download path.

## Request and response

`POST /functions/v1/movekit-preview-video` with JSON `{ "slug": "alternating-hammer-curl" }`.
Only a slug from `_shared/moveKitPreviewManifest.ts` is accepted. Extra fields,
unknown slugs, file paths, URLs, and caller-selected expiry are rejected.

A successful response is `{ "url": "https://…", "expiresIn": 300 }`. The link
points to precisely `/storage/v1/object/sign/movekit-videos/<slug>.mp4` on the
configured Supabase origin. Its only query parameter is the storage token.
Clients must validate that origin, path, token, and expiry before using the URL.
The app can supply this URL directly to its video player; no offline-library
download or account-owned file creation is needed for a guest preview.

## Deployment prerequisites

These are operator steps; none were executed as part of the source change.

1. Confirm the licensed files exist in the private MoveKit bucket and that
   guest demonstrations are included in the intended product access policy.
2. Apply `202611280001_movekit_preview_budget.sql` before enabling the function.
   The table is private and the atomic budget RPC is executable only by
   `service_role`. It stores no account identifiers or raw addresses.
3. Supply server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a random
   `MOVEKIT_PREVIEW_RATE_SECRET` of at least 32 characters. Never include these
   secrets in app environment variables, logs, or client responses.
4. Establish a trusted client-address header at the deployment gateway. The
   gateway must remove the caller's header value and overwrite it with the
   actual client address. Confirm this behavior with the platform operator;
   do not assume a client-supplied forwarding header is trustworthy. Configure
   `MOVEKIT_PREVIEW_TRUSTED_IP_HEADER` to that single-address header:
   `x-real-ip`, `cf-connecting-ip`, or `x-spicestrong-client-ip`.
   Unverified forwarding chains are deliberately unsupported. If no trustworthy
   gateway header is available, keep this function disabled and add a trusted
   gateway first. Setting this environment variable alone does not establish
   trust or prevent header spoofing.
5. Deploy `movekit-preview-video` with its checked-in `verify_jwt = false`
   configuration and `MOVEKIT_PREVIEW_ENABLED=false`. Supply a random server-only
   `MOVEKIT_PREVIEW_PROBE_SECRET` of at least 32 characters for deployment checks.
   While disabled, only requests with that value in `x-spicestrong-preview-probe`
   can reach the preview checks. Verify gateway header overwrite with forged
   addresses, private storage, quotas, signed URLs, and partial MP4 playback.
   Then set `MOVEKIT_PREVIEW_ENABLED=true` and clear the probe secret. Confirm
   anonymous playback and negative request cases before releasing the feature.

The function fails closed with HTTP 503 if the rate RPC, server configuration,
or client-address identity is unavailable. There is no public-bucket fallback.
HTTP 400 is an invalid exercise request; 413 is an oversized body; 429 is a
budget denial. Service failures return generic messages without tokens or
storage/provider internals.

## Limits and retention

- Each HMAC-derived client identity receives at most 60 signing requests per
  clock hour. NAT/shared networks share that budget.
- A separate global cap allows at most 600 admitted requests per clock hour.
  An atomic shared lock checks both quotas before charging either one, so an
  already-limited client cannot exhaust the global quota with denied requests.
  Once the global quota is full, new client budget rows are not created. This
  bounds signing traffic and the number of per-address budget rows.
- Old budget buckets are removed on subsequent requests after two hours.
  The HMAC key remains server-only; rotate it deliberately because rotation
  changes client identities and resets their effective per-address budget.
- Signed links expire after five minutes. They are bearer playback links and
  can be reused while valid; these quotas limit link issuance, not transferred
  bytes, plays, or all possible media sharing. Platform request/egress limits
  should also be configured for production traffic.
- The static allowlist contains the current 588 vendor video slugs. Update it
  together with `services/moveKitVideoManifest.ts` when the licensed catalog
  changes. There is no listing endpoint or caller-selected storage bucket.

## Verification still required

Only source inspection has been performed. Deployment, migration application,
trusted-header behavior, atomic quota enforcement, signed-link playback,
expiration, background/close cancellation, and phone playback remain untested.
