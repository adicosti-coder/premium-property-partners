import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import {
  Loader2, Search, RefreshCw, ExternalLink, MapPin, Ruler, DoorOpen,
  Euro, Star, Phone, Eye, CheckCircle, MessageSquare, TrendingUp,
  Filter, Copy, Calendar, UserCheck, XCircle, Handshake, LayoutList, Columns3,
  Tag, Zap, Clock, ThumbsUp, CalendarCheck, HelpCircle, X, RotateCcw, AlertTriangle, Download,
} from "lucide-react";
import { format } from "date-fns";
import { ro } from "date-fns/locale";
import { detectObjection, OBJECTION_LABEL } from "@/lib/voiceObjections";
import ProspectInjectionRejectionStats from "./ProspectInjectionRejectionStats";
import ProspectRejectionAlerts from "./ProspectRejectionAlerts";
import ProspectAlertSettings from "./ProspectAlertSettings";
import PropertyVisionSettingsCard from "./PropertyVisionSettingsCard";
import PropertyQualityAuditReport from "./vision/PropertyQualityAuditReport";

import ProspectEnrichmentPanel, { type EnrichedImage } from "./ProspectEnrichmentPanel";

interface ProspectListing {
  id: string;
  source_platform: string;
  source_url: string;
  title: string | null;
  description: string | null;
  price: number | null;
  currency: string;
  price_per_sqm: number | null;
  location: string | null;
  zone: string | null;
  size: number | null;
  rooms: number | null;
  floor: string | null;
  year_built: number | null;
  features: string[];
  images: string[];
  contact_phone: string | null;
  contact_name: string | null;
  score: number;
  score_breakdown: Record<string, number>;
  status: string;
  admin_notes: string | null;
  tags: string[];
  prospect_type: string;
  scraped_at: string;
  last_seen_at: string;
  is_active: boolean;
  marked_invalid_at?: string | null;
  invalid_reason?: string | null;
  consecutive_failures?: number | null;
  callback_attempts?: number | null;
  next_callback_at?: string | null;
  lifecycle_status?: string | null;
  last_failure_reason?: string | null;
  enriched_title?: string | null;
  enriched_description?: string | null;
  enriched_images?: EnrichedImage[] | null;
  enrichment_status?: string | null;
  enriched_at?: string | null;
  enrichment_error?: string | null;
  enrichment_saved_at?: string | null;
}

const PROSPECT_TYPES = [
  { value: 'proprietar', label: '🏠 Proprietari', icon: '🏠' },
  { value: 'agentie', label: '🏢 Agenții', icon: '🏢' },
  { value: 'dezvoltator', label: '🏗️ Dezvoltatori', icon: '🏗️' },
  { value: 'necunoscut', label: '❓ Neclasificate', icon: '❓' },
] as const;

// ── Conversation Labels ──────────────────────────────
const CONVERSATION_LABELS = [
  { value: 'interesat', label: '🟢 Interesat', color: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border-green-300' },
  { value: 'de-urmarit', label: '🔵 De urmărit', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-300' },
  { value: 'cald', label: '🔥 Cald', color: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300 border-orange-300' },
  { value: 'rece', label: '❄️ Rece', color: 'bg-slate-100 text-slate-800 dark:bg-slate-900/40 dark:text-slate-300 border-slate-300' },
  { value: 'nu-raspunde', label: '📵 Nu răspunde', color: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-300' },
  { value: 'revine', label: '🔄 Revine el', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border-purple-300' },
  { value: 'potential-mare', label: '⭐ Potențial mare', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border-yellow-300' },
  { value: 'urgent', label: '🚨 Urgent', color: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 border-red-400' },
  { value: 'apelat-telefonic', label: '📞 Apelat telefonic', color: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300 border-teal-300' },
  { value: 'apelat-andrei', label: '🤖 Apelat de Andrei', color: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 border-sky-300' },
  { value: 'preluat-ai', label: '🎧 Preluat de AI', color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border-indigo-300' },
  { value: 'raspuns-da', label: '✅ Răspuns DA', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-300' },
  { value: 'nu-doreste', label: '⛔ Nu dorește', color: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300 border-rose-300' },
];

// ── Quick Reply Templates by Category ────────────────────────────
const QUICK_REPLY_CATEGORIES = [
  {
    id: 'proprietari',
    label: '🏠 Proprietari',
    replies: [
      {
        id: 'prop-first-contact',
        label: '👋 Primul contact',
        icon: MessageSquare,
        getMessage: (l: ProspectListing) => {
          const zone = l.zone || 'Timișoara';
          return `Bună ziua! 👋\n\nAm văzut apartamentul dvs.${l.rooms ? ` cu ${l.rooms} camere` : ''} din ${zone} pe ${l.source_platform}.\n\nSuntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Vrem să îl preluăm pentru a-l prezenta clienților noștri pe realtrust.ro, exact cu prețul/chiria și detaliile din anunțul dvs., cu 0 lei la listare și retragere oricând printr-un mesaj aici.\n\nDacă vă interesează o estimare gratuită, scrieți-mi „DA" și vă trimit calculul în 5 minute. Fără nicio obligație! 😊`;
        },
      },
      {
        id: 'prop-follow-up-1',
        label: '🔄 Follow-up #1',
        icon: Clock,
        getMessage: (l: ProspectListing) => {
          const zone = l.zone || 'Timișoara';
          return `Bună ziua! 😊\n\nV-am scris zilele trecute referitor la apartamentul din ${zone}. Înțeleg că sunteți ocupat(ă), dar voiam să vă spun că tocmai am finalizat o analiză pentru zona dvs.\n\nVă pot trimite previzualizarea anunțului preluat pe realtrust.ro, exact cu prețul/chiria și detaliile dvs. — durează 2 minute.\n\nScrieți-mi „DA" dacă vă interesează! 🏠`;
        },
      },
      {
        id: 'prop-follow-up-2',
        label: '⏰ Follow-up #2 (ultim)',
        icon: Clock,
        getMessage: (l: ProspectListing) => {
          return `Bună ziua!\n\nÎncerc ultima oară — nu vreau să deranjez. 😊\n\nSuntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Preluarea pe realtrust.ro e gratuită, cu retragere oricând printr-un mesaj aici.\n\nDacă nu e momentul potrivit, nicio problemă! Vă urez o zi frumoasă! 🙏`;
        },
      },
      {
        id: 'prop-meeting',
        label: '📅 Propunere întâlnire',
        icon: CalendarCheck,
        getMessage: () => {
          return `Super, mă bucur că sunteți interesat(ă)! 🎉\n\nCel mai bine ar fi să ne vedem 15-20 minute la apartament — vă explic exact cum funcționează și fac câteva poze pentru estimarea finală.\n\nCând v-ar conveni? Sunt flexibil:\n• Luni-Vineri: 10:00-18:00\n• Sâmbătă: 10:00-14:00\n\nSpuneți-mi o zi și o oră și confirm imediat! 📅`;
        },
      },
      {
        id: 'prop-after-meeting',
        label: '✅ După întâlnire',
        icon: ThumbsUp,
        getMessage: () => {
          return `Bună ziua! 😊\n\nMultumesc pentru întâlnirea de azi! A fost o plăcere să văd apartamentul — arată foarte bine și are potențial excelent.\n\nVă trimit estimarea personalizată în scris, cu ipotezele ei, fără garanție de venit.\n\nVă trimit contractul și toate detaliile pe email. Dacă aveți întrebări, sunt la dispoziție! 🙏`;
        },
      },
      {
        id: 'prop-objection',
        label: '🤔 Răspuns obiecții',
        icon: HelpCircle,
        getMessage: () => {
          return `Preocuparea e legitimă. 😊\n\nTermenii, pe scurt:\n\n✅ Contract pe 12 luni; după primele 90 de zile, ieșire gratuită cu preaviz de 30 de zile\n✅ Fără garanție de chirie sau venit — estimările sunt estimative\n✅ Utilitățile rămân la proprietar și nu reduc baza comisionului\n✅ Fotografii profesionale 50% proprietar / 50% RealTrust, niciodată incluse\n✅ Primiți decont lunar detaliat\n\nCe ziceți, programăm o discuție de 15 min să clarificăm totul? 🤝`;
        },
      },
    ],
  },
  {
    id: 'agentii',
    label: '🏢 Agenții',
    replies: [
      {
        id: 'agent-intro',
        label: '👋 Prezentare parteneriat',
        icon: MessageSquare,
        getMessage: (l: ProspectListing) => {
          return `Bună ziua! 👋\n\nSunt de la RealTrust ApartHotel și am văzut anunțul dvs. din ${l.zone || 'Timișoara'} pe ${l.source_platform}.\n\nLucrăm cu agenții imobiliare: preluăm anunțurile proprietarilor pe realtrust.ro și, separat, le putem prezenta alternativa de administrare.\n\n📈 Randament net estimat 6,5–9,4% anual, fără garanție\n🤝 Comisionul de referral se stabilește contractual\n🔄 Parteneriat pe termen lung\n\nV-ar interesa o discuție de 10 minute despre cum putem colabora? 😊`;
        },
      },
      {
        id: 'agent-follow-up',
        label: '🔄 Follow-up agenție',
        icon: Clock,
        getMessage: (l: ProspectListing) => {
          return `Bună ziua! 😊\n\nV-am contactat recent cu o propunere de parteneriat.\n\nSuntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Comisionul de referral se stabilește contractual.\n\nAveți 5 minute pentru o discuție telefonică? Pot suna oricând între 9-18. 📞`;
        },
      },
      {
        id: 'agent-proposal',
        label: '📋 Propunere formală',
        icon: CalendarCheck,
        getMessage: () => {
          return `Bună ziua! 🎉\n\nMă bucur de interes! Iată ce oferim în parteneriat:\n\n📌 Model de colaborare:\n• Comisionul de referral se stabilește contractual\n• Fără costuri pentru agenție la listare\n\n📌 Ce facem noi:\n• Preluarea anunțului pe realtrust.ro, cu cereri filtrate\n• Administrare în pachetele 15/18/20/25% + TVA, dacă proprietarul alege\n• Decont lunar transparent, fără garanție de venit\n\nVă pot trimite contractul cadru pe email? Care e adresa? 📧`;
        },
      },
    ],
  },
  {
    id: 'dezvoltatori',
    label: '🏗️ Dezvoltatori',
    replies: [
      {
        id: 'dev-intro',
        label: '👋 Prim contact dezvoltator',
        icon: MessageSquare,
        getMessage: (l: ProspectListing) => {
          return `Bună ziua! 👋\n\nSunt de la RealTrust ApartHotel — administrăm apartamente în regim hotelier în Timișoara.\n\nAm văzut proiectul dvs. din ${l.zone || 'Timișoara'} și cred că apartamentele ar avea un randament excelent în regim hotelier.\n\n🏠 Putem prelua blocuri întregi sau apartamente individuale\n📈 randament net estimat 6,5–9,4% anual pentru investitori\n🤝 Parteneriat fără exclusivitate\n\nAți fi deschis(ă) la o întâlnire de 30 min pentru a discuta posibilitățile? 🏗️`;
        },
      },
      {
        id: 'dev-follow-up',
        label: '🔄 Follow-up dezvoltator',
        icon: Clock,
        getMessage: (l: ProspectListing) => {
          return `Bună ziua! 😊\n\nRevenim cu propunerea pentru complexul din ${l.zone || 'Timișoara'}.\n\nAm pregătit o analiză de randament pentru apartamentele tip studio și 2 camere. Rezultatele arată:\n\n📊 Estimarea pe tip de apartament o trimitem în scris, cu ipotezele ei\n📊 randament net estimat: 6,5–9,4% anual, fără garanție\n\nPutem organiza o prezentare la sediul dvs.? Durează max 30 minute. 📅`;
        },
      },
      {
        id: 'dev-bulk',
        label: '📦 Ofertă bloc / complex',
        icon: CalendarCheck,
        getMessage: (l: ProspectListing) => {
          return `Bună ziua! 🎉\n\nPentru complexuri noi, oferim pachet special:\n\n🏢 Pentru dezvoltatori:\n• Preluăm unități individuale sau mai multe\n• Administrare în pachetele 15/18/20/25% + TVA\n• Fotografii profesionale 50% proprietar / 50% RealTrust, niciodată incluse\n• Marketing pe canalele din pachetul ales\n\n📈 Avantaje pentru cumpărători:\n• Randament estimat 6,5–9,4%, nu garantat\n• Zero bătăi de cap — administrare completă\n• Raportare lunară transparentă\n\nCând ne-am putea vedea pentru o prezentare detaliată? 🤝`;
        },
      },
    ],
  },
];

// Flatten for backward compat
const QUICK_REPLIES = QUICK_REPLY_CATEGORIES.flatMap(cat => cat.replies);


const PIPELINE_STAGES = [
  { value: 'new', label: '🆕 Nou', emoji: '🆕', color: 'border-blue-400 bg-blue-50 dark:bg-blue-950/30' },
  { value: 'reviewed', label: '👁️ Revizuit', emoji: '👁️', color: 'border-yellow-400 bg-yellow-50 dark:bg-yellow-950/30' },
  { value: 'contacted', label: '📱 Contactat', emoji: '📱', color: 'border-orange-400 bg-orange-50 dark:bg-orange-950/30' },
  { value: 'interested', label: '🤝 Interesat', emoji: '🤝', color: 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' },
  { value: 'meeting', label: '📅 Programat', emoji: '📅', color: 'border-violet-400 bg-violet-50 dark:bg-violet-950/30' },
  { value: 'converted', label: '✅ Client', emoji: '✅', color: 'border-green-500 bg-green-50 dark:bg-green-950/30' },
  { value: 'rejected', label: '❌ Respins', emoji: '❌', color: 'border-red-400 bg-red-50 dark:bg-red-950/30' },
];

/** Generate a warm, simple, curiosity-driven WhatsApp message */
function generateOutreachMessage(listing: ProspectListing): string {
  const zone = listing.zone || 'Timișoara';
  const platform = listing.source_platform;
  const rooms = listing.rooms;
  
  // Different message variants for A/B testing — pick based on listing id hash
  const variant = listing.id.charCodeAt(0) % 3;

  if (variant === 0) {
    return `Bună ziua! 👋\n\nAm văzut apartamentul dvs.${rooms ? ` cu ${rooms} camere` : ''} din ${zone} pe ${platform}.\n\nSuntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Vrem să îl preluăm pentru a-l prezenta clienților noștri pe realtrust.ro, exact cu prețul/chiria și detaliile din anunțul dvs., cu 0 lei la listare și retragere oricând printr-un mesaj aici.\n\nDacă vă interesează o estimare gratuită, scrieți-mi „DA" și vă trimit calculul în 5 minute. Fără nicio obligație! 😊`;
  } else if (variant === 1) {
    return `Bună ziua! 👋\n\nV-am găsit apartamentul din ${zone} pe ${platform} și m-am gândit că v-ar interesa asta:\n\nSuntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara. Vrem să îl preluăm pentru a-l prezenta clienților noștri pe realtrust.ro, exact cu prețul/chiria și detaliile din anunțul dvs., cu 0 lei la listare și retragere oricând.\n\nVreți să vă arăt cât ar putea produce apartamentul dvs.? Răspundeți cu „VREAU" și vă trimit o estimare personalizată. E gratis! 🏠`;
  } else {
    return `Bună ziua! 👋\n\nAm o întrebare rapidă: ați luat în calcul vreodată să vă închiriați apartamentul din ${zone} pe nopți, ca un hotel?\n\nSuntem RealTrust Timișoara, agenție imobiliară cu peste 25 de ani de activitate în Timișoara; preluarea pe realtrust.ro e gratuită, cu cereri filtrate de noi.\n\nScrieți-mi „CURIOS" și vă fac o estimare gratuită în 5 minute! 😊`;
  }
}

function getScoreColor(score: number): string {
  if (score >= 70) return 'text-green-600 dark:text-green-400';
  if (score >= 50) return 'text-yellow-600 dark:text-yellow-400';
  return 'text-red-600 dark:text-red-400';
}

function getScoreBadgeVariant(score: number): "default" | "secondary" | "destructive" {
  if (score >= 70) return 'default';
  if (score >= 50) return 'secondary';
  return 'destructive';
}

const ProspectManager = () => {
  const [listings, setListings] = useState<ProspectListing[]>([]);
  const [allListings, setAllListings] = useState<ProspectListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isScraping, setIsScraping] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterZone, setFilterZone] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedListing, setSelectedListing] = useState<ProspectListing | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'pipeline'>('pipeline');
  const [stats, setStats] = useState({ total: 0, new: 0, contacted: 0, interested: 0, converted: 0, avgScore: 0 });
  const [activeQuickReply, setActiveQuickReply] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string>('all');
  const [filterNoWa, setFilterNoWa] = useState(false);
  const [callDialogFor, setCallDialogFor] = useState<ProspectListing | null>(null);
  const [callNote, setCallNote] = useState('');
  const [callBusy, setCallBusy] = useState(false);
  const [smsBusyId, setSmsBusyId] = useState<string | null>(null);

  // ── Scan-job state ───────────────────────────────────────────────────
  const [queryLimit, setQueryLimit] = useState<number>(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('prospect_scan_query_limit') : null;
    const n = stored ? parseInt(stored, 10) : 12;
    return Number.isFinite(n) && n >= 1 && n <= 20 ? n : 12;
  });
  const [activeJob, setActiveJob] = useState<{
    id: string;
    status: string;
    processed_queries: number;
    total_queries: number;
    current_keyword: string | null;
    current_platform: string | null;
    new_listings: number;
    error_message: string | null;
    errors?: Array<Record<string, any>> | null;
  } | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  // Persist slider value
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('prospect_scan_query_limit', String(queryLimit));
    }
  }, [queryLimit]);

  // On mount: resume tracking any running job (so reload / re-open keeps progress)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('prospect_scan_jobs')
        .select('*')
        .in('status', ['pending', 'running'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled || !data) return;
      setActiveJob({
        id: data.id,
        status: data.status,
        processed_queries: data.processed_queries ?? 0,
        total_queries: data.total_queries ?? 0,
        current_keyword: data.current_keyword,
        current_platform: data.current_platform,
        new_listings: data.new_listings ?? 0,
        error_message: data.error_message,
        errors: Array.isArray(data.errors) ? (data.errors as any[]) : null,
      });
      setIsScraping(true);
    })();
    return () => { cancelled = true; };
  }, []);

  // Realtime subscription to active job
  const fetchListingsRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!activeJob?.id) return;
    const channel = supabase
      .channel(`prospect_scan_job_${activeJob.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'prospect_scan_jobs', filter: `id=eq.${activeJob.id}` },
        (payload) => {
          const row = payload.new as any;
          setActiveJob((prev) => prev && prev.id === row.id ? {
            id: row.id,
            status: row.status,
            processed_queries: row.processed_queries ?? 0,
            total_queries: row.total_queries ?? 0,
            current_keyword: row.current_keyword,
            current_platform: row.current_platform,
            new_listings: row.new_listings ?? 0,
            error_message: row.error_message,
            errors: Array.isArray(row.errors) ? row.errors : null,
          } : prev);

          if (row.status === 'completed') {
            const found = row.new_listings ?? 0;
            const errCount = Array.isArray(row.errors) ? row.errors.length : 0;
            const retryable = Array.isArray(row.errors)
              ? row.errors.filter((e: any) => e?.retryable && !e?.fallback).length
              : 0;
            toast({
              title: found > 0 ? 'Scanare completă! 🎯' : 'Scanare completă',
              description: `${found} anunțuri noi.${errCount ? ` ${errCount} erori${retryable ? ` (${retryable} reîncercabile)` : ''}.` : ''}`,
            });
            setIsScraping(false);
            fetchListingsRef.current?.();
            // Keep job visible if there are retryable batches so the user can act.
            if (retryable === 0) setTimeout(() => setActiveJob(null), 4000);
          } else if (row.status === 'failed') {
            console.error('[ProspectManager] scan job failed', row);
            toast({
              title: 'Scanare eșuată',
              description: row.error_message || 'Eroare necunoscută. Vezi consola.',
              variant: 'destructive',
            });
            setIsScraping(false);
            // Don't auto-clear — user may want to inspect / retry failed batches.
          }
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeJob?.id]);

  const [noWaPhones, setNoWaPhones] = useState<Set<string>>(new Set());
  // Meta 131026 = numărul nu are WhatsApp. Comparăm pe ultimele 9 cifre (07… vs 407…).
  const isNoWhatsApp = (phone?: string | null) =>
    !!phone && noWaPhones.has(phone.replace(/\D/g, '').slice(-9));

  const fetchListings = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('prospect_listings')
        .select('*')
        .order('score', { ascending: false })
        .order('scraped_at', { ascending: false })
        .limit(500);

      if (error) throw error;
      const typedData = (data || []) as unknown as ProspectListing[];
      setAllListings(typedData);

      // Numerele pentru care Meta a returnat 131026 (fără WhatsApp) — marcate vizual în listă.
      const { data: waFailed } = await supabase
        .from('wa_outbound_queue')
        .select('phone_normalized')
        .eq('status', 'failed')
        .ilike('last_error', '%131026%')
        .limit(500);
      setNoWaPhones(new Set((waFailed || []).map((r: any) => String(r.phone_normalized || '').replace(/\D/g, '').slice(-9))));

      // Compute stats from all data
      const total = typedData.length;
      const newCount = typedData.filter(l => l.status === 'new').length;
      const contactedCount = typedData.filter(l => l.status === 'contacted').length;
      const interestedCount = typedData.filter(l => l.status === 'interested' || l.status === 'meeting').length;
      const convertedCount = typedData.filter(l => l.status === 'converted').length;
      const avgScore = total > 0 ? Math.round(typedData.reduce((s, l) => s + l.score, 0) / total) : 0;
      setStats({ total, new: newCount, contacted: contactedCount, interested: interestedCount, converted: convertedCount, avgScore });
    } catch (err: any) {
      toast({ title: "Eroare", description: err.message, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchListings(); }, [fetchListings]);
  useEffect(() => { fetchListingsRef.current = fetchListings; }, [fetchListings]);

  // Apply filters
  useEffect(() => {
    let filtered = allListings;
    if (filterType !== 'all') filtered = filtered.filter(l => l.prospect_type === filterType);
    if (filterStatus !== 'all') filtered = filtered.filter(l => l.status === filterStatus);
    if (filterZone !== 'all') filtered = filtered.filter(l => l.zone === filterZone);
    if (filterNoWa) filtered = filtered.filter(l => isNoWhatsApp(l.contact_phone));
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(l =>
        l.title?.toLowerCase().includes(q) || l.location?.toLowerCase().includes(q) || l.zone?.toLowerCase().includes(q)
      );
    }
    setListings(filtered);
  }, [allListings, filterStatus, filterZone, searchQuery, filterType, filterNoWa, noWaPhones]);

  // „Marchează ca Apelat" — etichetează prospectul, trece în „contacted" și salvează nota.
  const markAsCalled = async () => {
    if (!callDialogFor) return;
    setCallBusy(true);
    try {
      const stamp = format(new Date(), 'dd.MM.yyyy HH:mm');
      const noteLine = `[${stamp}] Apelat telefonic${callNote.trim() ? `: ${callNote.trim()}` : ''}`;
      const newNotes = callDialogFor.admin_notes ? `${callDialogFor.admin_notes}\n${noteLine}` : noteLine;
      const newTags = [...new Set([...(callDialogFor.tags || []), 'apelat-telefonic'])];
      const { error } = await supabase
        .from('prospect_listings')
        .update({ tags: newTags, admin_notes: newNotes, status: 'contacted' } as any)
        .eq('id', callDialogFor.id);
      if (error) throw error;
      setAllListings(prev => prev.map(l => l.id === callDialogFor.id ? { ...l, tags: newTags, admin_notes: newNotes, status: 'contacted' } : l));
      toast({ title: 'Marcat ca apelat 📞', description: 'Statusul a fost schimbat în „Contactat".' });
      setCallDialogFor(null);
      setCallNote('');
    } catch (err: any) {
      toast({ title: 'Eroare', description: err.message, variant: 'destructive' });
    } finally {
      setCallBusy(false);
    }
  };

  // „Trimite SMS Evaluare" — SMS clasic cu linkul de analiză, prin relay-ul Make existent.
  const sendEvaluationSms = async (listing: ProspectListing) => {
    setSmsBusyId(listing.id);
    try {
      const { data, error } = await supabase.functions.invoke('send-evaluation-sms', { body: { prospect_id: listing.id } });
      if (error) throw error;
      if (data?.ok) toast({ title: 'SMS trimis 📩', description: 'Evaluarea a plecat către proprietar.' });
      else if (data?.skipped === 'cooldown_7d') toast({ title: 'Deja trimis', description: 'Acest prospect a primit SMS de evaluare în ultimele 7 zile.' });
      else if (data?.skipped === 'not_configured') toast({ title: 'SMS neconfigurat', description: 'Webhook-ul Make pentru SMS nu e configurat încă.', variant: 'destructive' });
      else toast({ title: 'SMS eșuat', description: data?.error || 'Eroare necunoscută', variant: 'destructive' });
    } catch (err: any) {
      toast({ title: 'SMS eșuat', description: err.message, variant: 'destructive' });
    } finally {
      setSmsBusyId(null);
    }
  };

  // Butoanele rapide pentru prospectele fără WhatsApp (eroare Meta 131026).
  const renderNoWaActions = (listing: ProspectListing, compact = false) => {
    if (!isNoWhatsApp(listing.contact_phone)) return null;
    return (
      <div className={`flex items-center gap-1.5 ${compact ? 'mt-2' : 'mt-2'} flex-wrap`} onClick={e => e.stopPropagation()}>
        <Button
          size="sm"
          variant="outline"
          className="min-h-[36px] text-xs gap-1"
          onClick={() => { setCallDialogFor(listing); setCallNote(''); }}
        >
          <Phone className="w-3.5 h-3.5" /> Marchează ca Apelat
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="min-h-[36px] text-xs gap-1"
          disabled={smsBusyId === listing.id}
          onClick={() => sendEvaluationSms(listing)}
        >
          {smsBusyId === listing.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
          Trimite SMS Evaluare
        </Button>
      </div>
    );
  };

  const handleScrape = async () => {
    setIsScraping(true);
    try {
      // 1. Get current user (admin)
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes?.user?.id;
      if (!userId) throw new Error('Trebuie să fii autentificat ca admin.');

      // 2. Create job row
      const { data: jobRow, error: jobErr } = await supabase
        .from('prospect_scan_jobs')
        .insert({
          created_by: userId,
          query_limit: queryLimit,
          max_results: 8,
          triggered_by: 'manual_ui',
        })
        .select('*')
        .single();
      if (jobErr || !jobRow) throw jobErr || new Error('Nu am putut crea job-ul.');

      setActiveJob({
        id: jobRow.id,
        status: 'pending',
        processed_queries: 0,
        total_queries: 0,
        current_keyword: null,
        current_platform: null,
        new_listings: 0,
        error_message: null,
      });

      // 3. Kick the async scan
      const { error: invokeErr } = await supabase.functions.invoke('scrape-prospects', {
        body: {
          max_results: 8,
          query_limit: queryLimit,
          job_id: jobRow.id,
          async_mode: true,
          hydrate_phones: false,
        },
      });
      if (invokeErr) throw invokeErr;

      toast({
        title: 'Scanare pornită în fundal ⚙️',
        description: `${queryLimit} cuvinte-cheie. Poți naviga în aplicație — progresul rămâne live.`,
      });
    } catch (err: any) {
      // Console log captured by Sentry (errorReporting bridge)
      console.error('[ProspectManager] handleScrape failed', err);
      toast({
        title: 'Eroare la pornire scanare',
        description: err?.message || 'Edge function nu a răspuns.',
        variant: 'destructive',
      });
      setIsScraping(false);
    }
  };

  const handleRetryFailedBatches = async () => {
    const failed = (activeJob?.errors || []).filter(
      (e: any) => e?.retryable && !e?.fallback && e?.platform && e?.keyword,
    );
    if (failed.length === 0) {
      toast({ title: 'Nimic de reîncercat', description: 'Nu există pachete eșuate marcate ca reîncercabile.' });
      return;
    }
    setIsRetrying(true);
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes?.user?.id;
      if (!userId) throw new Error('Trebuie să fii autentificat ca admin.');

      const { data: jobRow, error: jobErr } = await supabase
        .from('prospect_scan_jobs')
        .insert({
          created_by: userId,
          query_limit: Math.min(failed.length, 20),
          max_results: 8,
          triggered_by: 'manual_retry',
        })
        .select('*')
        .single();
      if (jobErr || !jobRow) throw jobErr || new Error('Nu am putut crea job-ul de retry.');

      setActiveJob({
        id: jobRow.id,
        status: 'pending',
        processed_queries: 0,
        total_queries: failed.length,
        current_keyword: null,
        current_platform: null,
        new_listings: 0,
        error_message: null,
        errors: null,
      });
      setIsScraping(true);

      const { error: invokeErr } = await supabase.functions.invoke('scrape-prospects', {
        body: {
          max_results: 8,
          job_id: jobRow.id,
          async_mode: true,
          retry_batches: failed.slice(0, 20).map((e: any) => ({ platform: e.platform, query: e.keyword })),
          hydrate_phones: false,
        },
      });
      if (invokeErr) throw invokeErr;

      toast({
        title: 'Reîncercare pornită 🔁',
        description: `${failed.length} pachete eșuate sunt rerulate în fundal.`,
      });
    } catch (err: any) {
      console.error('[ProspectManager] handleRetryFailedBatches failed', err);
      toast({
        title: 'Eroare la reîncercare',
        description: err?.message || 'Edge function nu a răspuns.',
        variant: 'destructive',
      });
    } finally {
      setIsRetrying(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    const { error } = await supabase
      .from('prospect_listings')
      .update({ status })
      .eq('id', id);
    if (error) {
      toast({ title: "Eroare", description: error.message, variant: "destructive" });
    } else {
      setAllListings(prev => prev.map(l => l.id === id ? { ...l, status } : l));
      if (selectedListing?.id === id) setSelectedListing(prev => prev ? { ...prev, status } : null);
      toast({ title: "Status actualizat" });
    }
  };

  const saveNotes = async () => {
    if (!selectedListing) return;
    const { error } = await supabase
      .from('prospect_listings')
      .update({ admin_notes: editNotes })
      .eq('id', selectedListing.id);
    if (error) {
      toast({ title: "Eroare", description: error.message, variant: "destructive" });
    } else {
      setAllListings(prev => prev.map(l => l.id === selectedListing.id ? { ...l, admin_notes: editNotes } : l));
      setSelectedListing(prev => prev ? { ...prev, admin_notes: editNotes } : null);
      toast({ title: "Note salvate" });
    }
  };

  const copyMessage = (listing: ProspectListing, message?: string) => {
    const msg = message || generateOutreachMessage(listing);
    navigator.clipboard.writeText(msg);
    toast({ title: "Mesaj copiat!", description: "Lipește-l în WhatsApp" });
  };

  const toggleTag = async (id: string, tag: string) => {
    const listing = allListings.find(l => l.id === id);
    if (!listing) return;
    const currentTags = listing.tags || [];
    const newTags = currentTags.includes(tag)
      ? currentTags.filter(t => t !== tag)
      : [...currentTags, tag];
    
    const { error } = await supabase
      .from('prospect_listings')
      .update({ tags: newTags } as any)
      .eq('id', id);
    
    if (error) {
      toast({ title: "Eroare", description: error.message, variant: "destructive" });
    } else {
      setAllListings(prev => prev.map(l => l.id === id ? { ...l, tags: newTags } : l));
      if (selectedListing?.id === id) setSelectedListing(prev => prev ? { ...prev, tags: newTags } : null);
    }
  };


  const uniqueZones = [...new Set(allListings.map(l => l.zone).filter(Boolean))] as string[];

  // ── Render helpers ──────────────────────────────────

  const renderStatCard = (label: string, value: string | number, icon: React.ReactNode, color: string) => (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        <div className={`p-2 rounded-lg ${color}`}>{icon}</div>
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-bold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );

  const renderCompactCard = (listing: ProspectListing) => (
    <div
      key={listing.id}
      className="border border-border rounded-lg p-3 hover:bg-muted/50 transition-colors cursor-pointer bg-card"
      onClick={() => { setSelectedListing(listing); setEditNotes(listing.admin_notes || ''); }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h4 className="font-medium text-sm line-clamp-2">{listing.title || 'Fără titlu'}</h4>
          {listing.prospect_type !== 'proprietar' && (
            <span className="text-[10px] text-muted-foreground">
              {PROSPECT_TYPES.find(p => p.value === listing.prospect_type)?.icon} {PROSPECT_TYPES.find(p => p.value === listing.prospect_type)?.label.replace(/^[^\s]+ /, '')}
            </span>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge variant={getScoreBadgeVariant(listing.score)} className="shrink-0 text-xs">
            {listing.score}
          </Badge>
          <a
            href={listing.source_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
            className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors bg-muted/50 px-1.5 py-0.5 rounded"
            title="Deschide anunțul"
          >
            <ExternalLink className="w-3 h-3" /> Link
          </a>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground flex-wrap">
        {listing.zone && <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{listing.zone}</span>}
        {listing.price && <span>{listing.price.toLocaleString()}€</span>}
        {listing.rooms && <span>{listing.rooms}cam</span>}
        {listing.size && <span>{listing.size}mp</span>}
      </div>
      {listing.contact_phone && (
        <div className="flex items-center gap-1 mt-2 flex-wrap">
          <Phone className="w-3 h-3 text-green-600" />
          <span className="text-xs text-green-600 font-medium">{listing.contact_phone}</span>
          {isNoWhatsApp(listing.contact_phone) && (
            <Badge variant="destructive" className="text-[10px]">Fără WhatsApp – Necesită apel telefonic</Badge>
          )}
        </div>
      )}
      {renderNoWaActions(listing, true)}
      {(listing.tags?.length > 0) && (
        <div className="flex flex-wrap gap-1 mt-2">
          {listing.tags.map(tag => {
            const label = CONVERSATION_LABELS.find(l => l.value === tag);
            return label ? (
              <span key={tag} className={`text-[10px] px-1.5 py-0.5 rounded-full border ${label.color}`}>
                {label.label}
              </span>
            ) : null;
          })}
        </div>
      )}
    </div>
  );

  const renderListRow = (listing: ProspectListing) => {
    const stage = PIPELINE_STAGES.find(s => s.value === listing.status);
    return (
      <div
        key={listing.id}
        className="border border-border rounded-lg p-4 hover:bg-muted/50 transition-colors cursor-pointer"
        onClick={() => { setSelectedListing(listing); setEditNotes(listing.admin_notes || ''); }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold truncate">{listing.title || 'Fără titlu'}</h3>
              <Badge variant={getScoreBadgeVariant(listing.score)} className="shrink-0">
                <Star className="w-3 h-3 mr-1" />{listing.score}/100
              </Badge>
              <Badge variant="outline" className="shrink-0">{listing.source_platform}</Badge>
              {stage && <Badge variant="secondary" className="shrink-0">{stage.emoji} {stage.label.replace(stage.emoji + ' ', '')}</Badge>}
              {isNoWhatsApp(listing.contact_phone) && (
                <Badge variant="destructive" className="shrink-0">Fără WhatsApp – Necesită apel telefonic</Badge>
              )}
            </div>
            <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground flex-wrap">
              {listing.zone && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{listing.zone}</span>}
              {listing.price && <span className="flex items-center gap-1"><Euro className="w-3 h-3" />{listing.price.toLocaleString()}€</span>}
              {listing.size && <span className="flex items-center gap-1"><Ruler className="w-3 h-3" />{listing.size}mp</span>}
              {listing.rooms && <span className="flex items-center gap-1"><DoorOpen className="w-3 h-3" />{listing.rooms}cam</span>}
              {listing.price_per_sqm && <span>€{listing.price_per_sqm}/mp</span>}
              {listing.contact_phone && <span className="flex items-center gap-1 text-green-600"><Phone className="w-3 h-3" />{listing.contact_phone}</span>}
            </div>
            {renderNoWaActions(listing)}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {listing.contact_phone && (
              <Button size="sm" variant="ghost" onClick={e => { e.stopPropagation(); copyMessage(listing); }} title="Copiază mesaj WhatsApp">
                <Copy className="w-4 h-4" />
              </Button>
            )}
            <Button size="sm" variant="ghost" asChild>
              <a href={listing.source_url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
                <ExternalLink className="w-4 h-4" />
              </a>
            </Button>
          </div>
        </div>
      </div>
    );
  };

  // ── Pipeline Kanban View ────────────────────────────

  const renderPipelineView = () => {
    const activeStages = PIPELINE_STAGES.filter(stage => {
      // Always show core stages, hide empty non-essential ones
      if (['new', 'contacted', 'interested', 'converted'].includes(stage.value)) return true;
      return allListings.some(l => l.status === stage.value);
    });

    return (
      <div className="flex gap-3 overflow-x-auto pb-4">
        {activeStages.map(stage => {
          const stageListings = (filterType === 'all' ? allListings : allListings.filter(l => l.prospect_type === filterType))
            .filter(l => !filterNoWa || isNoWhatsApp(l.contact_phone))
            .filter(l => l.status === stage.value)
            .sort((a, b) => b.score - a.score);

          return (
            <div key={stage.value} className={`min-w-[260px] max-w-[300px] flex-shrink-0 border-t-4 rounded-lg ${stage.color}`}>
              <div className="p-3 border-b border-border">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">{stage.label}</h3>
                  <Badge variant="secondary" className="text-xs">{stageListings.length}</Badge>
                </div>
              </div>
              <ScrollArea className="h-[500px]">
                <div className="p-2 space-y-2">
                  {stageListings.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-8">Gol</p>
                  ) : (
                    stageListings.map(renderCompactCard)
                  )}
                </div>
              </ScrollArea>
            </div>
          );
        })}
      </div>
    );
  };

  // ── Main Render ─────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Anomaly alerts (banner) */}
      <ProspectRejectionAlerts />

      {/* Settings: recipients + thresholds */}
      <ProspectAlertSettings />

      {/* Settings: AI photo analysis (threshold, cache, kill-switch, auto outreach) */}
      <PropertyVisionSettingsCard />

      {/* AI vs. manual override accuracy + vision error monitoring */}
      <PropertyQualityAuditReport />



      {/* Auto-rejection stats (cross-platform dedup + Twilio Lookup DNC) */}
      <ProspectInjectionRejectionStats />

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-2xl font-bold">🔍 Bot Prospectare Proprietăți</h2>
          <p className="text-muted-foreground">Scanare automată + pipeline de contactare proprietari</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex border border-border rounded-lg overflow-hidden">
            <Button
              size="sm"
              variant={viewMode === 'pipeline' ? 'default' : 'ghost'}
              onClick={() => setViewMode('pipeline')}
              className="rounded-none"
            >
              <Columns3 className="w-4 h-4 mr-1" /> Pipeline
            </Button>
            <Button
              size="sm"
              variant={viewMode === 'list' ? 'default' : 'ghost'}
              onClick={() => setViewMode('list')}
              className="rounded-none"
            >
              <LayoutList className="w-4 h-4 mr-1" /> Listă
            </Button>
          </div>
          <div className="flex flex-col gap-2 min-w-[260px]">
            <div className="flex items-center gap-2">
              <Button onClick={handleScrape} disabled={isScraping} className="flex-1">
                {isScraping ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Search className="w-4 h-4 mr-2" />}
                {isScraping ? 'Se scanează…' : 'Scanează acum'}
              </Button>
              <div className="flex flex-col items-end gap-0.5 min-w-[110px]">
                <label htmlFor="query-limit-slider" className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Pachet: <span className="font-bold text-foreground">{queryLimit}</span> kw
                </label>
                <Slider
                  id="query-limit-slider"
                  value={[queryLimit]}
                  onValueChange={(v) => setQueryLimit(v[0])}
                  min={1}
                  max={20}
                  step={1}
                  disabled={isScraping}
                  className="w-[100px]"
                  aria-label="Numărul de cuvinte-cheie procesate pe scanare"
                />
              </div>
            </div>
            {activeJob && (
              <div className="rounded-md border border-border bg-muted/40 p-2 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">
                    {activeJob.status === 'completed'
                      ? '✅ Finalizat'
                      : activeJob.status === 'failed'
                        ? '❌ Eșuat'
                        : activeJob.status === 'running'
                          ? '⚙️ Scanare în fundal'
                          : '⏳ În așteptare'}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {activeJob.processed_queries}/{activeJob.total_queries || queryLimit}
                  </span>
                </div>
                <Progress
                  value={activeJob.total_queries > 0
                    ? Math.min(100, Math.round((activeJob.processed_queries / activeJob.total_queries) * 100))
                    : (activeJob.status === 'running' ? 5 : 0)}
                  className="h-1.5"
                />
                {activeJob.current_keyword && activeJob.status === 'running' && (
                  <div className="text-[11px] text-muted-foreground truncate">
                    <span className="text-foreground/70">{activeJob.current_platform}</span>
                    {' · '}
                    <span className="italic">"{activeJob.current_keyword}"</span>
                  </div>
                )}
                {activeJob.new_listings > 0 && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    {activeJob.new_listings} anunțuri noi colectate
                  </div>
                )}
                {activeJob.error_message && (
                  <div className="text-[11px] text-destructive line-clamp-2">{activeJob.error_message}</div>
                )}
                {(() => {
                  const failed = (activeJob.errors || []).filter(
                    (e: any) => e?.retryable && !e?.fallback,
                  );
                  const fallbackUsed = (activeJob.errors || []).filter((e: any) => e?.fallback);
                  if (failed.length === 0 && fallbackUsed.length === 0) return null;
                  return (
                    <div className="mt-1 space-y-1 border-t border-border/60 pt-1.5">
                      {fallbackUsed.length > 0 && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400">
                          ⚠️ Firecrawl indisponibil pe {fallbackUsed.length} pachet(e) — am folosit fallback DuckDuckGo.
                        </div>
                      )}
                      {failed.length > 0 && (
                        <>
                          <div className="text-[11px] font-medium text-destructive">
                            ❌ {failed.length} pachet(e) eșuate definitiv:
                          </div>
                          <ul className="text-[10px] text-muted-foreground space-y-0.5 max-h-20 overflow-y-auto">
                            {failed.slice(0, 5).map((e: any, idx: number) => (
                              <li key={idx} className="truncate">
                                <span className="text-foreground/80">{e.platform}</span>
                                {e.http_status ? ` (HTTP ${e.http_status})` : ''} —{' '}
                                <span className="italic">"{(e.keyword || '').slice(0, 50)}"</span>
                              </li>
                            ))}
                            {failed.length > 5 && (
                              <li className="text-muted-foreground/70">…și încă {failed.length - 5}</li>
                            )}
                          </ul>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs w-full mt-1"
                            disabled={isRetrying || isScraping}
                            onClick={handleRetryFailedBatches}
                          >
                            {isRetrying ? (
                              <><Loader2 className="w-3 h-3 mr-1 animate-spin" /> Se reîncearcă…</>
                            ) : (
                              <><RotateCcw className="w-3 h-3 mr-1" /> Reîncearcă scanarea pachetului eșuat</>
                            )}
                          </Button>
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          size="sm"
          variant={filterType === 'all' ? 'default' : 'outline'}
          onClick={() => setFilterType('all')}
        >
          📋 Toate ({allListings.length})
        </Button>
        {PROSPECT_TYPES.map(pt => {
          const count = allListings.filter(l => l.prospect_type === pt.value).length;
          return (
            <Button
              key={pt.value}
              size="sm"
              variant={filterType === pt.value ? 'default' : 'outline'}
              onClick={() => setFilterType(pt.value)}
            >
              {pt.label} ({count})
            </Button>
          );
        })}
        <Button
          size="sm"
          variant={filterNoWa ? 'destructive' : 'outline'}
          onClick={() => setFilterNoWa(v => !v)}
          aria-pressed={filterNoWa}
        >
          📵 Fără WhatsApp ({allListings.filter(l => isNoWhatsApp(l.contact_phone)).length})
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {renderStatCard('Total', stats.total, <TrendingUp className="w-4 h-4 text-white" />, 'bg-primary')}
        {renderStatCard('Noi', stats.new, <Eye className="w-4 h-4 text-white" />, 'bg-blue-500')}
        {renderStatCard('Contactați', stats.contacted, <MessageSquare className="w-4 h-4 text-white" />, 'bg-orange-500')}
        {renderStatCard('Interesați', stats.interested, <Handshake className="w-4 h-4 text-white" />, 'bg-emerald-500')}
        {renderStatCard('Clienți', stats.converted, <CheckCircle className="w-4 h-4 text-white" />, 'bg-green-600')}
        {renderStatCard('Scor mediu', stats.avgScore, <Star className="w-4 h-4 text-white" />, 'bg-yellow-500')}
      </div>

      {/* Filters (for list view) */}
      {viewMode === 'list' && (
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Caută după titlu, locație, zonă..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="pl-9" />
          </div>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-[160px]" aria-label="Filtrează după status">
              <Filter className="w-4 h-4 mr-2" /><SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toate</SelectItem>
              {PIPELINE_STAGES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterZone} onValueChange={setFilterZone}>
            <SelectTrigger className="w-[150px]" aria-label="Filtrează după zonă">
              <MapPin className="w-4 h-4 mr-2" /><SelectValue placeholder="Zonă" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toate zonele</SelectItem>
              {uniqueZones.sort().map(z => <SelectItem key={z} value={z}>{z}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={fetchListings}><RefreshCw className="w-4 h-4" /></Button>
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : allListings.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Search className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">Niciun anunț încă</h3>
            <p className="text-muted-foreground mb-4">Apasă „Scanează acum" pentru a porni botul</p>
            <Button onClick={handleScrape} disabled={isScraping}>Scanează acum</Button>
          </CardContent>
        </Card>
      ) : viewMode === 'pipeline' ? (
        renderPipelineView()
      ) : (
        <div className="space-y-3">
          {listings.map(renderListRow)}
          {listings.length === 0 && (
            <p className="text-center text-muted-foreground py-8">Niciun rezultat cu filtrele selectate</p>
          )}
        </div>
      )}

      {/* ── Dialog „Marchează ca Apelat" ─────────────── */}
      <Dialog open={!!callDialogFor} onOpenChange={open => { if (!open) { setCallDialogFor(null); setCallNote(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Marchează ca Apelat telefonic</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {callDialogFor?.title || 'Fără titlu'} · {callDialogFor?.contact_phone || 'fără telefon'}
          </p>
          <Textarea
            value={callNote}
            onChange={e => setCallNote(e.target.value)}
            placeholder="Notă scurtă (opțional): ce a spus proprietarul, următorul pas…"
            rows={3}
            aria-label="Notă apel telefonic"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setCallDialogFor(null); setCallNote(''); }}>Anulează</Button>
            <Button onClick={markAsCalled} disabled={callBusy} className="gap-1">
              {callBusy && <Loader2 className="w-4 h-4 animate-spin" />} Confirmă apelul
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Detail Dialog ────────────────────────────── */}
      <Dialog open={!!selectedListing} onOpenChange={open => { if (!open) setSelectedListing(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedListing && (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl pr-8">{selectedListing.title}</DialogTitle>
              </DialogHeader>

              {/* Invalid number / callback exhausted reset banner */}
              {(() => {
                const isInvalid = !!selectedListing.marked_invalid_at;
                const isExhausted =
                  !isInvalid &&
                  selectedListing.lifecycle_status === "failed" &&
                  /callback_exhausted/i.test(selectedListing.last_failure_reason || "");
                if (!isInvalid && !isExhausted) return null;
                const title = isExhausted
                  ? "Limită call back atinsă (3 încercări)"
                  : "Număr marcat invalid";
                const reasonText = isExhausted
                  ? `Toate cele 3 încercări de re-apelare au eșuat (${selectedListing.last_failure_reason}). Resetează doar dacă ai confirmare manuală că poți relua contactul.`
                  : `${selectedListing.invalid_reason || "Eșecuri consecutive la apelare"}${selectedListing.consecutive_failures ? ` · ${selectedListing.consecutive_failures} eșecuri` : ""}`;
                return (
                  <div className="rounded-md border border-red-300 bg-red-50 dark:bg-red-900/20 p-3 mb-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-red-700 dark:text-red-300">{title}</p>
                        <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-0.5">{reasonText}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-red-400 text-red-700 hover:bg-red-100 dark:hover:bg-red-900/40"
                        onClick={async () => {
                          const msg = isExhausted
                            ? "Confirmi că vrei să re-deschizi prospectul după 3 call back-uri eșuate?"
                            : "Confirmi că numărul este bun și vrei să resetezi statusul + să-l re-apelezi?";
                          if (!confirm(msg)) return;
                          const { error } = await supabase.rpc("reset_prospect_invalid_status", { p_prospect_id: selectedListing.id });
                          if (error) {
                            toast({ title: "Eroare reset", description: error.message, variant: "destructive" });
                            return;
                          }
                          const patch = {
                            marked_invalid_at: null, invalid_reason: null, consecutive_failures: 0,
                            callback_attempts: 0, next_callback_at: null, lifecycle_status: 'new',
                            last_failure_reason: null,
                          } as Partial<ProspectListing>;
                          setAllListings(prev => prev.map(l => l.id === selectedListing.id ? { ...l, ...patch } : l));
                          setSelectedListing(prev => prev ? { ...prev, ...patch } as ProspectListing : null);
                          toast({ title: "✅ Resetat", description: "Prospect repus în coadă pentru apelare." });
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Resetează și re-apelează
                      </Button>
                    </div>
                  </div>
                );
              })()}

              {/* Callback scheduled banner */}
              {selectedListing.next_callback_at && new Date(selectedListing.next_callback_at) > new Date() && (
                <div className="rounded-md border border-blue-300 bg-blue-50 dark:bg-blue-900/20 p-2 text-xs text-blue-700 dark:text-blue-300 mb-2 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5" />
                  Re-apelare programată: <strong>{format(new Date(selectedListing.next_callback_at), "dd MMM yyyy HH:mm", { locale: ro })}</strong>
                  {selectedListing.callback_attempts ? ` · încercarea ${selectedListing.callback_attempts}/3` : ""}
                </div>
              )}

              {/* Timeline call back attempts */}
              <ProspectCallTimeline prospectId={selectedListing.id} />

              <div className="space-y-4">
                {/* Prospect type selector */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1.5">Categorie prospect</p>
                  <div className="flex gap-2">
                    {PROSPECT_TYPES.map(pt => (
                      <Button
                        key={pt.value}
                        size="sm"
                        variant={selectedListing.prospect_type === pt.value ? 'default' : 'outline'}
                        onClick={async () => {
                          const { error } = await supabase
                            .from('prospect_listings')
                            .update({ prospect_type: pt.value } as any)
                            .eq('id', selectedListing.id);
                          if (error) {
                            toast({ title: "Eroare", description: error.message, variant: "destructive" });
                          } else {
                            setAllListings(prev => prev.map(l => l.id === selectedListing.id ? { ...l, prospect_type: pt.value } : l));
                            setSelectedListing(prev => prev ? { ...prev, prospect_type: pt.value } : null);
                            toast({ title: `Categorie: ${pt.label}` });
                          }
                        }}
                        className="text-xs"
                      >
                        {pt.icon} {pt.label.replace(pt.icon + ' ', '')}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Score breakdown */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Scor potențial</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-3 mb-3">
                      <span className={`text-3xl font-bold ${getScoreColor(selectedListing.score)}`}>
                        {selectedListing.score}/100
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      {Object.entries(selectedListing.score_breakdown || {}).map(([key, val]) => (
                        <div key={key} className="flex justify-between">
                          <span className="capitalize text-muted-foreground">{key}</span>
                          <span className="font-medium">{val}pt</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Details grid */}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {selectedListing.price && <div><span className="text-muted-foreground">Preț:</span> <strong>{selectedListing.price.toLocaleString()}€</strong></div>}
                  {selectedListing.price_per_sqm && <div><span className="text-muted-foreground">Preț/mp:</span> <strong>€{selectedListing.price_per_sqm}</strong></div>}
                  {selectedListing.size && <div><span className="text-muted-foreground">Suprafață:</span> <strong>{selectedListing.size} mp</strong></div>}
                  {selectedListing.rooms && <div><span className="text-muted-foreground">Camere:</span> <strong>{selectedListing.rooms}</strong></div>}
                  {selectedListing.zone && <div><span className="text-muted-foreground">Zonă:</span> <strong>{selectedListing.zone}</strong></div>}
                  {selectedListing.floor && <div><span className="text-muted-foreground">Etaj:</span> <strong>{selectedListing.floor}</strong></div>}
                  {selectedListing.year_built && <div><span className="text-muted-foreground">An:</span> <strong>{selectedListing.year_built}</strong></div>}
                  {selectedListing.contact_name && <div><span className="text-muted-foreground">Contact:</span> <strong>{selectedListing.contact_name}</strong></div>}
                  <div><span className="text-muted-foreground">Platformă:</span> <strong>{selectedListing.source_platform}</strong></div>
                  <div><span className="text-muted-foreground">Scanat:</span> <strong>{format(new Date(selectedListing.scraped_at), 'dd MMM yyyy HH:mm', { locale: ro })}</strong></div>
                </div>

                {/* Features */}
                {selectedListing.features?.length > 0 && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Dotări:</p>
                    <div className="flex flex-wrap gap-1">
                      {selectedListing.features.map((f, i) => (
                        <Badge key={i} variant="outline" className="text-xs">{f}</Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Images */}
                {selectedListing.images?.length > 0 && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">Imagini ({selectedListing.images.length}):</p>
                    <div className="grid grid-cols-3 gap-2">
                      {selectedListing.images.slice(0, 6).map((img, i) => (
                        <img key={i} src={img} alt={`Imagine ${i + 1}`} className="rounded-lg w-full h-24 object-cover" loading="lazy" />
                      ))}
                    </div>
                  </div>
                )}

                {/* Description */}
                {selectedListing.description && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Descriere:</p>
                    <p className="text-sm line-clamp-6">{selectedListing.description}</p>
                  </div>
                )}

                {/* ── Content Enrichment & Image Optimization ─── */}
                <ProspectEnrichmentPanel
                  prospect={selectedListing}
                  onUpdated={(patch) => {
                    setSelectedListing(prev => prev ? { ...prev, ...patch } as ProspectListing : null);
                    setAllListings(prev => prev.map(l => l.id === selectedListing.id ? { ...l, ...patch } as ProspectListing : l));
                  }}
                />

                {/* ── Quick Replies ──────────────────────── */}
                <Card className="border-green-200 dark:border-green-800">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Zap className="w-4 h-4 text-green-600" />
                      Mesaje rapide (Quick Replies)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {/* Category tabs */}
                    <div className="space-y-3">
                      {QUICK_REPLY_CATEGORIES.map(cat => (
                        <div key={cat.id}>
                          <p className="text-xs font-semibold text-muted-foreground mb-1.5">{cat.label}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {cat.replies.map(qr => {
                              const Icon = qr.icon;
                              return (
                                <Button
                                  key={qr.id}
                                  size="sm"
                                  variant={activeQuickReply === qr.id ? 'default' : 'outline'}
                                  onClick={() => setActiveQuickReply(activeQuickReply === qr.id ? null : qr.id)}
                                  className="text-xs h-7"
                                >
                                  <Icon className="w-3 h-3 mr-1" /> {qr.label}
                                </Button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Selected message preview */}
                    {(() => {
                      const qr = QUICK_REPLIES.find(q => q.id === activeQuickReply);
                      const msg = qr ? qr.getMessage(selectedListing) : generateOutreachMessage(selectedListing);
                      return (
                        <>
                          <div className="bg-muted rounded-lg p-3 text-sm whitespace-pre-line max-h-48 overflow-y-auto">
                            {msg}
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            <Button size="sm" variant="outline" onClick={() => copyMessage(selectedListing, msg)}>
                              <Copy className="w-4 h-4 mr-2" /> Copiază mesajul
                            </Button>
                            {selectedListing.contact_phone && (
                              <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" asChild>
                                <a
                                  href={`https://wa.me/${selectedListing.contact_phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <Phone className="w-4 h-4 mr-2" /> Trimite pe WhatsApp
                                </a>
                              </Button>
                            )}
                          </div>
                        </>
                      );
                    })()}
                    {!selectedListing.contact_phone && (
                      <p className="text-xs text-muted-foreground">⚠️ Fără telefon extras — copiază mesajul și trimite-l manual din anunțul original.</p>
                    )}
                  </CardContent>
                </Card>

                {/* ── Conversation Labels ──────────────────── */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Tag className="w-4 h-4 text-primary" />
                      Etichete conversație
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {CONVERSATION_LABELS.map(label => {
                        const isActive = (selectedListing.tags || []).includes(label.value);
                        return (
                          <button
                            key={label.value}
                            onClick={() => toggleTag(selectedListing.id, label.value)}
                            className={`text-xs px-3 py-1.5 rounded-full border transition-all ${
                              isActive
                                ? `${label.color} font-semibold ring-2 ring-offset-1 ring-primary/30`
                                : 'border-border text-muted-foreground hover:bg-muted'
                            }`}
                          >
                            {label.label}
                            {isActive && <X className="w-3 h-3 ml-1 inline" />}
                          </button>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>

                {/* Pipeline status */}
                <div>
                  <p className="text-sm text-muted-foreground mb-2">Pipeline status:</p>
                  <div className="flex flex-wrap gap-2">
                    {PIPELINE_STAGES.map(s => (
                      <Button
                        key={s.value}
                        size="sm"
                        variant={selectedListing.status === s.value ? 'default' : 'outline'}
                        onClick={() => updateStatus(selectedListing.id, s.value)}
                      >
                        {s.emoji} {s.label.replace(s.emoji + ' ', '')}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Admin notes */}
                <div>
                  <p className="text-sm text-muted-foreground mb-2">Note interne:</p>
                  <Textarea
                    value={editNotes}
                    onChange={e => setEditNotes(e.target.value)}
                    placeholder="Ex: proprietarul pare interesat, sună luni..."
                    rows={3}
                  />
                  <Button size="sm" className="mt-2" onClick={saveNotes}>Salvează note</Button>
                </div>

                {/* Link to original */}
                <Button variant="outline" className="w-full" asChild>
                  <a href={selectedListing.source_url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-4 h-4 mr-2" /> Deschide anunțul original
                  </a>
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

interface CallAttempt {
  id: string;
  created_at: string;
  status: string;
  call_duration_seconds: number | null;
  is_voicemail: boolean | null;
  appointment_scheduled_at: string | null;
  ai_outcome: string | null;
  ai_sentiment: string | null;
  ai_summary: string | null;
  twilio_failure_reason: string | null;
}

const ProspectCallTimeline = ({ prospectId }: { prospectId: string }) => {
  const [attempts, setAttempts] = useState<CallAttempt[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    supabase
      .from("voice_call_sessions")
      .select("id, created_at, status, call_duration_seconds, is_voicemail, appointment_scheduled_at, ai_outcome, ai_sentiment, ai_summary, twilio_failure_reason, transcript")
      .eq("prospect_listing_id", prospectId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!mounted) return;
        setAttempts((data as any) || []);
        setLoading(false);
      });
    return () => { mounted = false; };
  }, [prospectId]);

  if (loading) {
    return (
      <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground flex items-center gap-2">
        <Loader2 className="w-3 h-3 animate-spin" /> Încarc istoricul apelurilor...
      </div>
    );
  }
  if (attempts.length === 0) return null;

  const labelFor = (a: CallAttempt): { text: string; tone: string; icon: React.ReactNode } => {
    if (a.appointment_scheduled_at) return { text: "Succes & Programare", tone: "bg-emerald-500 text-white", icon: <CalendarCheck className="w-3 h-3" /> };
    if (a.is_voicemail) return { text: "Mesagerie vocală", tone: "bg-amber-500 text-white", icon: <MessageSquare className="w-3 h-3" /> };
    if (a.status === "busy") return { text: "Ocupat", tone: "bg-orange-500 text-white", icon: <Phone className="w-3 h-3" /> };
    if (a.status === "no-answer") return { text: "Nu a răspuns", tone: "bg-blue-500 text-white", icon: <Phone className="w-3 h-3" /> };
    if (a.status === "failed") return { text: a.twilio_failure_reason || "Eșuat", tone: "bg-red-500 text-white", icon: <XCircle className="w-3 h-3" /> };
    if ((a.call_duration_seconds || 0) > 30) return { text: a.ai_outcome || "Conversație", tone: "bg-green-600 text-white", icon: <CheckCircle className="w-3 h-3" /> };
    return { text: a.status || "—", tone: "bg-muted text-foreground", icon: <Phone className="w-3 h-3" /> };
  };

  const sentimentInfo = (s: string | null | undefined): { label: string; emoji: string; color: string } | null => {
    if (!s) return null;
    const v = s.toLowerCase();
    if (/(very_?positive|positive|pozitiv|fericit|happy)/.test(v)) return { label: "Pozitiv", emoji: "😊", color: "bg-emerald-500" };
    if (/(very_?negative|negative|negativ|iritat|suparat|supărat|nervos|angry|frustr)/.test(v)) return { label: "Iritat", emoji: "😠", color: "bg-red-500" };
    if (/(neutral|neutru|calm|ok)/.test(v)) return { label: "Neutru", emoji: "😐", color: "bg-slate-400" };
    return { label: s, emoji: "•", color: "bg-muted-foreground" };
  };

  const exportTimelineCsv = () => {
    const rows: string[][] = [
      ["#", "Data", "Ora", "Status", "Durată (s)", "Mesagerie vocală", "Programare obținută", "Outcome AI", "Sentiment AI", "Obiecție Principală", "Sumar AI", "Motiv eșec Twilio"],
    ];
    attempts.forEach((a, i) => {
      const d = new Date(a.created_at);
      const si = sentimentInfo(a.ai_sentiment);
      const objKey = detectObjection(a.ai_summary, (a as any).transcript, a.ai_sentiment);
      rows.push([
        String(i + 1),
        format(d, "dd.MM.yyyy", { locale: ro }),
        format(d, "HH:mm", { locale: ro }),
        a.status || "",
        String(a.call_duration_seconds || 0),
        a.is_voicemail ? "Da" : "Nu",
        a.appointment_scheduled_at ? format(new Date(a.appointment_scheduled_at), "dd.MM.yyyy HH:mm", { locale: ro }) : "—",
        a.ai_outcome || "—",
        si ? `${si.emoji} ${si.label}` : "—",
        objKey ? OBJECTION_LABEL[objKey] : "—",
        (a.ai_summary || "—").replace(/\s+/g, " ").trim(),
        a.twilio_failure_reason || "—",
      ]);
    });
    const csv = rows.map((r) => r.map((c) => { let v = String(c); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `istoric-apeluri-${prospectId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-md border bg-muted/20 p-3 mb-2">
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <div className="text-xs font-semibold text-muted-foreground uppercase flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> Istoric apeluri ({attempts.length})
        </div>
        <Button
          size="sm" variant="outline" className="h-7 text-xs"
          onClick={exportTimelineCsv}
          title="Descarcă istoricul complet — util pentru a arăta proprietarului efortul depus"
        >
          <Download className="w-3 h-3 mr-1.5" /> Export CSV
        </Button>
      </div>
      <ol className="relative border-l-2 border-muted-foreground/20 ml-2 space-y-3">
        {attempts.map((a, i) => {
          const lbl = labelFor(a);
          const t = format(new Date(a.created_at), "dd MMM HH:mm", { locale: ro });
          const si = sentimentInfo(a.ai_sentiment);
          const objKey = detectObjection(a.ai_summary, (a as any).transcript, a.ai_sentiment);
          return (
            <li key={a.id} className="ml-3">
              <div
                className={`absolute -left-[7px] mt-1 w-3 h-3 rounded-full bg-background border-2 ${si ? si.color.replace("bg-", "border-") : "border-primary"}`}
                title={si ? `Sentiment: ${si.label}` : "Fără sentiment AI"}
              />
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="font-semibold">Încercarea {i + 1}</span>
                <Badge className={`${lbl.tone} text-[10px] gap-1`}>
                  {lbl.icon} {lbl.text}
                </Badge>
                {si && (
                  <span className="inline-flex items-center gap-1 text-[11px]" title={`Sentiment AI: ${si.label}`}>
                    <span aria-hidden>{si.emoji}</span>
                    <span className="text-muted-foreground">{si.label}</span>
                  </span>
                )}
                <span className="text-muted-foreground">· {t}</span>
                {a.call_duration_seconds ? (
                  <span className="text-muted-foreground">· {a.call_duration_seconds}s</span>
                ) : null}
                {objKey && (
                  <Badge
                    variant="outline"
                    className="text-[10px] border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    title="Obiecție principală detectată de AI — pregătește intervenția manuală"
                  >
                    ⚠ {OBJECTION_LABEL[objKey]}
                  </Badge>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default ProspectManager;
