import { describe, expect, it } from "vitest";
import {
  bulkVoiceCampaignBlock, commonFirstContactCapReached, commonFirstContactTotal,
  parallelVoiceBlockReason, parallelVoiceWindowOpen,
} from "../../supabase/functions/_shared/parallelSendPolicy";

// Vineri 18 dec 2026, 12:00 ora României (UTC+2 iarna).
const noon = new Date("2026-12-18T10:00:00Z");
const eligible = {
  seller_type: "privat", lead_score: 80, agency_suspicion_score: 10,
  do_not_call: false, is_active: true,
};

describe("parallelSendPolicy", () => {
  it("fereastra vocală e L–S 09:00–19:00, nu până la 20:00", () => {
    expect(parallelVoiceWindowOpen(noon)).toBe(true);
    expect(parallelVoiceWindowOpen(new Date("2026-12-18T16:59:00Z"))).toBe(true); // 18:59 RO
    expect(parallelVoiceWindowOpen(new Date("2026-12-18T17:00:00Z"))).toBe(false); // 19:00 RO
    expect(parallelVoiceWindowOpen(new Date("2026-12-18T06:59:00Z"))).toBe(false); // 08:59 RO
    expect(parallelVoiceWindowOpen(new Date("2026-12-20T10:00:00Z"))).toBe(false); // duminică
  });

  it("doar proprietari verificați, scor > 60, prag agenție 85", () => {
    expect(parallelVoiceBlockReason(eligible)).toBeNull();
    expect(parallelVoiceBlockReason({ ...eligible, seller_type: "de_verificat" })).toBe("not_private");
    expect(parallelVoiceBlockReason({ ...eligible, lead_score: 60 })).toBe("low_score");
    expect(parallelVoiceBlockReason({ ...eligible, agency_suspicion_score: 85 })).toBe("blocked_agency");
    expect(parallelVoiceBlockReason({ ...eligible, agency_suspicion_score: 84 })).toBeNull();
    expect(parallelVoiceBlockReason({ ...eligible, do_not_call: true })).toBe("do_not_call");
    expect(parallelVoiceBlockReason({ ...eligible, is_active: false })).toBe("inactive");
  });

  it("capul comun numără WhatsApp + voce cumulat", () => {
    expect(commonFirstContactTotal(7, 3)).toBe(10);
    expect(commonFirstContactCapReached(7, 3)).toBe(true);
    expect(commonFirstContactCapReached(7, 2)).toBe(false);
    expect(commonFirstContactCapReached(10, 0)).toBe(true);
  });

  it("campania vocală în masă cere override manual conștient confirmat", () => {
    expect(bulkVoiceCampaignBlock({ targetCount: 5, now: noon })).toBe("manual_override_required");
    expect(bulkVoiceCampaignBlock({ manualOverride: false, targetCount: 5, now: noon })).toBe("manual_override_required");
    expect(bulkVoiceCampaignBlock({ manualOverride: true, targetCount: 5, now: noon })).toBeNull();
  });

  it("override-ul nu ocolește fereastra și nici capul zilnic comun", () => {
    expect(bulkVoiceCampaignBlock({
      manualOverride: true, targetCount: 5, now: new Date("2026-12-18T17:30:00Z"),
    })).toBe("outside_window");
    expect(bulkVoiceCampaignBlock({ manualOverride: true, targetCount: 11, now: noon })).toBe("too_many_targets");
    expect(bulkVoiceCampaignBlock({ manualOverride: true, targetCount: 10, now: noon })).toBeNull();
  });
});
