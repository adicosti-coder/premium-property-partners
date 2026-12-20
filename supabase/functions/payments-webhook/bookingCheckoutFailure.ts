// Failure/expiry is not a refund. Match the current unpaid checkout in the
// UPDATE itself so a concurrent successful payment or retry cannot be lost.
export async function markUnpaidBookingCheckoutFailed(
  client: any,
  session: { id?: string; metadata?: { booking_request_id?: string } },
): Promise<boolean> {
  const bookingId = session?.metadata?.booking_request_id;
  if (!bookingId || !session.id) return false;
  const { data, error } = await client
    .from("booking_requests")
    .update({ payment_status: "failed" })
    .eq("id", bookingId)
    .eq("stripe_session_id", session.id)
    .is("paid_at", null)
    .neq("status", "confirmed")
    .in("payment_status", ["checkout_created", "failed"])
    .select("id");
  if (error) throw new Error("Could not record booking checkout failure");
  return !!data?.length;
}