// The client supplies an audio-only WebRTC offer. All OpenAI credentials stay here.
const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { headers, status });

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return json({ error: 'Sign in to use voice notes.' }, 401);
  try {
    const userResponse = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY')! },
    });
    if (!userResponse.ok) return json({ error: 'Sign in to use voice notes.' }, 401);
    const { id } = await userResponse.json();
    if (!id) return json({ error: 'Sign in to use voice notes.' }, 401);
    const { sdp } = await request.json();
    if (typeof sdp !== 'string' || sdp.length > 64000 ||
        !/^v=0\r?\n/.test(sdp) || !/^m=audio /m.test(sdp) || /^m=video /m.test(sdp)) {
      return json({ error: 'Invalid voice session.' }, 400);
    }
    const key = Deno.env.get('OPENAI_API_KEY');
    if (!key) return json({ error: 'Voice is unavailable. You can type your note.' }, 503);

    const form = new FormData();
    form.set('sdp', sdp);
    form.set('session', JSON.stringify({
      type: 'realtime', model: 'gpt-realtime-2.1-mini', output_modalities: ['audio'], max_output_tokens: 700,
      audio: { input: { turn_detection: { type: 'server_vad', silence_duration_ms: 1000, create_response: false, interrupt_response: false } },
        output: { voice: 'marin' } },
      instructions: 'Help log the food the speaker actually ate. Preserve all foods, amounts, preparation, corrections, and uncertainty. If one missing portion materially affects the estimate, ask exactly one brief spoken question. Otherwise immediately call finish_note with the meal description. After an answer or an unsure answer, call finish_note. Do not give nutrition advice, invent additional food, or say you saved a meal.',
      tools: [{ type: 'function', name: 'finish_note', description: 'Return the user’s combined note for review. Never save food.',
        parameters: { type: 'object', properties: { note: { type: 'string', description: 'Concise first-person note with the actual foods and portions described.' } },
          required: ['note'], additionalProperties: false } }],
    }));
    const upstream = await fetch('https://api.openai.com/v1/realtime/calls', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'OpenAI-Safety-Identifier': id }, body: form,
      signal: AbortSignal.timeout(20000),
    });
    if (!upstream.ok) return json({ error: 'Could not start voice. Try again or type your note.' }, 502);
    return json({ sdp: await upstream.text() }, 200);
  } catch {
    return json({ error: 'Could not connect to the voice service.' }, 502);
  }
});
