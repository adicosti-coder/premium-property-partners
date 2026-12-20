import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { markUnpaidBookingCheckoutFailed } from "../../supabase/functions/payments-webhook/bookingCheckoutFailure";

const booking = (patch = {}) => ({
  id: "booking-1", stripe_session_id: "cs_current", status: "pending",
  payment_status: "checkout_created", paid_at: null, refunded_at: null,
  refund_amount_cents: null, ...patch,
});

// Execute the same UPDATE filters against an in-memory row, at write time.
function clientFor(row: ReturnType<typeof booking>, beforeWrite = () => {}) {
  const filters: Array<() => boolean> = [];
  let patch: Record<string, unknown>;
  const query = {
    update(value: Record<string, unknown>) { patch = value; return query; },
    eq(key: string, value: unknown) { filters.push(() => row[key] === value); return query; },
    is(key: string, value: unknown) { filters.push(() => row[key] === value); return query; },
    neq(key: string, value: unknown) { filters.push(() => row[key] !== value); return query; },
    in(key: string, values: unknown[]) { filters.push(() => values.includes(row[key])); return query; },
    async select() {
      beforeWrite();
      const matches = filters.every(filter => filter());
      if (matches) Object.assign(row, patch);
      return { data: matches ? [{ id: row.id }] : [], error: null };
    },
  };
  return { from(table: string) { expect(table).toBe("booking_requests"); return query; } };
}

const session = { id: "cs_current", metadata: { booking_request_id: "booking-1" } };

describe("Abandoned booking checkout is never a refund", () => {
  it("marks the current unpaid checkout failed without refund fields", async () => {
    const row = booking();
    expect(await markUnpaidBookingCheckoutFailed(clientFor(row), session)).toBe(true);
    expect(row.payment_status).toBe("failed");
    expect(row.refunded_at).toBeNull();
    expect(row.refund_amount_cents).toBeNull();
  });

  it("ignores an older checkout after a retry", async () => {
    const row = booking({ stripe_session_id: "cs_new" });
    expect(await markUnpaidBookingCheckoutFailed(clientFor(row), session)).toBe(false);
    expect(row.payment_status).toBe("checkout_created");
  });

  it.each([
    { payment_status: "paid", paid_at: "2026-12-20T07:00:00Z", status: "confirmed" },
    { payment_status: "paid", paid_at: "2026-12-20T07:00:00Z" },
    { status: "confirmed" },
    { payment_status: "refunded", refunded_at: "2026-12-20T07:00:00Z" },
  ])("preserves settled booking %j in either environment", async patch => {
    const row = booking(patch);
    const original = { ...row };
    expect(await markUnpaidBookingCheckoutFailed(clientFor(row), session)).toBe(false);
    expect(row).toEqual(original);
  });

  it("preserves a payment that succeeds immediately before the update", async () => {
    const row = booking();
    const client = clientFor(row, () => Object.assign(row, {
      payment_status: "paid", paid_at: "2026-12-20T07:00:00Z", status: "confirmed",
    }));
    expect(await markUnpaidBookingCheckoutFailed(client, session)).toBe(false);
    expect(row.payment_status).toBe("paid");
    expect(row.refunded_at).toBeNull();
  });

  it("routes expiry to failure, reserving refund handling for charge refunds", () => {
    const source = readFileSync("supabase/functions/payments-webhook/index.ts", "utf8");
    const expiry = source.split('case "checkout.session.expired":')[1].split("break;")[0];
    expect(expiry).toContain('handleBookingRefundOrFailure(event.data.object, env, "failed")');
    expect(expiry).not.toContain('env, "refunded"');
    const refund = source.split('case "charge.refunded":')[1].split("break;")[0];
    expect(refund).toContain('env, "refunded"');
    expect(refund).not.toContain('checkout.session.expired');
  });
});