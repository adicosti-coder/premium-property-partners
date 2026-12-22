import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Inbox, Phone, PhoneCall, Bot, Radar, ShieldCheck, FileText, Filter, PhoneOff, BadgeCheck } from "lucide-react";
import AutoConsentedListings from "@/components/admin/AutoConsentedListings";
import CallsToMakePanel from "@/components/admin/CallsToMakePanel";
import ManualProspectingPanel from "@/components/admin/ManualProspectingPanel";
import ScraperLeads from "@/pages/ScraperLeads";
import ProspectListings from "@/pages/ProspectListings";
import ProspectManager from "@/components/admin/ProspectManager";
import ScraperStatusDashboard from "@/components/admin/ScraperStatusDashboard";
import { AgencyDetectionSettings } from "@/components/admin/AgencyDetectionSettings";
import OutreachTemplatesPanelB2C from "@/components/admin/outreach/OutreachTemplatesPanelB2C";
import { useUnifiedPipelineFilters } from "./UnifiedPipelinePanel";

const VALID_SUBTABS = ["leads", "hot", "manual", "calls", "preluate", "templates", "bot", "status", "agency"] as const;
type Subtab = (typeof VALID_SUBTABS)[number];
const DEFAULT_SUBTAB: Subtab = "leads";

function isSubtab(v: string | null): v is Subtab {
  return !!v && (VALID_SUBTABS as readonly string[]).includes(v);
}

export default function ProspectPipelinePanel() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get("subtab");
  const active: Subtab = isSubtab(raw) ? raw : DEFAULT_SUBTAB;
  const filters = useUnifiedPipelineFilters();

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string }> = [];
    if (filters.q.trim()) chips.push({ key: "q", label: `„${filters.q.trim()}"` });
    if (filters.portal !== "all") chips.push({ key: "portal", label: filters.portal });
    if (filters.zone !== "all") chips.push({ key: "zone", label: filters.zone });
    return chips;
  }, [filters]);

  useEffect(() => {
    if (raw && !isSubtab(raw)) {
      const next = new URLSearchParams(searchParams);
      next.set("subtab", DEFAULT_SUBTAB);
      setSearchParams(next, { replace: true });
    }
  }, [raw, searchParams, setSearchParams]);

  const handleChange = (value: string) => {
    if (!isSubtab(value)) return;
    const next = new URLSearchParams(searchParams);
    next.set("subtab", value);
    setSearchParams(next, { replace: true });
  };

  const tabs = useMemo(
    () => [
      { value: "leads", label: "Anunțuri scorate", icon: Inbox },
      { value: "hot", label: "Proprietari de contactat", icon: Phone },
      { value: "manual", label: "Prospectare manuală (fără telefon)", icon: PhoneOff },
      { value: "calls", label: "Apeluri de făcut", icon: PhoneCall },
      { value: "preluate", label: "Anunțuri preluate automat", icon: BadgeCheck },
      { value: "templates", label: "Șabloane de contact", icon: FileText },
      { value: "bot", label: "Configurare robot", icon: Bot },
      { value: "status", label: "Stare și monitorizare", icon: Radar },
      { value: "agency", label: "Filtre agenții", icon: ShieldCheck },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Flux proprietari colectați</h2>
        <p className="text-sm text-muted-foreground">
          O singură coadă de proprietari: anunțuri scorate, proprietari de contactat pe WhatsApp în doi pași, șabloane, stare și filtre agenții. Vocea intră doar după răspuns interesat.
        </p>
      </div>

      {filters.hasActive && (
        <Alert className="py-2">
          <Filter className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium">Filtre globale active:</span>
            {activeChips.map((c) => (
              <Badge key={c.key} variant="secondary" className="text-[10px]">
                {c.label}
              </Badge>
            ))}
            <span className="text-muted-foreground">
              — folosește filtrele proprii din listele de leads pentru a le combina cu criteriile globale.
            </span>
          </AlertDescription>
        </Alert>
      )}

      <Tabs value={active} onValueChange={handleChange} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto justify-start gap-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {tabs.map((t) => {
          const Content =
            t.value === "leads" ? <ScraperLeads embedded /> :
            t.value === "hot" ? <ProspectListings embedded /> :
            t.value === "manual" ? <ManualProspectingPanel /> :
            t.value === "calls" ? <CallsToMakePanel /> :
            t.value === "preluate" ? <AutoConsentedListings /> :
            t.value === "templates" ? <OutreachTemplatesPanelB2C /> :
            t.value === "bot" ? <ProspectManager /> :
            t.value === "status" ? <ScraperStatusDashboard /> :
            <AgencyDetectionSettings />;
          return (
            <TabsContent
              key={t.value}
              value={t.value}
              className="mt-0 space-y-4 [&_input]:rounded-md [&_select]:rounded-md [&_button]:rounded-md"
            >
              <div className="rounded-lg border border-border/40 bg-card/30 p-4 md:p-6">
                {Content}
              </div>
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}
