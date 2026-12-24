import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Inbox, MailWarning, MailCheck, RefreshCw, ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import BookingFunnelChart from "@/components/admin/BookingFunnelChart";
import { properties } from "@/data/properties";
import { buildPynbookingUrl, isPynbookingUrl } from "@/lib/pynbooking";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  bookingConfirmationBadge,
  bookingPaymentBadge,
  canConfirmForPayment,
  bookingPaymentSummary,
  formatBookingPaymentAmount,
  isBookingPaid,
  manualBookingStatusGuard,
  showBookingEngineLink,
  sortBookingRequests,
} from "@/lib/bookingRequestAdmin";
import { isPaymentLinkExpired } from "@/lib/bookingPaymentConfirmation";
import { isUnconfirmedBookingRequest } from "@/lib/adminTodayWork";

/** Link către motorul real de rezervări, cu sejurul pre-completat. */
const engineLink = (slug: string | null, checkIn: string, checkOut: string, guests: number | null, reference: string) => {
  const property = properties.find((p) => p.slug === slug);
  if (!property || !isPynbookingUrl(property.bookingUrl)) return null;
  return buildPynbookingUrl(property.bookingUrl, {
    checkIn,
    checkOut,
    guests: guests ?? undefined,
    reference,
  });
};


interface BookingRequestRow {
  id: string;
  reference: string;
  property_name: string;
  property_slug: string | null;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  guests: number | null;
  check_in: string;
  check_out: string;
  nights: number | null;
  message: string | null;
  estimated_total: number | null;
  status: string | null;
  source: string | null;
  admin_email_sent: boolean | null;
  guest_email_sent: boolean | null;
  created_at: string;
  owner_confirmed_at: string | null;
  confirmed_total: number | null;
  payment_link_sent_at: string | null;
  payment_status: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  payment_amount_cents: number | null;
  payment_currency: string | null;
  refund_amount_cents: number | null;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Nouă",
  contacted: "Contactat",
  confirmed: "Confirmată",
  declined: "Refuzată",
  cancelled: "Anulată",
};

const fmtDate = (value: string) =>
  new Date(value).toLocaleDateString("ro-RO", { day: "2-digit", month: "short", year: "numeric" });

export default function BookingRequestsPanel() {
  const [searchParams] = useSearchParams();
  const onlyUnconfirmed = searchParams.get("filter") === "unconfirmed";
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmTotals, setConfirmTotals] = useState<Record<string, string>>({});
  const [pendingConfirm, setPendingConfirm] = useState<{
    row: BookingRequestRow;
    total: number;
  } | null>(null);
  const [pendingStatus, setPendingStatus] = useState<{
    row: BookingRequestRow;
    status: string;
    description: string;
    destructive: boolean;
  } | null>(null);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ["admin-booking-requests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_requests")
        .select(
          "id, reference, property_name, property_slug, guest_name, guest_email, guest_phone, guests, check_in, check_out, nights, message, estimated_total, status, source, admin_email_sent, guest_email_sent, created_at, owner_confirmed_at, confirmed_total, payment_link_sent_at, payment_status, paid_at, refunded_at, payment_amount_cents, payment_currency, refund_amount_cents",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data || []) as BookingRequestRow[];
    },
    staleTime: 30_000,
  });

  const setStatus = async (id: string, status: string) => {
    setUpdatingId(id);
    const { error } = await supabase.from("booking_requests").update({ status }).eq("id", id);
    setUpdatingId(null);
    if (error) {
      toast({ title: "Nu am putut actualiza statusul", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: `Status actualizat: ${STATUS_LABEL[status] || status}` });
    queryClient.invalidateQueries({ queryKey: ["admin-booking-requests"] });
  };

  // Confirmarea lui Adrian înainte de plata cu cardul (20 Dec 2026):
  // verifică suprapunerile și tariful, confirmă totalul exact, iar oaspetele
  // primește pe e-mail linkul de plată. Fără confirmare, plata nu se deschide.
  const confirmForPayment = async (row: BookingRequestRow, total: number) => {
    setUpdatingId(row.id);
    const { data, error } = await supabase.functions.invoke("confirm-booking-for-payment", {
      body: { requestId: row.id, confirmedTotal: total },
    });
    setUpdatingId(null);
    if (error || !data?.success) {
      let details = (data as { error?: string } | null)?.error;
      if (!details && error && "context" in error) {
        const ctx = (error as { context?: Response }).context;
        details = (await ctx?.json().catch(() => null))?.error as string | undefined;
      }
      toast({
        title: "Nu am putut confirma pentru plată",
        description: details || "Încearcă din nou.",
        variant: "destructive",
      });
      return;
    }
    toast({
      title: `Confirmată pentru plată: ${row.reference}`,
      description: data.emailSent
        ? "Oaspetele a primit pe e-mail linkul de plată cu totalul confirmat."
        : "Confirmarea e salvată, dar e-mailul nu a plecat; copiază linkul de plată din panou și trimite-l manual.",
    });
    queryClient.invalidateQueries({ queryKey: ["admin-booking-requests"] });
  };

  const requestConfirm = (row: BookingRequestRow) => {
    const raw = confirmTotals[row.id] ?? String(row.confirmed_total ?? row.estimated_total ?? "");
    const total = Number(raw.replace(",", "."));
    if (!isFinite(total) || total < 2) {
      toast({ title: "Tarif invalid", description: "Introdu totalul confirmat în euro (minimum 2 €).", variant: "destructive" });
      return;
    }
    setPendingConfirm({ row, total: Math.round(total * 100) / 100 });
  };

  // Peste o plată înregistrată, schimbarea manuală de status trece prin
  // confirmare cu consecința scrisă (anularea din Admin nu rambursează).
  const requestStatus = (row: BookingRequestRow, status: string) => {
    const guard = manualBookingStatusGuard(row, status);
    if (guard.needsConfirmation && guard.description) {
      setPendingStatus({ row, status, description: guard.description, destructive: guard.destructive });
      return;
    }
    void setStatus(row.id, status);
  };

  return (
    <div className="space-y-4">
    <BookingFunnelChart />
    <Card id="cereri-rezervare" className="scroll-mt-24">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Inbox className="w-5 h-5" aria-hidden="true" />
          Cereri de rezervare din site
        </CardTitle>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isRefetching}
          aria-label="Reîncarcă cererile de rezervare"
        >
          {isRefetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center gap-2 py-10 justify-center text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            Se încarcă cererile…
          </div>
        ) : isError ? (
          <p className="py-10 text-center text-sm text-destructive">
            Nu am putut încărca cererile de rezervare.
          </p>
        ) : !data?.length ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nicio cerere de rezervare încă. Cererile trimise din paginile de cazare apar aici imediat.
          </p>
        ) : onlyUnconfirmed && !data.some((r) => isUnconfirmedBookingRequest(r)) ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nicio cerere neconfirmată. Toate cererile viitoare sunt confirmate, plătite sau închise.
          </p>
        ) : (
          <>
          {onlyUnconfirmed && (
            <p className="mb-3 text-sm font-medium">Filtru activ: doar cererile neconfirmate care așteaptă confirmarea ta.</p>
          )}
          {(() => {
            const summary = bookingPaymentSummary(data);
            return (
              <p className="mb-3 text-sm text-muted-foreground">
                {summary.paidCount} plătite cu cardul
                {summary.paidUnconfirmedCount > 0
                  ? ` · ${summary.paidUnconfirmedCount} plătite, dar neconfirmate (verifică întâi)`
                  : ""}
                {` · ${summary.unpaidPendingCount} noi, neplătite`}
                {summary.awaitingConfirmationCount > 0
                  ? ` · ${summary.awaitingConfirmationCount} așteaptă confirmarea ta înainte de plată`
                  : ""}
              </p>
            );
          })()}
          <ul className="space-y-3">
            {sortBookingRequests(onlyUnconfirmed ? data.filter((r) => isUnconfirmedBookingRequest(r)) : data).map((r) => (
              <li key={r.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="font-semibold">
                    {r.reference} · {r.property_name}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={r.status === "pending" ? "default" : "secondary"}>
                      {STATUS_LABEL[r.status || "pending"] || r.status}
                    </Badge>
                    {(() => {
                      const payment = bookingPaymentBadge(r);
                      return (
                        <Badge
                          variant={
                            payment.tone === "paid"
                              ? "default"
                              : payment.tone === "failed"
                                ? "destructive"
                                : "outline"
                          }
                        >
                          {payment.label}
                        </Badge>
                      );
                    })()}
                    {(() => {
                      const confirmation = bookingConfirmationBadge(r);
                      return (
                        <Badge variant={confirmation.tone === "paid" ? "default" : "outline"}>
                          {confirmation.label}
                        </Badge>
                      );
                    })()}
                    {r.admin_email_sent ? (
                      <Badge variant="outline" className="gap-1">
                        <MailCheck className="w-3 h-3" aria-hidden="true" /> e-mail trimis
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <MailWarning className="w-3 h-3" aria-hidden="true" /> e-mail neconfirmat
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="mt-2 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
                  <span>
                    {r.guest_name} · {r.guest_email} · {r.guest_phone}
                  </span>
                  <span>
                    {fmtDate(r.check_in)} → {fmtDate(r.check_out)} · {r.nights ?? "?"} nopți · {r.guests ?? 1} oaspeți
                  </span>
                  {r.estimated_total ? <span>Total estimat: €{Number(r.estimated_total).toLocaleString("ro-RO")}</span> : null}
                  {formatBookingPaymentAmount(r) ? (
                    <span>
                      Plătit: {formatBookingPaymentAmount(r)}
                      {r.paid_at ? ` · ${fmtDate(r.paid_at)}` : ""}
                      {r.refunded_at ? ` · rambursat ${fmtDate(r.refunded_at)}` : ""}
                    </span>
                  ) : null}
                  <span>Primită: {fmtDate(r.created_at)}</span>
                </div>
                {r.message && <p className="mt-2 text-sm">{r.message}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {isBookingPaid(r) ? (
                    <span className="text-sm text-muted-foreground">
                      Plătită online — nu mai confirma în Pynbooking, ar dubla rezervarea.
                    </span>
                  ) : null}
                  {(() => {
                    if (!showBookingEngineLink(r)) return null;
                    const url = engineLink(r.property_slug, r.check_in, r.check_out, r.guests, r.reference);
                    return url ? (
                      <Button asChild size="sm" variant="secondary">
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Confirmă rezervarea ${r.reference} în sistemul de rezervări`}
                        >
                          Confirmă în sistem <ExternalLink className="ml-1 w-3 h-3" aria-hidden="true" />
                        </a>
                      </Button>
                    ) : null;
                  })()}
                  {canConfirmForPayment(r) ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Input
                        className="w-28"
                        inputMode="decimal"
                        aria-label={`Total confirmat în euro pentru ${r.reference}`}
                        placeholder="Total €"
                        value={confirmTotals[r.id] ?? String(r.confirmed_total ?? r.estimated_total ?? "")}
                        onChange={(e) =>
                          setConfirmTotals((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
                        disabled={updatingId === r.id}
                        onClick={() => requestConfirm(r)}
                      >
                        {isPaymentLinkExpired(r) ? "Reconfirmă și trimite link nou" : r.owner_confirmed_at ? "Reconfirmă tariful" : "Confirmă pentru plată"}
                      </Button>
                      {r.owner_confirmed_at && !isPaymentLinkExpired(r) ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const url = `https://realtrust.ro/rezervare?plata=deschisa&id=${r.id}&ref=${r.reference}`;
                            void navigator.clipboard?.writeText(url);
                            toast({ title: "Link de plată copiat", description: url });
                          }}
                        >
                          Copiază linkul de plată
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                  {(["contacted", "confirmed", "declined", "cancelled"] as const).map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant="outline"
                      disabled={updatingId === r.id || r.status === s}
                      onClick={() => requestStatus(r, s)}
                    >
                      {STATUS_LABEL[s]}
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          </>
        )}
      </CardContent>
    </Card>
    <ConfirmActionDialog
      open={!!pendingConfirm}
      onOpenChange={(open) => { if (!open) setPendingConfirm(null); }}
      title={
        pendingConfirm
          ? `Confirmă pentru plată — ${pendingConfirm.row.reference}`
          : ""
      }
      description={
        pendingConfirm
          ? `Confirmi că ${pendingConfirm.row.property_name} este liberă ${pendingConfirm.row.check_in} → ${pendingConfirm.row.check_out} și că tariful corect este ${pendingConfirm.total.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €. Doar după această confirmare se deschide plata cu cardul, iar oaspetele primește linkul de plată pe e-mail, valabil 24 de ore; după expirare nopțile se eliberează. Suma încasată va fi exact totalul confirmat.`
          : ""
      }
      confirmLabel="Da, confirmă și trimite linkul"
      destructive={false}
      onConfirm={() => {
        if (!pendingConfirm) return;
        const { row, total } = pendingConfirm;
        setPendingConfirm(null);
        void confirmForPayment(row, total);
      }}
    />
    <ConfirmActionDialog
      open={!!pendingStatus}
      onOpenChange={(open) => { if (!open) setPendingStatus(null); }}
      title={
        pendingStatus
          ? `${STATUS_LABEL[pendingStatus.status] || pendingStatus.status} — ${pendingStatus.row.reference}`
          : ""
      }
      description={pendingStatus?.description || ""}
      confirmLabel={
        pendingStatus ? `Da, ${STATUS_LABEL[pendingStatus.status] || pendingStatus.status}` : "Da"
      }
      destructive={!!pendingStatus?.destructive}
      onConfirm={() => {
        if (!pendingStatus) return;
        const { row, status } = pendingStatus;
        setPendingStatus(null);
        void setStatus(row.id, status);
      }}
    />
    </div>
  );
}
