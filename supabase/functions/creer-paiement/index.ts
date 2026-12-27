// Edge Function « creer-paiement » : lance un paiement Mobile Money Fondeka pour l'utilisateur connecté.
// Secrets requis : FONDEKA_API_KEY, FONDEKA_BUSINESS_ID.
// « Verify JWT » peut rester activé pour cette fonction.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const rep = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
const METHODES = ["MPESA_DRC", "AIRTEL_MONEY_DRC", "ORANGE_MONEY_DRC", "AFRIMONEY_DRC"];
// Formules (fixées côté serveur : le client ne peut pas choisir le prix)
const PLANS: Record<string, { montant: number; jours: number }> = { mensuel: { montant: 2, jours: 30 }, annuel: { montant: 20, jours: 365 } };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return rep({ ok: false, error: "Non connecté" }, 401);

    const { phone, method, plan } = await req.json();
    const formule = PLANS[plan ?? "mensuel"];
    if (!formule) return rep({ ok: false, error: "Formule inconnue" }, 400);
    if (!METHODES.includes(method)) return rep({ ok: false, error: "Moyen de paiement inconnu" }, 400);
    let tel = String(phone ?? "").replace(/[\s().-]/g, "");
    if (tel.startsWith("00")) tel = "+" + tel.slice(2);
    else if (tel.startsWith("0")) tel = "+243" + tel.slice(1);
    else if (!tel.startsWith("+")) tel = "+" + tel;
    if (!/^\+\d{9,15}$/.test(tel)) return rep({ ok: false, error: "Numéro de téléphone invalide" }, 400);

    const montant = formule.montant;
    const devise = "USD";
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: p, error: e1 } = await admin.from("paiements")
      .insert({ user_id: user.id, methode: method, montant, devise, jours: formule.jours }).select("id").single();
    if (e1) return rep({ ok: false, error: "Base de données : " + e1.message }, 500);

    const r = await fetch(`https://api.fondeka.com/business-api/v1/businesses/${Deno.env.get("FONDEKA_BUSINESS_ID")}/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": Deno.env.get("FONDEKA_API_KEY")!, "Idempotency-Key": p.id },
      body: JSON.stringify({ amount: montant, currency: devise, paymentMethodName: method, accountRef: tel, orderReference: p.id, feeApplicationMode: "EXCLUSIVE" }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      await admin.from("paiements").update({ statut: "echoue", detail: JSON.stringify(j).slice(0, 500), updated_at: new Date().toISOString() }).eq("id", p.id);
      return rep({ ok: false, error: j.message || "Fondeka a refusé la demande", code: j.errorCode }, 502);
    }
    await admin.from("paiements").update({ fondeka_ref: j.fondekaReference, updated_at: new Date().toISOString() }).eq("id", p.id);
    return rep({ ok: true, id: p.id, total: j.grossAmount, devise: j.currency });
  } catch (x) {
    return rep({ ok: false, error: String(x) }, 500);
  }
});
