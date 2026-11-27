/* Golf Tracker photo-reading server (Cloudflare Worker).
   Receives scorecard photos from the app, sends them to Claude, and returns what Claude read.
   Your Anthropic API key stays here, never in the app or on GitHub.

   Settings (Worker > Settings > Variables and Secrets):
     ANTHROPIC_API_KEY  secret  your key from platform.claude.com
     APP_KEY            secret  any long password you choose; type the same one in the app's Settings
     ALLOWED_ORIGIN     text    https://mtbousman.github.io   (the address the app is served from)
     MODEL              text    optional; defaults to claude-sonnet-5-5 (claude-haiku-5-5 is cheaper)
*/
export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, x-app-key',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
    const reply = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply({ error: 'Use POST' }, 405);
    if (env.ALLOWED_ORIGIN && request.headers.get('Origin') !== env.ALLOWED_ORIGIN) return reply({ error: 'Origin not allowed' }, 403);
    if (!env.APP_KEY || request.headers.get('x-app-key') !== env.APP_KEY) return reply({ error: 'Wrong access code' }, 401);
    if (!env.ANTHROPIC_API_KEY) return reply({ error: 'ANTHROPIC_API_KEY is not set' }, 500);

    let body;
    try { body = await request.json() } catch (e) { return reply({ error: 'Bad request' }, 400) }
    if (body && body.test) return reply({ ok: true });

    const prompt = String(body.prompt || '').slice(0, 20000);
    const images = Array.isArray(body.images) ? body.images.slice(0, 3) : [];
    if (!prompt) return reply({ error: 'Missing prompt' }, 400);
    for (const im of images) {
      if (!im || !/^image\/(jpeg|png|webp|gif)$/.test(im.media_type) || typeof im.data !== 'string' || im.data.length > 7_000_000)
        return reply({ error: 'Bad image' }, 400);
    }

    const content = [
      ...images.map(im => ({ type: 'image', source: { type: 'base64', media_type: im.media_type, data: im.data } })),
      { type: 'text', text: prompt + '\n\nReply with only the JSON value, no other text.' }
    ];
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({ model: env.MODEL || 'claude-sonnet-5-5', max_tokens: 4096, messages: [{ role: 'user', content }] })
    });
    if (r.status === 429) return reply({ error: 'Rate limited' }, 429);
    if (!r.ok) return reply({ error: 'Claude API error', status: r.status, detail: (await r.text()).slice(0, 500) }, 502);
    const j = await r.json();
    const text = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    return reply({ text, truncated: j.stop_reason === 'max_tokens' });
  }
};
