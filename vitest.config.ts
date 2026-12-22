import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "supabase/functions/handle-lead-whatsapp/sendToMake.test.ts", "supabase/functions/_shared/calculatorNotificationPolicy.test.ts", "supabase/functions/_shared/leadNotificationPolicy.test.ts", "supabase/functions/_shared/emberAgencyPolicy.test.ts", "supabase/functions/_shared/calculatorEmailDelivery.test.ts", "supabase/functions/_shared/waWebhookVerification.test.ts", "supabase/functions/_shared/turnstileGate.test.ts", "supabase/functions/_shared/teamRecipients.test.ts", "supabase/functions/_shared/pushEndpoint.test.ts",
      "supabase/functions/_shared/firecrawlSearch.test.ts", "supabase/functions/_shared/bookingGuestEmail.test.ts", "supabase/functions/send-article-notification/content.test.ts", "supabase/functions/_shared/listingImportHosts.test.ts", "supabase/functions/_shared/seoAutoApplyGate.test.ts", "supabase/functions/_shared/seoSchemaValidation.test.ts", "supabase/functions/send-push-notification/payload.test.ts", "supabase/functions/track-email-click/redirect.test.ts", "supabase/functions/analyzed-listing/saveScope.test.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
