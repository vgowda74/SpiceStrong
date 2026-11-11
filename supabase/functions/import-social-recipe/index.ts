import { handleRequest } from './handler.ts';
// Uses Supabase gateway JWT verification, as do SpiceStrong's other proxy functions.
// Deployment target: SpiceStrong's own Supabase project (do not point the client at SpiceChef).
// Same sourceEvidence/videoAnalysis/recipeEstimates flow as SpiceChef; only branding and
// per-serving nutrition safeguards differ. Description/transcript first, actual video if incomplete.
// Deploy this function before enabling imports in production; source presence alone is not live.
// Required server secret: ANTHROPIC_API_KEY. SUPADATA_API_KEY enables transcripts/video analysis.
Deno.serve(async (request: Request) => {
  if (request.method !== 'POST' && request.method !== 'OPTIONS') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }
  return handleRequest(request);
});
