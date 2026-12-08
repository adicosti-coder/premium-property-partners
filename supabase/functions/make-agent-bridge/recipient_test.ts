// Executes the actual handler with an authenticated Make caller and mocked
// storage. No request can leave the test process or send a real message.
Deno.test("offer actions reject conversation/recipient mismatch before any send", async () => {
  const originalFetch = globalThis.fetch;
  const originalServe = Deno.serve;
  const envNames = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "MAKE_INBOUND_SECRET"];
  const originalEnv = envNames.map((key) => Deno.env.get(key));
  let handler: ((req: Request) => Response | Promise<Response>) | undefined;
  const calls: string[] = [];
  try {
    Deno.env.set("SUPABASE_URL", "https://database.example.invalid");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-only-not-a-key");
    Deno.env.set("MAKE_INBOUND_SECRET", "test-only-make-secret");
    Deno.serve = ((callback: (req: Request) => Response | Promise<Response>) => {
      handler = callback;
      return {};
    }) as typeof Deno.serve;
    globalThis.fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      if (!url.startsWith("https://database.example.invalid/rest/v1/wa_conversations?")) {
        throw new Error("Unexpected outbound request");
      }
      return new Response(JSON.stringify({
        id: "00000000-0000-4000-8000-000000000001",
        assigned_agent_id: null,
        phone_normalized: "+40700000001",
      }), { headers: { "Content-Type": "application/json" } });
    };
    await import("./index.ts");
    if (!handler) throw new Error("Handler was not registered");
    for (const action of ["offer_intro", "offer_confirm", "offer_meeting", "offer_direct_chat", "meeting_confirmed", "offer_followup", "negotiation"]) {
      const response = await handler(new Request("https://function.example.invalid", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-make-secret": "test-only-make-secret" },
        body: JSON.stringify({ action, conversation_id: "00000000-0000-4000-8000-000000000001", phone: "+40700000002", message: "test" }),
      }));
      const body = await response.json();
      if (response.status !== 403 || body.error !== "conversation_recipient_mismatch") {
        throw new Error(`Recipient binding failed for ${action}`);
      }
    }
    if (calls.length !== 7) throw new Error("An offer performed unexpected outbound work");
  } finally {
    globalThis.fetch = originalFetch;
    Deno.serve = originalServe;
    envNames.forEach((key, index) => {
      const value = originalEnv[index];
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    });
  }
});