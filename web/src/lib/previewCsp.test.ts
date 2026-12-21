// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Connect, PreviewServer } from "vite";
import { afterAll, describe, expect, it, vi } from "vitest";
import { previewCsp, productionCsp } from "../../scripts/preview-csp.mjs";

// Lot M6 : `vite preview` (contrôles dans un navigateur) sert le bundle sous la CSP de production.
describe("CSP de `vite preview`", () => {
  it("lit celle de la configuration de nginx, wasm permis et aucune origine tierce", () => {
    const csp = previewCspOf();
    expect(csp).toMatch(/^default-src 'self'; /);
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval';");
    expect(csp).not.toMatch(/'unsafe-eval'|https?:/);
  });

  it("refuse une configuration sans CSP", () => {
    expect(() =>
      productionCsp("add_header X-Frame-Options DENY always;"),
    ).toThrow(/introuvable/);
  });

  describe("sur un fichier donné", () => {
    const dir = mkdtempSync(join(tmpdir(), "preview-csp-"));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it("pose l'en-tête sur chaque réponse", () => {
      const conf = join(dir, "headers.conf");
      writeFileSync(
        conf,
        `add_header Content-Security-Policy "default-src 'self'" always;\n`,
      );
      expect(previewCspOf(conf)).toBe("default-src 'self'");
    });
  });
});

/** En-tête posé par le plugin sur une réponse, comme le ferait `vite preview`. */
function previewCspOf(conf?: string): string {
  let middleware: Connect.NextHandleFunction | undefined;
  const server = {
    middlewares: {
      use: (fn: Connect.NextHandleFunction) => (middleware = fn),
    },
  } as unknown as PreviewServer;
  const plugin = previewCsp(conf);
  const hook = plugin.configurePreviewServer as (s: PreviewServer) => void;
  hook(server);
  const setHeader = vi.fn();
  const next = vi.fn();
  middleware!(
    {} as Connect.IncomingMessage,
    { setHeader } as unknown as Parameters<Connect.NextHandleFunction>[1],
    next,
  );
  expect(next).toHaveBeenCalled();
  expect(setHeader.mock.calls[0]?.[0]).toBe("Content-Security-Policy");
  return setHeader.mock.calls[0]?.[1] as string;
}
