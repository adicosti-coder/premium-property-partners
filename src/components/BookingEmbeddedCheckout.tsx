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
  const fetchClientSecret = async (): Promise<string> => {
    const { data, error } = await supabase.functions.invoke("create-booking-checkout", {
      body: { requestId, reference, returnUrl, environment: getStripeEnvironment() },
    });
    if (error || !data?.clientSecret) {
      throw new Error(error?.message || data?.error || "Nu am putut inițializa plata");
    }
    return data.clientSecret as string;
  };

  return (
    <div id="booking-checkout" className="min-h-[420px] text-left">
      <EmbeddedCheckoutProvider stripe={getStripe()} options={{ fetchClientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}

export default BookingEmbeddedCheckout;
