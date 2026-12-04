const PAGES_ORIGIN = "https://emptypizza.github.io";
const publicHeaders = {
  "Cache-Control": "no-store",
  "Vary": "Origin",
  "X-Content-Type-Options": "nosniff",
};
const corsHeaders = { ...publicHeaders, "Access-Control-Allow-Origin": PAGES_ORIGIN };
const encoder = new TextEncoder();

// Check both windows and update both counters in a single SQLite statement.
// Successful PINs consume no quota. A blocked client cannot consume the
// whole-site budget by continuing to send requests during its cooldown.
const countAttempt = `
  WITH windows(bucket, seconds, ceiling) AS (
    VALUES ('all', 86400, 40), (?1, 900, 5)
  ), gate(allowed) AS MATERIALIZED (
    SELECT NOT EXISTS (
      SELECT 1 FROM pin_attempts JOIN windows USING (bucket)
      WHERE pin_attempts.expires_at > ?2 AND pin_attempts.failures >= windows.ceiling
    )
  )
  INSERT INTO pin_attempts (bucket, expires_at, failures)
  SELECT bucket, ?2 + seconds, ?3 FROM windows WHERE (SELECT allowed FROM gate)
  ON CONFLICT(bucket) DO UPDATE SET
    failures = CASE WHEN expires_at <= ?2 THEN excluded.failures ELSE failures + excluded.failures END,
    expires_at = CASE WHEN expires_at <= ?2 THEN excluded.expires_at ELSE expires_at END
  RETURNING bucket
`;

async function readPin(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let input = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (input.length + value.length > 5) {
        await reader.cancel();
        return null;
      }
      input += String.fromCharCode(...value);
    }
  } finally {
    reader.releaseLock();
  }
  return /^[0-9]{5}$/.test(input) ? input : null;
}

async function clientBucket(request, seed) {
  // Cloudflare supplies this header at its edge. The global limit also applies
  // when deployments omit the header or an address changes.
  const address = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = await crypto.subtle.importKey("raw", encoder.encode(seed), {
    name: "HMAC", hash: "SHA-256",
  }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode("pin-attempt:" + address));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

function reply(status, body, extra = {}) {
  return Response.json(body, { status, headers: { ...corsHeaders, ...extra } });
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/unlock") return new Response(null, { status: 404, headers: publicHeaders });
    if (request.headers.get("Origin") !== PAGES_ORIGIN) return new Response(null, { status: 403, headers: publicHeaders });
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        ...corsHeaders, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type"
      } });
    }
    if (request.method !== "POST") return reply(405, { error: "method" }, { Allow: "POST, OPTIONS" });
    if (!/^text\/plain(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return reply(415, { error: "format" });
    if (!/^[0-9]{5}$/.test(env.ACCESS_PIN || "") ||
        !/^[A-Za-z0-9_-]{43}$/.test(env.NOTEBOOK_SEED || "") || !env.DB) {
      return reply(503, { error: "unavailable" });
    }
    try {
      const pin = await readPin(request);
      if (!pin) return reply(400, { error: "format" });
      let mismatch = 0;
      for (let i = 0; i < 5; i++) mismatch |= pin.charCodeAt(i) ^ env.ACCESS_PIN.charCodeAt(i);

      const now = Math.floor(Date.now() / 1000);
      const bucket = await clientBucket(request, env.NOTEBOOK_SEED);
      const attempt = await env.DB.prepare(countAttempt).bind(bucket, now, Number(mismatch !== 0)).all();
      if (!attempt.results?.length) return reply(429, { error: "limited" });
      if (mismatch) return reply(401, { error: "denied" });
      return reply(200, { seed: env.NOTEBOOK_SEED });
    } catch {
      return reply(503, { error: "unavailable" });
    }
  }
};
