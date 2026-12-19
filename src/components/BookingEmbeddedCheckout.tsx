import { useState } from "react";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { supabase } from "@/lib/supabaseClient";

interface BookingEmbeddedCheckoutProps {
  /** Saved direct-booking request being paid by card. */
  requestId: string;
  reference: string;
  returnUrl: string;
}

/**
 * Card payment for a direct booking (Adrian, 19 Dec 2026). The amount is
 * recomputed server-side in create-booking-checkout from the same quote
 * (DIRECT5 included), never taken from the browser.
 */
export function BookingEmbeddedCheckout({ requestId, reference, returnUrl }: BookingEmbeddedCheckoutProps) {
  const [initError, setInitError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const fetchClientSecret = async (): Promise<string> => {
    const { data, error } = await supabase.functions.invoke("create-booking-checkout", {
      body: { requestId, reference, returnUrl, environment: getStripeEnvironment() },
    });
    if (error || !data?.clientSecret) {
      // Surface the real server error in Romanian instead of Stripe's
      // generic "Something went wrong" (RT-9XD9B8, 19 Dec 2026).
      let details = (data as { error?: string } | null)?.error;
      if (!details && error && "context" in error) {
        const ctx = (error as { context?: Response }).context;
        details = (await ctx?.json().catch(() => null))?.error as string | undefined;
      }
      const message = details || "Nu am putut inițializa plata cu cardul.";
      setInitError(message);
      throw new Error(message);
    }
    return data.clientSecret as string;
  };

  if (initError) {
    return (
      <div id="booking-checkout" className="space-y-3 text-left">
        <p className="text-sm text-destructive" role="alert">
          Plata cu cardul nu a putut fi inițializată: {initError}
        </p>
        <button
          type="button"
          className="rounded-md border border-border px-4 py-2 text-sm font-medium"
          onClick={() => {
            setInitError(null);
            setAttempt((a) => a + 1);
          }}
        >
          Reîncearcă plata
        </button>
      </div>
    );
  }

  return (
    <div id="booking-checkout" className="min-h-[420px] text-left">
      <EmbeddedCheckoutProvider key={attempt} stripe={getStripe()} options={{ fetchClientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}

export default BookingEmbeddedCheckout;
