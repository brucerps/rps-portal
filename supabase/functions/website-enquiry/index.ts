// Supabase Edge Function: website-enquiry
// The "Talk to us" form on rockpapersscissors.in posts here (no login). It checks the form, blocks bots and floods,
// and saves the enquiry. A database trigger then emails info@, alerts the founder + sales team in the portal and
// copies the row to the Google Sheet.
import { createClient } from "npm:@supabase/supabase-js@2.117.3";

const ALLOWED = ["https://rockpapersscissors.in", "https://www.rockpapersscissors.in", "https://brucerps.github.io"];
const pick = (n: string) => { try { const o = JSON.parse(Deno.env.get(n) ?? "{}"); return (o.default ?? Object.values(o)[0]) as string | undefined; } catch { return undefined; } };
const clean = (v: unknown, max: number) => { const s = String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim(); return s ? s.slice(0, max) : null; };

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors = {
    "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : ALLOWED[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
  const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json(405, { ok: false, error: "Use POST" });
  if (origin && !ALLOWED.includes(origin)) return json(403, { ok: false, error: "Not allowed" });

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(400, { ok: false, error: "Bad form data" }); }

  // bots: a hidden field people never see, and a form filled in under 3 seconds
  if (clean(b.website, 200) || (typeof b.t === "number" && b.t < 3000)) return json(200, { ok: true });

  const name = clean(b.name, 120), phone = clean(b.phone, 30), email = clean(b.email, 160)?.toLowerCase() ?? null;
  if (!name || name.length < 2) return json(400, { ok: false, error: "Please add your name." });
  if (!phone && !email) return json(400, { ok: false, error: "Please add a phone number or email so we can reach you." });
  if (phone && !/^[+()\d\s-]{7,30}$/.test(phone)) return json(400, { ok: false, error: "That phone number doesn’t look right." });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(400, { ok: false, error: "That email doesn’t look right." });
  if (b.consent !== true) return json(400, { ok: false, error: "Please tick the box so we may contact you." });

  // floods: at most 3 enquiries from one network every 10 minutes (stored as a one-way hash, never the raw IP)
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";

  // bot check (Cloudflare Turnstile): enforced as soon as the TURNSTILE_SECRET secret is set in Supabase
  const tsSecret = Deno.env.get("TURNSTILE_SECRET");
  if (tsSecret) {
    const token = clean(b.cf, 2048);
    if (!token) return json(400, { ok: false, error: "Please complete the quick check above the button, then send again." });
    const v = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body: new URLSearchParams({ secret: tsSecret, response: token, remoteip: ip }) }).then((r) => r.json()).catch(() => null);
    if (!v || v.success !== true) return json(400, { ok: false, error: "The quick check didn’t pass. Please try it again." });
  }
  const salt = Deno.env.get("SUPABASE_URL") ?? "";
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ip))))
    .slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || pick("SUPABASE_SECRET_KEYS")!, { auth: { persistSession: false } });
  const since = new Date(Date.now() - 10 * 60000).toISOString();
  const { count } = await db.from("website_enquiries").select("id", { count: "exact", head: true }).eq("ip_hash", hash).gte("created_at", since);
  if ((count ?? 0) >= 3) return json(429, { ok: false, error: "We’ve got your messages already. We’ll call you shortly." });
  // site-wide cap, in case a bot rotates networks: at most 40 enquiries an hour in total
  const { count: hourly } = await db.from("website_enquiries").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
  if ((hourly ?? 0) >= 40) return json(429, { ok: false, error: "We’re getting a lot of messages right now. Please call or WhatsApp us on +91 63620 12456." });

  const { error } = await db.from("website_enquiries").insert({
    name, phone, email, company: clean(b.company, 160), service: clean(b.service, 120), budget: clean(b.budget, 60),
    message: clean(b.message, 3000), page: clean(b.page, 300), consent: true, ip_hash: hash,
  });
  if (error) { console.error(error); return json(500, { ok: false, error: "Something went wrong. Please call or WhatsApp us." }); }
  return json(200, { ok: true });
});
