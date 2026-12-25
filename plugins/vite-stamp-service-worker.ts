import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * The service worker file is copied verbatim from `public/`, so its bytes
 * only changed when someone remembered to bump SW_VERSION by hand. A plain
 * frontend publish therefore never triggered controllerchange, and an open
 * Admin tab kept running the previous bundle indefinitely — the layout fix
 * from PR #197 stayed invisible on the phone through PR #198/#199, whose
 * manual bumps each reached the custom domain one deployment late
 * (25.12.2026: domain still serving SW -3 at 11:41 EET after PR #199,
 * with SW -4, was published and Lovable reported the new commit ready).
 *
 * Stamp the build identifier (short commit, else build minute) into
 * SW_VERSION at build time: every publish then changes the worker bytes,
 * the browser installs the new worker, and controllerchange reloads open
 * tabs onto the new bundle without anyone closing a tab or bumping a
 * constant. The hand-written base version stays for behaviour changes.
 */
export function stampServiceWorkerVersion(source: string, stamp: string): string {
  const clean = stamp.replace(/[^0-9a-zA-Z-]/g, "");
  if (!clean) throw new Error("vite-stamp-service-worker: empty build stamp");
  const pattern = /SW_VERSION = '([^']+)'/;
  const match = source.match(pattern);
  if (!match) throw new Error("vite-stamp-service-worker: SW_VERSION not found in pwa-sw.js");
  if (match[1].endsWith(`-${clean}`)) return source;
  return source.replace(pattern, `SW_VERSION = '${match[1]}-${clean}'`);
}

export default function viteStampServiceWorker(stamp: string): Plugin {
  return {
    name: "vite-stamp-service-worker",
    apply: "build",
    closeBundle: {
      order: "post",
      sequential: true,
      handler() {
        const file = path.resolve(process.cwd(), "dist", "pwa-sw.js");
        const source = fs.readFileSync(file, "utf8");
        fs.writeFileSync(file, stampServiceWorkerVersion(source, stamp));
      },
    },
  };
}
