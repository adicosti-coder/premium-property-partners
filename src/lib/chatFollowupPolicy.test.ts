import { describe, expect, it } from "vitest";
import { resolveChatFollowupRecipient } from "../../supabase/functions/_shared/chatFollowupPolicy";

const confirmedUser = {
  email: "Proprietar@Example.com",
  email_confirmed_at: "2026-12-13T10:00:00Z",
};

describe("destinatarul follow-up-ului din chat", () => {
  it("nu trimite nimic unui vizitator fără cont, chiar dacă mesajul conține o adresă", () => {
    expect(resolveChatFollowupRecipient("Scrie-mi la alta.persoana@example.com", null)).toBeNull();
  });

  it("nu trimite către un cont a cărui adresă nu este confirmată", () => {
    const user = { email: "neconfirmat@example.com", email_confirmed_at: null };
    expect(resolveChatFollowupRecipient("Trimite la neconfirmat@example.com", user)).toBeNull();
  });

  it("folosește exclusiv adresa confirmată a contului, nu adresa introdusă în conversație", () => {
    expect(resolveChatFollowupRecipient("Trimite la alta.persoana@example.com", confirmedUser))
      .toBe("proprietar@example.com");
  });

  it("nu declanșează un follow-up fără o adresă menționată în mesaj", () => {
    expect(resolveChatFollowupRecipient("Vreau mai multe detalii", confirmedUser)).toBeNull();
  });

  it("respinge o adresă de cont invalidă chiar dacă este marcată ca confirmată", () => {
    const user = { email: "adresa-invalida", email_confirmed_at: "2026-12-13T10:00:00Z" };
    expect(resolveChatFollowupRecipient("Trimite la alta.persoana@example.com", user)).toBeNull();
  });
});
