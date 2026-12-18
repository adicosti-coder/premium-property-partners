import { ANDREI_FOLLOWUP_TEMPLATE, FOLLOWUP_BENEFITS, followupTemplateApproved, followupLink } from "../_shared/andreiFollowup.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { logAudit } from "../_shared/auditLog.ts";
import { verifyTwilioRequest } from "../_shared/twilioVerify.ts";
import { aiChatKey, aiChatModel, aiChatUrl } from "../_shared/freeAi.ts";
import { relayToMake } from "../_shared/makeRelay.ts";
import { postCallWhatsAppDecision } from "../_shared/postCallNotifyPolicy.ts";

async function pushDebugLog(supabase: any, sessionId: string, entry: Record<string, unknown>) {
  try {
    const { data } = await supabase
      .from("voice_call_sessions")
      .select("debug_log")
      .eq("id", sessionId)
      .maybeSingle();
    const existing = Array.isArray(data?.debug_log) ? data!.debug_log : [];
    const next = [...existing, { at: new Date().toISOString(), ...entry }].slice(-100);
    await supabase.from("voice_call_sessions").update({ debug_log: next }).eq("id", sessionId);
  } catch (e) {
    console.error("status pushDebugLog failed:", e);
  }
}

/* ──────────────────────────────────────────────────────────────
   Twilio status callback — final summary + notifications
─────────────────────────────────────────────────────────────── */

serve(async (req) => {
  try {
    // Verify Twilio HMAC signature for POST callbacks.
    // In production behind the edge gateway the public URL seen by Twilio can differ
    // from req.url, so we soft-fail and still process the form for live call health.
    // Verify Twilio HMAC signature — fail closed: unsigned callbacks cannot mutate call records.
    let twilioForm: URLSearchParams | null = null;
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    // Internal path: voice-agent-reconcile forwards the final Twilio state with the
    // service-role key when Twilio's own status callback never arrived.
    const internalAuth = req.headers.get("authorization") || "";
    const isInternal = req.headers.get("x-internal-reconcile") === "1"
      && internalAuth === `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`;
    if (isInternal) {
      twilioForm = new URLSearchParams(await req.text());
    } else {
      const verification = await verifyTwilioRequest(req.clone());
      if (!verification.ok) {
        console.warn("[voice-status] Twilio HMAC mismatch — rejected", { status: verification.response.status });
        return verification.response;
      }
      twilioForm = verification.params;
    }

    const url = new URL(req.url);
    const sessionId = url.searchParams.get("sessionId");
    if (!sessionId) return new Response("ok");

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const LOVABLE_API_KEY = aiChatKey();
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    const form = twilioForm ?? new URLSearchParams();
    const callStatus = String(form.get("CallStatus") || "");
    const duration = parseInt(String(form.get("CallDuration") || "0"), 10);
    const recordingUrl = String(form.get("RecordingUrl") || "");
    const hasRecording = !!recordingUrl;
    const recordingStatus = String(form.get("RecordingStatus") || "");
    // Twilio failure diagnostics
    const errorCode = String(form.get("ErrorCode") || "");
    const errorMessage = String(form.get("ErrorMessage") || "");
    const sipResponseCode = String(form.get("SipResponseCode") || "");
    // AMD (Answering Machine Detection) — async callback may arrive separately
    const answeredByRaw = String(form.get("AnsweredBy") || "");
    const answeredBy = answeredByRaw || null;
    const isAmdCallback = !!answeredByRaw;
    const isVoicemail = answeredByRaw.startsWith("machine_") || answeredByRaw === "fax";

    const callbackType = hasRecording || recordingStatus
      ? "recording"
      : (isAmdCallback ? "amd" : "call");

    const { data: session } = await supabase
      .from("voice_call_sessions")
      .select("*")
      .eq("id", sessionId)
      .maybeSingle();

    if (!session) return new Response("ok");

    const updates: Record<string, unknown> = {};
    const finalStatuses = ["completed", "failed", "busy", "no-answer", "canceled", "unknown"];
    const recordingReady = hasRecording && (!recordingStatus || ["completed", "absent"].includes(recordingStatus));

    if (callbackType === "call") {
      if (callStatus) updates.status = callStatus;
    } else if (recordingReady) {
      updates.status = finalStatuses.includes(session.status || "")
        ? session.status
        : "completed";
    }

    // Record Twilio failure reason (preferred over generic status)
    const failureReason = errorCode
      ? `${errorCode}${errorMessage ? `: ${errorMessage.slice(0, 120)}` : ""}`
      : (sipResponseCode && sipResponseCode !== "200" ? `sip_${sipResponseCode}` : (callStatus && ["failed","busy","no-answer","canceled"].includes(callStatus) ? callStatus : null));
    if (failureReason && !session.twilio_failure_reason) {
      updates.twilio_failure_reason = failureReason;
    }
    if (answeredBy) updates.answered_by = answeredBy;
    if (isVoicemail) updates.is_voicemail = true;

    // Async AMD: hang up immediately when a machine/voicemail is detected.
    if (isAmdCallback && isVoicemail) {
      const sid = String(form.get("CallSid") || session.twilio_call_sid || "");
      const TWILIO_API_KEY = Deno.env.get("TWILIO_API_KEY");
      if (sid && LOVABLE_API_KEY && TWILIO_API_KEY) {
        try {
          const r = await fetch(`https://connector-gateway.lovable.dev/twilio/Calls/${sid}.json`, {
            method: "POST",
            headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "X-Connection-Api-Key": TWILIO_API_KEY, "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ Status: "completed" }),
          });
          if (!r.ok) console.error(`[voice-status] AMD hangup failed [${r.status}]: ${await r.text()}`);
          updates.amd_hangup = true;
          updates.ai_outcome = "robot";
        } catch (e) { console.error("[voice-status] AMD hangup error", e); }
      }
    }

    if (duration > 0) updates.call_duration_seconds = duration;
    if (recordingReady) updates.recording_url = `${recordingUrl}.mp3`;

    const derivedStatus = callbackType === "call"
      ? (callStatus || session.status || "unknown")
      : (recordingReady
          ? (finalStatuses.includes(session.status || "") ? session.status : "completed")
          : (session.status || "unknown"));

    if (finalStatuses.includes(derivedStatus)) {
      updates.status = derivedStatus;
      updates.ended_at = new Date().toISOString();
      if (duration > 0) {
        updates.cost_estimate_usd = +((duration / 60) * 0.015).toFixed(4);
      }
    }

    if (Object.keys(updates).length > 0) {
      await supabase.from("voice_call_sessions").update(updates).eq("id", sessionId);
    }

    // ── Cleanup prospects: count consecutive failures, auto-mark invalid ──
    if (session.prospect_listing_id && (finalStatuses.includes(derivedStatus) || isAmdCallback)) {
      try {
        await supabase.rpc("process_voice_call_result", {
          p_prospect_id: session.prospect_listing_id,
          p_status: derivedStatus,
          p_twilio_reason: failureReason,
          p_is_voicemail: isVoicemail,
        });
      } catch (e) {
        console.warn("[voice-status] process_voice_call_result failed:", (e as Error).message);
      }
    }

    const transcript = Array.isArray(session.transcript) ? session.transcript : [];
    const assistantText = transcript
      .filter((t: any) => t.role === "assistant")
      .map((t: any) => String(t.text || ""))
      .join(" ")
      .toLowerCase();

    let detectedLanguage: "ro" | "en" | "unknown" = "unknown";
    const roDiacritics = /[ăâîșşțţ]/.test(assistantText);
    const roWords = (assistantText.match(/\b(și|sau|este|sunt|pentru|dumneavoastră|bună|mulțumesc|revedere|proprietate|vă|vânzare|închiriere|imobiliare|salut|ziua|programare)\b/g) || []).length;
    const enWords = (assistantText.match(/\b(the|and|you|are|hello|sorry|thank|please|property|good|day|morning|today)\b/g) || []).length;
    if (assistantText.length >= 10) {
      if (roDiacritics || roWords >= 2) detectedLanguage = "ro";
      else if (enWords >= 2 && roWords === 0) detectedLanguage = "en";
    }

    // Transcript gol + apel scurt → "nicio_legatura" (nu "callback") ca să NU re-apelăm robotul.
    const noUserTurn = !transcript.some((t: any) => t.role === "user" && String(t.text || "").trim().length > 0);
    const veryShort = (duration || 0) > 0 && (duration || 0) < 8;
    const fallbackOutcome = derivedStatus === "busy" || derivedStatus === "no-answer"
      ? "nicio_legatura"
      : (noUserTurn || veryShort ? "robot" : (derivedStatus === "completed" ? "callback" : "nicio_legatura"));
    const fallbackReport = {
      summary: noUserTurn
        ? "Apel fără răspuns uman (robot/secretariat sau lipsă voce client). Nu se re-apelează automat."
        : (veryShort
            ? `Apel foarte scurt (${duration}s). Probabil închis imediat de client.`
            : `Apel încheiat cu status ${derivedStatus}.`),
      outcome: fallbackOutcome,
      sentiment: "neutru",
      next_action: fallbackOutcome === "robot" ? "Marchează lead pentru follow-up manual SMS." : "Verifică limba, durata și înregistrarea.",
      appointment_iso: null,
    };

    const latestRecordingUrl = recordingReady ? `${recordingUrl}.mp3` : session.recording_url || null;
    const reportStatusReached = finalStatuses.includes(derivedStatus);
    const shouldCreateReport = !session.ai_summary && (reportStatusReached || recordingReady);

    await pushDebugLog(supabase, sessionId, {
      stage: "status_callback",
      callbackType,
      callStatus,
      recordingStatus,
      hasRecording,
      recordingReady,
      duration,
      derivedStatus,
      reportStatusReached,
      detectedLanguage,
      transcriptLen: transcript.length,
      hasExistingSummary: !!session.ai_summary,
      shouldCreateReport,
      reportSkipReason: !shouldCreateReport
        ? (session.ai_summary ? "report_already_exists" : `not_final_yet (status=${derivedStatus}, recordingReady=${recordingReady})`)
        : null,
      recordingUrl: latestRecordingUrl,
    });

    if (shouldCreateReport) {
      if (detectedLanguage === "en" && (session.language_retry_count || 0) < 1) {
        const retryPrompt = `Bună ziua! Acesta este un nou apel RealTrust, exclusiv în limba română. Vă rog să mă scuzați pentru apelul anterior. Testul vocal în limba română începe acum și se încheie după acest mesaj. La revedere!`;
        fetch(`${SUPABASE_URL}/functions/v1/voice-agent-initiate`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_KEY}`,
            "x-language-retry": sessionId,
          },
          body: JSON.stringify({
            toNumber: session.to_number,
            scraperLeadId: session.scraper_lead_id || undefined,
            leadId: session.lead_id || undefined,
            objective: session.call_objective || "qualify",
            customPrompt: retryPrompt,
            languageRetryOf: sessionId,
            forceElevenLabs: true,
          }),
        }).catch((e) => console.error("[voice-status] language retry failed", e));

        await supabase
          .from("voice_call_sessions")
          .update({ language_retry_count: (session.language_retry_count || 0) + 1 })
          .eq("id", sessionId);
      }

      let parsed: any = fallbackReport;
      const transcriptText = transcript
        .map((t: any) => `${t.role === "user" ? "Client" : "Andrei"}: ${t.text}`)
        .join("\n")
        .slice(0, 6000);

      if (LOVABLE_API_KEY && transcriptText.trim()) {
        try {
          const aiRes = await fetch(aiChatUrl(), {
            method: "POST",
            headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: aiChatModel("google/gemini-3.8-flash"),
              messages: [
                {
                  role: "system",
                  content: `Analizează apelul și returnează STRICT JSON cu cheile: summary, outcome, sentiment, next_action, appointment_iso. Valorile outcome permise: acord (proprietarul acceptă să primească linkul sau publicarea), interesat, neinteresat, callback, programare, robot, nicio_legatura.`,
                },
                { role: "user", content: transcriptText },
              ],
            }),
            signal: AbortSignal.timeout(20000),
          });

          if (aiRes.ok) {
            const aiData = await aiRes.json();
            const raw = aiData.choices?.[0]?.message?.content?.trim() || "{}";
            try {
              parsed = { ...fallbackReport, ...JSON.parse(raw.replace(/```json\n?|```/g, "").trim()) };
            } catch {
              parsed = fallbackReport;
            }
          } else {
            console.warn("[voice-status] AI gateway non-OK:", aiRes.status);
            await pushDebugLog(supabase, sessionId, { stage: "ai_summary_failed", reason: `gateway_${aiRes.status}` });
          }
        } catch (e) {
          console.error("[voice-status] AI summary call crashed:", (e as Error).message);
          await pushDebugLog(supabase, sessionId, { stage: "ai_summary_failed", reason: (e as Error).message });
          parsed = fallbackReport;
        }
      }

      // ── Clarity scoring (technical audit per call) ──────────────────────
      // Heuristic 0-100 based on signals available post-call.
      let clarityScore = 100;
      const clarityDetails: Record<string, unknown> = {};

      // 1. TTS errors during the call (-15 each, capped)
      try {
        const { count: ttsErrorCount } = await supabase
          .from("voice_agent_tts_errors")
          .select("*", { count: "exact", head: true })
          .eq("session_id", sessionId);
        const errs = ttsErrorCount || 0;
        clarityDetails.tts_errors = errs;
        clarityScore -= Math.min(errs * 15, 45);
      } catch { /* table may be empty */ }

      // 2. Language drift (-25 if English detected)
      if (detectedLanguage === "en") {
        clarityScore -= 25;
        clarityDetails.language_drift = true;
      }

      // 3. Twilio status problems
      if (["failed", "busy", "no-answer", "canceled"].includes(derivedStatus)) {
        clarityScore -= 30;
        clarityDetails.twilio_status_issue = derivedStatus;
      }

      // 4. Very short call → low confidence
      if ((duration || session.call_duration_seconds || 0) > 0 && (duration || session.call_duration_seconds || 0) < 6) {
        clarityScore -= 10;
        clarityDetails.too_short = true;
      }

      // 5. Polly fallback was used (debug_log signal)
      const debugLog = Array.isArray(session.debug_log) ? session.debug_log : [];
      const fallbackUsed = debugLog.some((d: any) => d?.usedFallback === true || d?.fallback === "polly");
      if (fallbackUsed) {
        clarityScore -= 20;
        clarityDetails.polly_fallback = true;
      }

      clarityScore = Math.max(0, Math.min(100, clarityScore));

      // Average TTS latency from debug log entries (if any).
      const latencies: number[] = debugLog
        .map((d: any) => Number(d?.ttsLatencyMs))
        .filter((n: number) => Number.isFinite(n) && n > 0);
      const ttsLatencyAvg = latencies.length
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : null;
      const ttsLatencyMax = latencies.length ? Math.max(...latencies) : null;

      try {
        await supabase.from("voice_agent_clarity_logs").insert({
          session_id: sessionId,
          clarity_score: clarityScore,
          tts_latency_ms_avg: ttsLatencyAvg,
          tts_latency_ms_max: ttsLatencyMax,
          tts_calls_count: latencies.length,
          tts_errors_count: Number(clarityDetails.tts_errors || 0),
          twilio_call_status: derivedStatus,
          fallback_used: fallbackUsed,
          details: clarityDetails as any,
        });
      } catch (e) {
        console.warn("[voice-status] clarity log insert failed", (e as Error).message);
      }

      await supabase.from("voice_call_sessions").update({
        status: derivedStatus,
        detected_language: detectedLanguage,
        ai_summary: parsed.summary || fallbackReport.summary,
        ai_outcome: parsed.outcome || fallbackReport.outcome,
        ai_sentiment: parsed.sentiment || fallbackReport.sentiment,
        next_action: parsed.next_action || fallbackReport.next_action,
        appointment_scheduled_at: parsed.appointment_iso || null,
        clarity_score: clarityScore,
        tts_latency_ms_avg: ttsLatencyAvg,
        tts_errors_count: Number(clarityDetails.tts_errors || 0),
      }).eq("id", sessionId);

      // POST-CALL INTELLIGENCE: generate WhatsApp/email draft + next-best-actions
      // Fire-and-forget — admins approve from the panel
      try {
        fetch(`${SUPABASE_URL}/functions/v1/voice-agent-postcall-intel`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_KEY}`,
          },
          body: JSON.stringify({ sessionId }),
        }).catch((e) => console.error("[voice-status] postcall-intel trigger failed", e));
      } catch (e) {
        console.error("[voice-status] postcall-intel exception", e);
      }

      // SELF-CORRECTION + STOP-LOSS: lessons-learned + batch success-rate guard
      try {
        fetch(`${SUPABASE_URL}/functions/v1/voice-agent-self-correct`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
          body: JSON.stringify({ session_id: sessionId }),
        }).catch((e) => console.error("[voice-status] self-correct trigger failed", e));
      } catch (e) {
        console.error("[voice-status] self-correct exception", e);
      }

      // Finalize script test log (if any was created at turn 0)
      try {
        const finalLogStatus = reportStatusReached
          ? (derivedStatus === "completed" ? "success" : "failed")
          : "pending";
        await supabase
          .from("voice_agent_script_test_logs")
          .update({
            status: finalLogStatus,
            outcome: parsed.outcome || fallbackReport.outcome,
            call_duration_seconds: duration || session.call_duration_seconds || 0,
            transcript_turns: transcript.length,
          })
          .eq("session_id", sessionId);
      } catch (logErr) {
        console.error("[voice-status] failed to finalize test log:", logErr);
      }


      if (session.prospect_listing_id) {
        const outcomeToLifecycle: Record<string, string> = {
          interesat: "interested",
          acord: "interested",
          programare: "interested",
          callback: "callback",
          neinteresat: "rejected",
          robot: "rejected",
          nicio_legatura: "rejected",
        };

        const nextLifecycle = outcomeToLifecycle[parsed.outcome] || (derivedStatus === "completed" ? "callback" : "rejected");
        const summaryText = String(parsed.summary || fallbackReport.summary || "").slice(0, 500);

        await supabase
          .from("prospect_listings")
          .update({
            lifecycle_status: nextLifecycle as any,
            call_summary: summaryText,
            auto_call_triggered_at: null,
          })
          .eq("id", session.prospect_listing_id);

        // Etichete vizibile în Admin pentru apelurile lui Andrei
        try {
          const { data: pr } = await supabase.from("prospect_listings")
            .select("tags, admin_notes, expiry_check_status").eq("id", session.prospect_listing_id).maybeSingle();
          const o = String(parsed.outcome || "");
          const extra = ["apelat-andrei"];
          if (derivedStatus === "completed" && !["robot", "nicio_legatura"].includes(o)) extra.push("preluat-ai");
          if (["interesat", "programare", "acord"].includes(o)) extra.push("raspuns-da");
          if (o === "neinteresat") extra.push("nu-doreste");
          const isRecheck = (pr as any)?.expiry_check_status === "inactiv_sursa";
          if (isRecheck) extra.push("reverificat-andrei");
          const tags = [...new Set([...((pr?.tags as string[]) || []), ...extra])];
          const stamp = new Date().toLocaleString("ro-RO", { timeZone: "Europe/Bucharest" });
          const note = `[${stamp}] Andrei (AI): ${o || derivedStatus} — ${summaryText}`;
          await supabase.from("prospect_listings").update({
            tags,
            admin_notes: pr?.admin_notes ? `${pr.admin_notes}\n${note}` : note,
          } as any).eq("id", session.prospect_listing_id);
          // Reverificare: expirat + DNC STRICT doar la confirmare directă (vândut/închiriat/retragere).
          if (isRecheck && derivedStatus === "completed") {
            const txt = `${summaryText} ${JSON.stringify(session.transcript || [])}`.toLowerCase();
            const confirmedGone = /s-a v[âa]ndut|am v[âa]ndut|e v[âa]ndut|este v[âa]ndut|s-a [îi]nchiriat|am [îi]nchiriat|e [îi]nchiriat|este [îi]nchiriat|nu mai (e|este) (valabil|disponibil)|retrage|retrag|șterge|sterge|nu mai (vreau|doresc)/.test(txt);
            if (confirmedGone) {
              await supabase.from("prospect_listings").update({
                is_active: false, lifecycle_status: "expired", expiry_check_status: "expired",
                do_not_call: true, do_not_call_reason: "reverificare: proprietar a confirmat vândut/închiriat/retragere",
              } as any).eq("id", session.prospect_listing_id);
            } else if (/(mai (e|este) (valabil|disponibil)|da,? (e|este) (valabil|disponibil))/.test(txt)) {
              await supabase.from("prospect_listings").update({ expiry_check_status: "ok" } as any).eq("id", session.prospect_listing_id);
            }
          }
          // ExclusivBot: follow-up WhatsApp DOAR după „DA” explicit în apel, prin șablon aprobat Meta.
          if (extra.includes("raspuns-da")) {
            const { data: pp } = await supabase.from("prospect_listings")
              .select("id, contact_name, category, phone_normalized, contact_phone, do_not_call").eq("id", session.prospect_listing_id).maybeSingle();
            const digits = String(pp?.phone_normalized || pp?.contact_phone || session.to_number || "").replace(/\D/g, "").replace(/^0040/, "40").replace(/^0/, "40");
            const tail = digits.slice(-9);
            const variants = [`40${tail}`, `+40${tail}`, `0${tail}`];
            const [{ data: noWa }, { data: prev }] = await Promise.all([
              supabase.from("wa_outbound_queue").select("id").in("phone_normalized", variants).ilike("last_error", "%131026%").limit(1),
              supabase.from("wa_outbound_queue").select("id").eq("prospect_listing_id", session.prospect_listing_id).eq("source", "andrei_followup").limit(1),
            ]);
            let skip: string | null = null;
            if (!/^407\d{8}$/.test(`40${tail}`)) skip = "fără mobil";
            else if (pp?.do_not_call) skip = "DNC";
            else if (noWa?.length) skip = "fără WhatsApp (131026)";
            else if (prev?.length) skip = "deja trimis";
            else if (!(await followupTemplateApproved())) skip = "șablon în aprobare Meta";
            if (!skip) {
              const branch = pp?.category === "hotelier" ? "cazare" : pp?.category === "inchiriere" ? "inchiriere" : "vanzare";
              await supabase.from("wa_outbound_queue").insert({
                phone_normalized: `40${tail}`, prospect_listing_id: session.prospect_listing_id, source: "andrei_followup", status: "pending",
                template_name: ANDREI_FOLLOWUP_TEMPLATE, template_language: "ro", priority: 10, scheduled_at: new Date().toISOString(),
                template_params: [String(pp?.contact_name || "").split(/\s+/)[0] || "dumneavoastră", FOLLOWUP_BENEFITS[branch], followupLink(session.prospect_listing_id)],
              } as any);
            } else {
              const t2 = [...new Set([...tags, skip === "fără WhatsApp (131026)" ? "followup-fara-whatsapp" : "followup-wa-amanat"])];
              await supabase.from("prospect_listings").update({ tags: t2 } as any).eq("id", session.prospect_listing_id);
              console.log("[voice-status] followup skipped:", skip);
            }
          }
        } catch (e) {
          console.warn("[voice-status] prospect tag update failed", (e as Error).message);
        }
      }

      try {
        const { data: notifySettings } = await supabase
          .from("voice_agent_settings")
          .select("notify_email, notify_email_enabled, notify_whatsapp_enabled")
          .eq("id", 1)
          .maybeSingle();

        const transcriptShort = transcript
          .slice(-12)
          .map((t: any) => `${t.role === "user" ? "👤 Client" : "🤖 Andrei"}: ${t.text}`)
          .join("\n");

        const recordingLink = latestRecordingUrl;
        const outcomeEmoji: Record<string, string> = {
          interesat: "✅",
          programare: "📅",
          callback: "🔁",
          neinteresat: "❌",
          robot: "🤖",
          nicio_legatura: "🚫",
        };
        const subject = `${outcomeEmoji[parsed.outcome] || "📞"} Apel AI ${parsed.outcome || "finalizat"} — ${session.to_number}`;

        if (notifySettings?.notify_email_enabled !== false && notifySettings?.notify_email) {
          const html = `
            <div style="font-family:-apple-system,sans-serif;max-width:600px;padding:24px;background:#fafafa;">
              <h2 style="color:#1a1a1a;">${outcomeEmoji[parsed.outcome] || "📞"} Apel AI finalizat</h2>
              <p><strong>Către:</strong> ${session.to_number}</p>
              <p><strong>Durata:</strong> ${duration || session.call_duration_seconds || 0}s</p>
              <p><strong>Limba detectată:</strong> ${detectedLanguage}</p>
              <p><strong>Rezultat:</strong> ${parsed.outcome || "—"} (${parsed.sentiment || "—"})</p>
              <div style="background:white;padding:16px;border-radius:8px;border:1px solid #e5e5e5;margin:16px 0;">
                <strong>Sinteză AI:</strong><br/>${parsed.summary || "—"}
              </div>
              ${parsed.next_action ? `<p><strong>Următoarea acțiune:</strong> ${parsed.next_action}</p>` : ""}
              ${recordingLink ? `<p><a href="${recordingLink}" style="background:#2563eb;color:white;padding:10px 16px;text-decoration:none;border-radius:6px;display:inline-block;">🎧 Ascultă înregistrarea</a></p>` : ""}
              <h3 style="margin-top:24px;">Transcript</h3>
              <pre style="background:#f5f5f5;padding:12px;border-radius:6px;white-space:pre-wrap;font-size:13px;line-height:1.5;">${transcriptShort || "Fără transcript disponibil"}</pre>
            </div>`;

          fetch(`${SUPABASE_URL}/functions/v1/send-transactional-email`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${SERVICE_KEY}`,
            },
            body: JSON.stringify({
              to: notifySettings.notify_email,
              subject,
              html,
              purpose: "transactional",
              idempotency_key: `voice-call-${sessionId}`,
            }),
          }).catch((e) => console.error("Email notify failed:", e));
        }

        // Prin relay-ul Make (circuit breaker + DLQ), nu direct spre webhook:
        // scenariile Make sunt oprite din octombrie 2026 până la reactivarea
        // decisă de Adrian, deci evenimentul se păstrează fără pierdere tăcută,
        // iar sumarul ajunge pe email. Doar la comutator pornit explicit.
        if (postCallWhatsAppDecision(notifySettings?.notify_whatsapp_enabled).send) {
          relayToMake("voice_call_admin_summary", {
            type: "voice_call_admin_summary",
            to_number: session.to_number,
            duration_seconds: duration || session.call_duration_seconds || 0,
            outcome: parsed.outcome,
            sentiment: parsed.sentiment,
            summary: parsed.summary,
            next_action: parsed.next_action,
            recording_url: recordingLink,
            session_id: sessionId,
          }, supabase).catch((e) => console.error("WhatsApp admin notify failed:", e));
        }
      } catch (notifyErr) {
        console.error("Post-call notification error:", notifyErr);
      }
    } else if (session.prospect_listing_id && finalStatuses.includes(derivedStatus)) {
      const MAX_RETRIES = 2;
      const transientStatuses = ["failed", "busy", "no-answer", "canceled"];
      const isTransient = transientStatuses.includes(derivedStatus);

      const { data: prospectRow } = await supabase
        .from("prospect_listings")
        .select("retry_count")
        .eq("id", session.prospect_listing_id)
        .maybeSingle();
      const currentRetries = Number((prospectRow as any)?.retry_count || 0);

      if (isTransient) {
        const nextRetry = currentRetries + 1;
        const exhausted = nextRetry > MAX_RETRIES;
        const failureReason = `call_${derivedStatus} (attempt ${nextRetry}/${MAX_RETRIES + 1})`;

        await supabase
          .from("prospect_listings")
          .update({
            lifecycle_status: exhausted ? ("failed" as any) : ("new" as any),
            auto_call_triggered_at: null,
            retry_count: nextRetry,
            last_retry_at: new Date().toISOString(),
            last_failure_reason: failureReason,
            voice_call_session_id: exhausted ? session.id : null,
          })
          .eq("id", session.prospect_listing_id);

        await logAudit(supabase, {
          action: exhausted ? "lead_failed_exhausted" : "retry_auto",
          actor_label: "system",
          entity_type: "prospect_listing",
          entity_id: session.prospect_listing_id,
          details: {
            attempt: nextRetry,
            max_attempts: MAX_RETRIES + 1,
            source: "call_no_answer",
            call_status: derivedStatus,
            session_id: session.id,
            to_number: session.to_number,
          },
          severity: exhausted ? "error" : "warning",
        });

        // Schedule async re-dial (don't block status callback)
        if (!exhausted) {
          const retryDelayMs = 30_000; // 30s breathing room
          setTimeout(() => {
            fetch(`${SUPABASE_URL}/functions/v1/voice-agent-auto-dial`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${SERVICE_KEY}`,
              },
              body: JSON.stringify({
                prospect_id: session.prospect_listing_id,
                manual: true,
                retry: true,
              }),
            }).catch((e) => console.error("[voice-status] retry dial failed", e));
          }, retryDelayMs);
        }
      } else {
        // Completed without report (edge case) — leave as callback for human review
        await supabase
          .from("prospect_listings")
          .update({
            lifecycle_status: "callback" as any,
            auto_call_triggered_at: null,
          })
          .eq("id", session.prospect_listing_id);
      }
    }

    return new Response("ok");
  } catch (e: any) {
    console.error("voice-agent-status error:", e);
    return new Response("ok");
  }
});
