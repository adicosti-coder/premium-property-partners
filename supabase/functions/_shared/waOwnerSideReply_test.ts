import { assertEquals } from "jsr:@std/assert";
import { clientPreparedReply } from "./waAutoReply.ts";
const msgs: any[] = [
  { direction: "inbound", content: "1", tool_call: null },
  { direction: "outbound", content: "Excelent. Noi preluăm operarea...", tool_call: { auto_reply: "auto_management" } },
];
Deno.test("owner in management flow never gets buyer/renter question", () => {
  assertEquals(clientPreparedReply("Str Verde bl A58. Mă interesează ce atribuții îmi revin mie.", msgs), null);
});
Deno.test("owner wording alone blocks client steps", () => {
  assertEquals(clientPreparedReply("Am un apartament, ce am de făcut?", []), null);
});
Deno.test("started conversation is not reset with generic goal question", () => {
  const m: any[] = [{ direction: "outbound", content: "x", tool_call: { auto_reply: "auto_booking" } }];
  assertEquals(clientPreparedReply("bine, mersi de informații", m), null);
});
