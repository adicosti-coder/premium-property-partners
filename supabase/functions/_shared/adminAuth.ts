// Shared admin auth helper for edge functions.
// Validates a Supabase JWT and confirms the user has the 'admin' role
// in public.user_roles. Returns the user_id on success, or a Response on failure.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export interface AdminAuthResult {
  ok: boolean;
  userId?: string;
  response?: Response;
}

export async function requireAdmin(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<AdminAuthResult> {
  // ── Internal webhook bypass: cron jobs / triggers send x-webhook-secret = SERVICE_ROLE_KEY ──
  const serviceKeyEnv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const webhookSecret = req.headers.get("x-webhook-secret") || "";
  if (serviceKeyEnv && webhookSecret && timingSafeEqual(webhookSecret, serviceKeyEnv)) {
    return { ok: true, userId: "00000000-0000-0000-0000-000000000000" };
  }

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  // Also accept Bearer SERVICE_ROLE_KEY (or sb_secret_* equivalent) as internal call.
  if (token && serviceKeyEnv && timingSafeEqual(token, serviceKeyEnv)) {
    return { ok: true, userId: "00000000-0000-0000-0000-000000000000" };
  }

  if (!token) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ error: "Auth required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = serviceKeyEnv;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const userId = userData.user.id;

  // Use service role to bypass RLS on user_roles read
  const adminClient = createClient(supabaseUrl, serviceKey);
  const { data: roleRow } = await adminClient
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();

  if (!roleRow) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ error: "Admin required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  return { ok: true, userId };
}

/**
 * Validates an internal webhook call from a Postgres trigger.
 * The trigger must send `x-webhook-secret: <SUPABASE_SERVICE_ROLE_KEY>`.
 * Uses constant-time comparison to prevent timing attacks.
 */
export function verifyInternalWebhook(
  req: Request,
  corsHeaders: Record<string, string>,
): Response | null {
  const provided = req.headers.get("x-webhook-secret") || "";
  const expected = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!expected || !timingSafeEqual(provided, expected)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  return null;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

const INTERNAL_USER_ID = "00000000-0000-0000-0000-000000000000";

/**
 * Like requireAdmin, but a signed-in administrator must also hold a live
 * email-OTP session (public.admin_mfa_sessions), mirroring has_valid_admin_mfa().
 * Internal service calls keep passing without MFA.
 */
export async function requireAdminMfa(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<AdminAuthResult> {
  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.ok || auth.userId === INTERNAL_USER_ID) return auth;
  const adminClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: session } = await adminClient
    .from("admin_mfa_sessions")
    .select("user_id")
    .eq("user_id", auth.userId!)
    .gt("expires_at", new Date().toISOString())
    .limit(1)
    .maybeSingle();
  if (!session) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ error: "Admin verification required", code: "admin_mfa_required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }
  return auth;
}
