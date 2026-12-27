// Edge Function « webhook-fondeka » : reçoit la confirmation de Fondeka et active Premium.
// IMPORTANT : désactiver « Verify JWT » pour cette fonction (Fondeka n'envoie pas de jeton Supabase).
// Secrets requis : FONDEKA_WEBHOOK_SECRET, FONDEKA_ENV (SANDBOX ou LIVE). Optionnels : PREMIUM_AMOUNT (5), PREMIUM_DAYS (30).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
function egal(a: string, b: string) { // comparaison à temps constant
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const ok = (t = "ok") => new Response(t, { status: 200 });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST uniquement", { status: 405 });
  const raw = await req.text(); // octets exacts, nécessaires pour la signature
  const ts = req.headers.get("X-Fondeka-Timestamp") ?? "";
  const sig = (req.headers.get("X-Fondeka-Signature") ?? "").replace(/^v1=/, "");
  const secret = Deno.env.get("FONDEKA_WEBHOOK_SECRET");
  if (!secret || !ts || !sig) return new Response("signature absente", { status: 401 });

  // 1) signature : HMAC-SHA256(secret, timestamp + "." + corps brut)
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const calc = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}.${raw}`)));
  if (!egal(calc, sig.toLowerCase())) return new Response("signature invalide", { status: 401 });

  // 2) horodatage récent (±300 s) ; accepte secondes, millisecondes ou date ISO
  let t = Number(ts);
  if (Number.isFinite(t)) { if (t < 1e12) t *= 1000; } else t = Date.parse(ts);
  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > 300_000) return new Response("horodatage périmé", { status: 401 });

  let ev: any;
  try { ev = JSON.parse(raw); } catch { return new Response("JSON invalide", { status: 400 }); }
  if (ev.environment !== (Deno.env.get("FONDEKA_ENV") ?? "SANDBOX")) return ok("environnement ignoré");
  if (!String(ev.type).startsWith("business_api.collection.")) return ok("événement ignoré");

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const d = ev.data ?? {};
  const { data: p } = await admin.from("paiements").select("*").eq("id", d.orderReference ?? "").maybeSingle();
  if (!p) return ok("paiement inconnu");
  if (p.statut === "paye" || p.event_id === ev.id) return ok("déjà traité"); // livraison au moins une fois

  const maintenant = new Date().toISOString();
  if (ev.type.endsWith(".failed") || d.status === "FAILED") {
    await admin.from("paiements").update({ statut: "echoue", event_id: ev.id, detail: d.failureCode ?? null, updated_at: maintenant }).eq("id", p.id);
    return ok();
  }
  if (d.status !== "COMPLETED") return ok("pas terminé");
  if (Number(d.amount) < Number(Deno.env.get("PREMIUM_AMOUNT") ?? "5") || String(d.currency).toUpperCase() !== String(p.devise).toUpperCase()) {
    await admin.from("paiements").update({ statut: "echoue", event_id: ev.id, detail: "montant ou devise inattendus", updated_at: maintenant }).eq("id", p.id);
    return ok("montant inattendu");
  }

  // 3) activation Premium (cumule avec une période déjà en cours)
  const { data: cur } = await admin.from("abonnements").select("premium_until").eq("user_id", p.user_id).maybeSingle();
  const days = Number(Deno.env.get("PREMIUM_DAYS") ?? "30");
  const from = cur?.premium_until && new Date(cur.premium_until) > new Date() ? new Date(cur.premium_until) : new Date();
  const until = new Date(from.getTime() + days * 864e5).toISOString();
  const { error } = await admin.from("abonnements").upsert({ user_id: p.user_id, premium_until: until, note: `Fondeka ${d.fondekaReference}`, updated_at: maintenant });
  if (error) return new Response("erreur base de données", { status: 500 }); // Fondeka réessaiera
  await admin.from("paiements").update({ statut: "paye", event_id: ev.id, updated_at: maintenant }).eq("id", p.id);
  return ok();
});
