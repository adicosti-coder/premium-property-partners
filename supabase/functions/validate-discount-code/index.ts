import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { z } from "npm:zod@3.23.8";
import { getCorsHeaders } from "../_shared/securityHeaders.ts";

// Public by design: guests without accounts type a promo code in the booking form.
// The reply confirms only a code the caller already typed, never lists codes, exposes no
// internal id or usage counters, and gives one identical answer for every unusable code.
const BodySchema = z.object({
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/),
  nights: z.coerce.number().int().min(1).max(365).optional(),
  totalAmount: z.coerce.number().min(0).max(1_000_000).optional(),
});
const UNUSABLE = 'Codul promoțional nu este valid sau a expirat';

interface ValidationRequest {
  code: string;
  nights?: number;
  totalAmount?: number;
}

interface DiscountCode {
  id: string;
  code: string;
  description: string | null;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_booking_nights: number;
  max_uses: number | null;
  current_uses: number;
  valid_from: string;
  valid_until: string | null;
  is_active: boolean;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ valid: false, error: UNUSABLE }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const { code, nights = 1, totalAmount = 0 }: ValidationRequest = parsed.data;

    // Normalize code to uppercase
    const normalizedCode = code.trim().toUpperCase();

    // Fetch the discount code
    const { data: discountCode, error } = await supabase
      .from('discount_codes')
      .select('id, code, discount_type, discount_value, min_booking_nights, max_uses, current_uses, valid_from, valid_until, is_active')
      .eq('code', normalizedCode)
      .eq('is_active', true)
      .maybeSingle();

    if (error) {
      console.error('Error fetching discount code:', error);
      throw error;
    }

    if (!discountCode) {
      return new Response(
        JSON.stringify({ valid: false, error: UNUSABLE }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const codeData = discountCode as DiscountCode;
    const now = new Date();

    // Check validity period
    const validFrom = new Date(codeData.valid_from);
    if (now < validFrom) {
      return new Response(
        JSON.stringify({ valid: false, error: UNUSABLE }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (codeData.valid_until) {
      const validUntil = new Date(codeData.valid_until);
      if (now > validUntil) {
        return new Response(
          JSON.stringify({ valid: false, error: UNUSABLE }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // Check max uses
    if (codeData.max_uses !== null && codeData.current_uses >= codeData.max_uses) {
      return new Response(
        JSON.stringify({ valid: false, error: UNUSABLE }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check minimum nights
    if (nights < codeData.min_booking_nights) {
      return new Response(
        JSON.stringify({ 
          valid: false, 
          error: `Codul promoțional necesită minim ${codeData.min_booking_nights} nopți` 
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Calculate discount
    let discountAmount = 0;
    if (codeData.discount_type === 'percentage') {
      discountAmount = (totalAmount * codeData.discount_value) / 100;
    } else {
      discountAmount = codeData.discount_value;
    }

    // Ensure discount doesn't exceed total
    discountAmount = Math.min(discountAmount, totalAmount);

    return new Response(
      JSON.stringify({
        valid: true,
        code: codeData.code,
        discountType: codeData.discount_type,
        discountValue: codeData.discount_value,
        discountAmount: Math.round(discountAmount * 100) / 100,
        finalAmount: Math.round((totalAmount - discountAmount) * 100) / 100,
        minNights: codeData.min_booking_nights,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in validate-discount-code function:', error);
    return new Response(
      JSON.stringify({ valid: false, error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
