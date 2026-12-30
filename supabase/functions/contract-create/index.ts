// contract-create
// Admin-only: generates a draft management contract pre-filled from a lead and
// returns the public signing token/link.
//
// Commercial rules (Adrian, 2026-12-18; see ../_shared/managementPolicy.ts):
// - Only the approved packages exist: Starter 15%, Esențial 18%, Standard
//   20%, Premium 25%, each + VAT. Any other commission is rejected with 400;
//   there is no silent default.
// - Setup/onboarding is EUR 0, as promised on the site, whatever the caller
//   sends. Nothing is payable at signing.
// - Professional photos are split 50/50 owner/RealTrust at every package and
//   are never included. The caller sends only the room count (1 / 2 / 3+);
//   the grid total and the owner's half come from the policy, and the owner's
//   half goes into the first monthly statement (Premium: retained from the
//   sums owed to the owner).
// Legacy caller fields (onboarding_fee_cents, photo_session_included,
// photo_session_fee_cents) are ignored entirely.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { logLeadEvent } from "../_shared/leadEvents.ts";
import {
  MANAGEMENT_PACKAGES,
  managementPackageForPercent,
  photoSessionForRooms,
  type ManagementPackage,
  type PhotoSessionTier,
} from "../_shared/managementPolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const randomToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

const clean = (v: unknown, max = 300) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

const eur = (amount: number) =>
  `${amount.toLocaleString("ro-RO", { minimumFractionDigits: 2 })} EUR`;

function buildContractBody(input: {
  owner_name: string;
  owner_tax_id: string | null;
  owner_address: string | null;
  property_address: string | null;
  pkg: ManagementPackage;
  photo: PhotoSessionTier;
}) {
  const { pkg, photo } = input;
  const photoSettlement = pkg.name === "Premium"
    ? "Partea Proprietarului se include în primul decont lunar și se reține din sumele datorate Proprietarului."
    : "Partea Proprietarului se include în primul decont lunar.";
  return `CONTRACT DE ADMINISTRARE ÎN REGIM HOTELIER
RealTrust Timișoara

1. PĂRȚILE
Prestator: RealTrust Timișoara, reprezentat de Adrian Costi.
Proprietar: ${input.owner_name}${input.owner_tax_id ? ` (CNP/CUI: ${input.owner_tax_id})` : ""}${input.owner_address ? `, cu domiciliul/sediul în ${input.owner_address}` : ""}.

2. OBIECTUL CONTRACTULUI
Administrarea completă în regim hotelier a proprietății situate în ${input.property_address ?? "(adresă de completat)"}: listare pe platformele de rezervări, pricing dinamic, comunicarea cu oaspeții, curățenie, mentenanță și raportare financiară lunară.

3. PACHET ȘI COMISION
Pachetul ales este ${pkg.name}: comisionul Prestatorului este ${pkg.commissionPercent}% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) exclusiv din cazare, după comisioanele reținute de platforme și fără taxa de curățenie și lenjerie. Pentru rezervările directe, baza este suma efectiv încasată din cazare, fără taxa de curățenie și lenjerie. Utilitățile și cheltuielile apartamentului sunt costuri ale Proprietarului și nu reduc baza comisionului. Menajul este suportat de oaspete separat, în afara încasărilor din cazare și bazei comisionului. * Curățenie: dublu pentru zilele declarate sărbători legale de către Guvern. Factura și raportul lunar prezintă separat baza comisionului, comisionul, TVA-ul aferent și costurile proprietarului.

4. SETUP ȘI ONBOARDING — 0 EUR
Taxa de setup/onboarding este 0 EUR: crearea și optimizarea anunțurilor pe platformele de rezervări, configurarea sistemului de acces și integrarea proprietății în platforma de management nu se plătesc la semnare și nu se datorează ulterior ca taxă de onboarding.

5. FOTOGRAFII PROFESIONALE — 50/50
Ședința foto profesională a proprietății (${photo.label.toLowerCase()}: fotografiere, selecție și editare imagini) costă în total ${eur(photo.totalEur)} + TVA și este suportată în părți egale, 50/50, la toate pachetele: Proprietarul datorează ${eur(photo.ownerShareEur)} + TVA, iar Prestatorul suportă cealaltă jumătate, ${eur(photo.ownerShareEur)} + TVA. Ședința foto nu este inclusă gratuit în comision sau în onboarding. ${photoSettlement} Nu se plătește nimic pentru fotografii la semnare.

Total de plată la semnare: 0 EUR.

6. DURATĂ ȘI ÎNCETARE
Contractul este de 12 luni în total: primele 90 de zile sunt perioada inițială de lansare, urmată de 9 luni, cu prelungire automată pentru perioade de 12 luni. Perioada de lansare nu este o perioadă de probă. Denunțarea se face cu preaviz scris de 30 de zile. La denunțarea în primele 90 de zile, Proprietarul datorează o sumă fixă de 250 EUR + TVA, cu titlu de recuperare a costurilor de lansare suportate efectiv (configurare listări, fotografii, onboarding), nu de penalitate; suma nu se datorează la culpa RealTrust, la neîndeplinirea repetată a angajamentelor, la forță majoră de peste 60 de zile, la vânzarea dovedită a apartamentului sau la neprelungirea la termen. După lansare, denunțarea cu preaviz nu atrage nicio taxă de ieșire. Neprelungirea notificată cu cel puțin 30 de zile înainte nu atrage nicio taxă.

7. RĂSPUNDERE PENTRU DAUNE
Daunele produse de oaspeți sunt gestionate pe trei niveluri: garanția oaspetelui, asigurarea platformei de rezervări și, în subsidiar, fondul de reparații al Prestatorului, conform politicii de daune comunicate Proprietarului.

8. PROTECȚIA DATELOR
Părțile prelucrează datele personale conform GDPR și a Politicii de confidențialitate publicate pe realtrust.ro.

9. SEMNARE
Prezentul contract se semnează digital, prin confirmarea unui cod unic transmis pe adresa de email a Proprietarului. Semnătura digitală are aceeași valoare juridică ca semnătura olografă.`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.ok) return auth.response!;

  try {
    const body = await req.json().catch(() => ({}));

    const owner_name = clean(body?.owner_name, 160);
    if (!owner_name || owner_name.length < 3) return json({ error: "Numele proprietarului este obligatoriu." }, 400);

    const leadId = clean(body?.lead_id, 64);
    const email = clean(body?.owner_email, 254);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return json({ error: "Adresa de email nu este validă." }, 400);
    }

    const pkg = managementPackageForPercent(body?.management_fee_percent);
    if (!pkg) {
      const approved = MANAGEMENT_PACKAGES.map((p) => `${p.name} ${p.commissionPercent}%`).join(", ");
      return json(
        { error: `Comision invalid. Pachetele aprobate sunt: ${approved} (fiecare + TVA).` },
        400,
      );
    }

    const photo = photoSessionForRooms(body?.rooms);
    if (!photo) {
      return json(
        { error: "Numărul de camere este obligatoriu pentru grila foto: 1 (studio / 1 cameră), 2 sau 3+." },
        400,
      );
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Nothing is payable at signing (onboarding EUR 0), so line_items carries
    // no payable amount: a single informative entry records the owner's 50%
    // photo share due in the first monthly statement, at amount_cents 0. The
    // signing page renders it as information, never as a payment, and the
    // checkout function rejects a 0 amount if it is ever invoked.
    const line_items = [
      {
        price_id: "photo_session_owner_share_first_statement",
        label:
          `Ședință foto profesională (${photo.label.toLowerCase()}) — total ${eur(photo.totalEur)} + TVA, ` +
          `suportat 50/50; partea proprietarului ${eur(photo.ownerShareEur)} + TVA, în primul decont lunar`,
        amount_cents: 0,
      },
    ];

    const payload = {
      token: randomToken(),
      lead_id: leadId,
      owner_name,
      owner_email: email,
      owner_tax_id: clean(body?.owner_tax_id, 32),
      owner_address: clean(body?.owner_address),
      property_address: clean(body?.property_address),
      management_fee_percent: pkg.commissionPercent,
      // Forced to 0 regardless of any onboarding_fee_cents sent by the caller.
      onboarding_fee_cents: 0,
      // Photos are never "included": the cost is always split 50/50.
      photo_session_included: false,
      // Owner's 50% share in EUR cents (75/100/150 EUR + VAT by room count),
      // settled in the first monthly statement — not a signing payment.
      photo_session_fee_cents: photo.ownerShareEur * 100,
      currency: "eur",
      status: "draft",
      line_items,
      created_by: auth.userId ?? null,
    };

    const contract_body = buildContractBody({
      owner_name,
      owner_tax_id: payload.owner_tax_id,
      owner_address: payload.owner_address,
      property_address: payload.property_address,
      pkg,
      photo,
    });

    const { data, error } = await admin
      .from("owner_contracts")
      .insert({ ...payload, contract_body })
      .select("id, token, status")
      .single();

    if (error) throw error;

    if (leadId) {
      await logLeadEvent({
        leadId,
        type: "contract_created",
        status: "success",
        message: "Draft contract de administrare generat",
        actor: "contract-create",
        metadata: { contract_id: (data as { id: string }).id },
      }, admin);
    }

    return json({ contract: data });
  } catch (err) {
    console.error("contract-create error:", (err as Error)?.message);
    return json({ error: "Nu am putut genera contractul." }, 500);
  }
});
