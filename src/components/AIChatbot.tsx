import { useState, useRef, useEffect, useCallback, forwardRef, memo } from "react";
import { useChatAccess } from "@/hooks/useChatAccess";
import { CHAT_VERIFICATION_STATUS } from "@/lib/chatAccess";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { 
  X, Send, Loader2, 
  ExternalLink, Minimize2, Mic, Headphones,
  Layers, ShieldCheck, FileDown, RotateCcw,
  Copy, Check, Phone, PhoneOff, Star, Camera,
  CheckCircle2, MapPin, TrendingUp, MessageCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useLanguage } from "@/i18n/LanguageContext";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supabase, supabaseConfig, getSupabasePublishableKey } from "@/lib/supabaseClient";
import { useConversation } from "@elevenlabs/react";
import { voiceBookingTools } from "@/lib/voiceBookingTools";
import { isVoiceErrorDisconnect } from "@/lib/voiceSessionVariables";
import { startAndreiVoiceSession } from "@/lib/voiceSessionStart";
import { QUICK_CHIPS } from "@/lib/chatQuickChips";
import { useOptionalSharedAssistantContext } from "@/hooks/useSharedAssistantContext";
import { neighborhoods } from "@/data/neighborhoods";
import { buildHandoffUrl } from "@/lib/chatWhatsAppHandoff";
import { trackCriticalConversion } from "@/lib/conversionTracking";
import { setAndreiChatOpen } from "@/lib/bottomBarPresence";
import { GUEST_SCORE_RO, HOST_TRUST } from "@/lib/businessFacts";
// jsPDF loaded dynamically on export to avoid 132KB from initial bundle

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  isStreaming?: boolean;
  isError?: boolean;
  imagePreview?: string;
}

interface PropertyReport {
  scor: number;
  max_scor: number;
  zona: string;
  roi_estimat: string;
  tarif_noapte: number;
  note_consultant: string;
  recomandari: string[];
  categorie: string;
}

interface QualificationData {
  name: string;
  phone: string;
  zone: string;
}

interface ConciergeListingCard {
  name: string;
  location: string;
  roi?: string;
  revenue?: string;
  badge: string;
  url: string;
  context?: string;
}

const STREAM_URL = `${supabaseConfig.url}/functions/v1/ai-chatbot-stream`;
const STORAGE_KEY = "apart_ai_chat_v37";

const REALTRUST_PROPERTY_URL = /https:\/\/(?:www\.)?realtrust\.ro\/proprietate\/[^\s)"'>]+/i;
const BLOCKED_EXTERNAL_MARKETPLACES = /\b(olx|publi24|storia|imobiliare\.ro|lajumate|facebook\.com\/marketplace)\b/i;

const cleanCardValue = (value?: string) => value?.replace(/[*_`]/g, "").replace(/^[:\s-]+/, "").trim();
const cleanCardUrl = (value?: string) => cleanCardValue(value)?.replace(/[.,;:!?]+$/, "");

const parseCardAttributes = (source: string): Partial<ConciergeListingCard> => {
  const raw: Record<string, string> = {};
  source.replace(/(name|location|roi|revenue|badge|url|context)=(?:"([^"]*)"|'([^']*)')/gi, (_, key, value, altValue) => {
    const resolvedValue = value || altValue || "";
    raw[key.toLowerCase()] = cleanCardValue(resolvedValue) || "";
    if (key.toLowerCase() === "url") raw.url = cleanCardUrl(resolvedValue) || "";
    return "";
  });
  return {
    name: raw.name,
    location: raw.location,
    roi: raw.roi,
    revenue: raw.revenue,
    badge: raw.badge,
    url: raw.url,
    context: raw.context,
  };
};

const parseConciergeListingCards = (content: string): { text: string; cards: ConciergeListingCard[] } => {
  const cards: ConciergeListingCard[] = [];
  const withoutStructuredCards = content.replace(/<RT_CARD\s+([^>]+)>/gi, (_, attrSource) => {
    const attrs = parseCardAttributes(attrSource);
    if (attrs.url && REALTRUST_PROPERTY_URL.test(attrs.url)) {
      cards.push({
        name: attrs.name || "Proprietate RealTrust",
        location: attrs.location || "Timișoara",
        roi: attrs.roi,
        revenue: attrs.revenue,
        badge: attrs.badge || "Verificat RealTrust",
        url: attrs.url,
        context: attrs.context,
      });
    }
    return "";
  });

  const keptLines = withoutStructuredCards.split("\n").filter((line) => {
    const url = cleanCardUrl(line.match(REALTRUST_PROPERTY_URL)?.[0]);
    if (!url || !/(link realtrust|realtrust|roi|venit|randament)/i.test(line)) return true;

    const readableLine = line
      .replace(/^\s*[-*•]\s*/, "")
      .replace(/\[[^\]]+\]\([^)]*\)/g, "")
      .replace(REALTRUST_PROPERTY_URL, "")
      .trim();
    const [identity = "", ...details] = readableLine.split("|").map((part) => part.trim()).filter(Boolean);
    const [rawName, rawLocation] = identity.split(/\s+[–—-]\s+/);
    const roi = cleanCardValue(details.find((part) => /roi|randament/i.test(part))?.replace(/^(roi|roi estimat|randament estimat)\s*:?\s*/i, ""));
    const revenue = cleanCardValue(details.find((part) => /venit/i.test(part))?.replace(/^(venit|venit estimat)\s*:?\s*/i, ""));
    const badge = cleanCardValue(details.find((part) => /badge|verificat|premium|portofoliu/i.test(part))?.replace(/^badge\s*:?\s*/i, "")) || "Verificat RealTrust";

    cards.push({
      name: cleanCardValue(rawName) || "Proprietate RealTrust",
      location: cleanCardValue(rawLocation) || "Timișoara",
      roi,
      revenue,
      badge,
      url,
      context: cleanCardValue(details.find((part) => /potrivit|strategie|context/i.test(part))?.replace(/^(potrivit pentru|strategie|context)\s*:?\s*/i, "")),
    });

    return false;
  });

  return { text: keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), cards };
};

const ConciergeListingCards = ({ cards }: { cards: ConciergeListingCard[] }) => {
  if (!cards.length) return null;

  return (
    <div className="not-prose mt-3 grid gap-2.5">
      {cards.map((card) => {
        const advisoryHref = `https://wa.me/40799069256?text=${encodeURIComponent(`Bună ziua, doresc consultanță RealTrust pentru ${card.name}: ${card.url}`)}`;
        return (
        <article key={`${card.name}-${card.url}`} className="rounded-lg border border-border/50 bg-card p-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold leading-snug text-foreground">{card.name}</h3>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{card.location}</span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
              <ShieldCheck className="h-3 w-3" />
              {card.badge}
            </span>
          </div>

          {card.context && (
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{card.context}</p>
          )}

          {(card.roi || card.revenue) && (
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md bg-muted/60 px-2 py-1.5">
                <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">ROI</span>
                <strong className="inline-flex items-center gap-1 text-foreground"><TrendingUp className="h-3 w-3 text-primary" />{card.roi || "La cerere"}</strong>
              </div>
              <div className="rounded-md bg-muted/60 px-2 py-1.5">
                <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">Venit</span>
                <strong className="text-foreground">{card.revenue || "Estimare privată"}</strong>
              </div>
            </div>
          )}

          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button asChild size="sm" variant="outline" className="h-9 px-2 text-xs">
              <a href={card.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1 h-3.5 w-3.5" />Link</a>
            </Button>
            <Button asChild size="sm" className="h-9 px-2 text-xs">
              <a href={advisoryHref} target="_blank" rel="noopener noreferrer"><Phone className="mr-1 h-3.5 w-3.5" />Consultanță</a>
            </Button>
          </div>
        </article>
        );
      })}
    </div>
  );
};

// --- Voice Wave Visualizer ---
const VoiceWave = () => (
  <div className="flex items-center justify-center gap-1 h-4">
    {[1, 2, 3, 4, 5].map((i) => (
      <motion.div
        key={i}
        animate={{ height: [4, 16, 4] }}
        transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.1 }}
        className="w-1 bg-primary rounded-full"
      />
    ))}
  </div>
);

// --- Full Voice Visualizer ---
const VoiceVisualizer = ({ isActive, isSpeaking }: { isActive: boolean; isSpeaking: boolean }) => (
  <div className="flex items-center justify-center gap-1 h-8">
    {[0, 1, 2, 3, 4].map((i) => (
      <motion.div
        key={i}
        className={cn(
          "w-1 rounded-full",
          isSpeaking ? "bg-primary" : isActive ? "bg-primary/60" : "bg-muted"
        )}
        animate={{
          height: isActive 
            ? isSpeaking 
              ? [8, 20 + Math.random() * 12, 8]
              : [4, 8, 4]
            : 4,
        }}
        transition={{ duration: 0.4, repeat: Infinity, delay: i * 0.1 }}
      />
    ))}
  </div>
);

// --- Premium Markdown Renderer ---
const MarkdownContent = memo(forwardRef<HTMLDivElement, { content: string; isStreaming?: boolean }>(
  ({ content, isStreaming }, ref) => {
    const { text, cards } = parseConciergeListingCards(content);

    return (
      <div ref={ref} className="prose prose-sm dark:prose-invert max-w-none text-[13px] leading-[1.6] tracking-tight break-words [overflow-wrap:anywhere]">
        {text && (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              p: ({ children }) => <p className="mb-3 last:mb-0 text-foreground/90">{children}</p>,
              strong: ({ children }) => <strong className="font-bold text-primary bg-primary/5 px-1 rounded">{children}</strong>,
              a: ({ href, children }) => {
                if (href && BLOCKED_EXTERNAL_MARKETPLACES.test(href)) return <span className="font-medium text-foreground">{children}</span>;
                return (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary font-medium hover:underline inline-flex items-center gap-0.5">
                    {children} <ExternalLink className="w-3 h-3" />
                  </a>
                );
              },
              ul: ({ children }) => <ul className="list-disc ml-4 mb-3 space-y-1">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal ml-4 mb-3 space-y-1">{children}</ol>,
              li: ({ children }) => <li className="ml-2">{children}</li>,
              code: ({ children }) => (
                <code className="bg-muted px-1.5 py-0.5 rounded text-xs font-mono">{children}</code>
              ),
              h1: ({ children }) => <h1 className="text-lg font-bold mb-2">{children}</h1>,
              h2: ({ children }) => <h2 className="text-base font-bold mb-2">{children}</h2>,
              h3: ({ children }) => <h3 className="text-sm font-bold mb-1">{children}</h3>,
              table: ({ children }) => <div className="my-3 w-full overflow-x-auto rounded-lg border border-border/40"><table className="min-w-[520px] w-full border-collapse text-xs">{children}</table></div>,
              thead: ({ children }) => <thead className="bg-muted">{children}</thead>,
              th: ({ children }) => <th className="px-2 py-1.5 text-left font-semibold border border-border/50">{children}</th>,
              td: ({ children }) => <td className="px-2 py-1.5 border border-border/50">{children}</td>,
            }}
          >
            {text}
          </ReactMarkdown>
        )}
        <ConciergeListingCards cards={cards} />
        {isStreaming && (
          <motion.span 
            animate={{ opacity: [0, 1, 0] }} 
            transition={{ repeat: Infinity, duration: 0.8 }} 
            className="inline-block w-2 h-4 bg-primary/60 ml-1 rounded-sm align-middle" 
          />
        )}
      </div>
    );
  }
));
MarkdownContent.displayName = "MarkdownContent";

// Instant answers for quick-action buttons — shown immediately, AI follows with details
const INSTANT_REPLIES: Array<[RegExp, string]> = [
  // Întrebări frecvente ApArt Hotel (oaspeți) — răspuns instant, scurt
  [/check.?in|sosire|ora.*(intrare|cazare)|arrival/i, "⚡ Check-in de la 15:00, self check-in 24/7 cu smart lock — codul îl primești în ziua sosirii."],
  [/check.?out|plecare|departure/i, "⚡ Check-out până la ora 11:00. Liniște: 22:00–08:00."],
  [/parcare|parking/i, "⚡ Da, avem parcare disponibilă la toate locațiile ApArt Hotel."],
  [/animal|caine|câine|pisic|pet/i, "⚡ Animalele sunt acceptate la cerere — scrie-ne ce animal ai și confirmăm pe loc."],
  [/wi.?fi|internet|netflix/i, "⚡ WiFi gratuit și Netflix în toate apartamentele, plus bucătărie complet echipată."],
  [/fum|smok/i, "⚡ Apartamentele sunt non-fumători în interior."],
  [/[șs]edere minim|minim.*(nop[țt]i|noapte)|cate nopti|câte nopți|min.*noapt/i, "⚡ Șederea minimă este de 2 nopți."],
  [/reducere|discount|cod (de reducere|promo)|direct5/i, "⚡ Rezervarea directă pe site are -5% cu codul DIRECT5."],

  // Servicii RealTrust (proprietari) — răspuns instant cu ofertă concretă
  [/ie[șs]ire|iesi|denun[țt]|rezili|reziliere|exit/i, "⚡ Ieșirea din contract: în primele 90 de zile (perioada inițială de lansare) se datorează doar 250 EUR + TVA, ca recuperare a costurilor de lansare (onboarding, listare, configurare, fotografii), nu penalitate, și doar fără culpa RealTrust. După 90 de zile ieși liber, cu preaviz scris de 30 de zile. Fără nicio sumă la neprelungire la timp, culpa RealTrust, angajamente nerespectate repetat, forță majoră peste 60 de zile, vânzare dovedită sau denunțare de către RealTrust. Andrei îți explică 👇"],
  [/fotograf|poze|photo/i, "⚡ Fotografiile profesionale se plătesc 50% proprietar / 50% RealTrust, la toate pachetele (total + TVA): studio/1 cameră 150 EUR (75/75), 2 camere 200 EUR (100/100), 3+ camere 300 EUR (150/150). Andrei continuă 👇"],
  [/tax[aă] de [șs]edere|taxa turistic|promovare turistic|tourist tax|stay tax|city tax/i, "⚡ Taxa de ședere (taxa de promovare turistică) se declară, se calculează și se plătește exclusiv de proprietar, ca operator al structurii de cazare, cu excepția sumelor colectate și virate direct de platformele de rezervare. RealTrust nu o colectează și nu o virează. Andrei continuă 👇"],
  [/timp de r[ăa]spuns|c[âa]t de repede|r[ăa]spunde[țt]i.*oaspe|response time|reply time|how fast/i, "⚡ Răspundem oaspeților în sub 1 oră între 08:00 și 22:00, iar pentru urgențe avem escaladare și suport 24/7. Andrei continuă 👇"],
  [/(comision|onorariu).*(v[âa]nzare|v[âa]nd)|(v[âa]nzare|v[âa]nd).*(comision|onorariu)/i, "⚡ La vânzare lucrăm doar la rezultat, cu un comision de 2–4% pentru serviciile de vânzare și reprezentare. Analiza de preț pentru zonă e gratuită: [Analiză gratuită](/analiza-gratuita). Andrei continuă 👇"],
  [/g[ăa]sire(a)? chiria[șs]|chiria[șs] nou|intermediere.*chiri/i, "⚡ Găsirea chiriașului costă 50–100% din chirie, separat de administrarea clasică de 10% + TVA/lună. Andrei continuă 👇"],
  [/plas[ăa] de siguran[țt][ăa]|nu (merge|d[ăa] randament)|dac[ăa].*hotelier.*nu/i, "⚡ Dacă regimul hotelier nu dă randamentul așteptat, nu rămâneți blocat: RealTrust poate administra apartamentul în închiriere normală (clasică), la 10% + TVA/lună. Detalii în [ghidul de decizie](/ghid-proprietari-timisoara). Andrei continuă 👇"],
  [/ghid|calculator.*randament|calculeaz[ăa].*randament/i, "⚡ Ghidul de decizie gratuit, chirie clasică sau regim hotelier: [Citește ghidul](/ghid-proprietari-timisoara). Estimarea pentru apartamentul dumneavoastră: [Calculator de randament](/calculator-randament) — randamentul net estimat afișat public este până la 9,4% net, fără garanție. Andrei continuă 👇"],
  [/compara|clasic sau hotelier|hotelier sau clasic|care.*(mai bun|avantajos)/i, "⚡ Pe scurt: regimul hotelier poate aduce un venit net estimat mai mare decât chiria clasică (până la 9,4% net, estimare, nu garanție), dar variază lunar; chiria clasică e mai previzibilă, cu administrare la 10% + TVA/lună. Comparația completă: [Ghidul de decizie](/ghid-proprietari-timisoara). Andrei continuă 👇"],
  [/daune|distrug|stric[ăa]|aircover|garan[țt]ie.*oaspe/i, "⚡ Protecția la daune are 3 niveluri: oaspeți verificați pe platforme și depozit/garanție; garanțiile platformelor (AirCover la Airbnb și protecția Booking); inspecție și curățenie după fiecare plecare, ca orice defecțiune să fie identificată imediat. Andrei continuă 👇"],
  [/c[âa]te caz[ăa]ri|recenzii|scor|superhost|c[âa]te canale|experien[țt][ăa]|de c[âa]nd/i, `⚡ Administrăm ${HOST_TRUST.managedProperties} cazări active în Timișoara, cu scor ${GUEST_SCORE_RO}/10 din ${HOST_TRUST.bookingReviews} de recenzii pe Booking.com, statut Superhost pe Airbnb și promovare pe 10+ canale. În imobiliare din 2000, în regim hotelier din 2016. Andrei continuă 👇`],
  [/pachete|diferen[țt]a.*pachet|starter|esen[țt]ial|standard|premium/i, "⚡ Pachete regim hotelier, toate + TVA, din încasările nete: Starter 15% — curățenia și lenjeria rămân la proprietar, canale de bază; Esențial 18% — curățenie/lenjerie coordonate, plătite de oaspete; Standard 20% — preț dinamic, self check-in cu smart lock, 10+ canale, rapoarte în timp real; Premium 25% — tot din Standard plus manager dedicat și cont colector. Andrei continuă 👇"],
  [/clasic|termen lung|property management/i, "⚡ Administrarea în regim clasic (chirie pe termen lung) costă 10% + TVA/lună din chiria încasată: încasare chirie, relația cu chiriașul, verificarea plăților (chirie, utilități, asociație), coordonarea reparațiilor și raportare lunară transparentă. Găsirea chiriașului e separat, 50–100% din chirie. Durată minimă 1 an; ieșirea e posibilă la vânzarea imobilului, cu preluarea contractelor de noul proprietar. Regimul hotelier e 15–25% + TVA din încasările nete. Andrei continuă 👇"],
  [/contract/i, "⚡ Ne ocupăm de tot: contract de administrare pe 12 luni (primele 90 de zile sunt perioada inițială de lansare), cu prelungire automată pe 12 luni și preaviz unic scris de 30 de zile, semnat electronic, apoi contractele cu chiriașii sau oaspeții, cu anexe și situații lunare. Primești exemplarul și raportarea pe e-mail. Andrei îți explică pașii 👇"],
  [/mentenan|repara|defec|avarie|instalator|electrician/i, "⚡ Mentenanța e inclusă în administrare: avem echipe proprii (instalator, electrician, zugrav) și intervenim rapid, fără costuri de deplasare pentru lucrări mici. Primești raport foto după fiecare intervenție. Detalii de la Andrei 👇"],
  [/chiria[șs]|tenant|gazd/i, "⚡ Chiriașii sunt verificați de noi: istoric, venituri, garanție și contract solid. La regim hotelier, oaspeții sunt verificați înainte de check-in. Tu doar încasezi. Andrei îți spune cum 👇"],
  [/chirie|incasar|încasar|bani|plata|plată|venit/i, "⚡ Chiria ajunge în contul tău lunar, cu raport transparent pe fiecare lună: încasări, cheltuieli, ocupare. La regim hotelier randamentul net estimat e 6,5–9,4%/an. Andrei îți face calculul pe apartamentul tău 👇"],
  [/administr|property management|gestion/i, "⚡ RealTrust oferă două variante: administrare clasică pe termen lung la 10% + TVA/lună din chiria încasată sau Regim Hotelier ApArt Hotel (randament net estimat 6,5–9,4%/an, comision 15–25% + TVA din încasările nete). Andrei te ajută să alegi 👇"],

  [/randament|yield|roi/i, "⚡ Pe scurt: în regim hotelier, randamentul net estimat e 6,5–9,4%/an, cu administrarea RealTrust de 15–25% + TVA. Andrei îți face imediat calculul exact 👇"],
  [/comision|commission|cost/i, "⚡ Administrarea RealTrust este de 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) după comisioanele platformelor, fără TVA cazare, fără taxa de ședere și fără taxa de curățenie a oaspetelui. Pachete: Starter 15%, Esențial 18%, Standard 20%, Premium 25%. Taxa de ședere rămâne în sarcina proprietarului. Detaliile vin imediat 👇"],
  [/evaluare|evaluation|preț|pret|price/i, "⚡ Evaluarea este gratuită și se face la apartament. Lasă-ne numărul și îți scriem pe WhatsApp în câteva minute. Andrei continuă 👇"],
  [/disponibil|availability|libere|free now/i, "⚡ Verific disponibilitatea live acum. Rezervarea directă are -5% cu codul DIRECT5 👇"],
  [/sun|call|apel|programe|rezerv|book/i, "⚡ Sigur! Scrie-ne numărul tău de telefon aici și te contactăm imediat, sau folosește butonul WhatsApp de jos 👇"],
];
// Instant value estimate from the message text: "<N> mp" + optional Timișoara zone.
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const getInstantEstimate = (msg: string): string | null => {
  const m = msg.match(/(\d{2,4})\s*(mp|m2|m²|metri)/i);
  if (!m) return null;
  const sqm = parseInt(m[1], 10);
  if (sqm < 12 || sqm > 1000) return null;
  const text = norm(msg);
  const known = neighborhoods.filter((n) => n.avgPricePerSqm > 0);
  const zone = known.find((n) => text.includes(norm(n.name)) || text.includes(n.slug.replace(/-/g, " ")));
  const cityAvg = known.length ? Math.round(known.reduce((a, n) => a + n.avgPricePerSqm, 0) / known.length) : 1900;
  const factor = /\bcasa|vila\b/.test(text) ? 1.1 : /\bteren\b/.test(text) ? 0.25 : /comercial|spatiu/.test(text) ? 1.05 : 1;
  const ppsqm = Math.round((zone?.avgPricePerSqm ?? cityAvg) * factor);
  const mid = Math.round((ppsqm * sqm) / 500) * 500;
  const f = (v: number) => `${(Math.round(v / 500) * 500).toLocaleString("ro-RO")} €`;
  return `⚡ **Estimare rapidă:** ${f(mid * 0.92)} – ${f(mid * 1.08)} (≈${ppsqm.toLocaleString("ro-RO")} €/mp${zone ? ` în ${zone.name}` : ", media Timișoara"}, ${sqm} mp). Vezi ofertele comparabile: [Anunțuri de vânzare RealTrust](/imobiliare). Lasă-mi e-mailul sau telefonul și îți trimit oferta detaliată. Andrei continuă 👇`;
};

const SELL_INTENT = /\b(vreau|doresc|as vrea|aș vrea)\s+(sa|să)\s+(vand|vând|vinde)|\bvand\b|\bvând\b/i;

const getInstantReply = (msg: string, fallback = false): string | null => {
  const est = getInstantEstimate(msg);
  if (est) return est;
  if (SELL_INTENT.test(msg)) return "⚡ Perfect! Uite anunțurile de vânzare RealTrust din Timișoara: [Vezi anunțurile](/imobiliare) · [Evaluare gratuită](/evaluare-gratuita). Scrie-mi suprafața, zona și e-mailul și îți trimit linkul și estimarea. Andrei continuă 👇";
  if (/estim|valoare/i.test(msg)) return "⚡ Scrie-mi suprafața și zona (ex: „2 camere, 55 mp, Iosefin”) și îți calculez imediat valoarea estimată 👇";
  for (const [re, reply] of INSTANT_REPLIES) if (re.test(msg)) return reply;
  return fallback ? "⚡ Am primit mesajul tău! Andrei îți răspunde chiar acum 👇 (dacă preferi, lasă numărul și îți scriem pe WhatsApp)" : null;
};

// Quick-start chips shown in an empty chat. "whatsapp" opens the handoff instead of asking the AI.


const TEASER_DELAY_MS = 5000;
const TEASER_SEEN_KEY = "rt_andrei_teaser_seen";

// --- Report Parser ---
const parsePropertyReport = (text: string): PropertyReport | null => {
  const match = text.match(/<RAPORT_JSON>([\s\S]*?)<\/RAPORT_JSON>/);
  if (!match) return null;
  try { return JSON.parse(match[1].trim()); } catch { return null; }
};
const cleanReportFromText = (text: string) => text.replace(/<RAPORT_JSON>[\s\S]*?<\/RAPORT_JSON>/g, "").trim();

const QUALIFICATION_ZONES = ["Centru", "Paltim", "Iulius Town", "City of Mara", "Nord-One", "Monarch", "Ateneo", "Vivalia", "Altă zonă"];

const AIChatbot = ({ initialOpen = false }: { initialOpen?: boolean } = {}) => {
  const { language } = useLanguage();
  const reduceMotion = useReducedMotion();
  const currentPath = typeof window !== "undefined" ? window.location.pathname : "/";
  const [isOpen, setIsOpen] = useState(initialOpen);
  const chatAccess = useChatAccess(language);
  // Verificarea anti-robot pornește la deschiderea chatului, ca primul mesaj să nu aștepte.
  const prepareChat = chatAccess.prepare;
  useEffect(() => { if (isOpen) prepareChat(); }, [isOpen, prepareChat]);
  const [showTeaser, setShowTeaser] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  // Hide bottom bars / floating WhatsApp while the panel is open (chat has its own WhatsApp link).
  useEffect(() => {
    setAndreiChatOpen(isOpen && !isMinimized);
    return () => setAndreiChatOpen(false);
  }, [isOpen, isMinimized]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [isConnectingVoice, setIsConnectingVoice] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [ratingGiven, setRatingGiven] = useState<number | null>(null);
  const [messageCount, setMessageCount] = useState(0);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  
  // --- HostScan Features ---
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [propertyReport, setPropertyReport] = useState<PropertyReport | null>(null);
  const [showQualificationWizard, setShowQualificationWizard] = useState(false);
  const [qualificationData, setQualificationData] = useState<QualificationData | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = localStorage.getItem("apart_qualification_data");
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [wizardForm, setWizardForm] = useState({ name: "", phone: "", zone: "Centru" });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [messages, setMessages] = useState<Message[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved).map((m: any) => ({ ...m, timestamp: new Date(m.timestamp) })) : [];
    } catch { return []; }
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sharedContext = useOptionalSharedAssistantContext();

  // --- Translations ---
  const t = {
    ro: {
      title: "Andrei",
      role: "Consultant Virtual RealTrust & ApArt Hotel",
      status: "Online · Răspunde instant",
      openLabel: "Deschide chatul cu Andrei, consultant virtual RealTrust & ApArt Hotel",
      teaser: "Bună! Sunt Andrei de la RealTrust & ApArt Hotel. Vă ajut cu o rezervare de cazare, cu vânzarea, închirierea sau cumpărarea unui apartament ori cu administrarea în regim hotelier și estimarea randamentului?",
      closeTeaser: "Închide mesajul de întâmpinare",
      closeChat: "Închide chatul",
      whatsapp: "Continuă pe WhatsApp",
      whatsappHint: "Rezumatul discuției se completează automat",
      greeting: "Bună ziua! Sunt **Andrei**, consultantul virtual **RealTrust & ApArt Hotel**. 👋\n\nVă ajut cu **rezervarea unei cazări**, cu **vânzarea, închirierea sau cumpărarea unui apartament**, cu **administrarea în regim hotelier sau clasic (10% + TVA/lună)** ori cu **evaluarea și estimarea randamentului** — inclusiv [ghidul de decizie](/ghid-proprietari-timisoara). Oricând puteți continua pe WhatsApp cu echipa noastră.",
      placeholder: "Scrieți-i lui Andrei...",
      power: "Echipa RealTrust poate prelua discuția",
      quickActions: QUICK_CHIPS.ro,
      error: "Momentan nu pot răspunde complet. Scrie-ne pe WhatsApp și te ajutăm imediat: [Continuă pe WhatsApp](https://wa.me/40799069256)",
      errorNetwork: "Conexiune întreruptă. Verifică internetul.",
      errorRateLimit: "Prea multe cereri. Așteaptă un moment.",
      copied: "Copiat!",
      newChat: "Conversație nouă",
      retry: "Încearcă din nou",
      voiceListening: "Ascult...",
      voiceSpeaking: "Vorbesc...",
      voiceModeActive: "Mod vocal activ",
      endCall: "Închide apelul",
      continueVoice: "Continuă vocal",
    },
    en: {
      title: "Andrei",
      role: "RealTrust & ApArt Hotel Virtual Consultant",
      status: "Online · Replies instantly",
      openLabel: "Open the chat with Andrei, RealTrust & ApArt Hotel virtual consultant",
      teaser: "Hi! I'm Andrei from RealTrust & ApArt Hotel. Can I help with booking a stay, selling, renting or buying an apartment, or with short-term rental management and a yield estimate?",
      closeTeaser: "Close the welcome message",
      closeChat: "Close chat",
      whatsapp: "Continue on WhatsApp",
      whatsappHint: "The conversation summary is filled in automatically",
      greeting: "Hello! I'm **Andrei**, the **RealTrust & ApArt Hotel** virtual consultant. 👋\n\nI can help with **booking a stay**, with **selling, renting or buying an apartment**, with **short-term rental management or classic long-term administration (10% + VAT/month)**, or with a **valuation and yield estimate**. You can continue on WhatsApp with our team at any time.",
      placeholder: "Write to Andrei...",
      power: "The RealTrust team can take over",
      quickActions: QUICK_CHIPS.en,
      error: "I can't answer fully right now. Message us on WhatsApp and we'll help you right away: [Continue on WhatsApp](https://wa.me/40799069256)",
      errorNetwork: "Connection lost. Check your internet.",
      errorRateLimit: "Too many requests. Please wait.",
      copied: "Copied!",
      newChat: "New chat",
      retry: "Try again",
      voiceListening: "Listening...",
      voiceSpeaking: "Speaking...",
      voiceModeActive: "Voice mode active",
      endCall: "End call",
      continueVoice: "Continue with voice",
    }
  };
  const text = t[language as keyof typeof t] || t.ro;

  // --- Add message helper ---
  const addMessage = useCallback((role: "user" | "assistant", content: string, source: "text" | "voice" = "text") => {
    const newMessage: Message = {
      id: crypto.randomUUID(),
      role,
      content,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, newMessage]);
    sharedContext?.addMessage(role, content, source);
  }, [sharedContext]);

  // --- ElevenLabs Voice ---
  const voiceRetryCount = useRef(0);
  const conversation = useConversation({
    // The agent declares these client tools; without handlers its tool calls fail silently.
    clientTools: {
      list_properties: (params: any) => voiceBookingTools.list_properties(params),
      check_availability: (params: any) => voiceBookingTools.check_availability(params),
      create_booking: (params: any) => voiceBookingTools.create_booking(params),
      search_local_guide: (params: any) => voiceBookingTools.search_local_guide(params),
      get_guest_guide: (params: any) => voiceBookingTools.get_guest_guide(params),
      submit_review: (params: any) => voiceBookingTools.submit_review(params),
      calculate_roi: (params: any) => voiceBookingTools.calculate_roi(params),
      capture_lead: (params: any) => voiceBookingTools.capture_lead(params),
    },
    onConnect: () => {
      console.log("[AIChatbot] Voice connected successfully");
      voiceRetryCount.current = 0;
      setIsConnectingVoice(false);
      toast.success(language === "ro" ? "Mod vocal activat!" : "Voice mode activated!");
    },
    onDisconnect: (details: unknown) => {
      console.log("[AIChatbot] Voice disconnected", details);
      if (isVoiceErrorDisconnect(details)) {
        toast.error(language === "ro" ? "Convorbirea vocală s-a întrerupt. Încercați din nou sau scrieți-ne în chat." : "The voice call was interrupted. Try again or write to us in the chat.");
      }
      setVoiceMode(false);
      setIsConnectingVoice(false);
    },
    onMessage: (payload: any) => {
      // Support both old format (role/message) and new format (type-based events)
      if (payload.type === "user_transcript" && payload.user_transcription_event?.user_transcript) {
        addMessage("user", payload.user_transcription_event.user_transcript, "voice");
      } else if (payload.type === "agent_response" && payload.agent_response_event?.agent_response) {
        addMessage("assistant", payload.agent_response_event.agent_response, "voice");
      } else if (payload.role === "user" && payload.message) {
        addMessage("user", payload.message, "voice");
      } else if (payload.role === "agent" && payload.message) {
        addMessage("assistant", payload.message, "voice");
      }
    },
    onError: (error: any) => {
      console.error("[AIChatbot] Voice error:", error);
      setVoiceMode(false);
      setIsConnectingVoice(false);
      toast.error(language === "ro" ? "Eroare la conexiunea vocală. Încercați din nou." : "Voice connection error. Try again.");
    },
  });

  const startVoiceMode = async () => {
    setIsConnectingVoice(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { data, error } = await supabase.functions.invoke("elevenlabs-conversation-token", { body: { language } });

      if (error || !data?.token) {
        console.error("[AIChatbot] Token error:", error, "data:", data);
        stream.getTracks().forEach(t => t.stop());
        throw new Error("Failed to get voice token");
      }

      console.log("[AIChatbot] Token received, starting WebRTC for agent:", data.agentId);
      await startAndreiVoiceSession(conversation.startSession as any, data, { pagePath: window.location.pathname, language });
      stream.getTracks().forEach(t => t.stop());
      setVoiceMode(true);
    } catch (error: any) {
      console.error("[AIChatbot] startVoiceMode error:", error?.message || error);
      setIsConnectingVoice(false);
      if (error.name === "NotAllowedError") {
        toast.error(language === "ro" ? "Permite accesul la microfon" : "Allow microphone access");
      } else {
        toast.error(language === "ro" ? "Nu s-a putut activa modul vocal. Încercați din nou." : "Could not activate voice mode. Try again.");
      }
    }
  };

  const endVoiceMode = async () => {
    await conversation.endSession();
    setVoiceMode(false);
  };

  // --- PDF Export ---
  const exportPDF = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Andrei - Consultant Virtual RealTrust & ApArt Hotel", 10, 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    let y = 35;
    messages.forEach(m => {
      const prefix = m.role === "user" ? "Client" : "Andrei";
      const lines = doc.splitTextToSize(`${prefix}: ${m.content}`, 180);
      if (y + (lines.length * 5) > 280) { doc.addPage(); y = 20; }
      doc.text(lines, 10, y);
      y += (lines.length * 5) + 8;
    });
    doc.save("RealTrust_Andrei_Conversatie.pdf");
  };

  // --- Image Upload Handler ---
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error(language === "ro" ? "Imaginea este prea mare (max 5MB)" : "Image too large (max 5MB)");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAttachedImage(reader.result as string);
    reader.readAsDataURL(file);
    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // --- Qualification Wizard Submit ---
  const handleQualificationSubmit = () => {
    if (!wizardForm.name.trim() || !wizardForm.phone.trim()) {
      toast.error(language === "ro" ? "Completează numele și telefonul" : "Please fill in name and phone");
      return;
    }
    const data: QualificationData = { name: wizardForm.name.trim(), phone: wizardForm.phone.trim(), zone: wizardForm.zone };
    setQualificationData(data);
    localStorage.setItem("apart_qualification_data", JSON.stringify(data));
    setShowQualificationWizard(false);
    // Start conversation with context
    handleSend(language === "ro" 
      ? `Salut! Sunt ${data.name}. Am un apartament în zona ${data.zone} și vreau o analiză de potențial.`
      : `Hi! I'm ${data.name}. I have an apartment in ${data.zone} and I'd like a potential analysis.`
    );
  };

  // --- Streaming Send with auto-retry for network errors ---
  const handleSend = async (overrideMessage?: string, retryCount = 0) => {
    const content = overrideMessage || input.trim();
    const hasImage = !!attachedImage;
    if ((!content && !hasImage) || isLoading) return;

    if (abortControllerRef.current) abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();

    const currentImage = attachedImage;
    const assistantId = retryCount === 0 ? crypto.randomUUID() : undefined;
    // Instant service answer is merged into Andrei's own bubble; his reply streams below it.
    const instant = content ? getInstantReply(content, false) : null;
    const prefix = instant ? instant.replace(/\s*(Andrei continuă\s*)?👇\s*$/u, "").trim() + "\n\n" : "";
    if (retryCount === 0) {
      setMessages(prev => [
        ...prev,
        { id: crypto.randomUUID(), role: "user", content: content || (language === "ro" ? "Am atașat o imagine cu proprietatea." : "I attached a property image."), timestamp: new Date(), imagePreview: currentImage || undefined },
        { id: assistantId!, role: "assistant", content: prefix, isStreaming: true, timestamp: new Date() }
      ]);
      setInput("");
      setAttachedImage(null);
    }
    const targetId = assistantId || messages.filter(m => m.role === "assistant").pop()?.id || "";
    setIsLoading(true);

    try {
      const apiKey = getSupabasePublishableKey();
      if (!apiKey || apiKey === "invalid-publishable-key") throw new Error("missing_env");
      const chatToken = await chatAccess.ensureToken();
      if (!chatToken) throw new Error("verification");

      const response = await fetch(STREAM_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
          "apikey": apiKey,
          "Accept": "text/event-stream",
        },
        body: JSON.stringify({
          message: content || "",
          sessionId: (() => { try { let id = sessionStorage.getItem("rt_chat_sid"); if (!id) { id = crypto.randomUUID(); sessionStorage.setItem("rt_chat_sid", id); } return id; } catch { return ""; } })(),
          language,
          conversationHistory: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          pageContext: currentPath,
          pageTitle: /\/(proprietate|imobiliare|anunt|cazare)\//.test(currentPath) ? document.title : "",
          pageDescription: /\/(proprietate|imobiliare|anunt|cazare)\//.test(currentPath) ? (document.querySelector('meta[name="description"]')?.getAttribute("content") || "") : "",
          pageUrl: /\/(proprietate|imobiliare|anunt|cazare)\//.test(currentPath) ? window.location.href.split("#")[0] : "",
          imageBase64: hasImage ? currentImage : undefined,
          qualificationContext: qualificationData || undefined,
          chatToken,
        }),
        signal: abortControllerRef.current.signal,
      });

      if (!response.ok) {
        if (response.status === CHAT_VERIFICATION_STATUS) { chatAccess.invalidate(); throw new Error("verification_expired"); }
        if (response.status === 429) throw new Error("rate_limit");
        if (response.status === 402) throw new Error("payment_required");
        throw new Error("server_unavailable");
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      let buffer = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let newlineIndex: number;
          while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
            let line = buffer.slice(0, newlineIndex);
            buffer = buffer.slice(newlineIndex + 1);
            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (line.startsWith(":") || line.trim() === "") continue;
            if (!line.startsWith("data: ")) continue;

            const jsonStr = line.slice(6).trim();
            if (jsonStr === "[DONE]") break;

            try {
              const parsed = JSON.parse(jsonStr);
              if (parsed.error) {
                if (parsed.error === "rate_limit" || parsed.error === "ai_rate_limit") throw new Error("rate_limit");
                throw new Error(parsed.error);
              }
              if (parsed.delta) {
                acc += parsed.delta;
                const id = retryCount === 0 ? assistantId! : targetId;
                setMessages(prev => prev.map(m => m.id === id ? { ...m, content: prefix + acc } : m));
              }
            } catch (e) {
              if (e instanceof Error && (e.message === "rate_limit" || e.message === "network")) throw e;
            }
          }
        }
      }
      const id = retryCount === 0 ? assistantId! : targetId;
      
      // --- Parse report from completed response ---
      const report = parsePropertyReport(acc);
      if (report) {
        setPropertyReport(report);
        acc = cleanReportFromText(acc);
      }
      
      setMessages(prev => prev.map(m => m.id === id ? { ...m, isStreaming: false, content: (prefix + acc).trim() || text.error } : m));
      // Show rating prompt after 3+ user messages
      setMessageCount(prev => {
        const next = prev + 1;
        if (next >= 3 && !ratingGiven) setShowRating(true);
        return next;
      });
    } catch (e: any) {
      if (e.name === "AbortError") {
        if (retryCount === 0 && assistantId) setMessages(prev => prev.filter(m => m.id !== assistantId));
        return;
      }

      // Sesiune expirată: o nouă verificare și o singură reîncercare.
      if (e.message === "verification_expired" && retryCount < 1) {
        return handleSend(content, retryCount + 1);
      }

      // Auto-retry once for network errors on mobile
      const isNetworkError = e.message === "network" || e.message === "Failed to fetch" || e.name === "TypeError";
      if (isNetworkError && retryCount < 1) {
        console.log("[AIChatbot] Network error, auto-retrying in 1.5s...");
        await new Promise(r => setTimeout(r, 1500));
        return handleSend(content, retryCount + 1);
      }

      let errorMessage = text.error;
      if (e.message === "rate_limit") errorMessage = text.errorRateLimit;
      else if (e.message === "verification" || e.message === "verification_expired") errorMessage = language === "ro"
        ? "Nu am putut confirma verificarea de securitate. Vă rog reîncercați sau scrieți-ne pe WhatsApp: 0799 069 256."
        : "We couldn't complete the security check. Please try again or message us on WhatsApp: +40 799 069 256.";
      // 402 / 5xx / timeout / lost connection: honest WhatsApp fallback (text.error).

      const id = retryCount === 0 ? assistantId! : targetId;
      // Keep the instant ⚡ answer visible above the fallback.
      setMessages(prev => prev.map(m => m.id === id ? { ...m, content: (prefix + errorMessage).trim(), isStreaming: false, isError: true } : m));
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  // --- Copy message ---
  const handleCopyMessage = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      toast.success(text.copied);
      setTimeout(() => setCopiedMessageId(null), 2000);
    } catch {}
  };

  // --- Effects ---
  // Init greeting
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{ id: "greeting", role: "assistant", content: text.greeting, timestamp: new Date() }]);
      return;
    }
    // Saved chats keep their history, but the welcome bubble always shows the current identity.
    setMessages(prev => prev.map(m => m.id.startsWith("greeting") ? { ...m, content: text.greeting } : m));
  }, [language]);

  // Discreet welcome bubble: once per browser session, 5 s after the launcher appears.
  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem(TEASER_SEEN_KEY) === "1"; } catch { /* noop */ }
    if (seen || isOpen) return;
    const timer = setTimeout(() => setShowTeaser(true), TEASER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const dismissTeaser = useCallback(() => {
    setShowTeaser(false);
    try { sessionStorage.setItem(TEASER_SEEN_KEY, "1"); } catch { /* noop */ }
  }, []);

  const openChat = useCallback(() => {
    setIsOpen(true); setIsMinimized(false); setHasUnread(false);
    dismissTeaser();
  }, [dismissTeaser]);

  const openWhatsAppHandoff = useCallback((source: string) => {
    trackCriticalConversion("whatsapp_click", { source });
    const url = buildHandoffUrl(messages, {
      language: language === "en" ? "en" : "ro",
      pageUrl: typeof window !== "undefined" ? window.location.href.split("#")[0] : undefined,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  }, [messages, language]);

  // Private thread: pull messages Andrei writes manually from Admin into this chat
  useEffect(() => {
    let sid = "";
    try { sid = sessionStorage.getItem("rt_chat_sid") || ""; } catch { /* noop */ }
    if (!sid) return;
    const key = `rt_chat_agent_since_${sid}`;
    let stopped = false;
    const poll = async () => {
      try {
        const apiKey = getSupabasePublishableKey();
        const since = localStorage.getItem(key) || new Date(Date.now() - 7 * 864e5).toISOString();
        const r = await fetch(`${supabaseConfig.url}/functions/v1/chat-thread`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, apikey: apiKey },
          body: JSON.stringify({ sessionId: sid, since }),
        });
        if (!r.ok || stopped) return;
        const { messages: agentMsgs = [] } = await r.json();
        if (!agentMsgs.length) return;
        localStorage.setItem(key, agentMsgs[agentMsgs.length - 1].created_at);
        setMessages(prev => {
          const ids = new Set(prev.map(m => m.id));
          const add = agentMsgs.filter((m: any) => !ids.has(m.id)).map((m: any) => ({
            id: m.id, role: "assistant" as const, content: `👤 **Andrei (RealTrust):** ${m.content}`, timestamp: new Date(m.created_at),
          }));
          return add.length ? [...prev, ...add] : prev;
        });
        if (!isOpen) setHasUnread(true);
      } catch { /* network hiccup — retry next tick */ }
    };
    poll();
    const t = setInterval(poll, isOpen ? 8000 : 30000);
    return () => { stopped = true; clearInterval(t); };
  }, [isOpen, messages.length > 1]);


  // Persist messages
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30))); } catch {}
  }, [messages]);

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) {
      const viewport = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
      viewport?.scrollTo({ top: viewport.scrollHeight, behavior: "smooth" });
    }
  }, [messages]);

  // Focus input
  useEffect(() => {
    if (isOpen && !isMinimized && inputRef.current && !voiceMode) inputRef.current.focus();
  }, [isOpen, isMinimized, voiceMode]);

  // Unread badge only for real replies written by the team from Admin (see polling above).

  // Open from external event
  useEffect(() => {
    window.addEventListener('open-ai-chatbot', openChat);
    return () => window.removeEventListener('open-ai-chatbot', openChat);
  }, [openChat]);

  // Transfer callback
  useEffect(() => {
    sharedContext?.onTransferToText(() => {
      setIsOpen(true); setIsMinimized(false); setHasUnread(false);
      if (voiceMode) { conversation.endSession(); setVoiceMode(false); }
    });
  }, [sharedContext, voiceMode, conversation]);

  // Sync voice messages from shared context
  useEffect(() => {
    if (sharedContext?.messages) {
      const voiceMessages = sharedContext.messages.filter(m => m.source === "voice");
      voiceMessages.forEach(vm => {
        const exists = messages.some(m => m.content === vm.content && Math.abs(m.timestamp.getTime() - vm.timestamp.getTime()) < 1000);
        if (!exists) {
          setMessages(prev => [...prev, { id: vm.id, role: vm.role, content: vm.content, timestamp: vm.timestamp }]);
        }
      });
    }
  }, [sharedContext?.messages]);

  // Cleanup
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (conversation.status === "connected") conversation.endSession();
    };
  }, []);

  const handleTransferToVoice = async () => {
    setIsOpen(false);
    toast.info(language === "ro" ? "Se activează modul vocal..." : "Activating voice mode...");
    
    // CRITICAL: Request microphone DIRECTLY in click handler to preserve user gesture context
    // Mobile browsers block getUserMedia if not called directly from a user interaction
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } 
      });
      // Pass the pre-acquired stream via custom event (same pattern as FloatingActionMenu)
      window.dispatchEvent(new CustomEvent('elevenlabs-toggle-voice', { detail: { stream } }));
    } catch (error: any) {
      console.error("[AIChatbot] Microphone access error:", error);
      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        toast.error(language === "ro" ? "Vă rugăm să permiteți accesul la microfon din setările browser-ului." : "Please allow microphone access in your browser settings.");
      } else if (error.name === "NotFoundError") {
        toast.error(language === "ro" ? "Nu s-a detectat niciun microfon." : "No microphone detected.");
      } else {
        toast.error(language === "ro" ? "Eroare la accesarea microfonului." : "Error accessing microphone.");
      }
    }
  };

  const handleNewChat = () => {
    setMessages([{ id: "greeting-" + Date.now(), role: "assistant", content: text.greeting, timestamp: new Date() }]);
    if (voiceMode) endVoiceMode();
    setShowRating(false);
    setRatingGiven(null);
    setMessageCount(0);
    setPropertyReport(null);
    setAttachedImage(null);
  };

  const handleRating = async (rating: number) => {
    setRatingGiven(rating);
    setShowRating(false);
    try {
      await supabase.from("chat_ratings").insert({
        rating,
        session_id: crypto.randomUUID(),
      });
    } catch {}
    if (rating >= 4) {
      const thankMsg = language === "ro"
        ? "🙏 Mulțumim pentru evaluare! Dacă doriți, ne-ar face plăcere să ne lăsați un [review pe Google](https://share.google/oNmn1ltr7L0OEiHet)."
        : "🙏 Thank you for your rating! If you would like, we would love a [Google review](https://share.google/oNmn1ltr7L0OEiHet).";
      addMessage("assistant", thankMsg);
    } else {
      const supportMsg = language === "ro"
        ? "Ne pare rău că experiența nu a fost pe măsura așteptărilor. Vă putem conecta direct cu managerul nostru pentru clarificări: [WhatsApp Manager](https://wa.me/40799069256)"
        : "We are sorry the experience did not meet your expectations. We can connect you directly with our manager: [WhatsApp Manager](https://wa.me/40799069256)";
      addMessage("assistant", supportMsg);
    }
  };

  // ─── RENDER ───────────────────────────────────────────────

  return (
    <>
      {/* Compact launcher: avatar bubble (mobile) / avatar + status pill (desktop) */}
      <AnimatePresence>
        {!isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-24 z-40 flex items-end gap-2"
          >
            <AnimatePresence>
              {showTeaser && (
                <motion.div
                  key="teaser"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 12, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 8 }}
                  transition={{ type: "spring", damping: 22, stiffness: 260 }}
                  className="relative mb-1 flex max-w-[min(15rem,calc(100vw-7rem))] items-start rounded-2xl rounded-br-md border border-border bg-card shadow-lg"
                >
                  <button
                    type="button"
                    onClick={openChat}
                    className="min-h-12 py-2.5 pl-3.5 pr-1 text-left text-[13px] leading-snug text-foreground"
                  >
                    {text.teaser}
                  </button>
                  <button
                    type="button"
                    onClick={dismissTeaser}
                    aria-label={text.closeTeaser}
                    className="flex h-12 w-10 shrink-0 items-start justify-center pt-2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              type="button"
              onClick={openChat}
              aria-label={text.openLabel}
              animate={showTeaser && !reduceMotion ? { rotate: [0, -8, 8, -4, 0] } : { rotate: 0 }}
              transition={{ duration: 0.6 }}
              className="relative flex h-14 min-w-14 items-center gap-3 rounded-full border border-accent/40 bg-card p-1 shadow-xl md:pr-5"
            >
              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary font-serif text-xl font-semibold text-primary-foreground">
                A
                <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-card bg-success" aria-hidden="true" />
              </span>
              <span className="hidden min-w-0 text-left md:block">
                <span className="block text-sm font-semibold leading-tight text-foreground">{text.title}</span>
                <span className="block text-[11px] leading-tight text-muted-foreground">{text.status}</span>
              </span>
              {hasUnread && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground" aria-hidden="true">1</span>
              )}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.95 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            role="dialog"
            aria-label={`${text.title} · ${text.role}`}
            className={cn(
              "fixed z-50 bg-card border border-border/50 shadow-[0_30px_100px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden transition-all duration-500",
              isMinimized
                ? "bottom-8 right-8 w-72 h-16 rounded-full"
                : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-24 right-2 md:right-4 left-2 md:left-auto w-auto max-w-[calc(100vw-1rem)] md:w-[420px] h-[min(80dvh,640px)] md:h-[min(calc(100vh-8rem),640px)] rounded-[1.75rem]"
            )}
          >
            {/* Stream Progress Bar */}
            {isLoading && (
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: "100%" }}
                transition={{ duration: 15, ease: "linear" }}
                className="h-0.5 bg-primary absolute top-0 left-0 z-10"
              />
            )}

            {/* ─── Premium Header ─── */}
            <div className="px-4 py-3 md:p-5 border-b border-border/40 flex items-center justify-between shrink-0 bg-card/80 backdrop-blur-md">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative">
                  <div className={cn(
                    "w-11 h-11 md:w-12 md:h-12 rounded-full flex items-center justify-center border shadow-lg",
                    voiceMode
                      ? "bg-accent/15 border-accent/30"
                      : "bg-accent/10 border-accent/25"
                  )}>
                    {voiceMode ? <Phone className="w-6 h-6 text-accent" /> : <span className="font-serif text-xl font-semibold text-primary" aria-hidden="true">A</span>}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-success border-2 border-card rounded-full" aria-hidden="true" />
                </div>
                {!isMinimized && (
                  <div className="min-w-0">
                    <h3 className="font-serif font-semibold text-base md:text-lg tracking-tight text-foreground truncate">
                      {voiceMode ? text.voiceModeActive : text.title}
                    </h3>
                    {!voiceMode && <p className="text-[11px] leading-tight text-muted-foreground">{text.role}</p>}
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {voiceMode ? <VoiceWave /> : (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                          <span className="text-[11px] font-medium text-success">{text.status}</span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1">
                {!isMinimized && (
                  <>
                    <Button variant="ghost" size="icon" className="rounded-xl hover:bg-muted/50 h-9 w-9" onClick={exportPDF} title="Export PDF">
                      <FileDown className="w-4 h-4 text-muted-foreground" />
                    </Button>
                    <Button variant="ghost" size="icon" className="rounded-xl hover:bg-muted/50 h-9 w-9" onClick={handleNewChat} title={text.newChat}>
                      <RotateCcw className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </>
                )}
                <Button variant="ghost" size="icon" className="rounded-xl hover:bg-muted/50 h-9 w-9 hidden md:flex" onClick={() => setIsMinimized(!isMinimized)}>
                  <Minimize2 className="w-4 h-4 text-muted-foreground" />
                </Button>
                <Button variant="ghost" size="icon" className="rounded-xl hover:bg-muted/50 h-9 w-9" aria-label={text.closeChat} onClick={() => { setIsOpen(false); setIsMinimized(false); abortControllerRef.current?.abort(); if (voiceMode) endVoiceMode(); }}>
                  <X className="w-4 h-4 text-muted-foreground" />
                </Button>
              </div>
            </div>

            {/* ─── Voice Mode Overlay ─── */}
            {!isMinimized && voiceMode && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 bg-gradient-to-b from-background to-muted/30">
                <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-32 h-32 rounded-full bg-gradient-to-br from-accent to-accent/80 flex items-center justify-center shadow-2xl mb-8">
                  <VoiceVisualizer isActive={conversation.status === "connected"} isSpeaking={conversation.isSpeaking} />
                </motion.div>
                <p className="text-lg font-medium text-center mb-2">
                  {conversation.isSpeaking ? text.voiceSpeaking : text.voiceListening}
                </p>
                <p className="text-sm text-muted-foreground text-center mb-8">
                  {language === "ro" ? "Vorbește natural, sunt aici să te ajut" : "Speak naturally, I'm here to help"}
                </p>
                {messages.length > 1 && (
                  <ScrollArea className="w-full max-h-40 mb-8">
                    <div className="space-y-2 px-4">
                      {messages.slice(-4).map((m) => (
                        <div key={m.id} className={cn("text-sm p-2 rounded-lg", m.role === "user" ? "bg-primary/10 text-right" : "bg-muted")}>
                          {m.content.slice(0, 100)}{m.content.length > 100 && "..."}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                )}
                <Button variant="destructive" size="lg" onClick={endVoiceMode} className="gap-2">
                  <PhoneOff className="w-5 h-5" /> {text.endCall}
                </Button>
              </div>
            )}

            {/* ─── Chat Body ─── */}
            {!isMinimized && !voiceMode && (
              <>
                <ScrollArea className="flex-1 px-3 py-4 md:p-5 bg-muted/20" ref={scrollRef}>
                  <div className="space-y-5">
                    {/* Empty state */}
                    {messages.length === 0 && (
                      <div className="text-center py-12 space-y-6">
                        <div className="w-20 h-20 bg-primary/10 rounded-3xl flex items-center justify-center mx-auto border border-primary/20">
                          <Layers className="w-10 h-10 text-primary/40" />
                        </div>
                        <p className="text-sm text-muted-foreground px-10 leading-relaxed font-medium">{text.greeting}</p>
                      </div>
                    )}

                    {/* Messages */}
                    {messages.map((m) => (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={cn("flex gap-2 group", m.role === "user" ? "justify-end" : "justify-start")}
                      >
                        <div className={cn(
                          "max-w-[85%] p-3.5 md:p-4 md:px-5 rounded-[1.35rem] md:rounded-[1.5rem] relative min-w-0 break-words [overflow-wrap:anywhere]",
                          m.role === "user"
                            ? "bg-card border border-border/70 rounded-tr-[0.35rem] shadow-sm"
                            : m.isError
                              ? "bg-destructive/10 border border-destructive/20 rounded-tl-[0.35rem]"
                              : "bg-accent/[0.07] border border-accent/20 rounded-tl-[0.35rem] shadow-sm"
                        )}>
                          {/* Image preview */}
                          {m.imagePreview && (
                            <img src={m.imagePreview} alt="Property" className="rounded-xl border border-border/20 max-h-40 mb-2 w-full object-cover" />
                          )}
                          <MarkdownContent content={m.content || (m.isStreaming ? "" : "...")} isStreaming={m.isStreaming && !m.content} />
                          
                          {/* Message actions */}
                          {m.role === "assistant" && m.content && !m.isStreaming && (
                            <div className="flex items-center gap-1 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => handleCopyMessage(m.id, m.content)}>
                                {copiedMessageId === m.id ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                                {copiedMessageId === m.id ? text.copied : "Copy"}
                              </Button>
                              {m.isError && (
                                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => {
                                  const idx = messages.findIndex(msg => msg.id === m.id) - 1;
                                  if (idx >= 0 && messages[idx]?.role === "user") {
                                    setMessages(prev => prev.filter(msg => !msg.isError));
                                    handleSend(messages[idx].content);
                                  }
                                }}>
                                  <RotateCcw className="w-3 h-3 mr-1" /> {text.retry}
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    ))}

                    {/* Typing indicator */}
                    {isLoading && messages[messages.length - 1]?.content === "" && (
                      <div className="flex justify-start">
                        <div className="bg-accent/[0.07] rounded-[1.5rem] rounded-tl-[0.35rem] border border-accent/20 px-5 py-3 shadow-sm">
                          <div className="flex gap-1.5 items-center">
                            {[0, 1, 2].map((i) => (
                              <motion.div key={i} className="w-2 h-2 rounded-full bg-accent/60" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }} />
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ─── Property Report Card ─── */}
                  {propertyReport && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="mx-2 mt-6 p-5 rounded-2xl bg-gradient-to-br from-primary/10 via-card to-accent/5 border border-primary/30 shadow-xl space-y-4"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-5 h-5 text-primary" />
                          <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-primary">
                            {language === "ro" ? "Raport Proprietate" : "Property Report"}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-3xl font-bold text-foreground">{propertyReport.scor}</span>
                          <span className="text-sm text-muted-foreground">/{propertyReport.max_scor}</span>
                        </div>
                      </div>
                      
                      {/* Score progress bar */}
                      <div className="h-2.5 bg-muted rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${(propertyReport.scor / propertyReport.max_scor) * 100}%` }}
                          transition={{ duration: 1, ease: "easeOut" }}
                          className={cn(
                            "h-full rounded-full",
                            propertyReport.scor >= 100 ? "bg-accent" : propertyReport.scor >= 70 ? "bg-primary" : "bg-destructive"
                          )}
                        />
                      </div>
                      
                      {/* Stats row */}
                      <div className="grid grid-cols-3 gap-3 text-center">
                        <div className="bg-background/50 rounded-xl p-2.5 border border-border/30">
                          <MapPin className="w-4 h-4 mx-auto text-muted-foreground mb-1" />
                          <p className="text-xs font-bold text-foreground">{propertyReport.zona}</p>
                          <p className="text-[10px] text-muted-foreground">{language === "ro" ? "Zonă" : "Zone"}</p>
                        </div>
                        <div className="bg-background/50 rounded-xl p-2.5 border border-border/30">
                          <TrendingUp className="w-4 h-4 mx-auto text-accent mb-1" />
                          <p className="text-xs font-bold text-foreground">{propertyReport.roi_estimat}</p>
                          <p className="text-[10px] text-muted-foreground">ROI</p>
                        </div>
                        <div className="bg-background/50 rounded-xl p-2.5 border border-border/30">
                          <span className="text-sm">€</span>
                          <p className="text-xs font-bold text-foreground">{propertyReport.tarif_noapte}€</p>
                          <p className="text-[10px] text-muted-foreground">{language === "ro" ? "Noapte" : "Night"}</p>
                        </div>
                      </div>
                      
                      {/* Consultant note */}
                      <p className="text-xs text-muted-foreground italic border-l-2 border-primary/30 pl-3">
                        "{propertyReport.note_consultant}"
                      </p>
                      
                      {/* Recommendations */}
                      {propertyReport.recomandari?.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {language === "ro" ? "Recomandări" : "Recommendations"}
                          </p>
                          {propertyReport.recomandari.map((rec, i) => (
                            <div key={i} className="flex items-center gap-2 text-xs text-foreground/80">
                              <CheckCircle2 className="w-3.5 h-3.5 text-accent shrink-0" />
                              {rec}
                            </div>
                          ))}
                        </div>
                      )}
                      
                      {/* CTA */}
                      <Button
                        variant="whatsapp"
                        size="lg"
                        className="w-full gap-2"
                        onClick={() => window.open(`https://wa.me/40799069256?text=${encodeURIComponent(
                          `Scor HostScan: ${propertyReport.scor}/${propertyReport.max_scor} pentru ${propertyReport.zona}. randament estimat: ${propertyReport.roi_estimat}. Vreau o evaluare detaliată.`
                        )}`, '_blank', 'noopener,noreferrer')}
                      >
                        {language === "ro" ? "CONTACTEAZĂ ECHIPA" : "CONTACT TEAM"}
                      </Button>
                    </motion.div>
                  )}

                  {/* Quick Actions */}
                  {messages.length <= 1 && !isLoading && !showQualificationWizard && (
                    <div className="mt-4 space-y-3">
                      <div className="grid gap-2 px-1">
                        {text.quickActions.map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => {
                              if (chip.kind === "whatsapp") openWhatsAppHandoff("ai_chatbot_quick_chip");
                              else if (chip.kind === "voice") { if (!isConnectingVoice && !voiceMode) void startVoiceMode(); }
                              else handleSend(chip.label);
                            }}
                            disabled={chip.kind === "voice" && isConnectingVoice}
                            aria-busy={chip.kind === "voice" && isConnectingVoice ? true : undefined}
                            className={cn(
                              "min-h-12 w-full rounded-xl border px-4 py-2.5 text-left text-[13px] font-medium transition-colors disabled:opacity-70",
                              chip.kind === "whatsapp"
                                ? "border-whatsapp/40 bg-whatsapp/10 text-foreground hover:bg-whatsapp/15"
                                : chip.kind === "voice"
                                  ? "border-accent/50 bg-accent/10 text-foreground hover:bg-accent/15"
                                  : "border-border/60 bg-card text-foreground hover:border-primary/40 hover:bg-primary/5",
                            )}
                          >
                            {chip.kind === "voice" && isConnectingVoice ? (
                              <span className="inline-flex items-center gap-2">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                {language === "ro" ? "Se pornește microfonul..." : "Starting microphone..."}
                              </span>
                            ) : chip.label}
                          </button>
                        ))}
                      </div>
                      {/* Qualification wizard trigger */}
                      {!qualificationData && (currentPath.includes("/pentru-proprietari") || currentPath.includes("/investitii") || currentPath === "/") && (
                        <motion.button
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          onClick={() => setShowQualificationWizard(true)}
                          className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-primary/10 to-accent/10 border border-primary/30 text-sm font-semibold text-primary hover:from-primary/20 hover:to-accent/20 transition-all flex items-center justify-center gap-2"
                        >
                          <TrendingUp className="w-4 h-4" />
                          {language === "ro" ? "📊 Analiză Proprietate — Află Scorul și randamentul" : "📊 Property Analysis — Get Score & ROI"}
                        </motion.button>
                      )}
                    </div>
                  )}

                  {/* ─── Qualification Wizard ─── */}
                  {showQualificationWizard && (
                    <motion.div
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mx-2 mt-6 p-5 rounded-2xl bg-gradient-to-br from-card to-muted/30 border border-primary/20 shadow-xl space-y-4"
                    >
                      <div className="text-center space-y-1">
                        <h3 className="text-lg font-bold text-foreground">
                          {language === "ro" ? "Analiză Proprietate" : "Property Analysis"}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {language === "ro" ? "Completează pentru o analiză personalizată cu scor și randament" : "Fill in for a personalized score and ROI analysis"}
                        </p>
                      </div>
                      
                      <div className="space-y-3">
                        <Input
                          placeholder={language === "ro" ? "Prenume *" : "First name *"}
                          value={wizardForm.name}
                          onChange={e => setWizardForm(prev => ({ ...prev, name: e.target.value }))}
                          className="h-12 rounded-xl bg-background/50 border-border/50"
                        />
                        <Input
                          type="tel"
                          placeholder={language === "ro" ? "Telefon WhatsApp * (ex: 0723...)" : "WhatsApp phone * (e.g. +40...)"}
                          value={wizardForm.phone}
                          onChange={e => setWizardForm(prev => ({ ...prev, phone: e.target.value }))}
                          className="h-12 rounded-xl bg-background/50 border-border/50"
                        />
                        <select
                          value={wizardForm.zone}
                          onChange={e => setWizardForm(prev => ({ ...prev, zone: e.target.value }))}
                          className="w-full h-12 rounded-xl bg-background/50 border border-border/50 px-3 text-sm text-foreground"
                        >
                          {QUALIFICATION_ZONES.map(z => (
                            <option key={z} value={z}>{z}</option>
                          ))}
                        </select>
                      </div>
                      
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          className="flex-1"
                          onClick={() => setShowQualificationWizard(false)}
                        >
                          {language === "ro" ? "Anulează" : "Cancel"}
                        </Button>
                        <Button
                          className="flex-1 gap-2"
                          onClick={handleQualificationSubmit}
                          disabled={!wizardForm.name.trim() || !wizardForm.phone.trim()}
                        >
                          <TrendingUp className="w-4 h-4" />
                          {language === "ro" ? "ÎNCEPE ANALIZA" : "START ANALYSIS"}
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </ScrollArea>

                {/* ─── Rating Widget ─── */}
                {showRating && !ratingGiven && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mx-5 mb-3 p-4 rounded-2xl bg-primary/5 border border-primary/20 text-center"
                  >
                    <p className="text-sm font-medium mb-2">
                      {language === "ro" ? "Cum ați evalua această conversație?" : "How would you rate this conversation?"}
                    </p>
                    <div className="flex justify-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          onClick={() => handleRating(star)}
                          className="p-1 hover:scale-125 transition-transform"
                        >
                          <Star className="w-7 h-7 text-yellow-500 hover:fill-yellow-500" />
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}

                {/* ─── Premium Input ─── */}
                  <div className="p-3 md:p-5 border-t border-border/30 bg-muted/10 backdrop-blur-sm">
                  {/* Attached image preview */}
                  {attachedImage && (
                    <div className="mb-3 relative inline-block">
                      <img src={attachedImage} alt="Preview" className="h-16 rounded-xl border border-primary/30 object-cover" />
                      <button
                        onClick={() => setAttachedImage(null)}
                        className="absolute -top-2 -right-2 w-5 h-5 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center text-[10px]"
                      >
                        ✕
                      </button>
                      <div className="flex items-center gap-1 mt-1 text-[10px] text-accent">
                        <CheckCircle2 className="w-3 h-3" />
                        {language === "ro" ? "Pregătit pentru analiză vizuală" : "Ready for visual analysis"}
                      </div>
                    </div>
                  )}

                  {/* Voice transfer banner */}
                  {messages.length > 2 && sharedContext && (
                    <button
                      onClick={handleTransferToVoice}
                      className="w-full mb-3 px-3 py-2 bg-primary/5 hover:bg-primary/10 border border-primary/20 rounded-xl flex items-center justify-center gap-2 text-sm text-primary transition-colors"
                    >
                      <Mic className="w-4 h-4" />
                      <span className="font-medium">{text.continueVoice}</span>
                    </button>
                  )}

                  {chatAccess.gate}
                  <div className="flex gap-1.5 md:gap-2 items-center">
                    {/* Camera button — plain icon, no chrome */}
                    <label className="cursor-pointer h-12 w-12 md:h-14 md:w-14 flex items-center justify-center text-muted-foreground hover:text-accent transition-colors shrink-0" aria-label={language === "ro" ? "Atașează fotografie pentru analiză" : "Attach photo for analysis"}>
                      <Camera className="w-5 h-5 md:w-6 md:h-6" />
                      <input
                        ref={fileInputRef}
                        type="file"
                        hidden
                        accept="image/*"
                        onChange={handleImageUpload}
                      />
                    </label>
                    {/* Voice mode toggle — solid gold mic, integrated in the input bar */}
                    <button
                      type="button"
                      onClick={async () => { if (voiceMode) await endVoiceMode(); else await startVoiceMode(); }}
                      aria-label={language === "ro" ? "Mod vocal cu asistentul" : "Voice mode with assistant"}
                      className={cn(
                        "h-12 w-12 md:h-14 md:w-14 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-95",
                        voiceMode || isConnectingVoice
                          ? "bg-primary text-primary-foreground shadow-lg"
                          : "bg-accent text-primary-foreground shadow-lg shadow-accent/25 hover:bg-accent/90",
                      )}
                    >
                      {isConnectingVoice
                        ? <Loader2 className="w-5 h-5 animate-spin" />
                        : voiceMode ? <Headphones className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </button>
                    <div className="relative flex-1 min-w-0">
                      <Input
                        ref={inputRef}
                        placeholder={attachedImage 
                          ? (language === "ro" ? "Descrie proprietatea (opțional)..." : "Describe the property (optional)...") 
                          : text.placeholder
                        }
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                        className="h-12 md:h-14 rounded-full bg-muted/60 border-transparent focus-visible:ring-accent/40 focus-visible:border-accent/40 text-base text-foreground placeholder:text-muted-foreground"
                        disabled={isLoading}
                        maxLength={2000}
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-12 w-12 md:h-14 md:w-14 rounded-full text-accent hover:bg-accent/10 hover:text-accent disabled:opacity-40 shrink-0"
                      onClick={() => handleSend()}
                      disabled={(!input.trim() && !attachedImage) || isLoading}
                    >
                      {isLoading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Send className="w-6 h-6" />}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between mt-3 px-1 md:px-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openWhatsAppHandoff("ai_chatbot_handoff")}
                      title={text.whatsappHint}
                      className="flex min-h-12 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-semibold text-foreground hover:bg-whatsapp/10"
                    >
                      <MessageCircle className="h-4 w-4 text-whatsapp" aria-hidden="true" />
                      {text.whatsapp}
                    </button>
                    <div className="hidden md:flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] text-muted-foreground">{input.length}/2000</span>
                      <span className="text-muted-foreground/30 mx-1">·</span>
                      <div className="w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
                      <span className="text-[10px] font-bold text-primary truncate">{text.power}</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default AIChatbot;
