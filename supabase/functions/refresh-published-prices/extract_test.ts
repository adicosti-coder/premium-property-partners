import { assertEquals } from "jsr:@std/assert";
import { extractPrice } from "./index.ts";
Deno.test("ignores down-payment amounts (60%) when known price is on page", () => {
  const html = "<p>Preț 220.000 €</p><p>Credit: 132.000 €</p>";
  assertEquals(extractPrice(html, 220000), 220000);
});
Deno.test("no structured data and known price missing -> no change", () => {
  assertEquals(extractPrice("<p>Avans 132.000 €</p>", 220000), null);
});
Deno.test("structured price wins", () => {
  assertEquals(extractPrice('<script>{"price":"199000"}</script><p>132.000 €</p>', 220000), 199000);
});
