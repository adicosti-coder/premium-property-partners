import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchTodayWork, TODAY_QUERY_KEY, type UrgentCategoryKey } from "@/lib/adminTodayWork";
import { supabase } from "@/lib/supabaseClient";
import OutreachMonitorPanel from "./OutreachMonitorPanel";
import AndreiCallsCounter from "./AndreiCallsCounter";
import SocialPostDraftsPanel from "./SocialPostDraftsPanel";
import { ConnectionHealthCard } from "./ConnectionHealth";
import { TODAY_ROUTES } from "@/lib/adminTodayRoutes";
import {
  DAILY_CHECKLIST_STEPS,
  bucharestDateKey,
  checklistProgress,
  dailyChecklistStorageKey,
  mergeCheckedSteps,
  nextChecklistStep,
  parseCheckedSteps,
  sanitizeCheckedSteps,
  toggleCheckedStep,
} from "@/lib/adminDailyChecklist";
import ScheduledCallsPanel from "./ScheduledCallsPanel";
import RecentListingApprovals from "./RecentListingApprovals";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, badgeVariants } from "@/components/ui/badge";
import {
  Loader2, RefreshCw, Search, CheckCircle2, MessageSquare, TrendingDown,
  Clock, AlertTriangle, ArrowRight, Flame, PhoneOff, PhoneCall, ListOrdered,
  Reply, CalendarClock, Hourglass, PlaneLanding, ListChecks,
} from "lucide-react";

interface ActionCard {
  key: string;
  label: string;
  hint: string;
  count: number;
  tab: string;
  route?: string;
  icon: typeof Search;
  tone: "amber" | "green" | "blue" | "rose" | "slate";
}

const TONE: Record<ActionCard["tone"], string> = {
  amber: "border-amber-500/40 bg-amber-500/5",
  green: "border-emerald-500/40 bg-emerald-500/5",
  blue: "border-sky-500/40 bg-sky-500/5",
  rose: "border-rose-500/40 bg-rose-500/5",
  slate: "border-border bg-muted/20",
};

/**
 * Checklistul zilnic: ordinea după termen și bani, cu bifare pe zi.
 * Bifările se păstrează local, pe dispozitiv, sub cheia zilei curente
 * (Europe/Bucharest) și se sincronizează între dispozitive prin tabela
 * admin_daily_checklist; mâine checklistul pornește nebifat. Înainte de
 * migrare sau fără rețea, bifarea locală rămâne funcțională.
 */
/** Tabela nu e încă în tipurile generate; acces minim tipat, tolerant pre-migrare. */
function checklistTable() {
  return (supabase as unknown as {
    from: (table: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          maybeSingle: () => Promise<{ data: { checked_steps?: unknown } | null; error: unknown }>;
        };
      };
      upsert: (
        row: { day: string; checked_steps: string[]; updated_at: string },
        options: { onConflict: string },
      ) => Promise<{ error: unknown }>;
    };
  }).from("admin_daily_checklist");
}

function DailyChecklist({ go }: { go: (tab: string, route?: string) => void }) {
  const day = bucharestDateKey();
  const storageKey = dailyChecklistStorageKey(bucharestDateKey());
  const [checked, setChecked] = useState<string[]>(() => {
    try {
      return parseCheckedSteps(window.localStorage.getItem(storageKey));
    } catch {
      return [];
    }
  });
  const checkedRef = useRef(checked);
  const dirtyRef = useRef(false);
  const progress = checklistProgress(checked);
  const next = nextChecklistStep(checked);

  const persistLocal = useCallback((steps: string[]) => {
    checkedRef.current = steps;
    setChecked(steps);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(steps));
    } catch {
      // Bifarea rămâne vizibilă în sesiune chiar dacă stocarea e blocată.
    }
  }, [storageKey]);

  const pushRemote = useCallback(async (steps: string[]) => {
    const { error } = await checklistTable().upsert(
      { day, checked_steps: steps, updated_at: new Date().toISOString() },
      { onConflict: "day" },
    );
    dirtyRef.current = Boolean(error);
  }, [day]);

  const pullRemote = useCallback(async (initial: boolean) => {
    const { data, error } = await checklistTable()
      .select("checked_steps")
      .eq("day", day)
      .maybeSingle();
    if (error || !data) return;
    const remote = sanitizeCheckedSteps((data as { checked_steps?: unknown }).checked_steps);
    if (initial) {
      const merged = mergeCheckedSteps(checkedRef.current, remote);
      persistLocal(merged);
      if (merged.length !== remote.length) void pushRemote(merged);
    } else if (!dirtyRef.current) {
      persistLocal(remote);
    }
  }, [day, persistLocal, pushRemote]);

  useEffect(() => {
    void pullRemote(true);
    const onFocus = () => { void pullRemote(false); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [pullRemote]);

  const toggle = (id: string) => {
    const updated = toggleCheckedStep(checked, id);
    persistLocal(updated);
    void pushRemote(updated);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <ListChecks className="h-4 w-4 shrink-0" />
          Checklist zilnic
          <Badge variant={progress.done === progress.total ? "default" : "outline"}>
            {progress.done}/{progress.total}
          </Badge>
        </CardTitle>
        <CardDescription>
          Ordinea după termen și bani: întâi ce expiră, apoi rezervările, lead-urile calde,
          abia după aceea colectarea. Bifezi pe măsură ce termini; mâine pornește de la zero.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {DAILY_CHECKLIST_STEPS.map((step, index) => {
            const done = checked.includes(step.id);
            const isNext = next?.id === step.id;
            return (
              <li
                key={step.id}
                className={`flex items-start gap-3 rounded-lg border p-3 ${
                  isNext ? "border-primary/60 bg-primary/5" : "border-border bg-muted/20"
                }`}
              >
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => toggle(step.id)}
                  aria-label={`Bifează: ${step.label}`}
                  className="mt-1 h-5 w-5 shrink-0 accent-primary"
                />
                <div className="min-w-0 flex-1">
                  <div className={`text-sm font-medium ${done ? "text-muted-foreground line-through" : ""}`}>
                    {index + 1}. {step.label}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{step.when}</span>
                    {isNext && <Badge className="ml-2" variant="outline">următorul</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">{step.hint}</div>
                </div>
                {step.route && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[44px] shrink-0"
                    onClick={() => go("astazi", step.route)}
                    aria-label={`Deschide: ${step.label}`}
                  >
                    Deschide →
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
        {progress.done === progress.total && (
          <p className="mt-3 text-sm text-muted-foreground">
            Ziua operațională e închisă. Social, SEO și analytics rămân săptămânal sau la alertă.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Unde se rezolvă fiecare categorie din detalierea insignei — aceleași destinații ca ale cardurilor. */
const URGENT_TARGETS: Record<UrgentCategoryKey, [string, string?]> = {
  replies: ["flux-proprietari", TODAY_ROUTES.replies],
  bookingRequests: ["hub-bookings", TODAY_ROUTES.bookingRequestsUnconfirmed],
  staleLeads: ["hub-leads", TODAY_ROUTES.staleLeads],
  arrivals: ["hub-bookings", TODAY_ROUTES.arrivalsToday],
  verify: ["astazi", "#aprobari-recente"],
  noWhatsApp: ["unified-pipeline", TODAY_ROUTES.noWhatsApp],
  hot: ["flux-proprietari", TODAY_ROUTES.contact],
  prepared: ["flux-proprietari", TODAY_ROUTES.contact],
  waFailed: ["hub-whatsapp", TODAY_ROUTES.whatsappQueue],
  anomalies: ["automation"],
};

/**
 * „Astăzi” — singurul ecran de start de care ai nevoie.
 * Adună tot ce cere o acțiune acum și te duce direct în secțiunea care o rezolvă,
 * ca să nu mai cauți prin cele 85+ de secțiuni (mai ales pe telefon).
 */
export default function DailyCommandCenter() {
  const navigate = useNavigate();

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: TODAY_QUERY_KEY,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnMount: "always",
    queryFn: fetchTodayWork,
  });

  const go = useCallback((tab: string, route?: string) => {
    if (route === "#aprobari-recente") {
      document.getElementById("aprobari-recente")?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    if (route) navigate(route);
    else navigate(tab === "dashboard" ? "/admin" : `/admin/${tab}`);
  }, [navigate]);

  const d = data;

  const cards: ActionCard[] = d ? [
    // Întâi ce are termen: fereastra de răspuns, confirmarea, lead-ul vechi, sosirea.
    { key: "replies", label: "Răspunsuri care expiră", hint: "fereastra WhatsApp de 24h, cele mai urgente primele", count: d.repliesExpiring, tab: "flux-proprietari", route: TODAY_ROUTES.replies, icon: Reply, tone: d.repliesExpiring > 0 ? "rose" : "slate" },
    { key: "booking-requests", label: "Cereri rezervare neconfirmate", hint: "așteaptă confirmarea ta înainte de plată", count: d.bookingRequestsUnconfirmed, tab: "hub-bookings", route: TODAY_ROUTES.bookingRequestsUnconfirmed, icon: CalendarClock, tone: d.bookingRequestsUnconfirmed > 0 ? "rose" : "slate" },
    { key: "stale-leads", label: "Lead-uri peste 24h", hint: "noi, necontactate de peste o zi", count: d.staleLeads, tab: "hub-leads", route: TODAY_ROUTES.staleLeads, icon: Hourglass, tone: d.staleLeads > 0 ? "amber" : "slate" },
    { key: "arrivals", label: "Sosiri azi", hint: "check-in astăzi, de pregătit", count: d.arrivalsToday, tab: "hub-bookings", route: TODAY_ROUTES.arrivalsToday, icon: PlaneLanding, tone: d.arrivalsToday > 0 ? "amber" : "slate" },
    { key: "new", label: "Anunțuri noi (24h)", hint: "găsite automat pe portaluri", count: d.newToday, tab: "flux-proprietari", icon: Search, tone: "blue" },
    { key: "verify", label: "De verificat", hint: "anunțuri active care așteaptă aprobarea", count: d.toVerify, tab: "astazi", route: "#aprobari-recente", icon: CheckCircle2, tone: "amber" },
    { key: "hot", label: "Proprietari fierbinți", hint: "scor peste 80, gata de contact", count: d.hot, tab: "flux-proprietari", route: TODAY_ROUTES.contact, icon: Flame, tone: "rose" },
    { key: "outreach", label: "Mesaje pregătite", hint: "oferte de trimis proprietarilor", count: d.outreachPending, tab: "flux-proprietari", route: TODAY_ROUTES.contact, icon: MessageSquare, tone: "green" },
    { key: "wa", label: "În coada WhatsApp", hint: "așteaptă trimiterea", count: d.waPending, tab: "hub-whatsapp", route: TODAY_ROUTES.whatsappQueue, icon: MessageSquare, tone: "slate" },
    { key: "wa-failed", label: "WhatsApp eșuate", hint: "erori reale — de verificat sau reluat", count: d.waFailed, tab: "hub-whatsapp", route: TODAY_ROUTES.whatsappQueue, icon: AlertTriangle, tone: d.waFailed > 0 ? "rose" : "slate" },
    { key: "drops", label: "Scăderi de preț (24h)", hint: "ocazii de negociere", count: d.priceDrops, tab: "price-drops", icon: TrendingDown, tone: "green" },
    { key: "stale", label: "Posibil expirate", hint: "nevăzute peste 21 de zile", count: d.expiringSoon, tab: "expired-listings", icon: Clock, tone: "slate" },
    { key: "anomalies", label: "Probleme automatizări", hint: "nerezolvate", count: d.anomalies, tab: "automation", icon: AlertTriangle, tone: d.anomalies > 0 ? "rose" : "slate" },
    { key: "no-wa", label: "Necesită Apel Telefonic (Fără WhatsApp)", hint: "numere fără WhatsApp — de sunat direct", count: d.noWhatsApp, tab: "unified-pipeline", route: TODAY_ROUTES.noWhatsApp, icon: PhoneOff, tone: d.noWhatsApp > 0 ? "rose" : "slate" },
  ] : [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              Astăzi
              {d && d.urgentTotal > 0 && (
                <button
                  type="button"
                  className={`${badgeVariants({ variant: "destructive" })} min-h-[36px] cursor-pointer`}
                  title="Cazuri distincte; același anunț este numărat o singură dată"
                  aria-label={`${d.urgentTotal} de rezolvat. Derulează la contoare.`}
                  onClick={() => document.getElementById("astazi-contoare")?.scrollIntoView({ block: "start", behavior: "smooth" })}
                >
                  {d.urgentTotal} de rezolvat
                </button>
              )}
            </CardTitle>
            {d && d.urgentTotal > 0 && (
              <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm">
                {d.urgentBreakdown.map((item, i) => (
                  <span key={item.key} className="inline-flex items-center gap-x-1">
                    {i > 0 && <span aria-hidden="true" className="text-muted-foreground">·</span>}
                    <button
                      type="button"
                      className="min-h-[36px] cursor-pointer font-medium underline decoration-dotted underline-offset-4 hover:text-primary"
                      aria-label={`${item.count} ${item.label}. Deschide lista.`}
                      onClick={() => go(...URGENT_TARGETS[item.key])}
                    >
                      {item.count} {item.label}
                    </button>
                  </span>
                ))}
                <span className="text-muted-foreground">(cazuri distincte)</span>
              </p>
            )}
            <CardDescription>
              Tot ce cere o acțiune acum, cu un singur clic până la locul unde o rezolvi.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" className="min-h-[44px] min-w-[44px] shrink-0" onClick={() => refetch()} disabled={isFetching} aria-label="Reîmprospătează">
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>
        </CardHeader>
        {/* Checklistul stă imediat sub titlu, înaintea contoarelor, ca să se vadă pe primul ecran, fără scroll. */}
        <div className="px-6 pb-6">
          <DailyChecklist go={go} />
        </div>
        <CardContent>
          {isError && <p role="alert" className="mb-3 text-sm text-destructive">Contoarele nu au putut fi actualizate. Reîmprospătați pentru a reîncerca.</p>}
          {isLoading ? (
            // Same grid and card height as the loaded state, so counters arriving never push the panels below.
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 gap-3" aria-busy="true" aria-label="Se încarcă">
              {Array.from({ length: 14 }, (_, i) => (
                <div key={i} className="min-h-[96px] rounded-lg border bg-muted/30 animate-pulse" />
              ))}
            </div>
          ) : (
            <div id="astazi-contoare" className="grid scroll-mt-4 grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 gap-3">
              {cards.map((c) => (
                <Button
                  key={c.key}
                  type="button"
                  onClick={() => go(c.tab, c.route)}
                  variant="outline"
                  className={`block h-auto whitespace-normal min-w-0 text-left rounded-lg border p-3 min-h-[96px] transition-colors hover:bg-accent/40 ${TONE[c.tone]}`}
                  aria-label={`${c.label}: ${c.count}. Deschide secțiunea.`}
                >
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <c.icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="line-clamp-3 break-words">{c.label}</span>
                  </div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{c.count}</div>
                  <div className="text-[11px] text-muted-foreground line-clamp-2">{c.hint}</div>
                </Button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ScheduledCallsPanel />
      <RecentListingApprovals />
      <ConnectionHealthCard />

      <AndreiCallsCounter />

      <SocialPostDraftsPanel />

      <OutreachMonitorPanel />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Continuă fluxul</CardTitle>
          <CardDescription>De la căutare până la ofertă, fără să schimbi secțiunea.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <Button onClick={() => go("flux-proprietari")} className="min-h-[44px] gap-2 whitespace-normal">
            Deschide fluxul proprietari <ArrowRight className="h-4 w-4 shrink-0" />
          </Button>
          <Button variant="outline" className="min-h-[44px]" onClick={() => go("owner-search")}>Doar căutarea</Button>
          <Button variant="outline" className="min-h-[44px]" onClick={() => go("whatsapp-chat")}>Discuții WhatsApp</Button>
          <Button variant="outline" className="min-h-[44px] gap-2" onClick={() => go("hub-whatsapp", TODAY_ROUTES.whatsappQueue)}>
            <ListOrdered className="h-4 w-4 shrink-0" /> Coadă WhatsApp
          </Button>
          <Button variant="outline" className="min-h-[44px] gap-2" onClick={() => go("call-dashboard", TODAY_ROUTES.callLog)}>
            <PhoneCall className="h-4 w-4 shrink-0" /> Jurnal apeluri Andrei
          </Button>
          <Button variant="outline" className="min-h-[44px]" onClick={() => go("saved-listings")}>Anunțuri salvate</Button>
        </CardContent>
      </Card>
    </div>
  );
}
