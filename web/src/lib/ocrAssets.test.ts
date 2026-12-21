// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  ocrAssets,
  ocrFiles,
  ocrFingerprint,
} from "../../scripts/ocr-assets.mjs";

// Lot M6 : fichiers de la lecture de texte servis par l'application (scripts/ocr-assets.mjs).
describe("fichiers de la lecture de texte", () => {
  it("servent le worker, les trois cœurs LSTM et un modèle best_int par langue installée", () => {
    const files = ocrFiles();
    expect(files.map((f) => f.name)).toEqual([
      "worker.min.js",
      "worker.min.js.LICENSE.txt",
      "tesseract-core-relaxedsimd-lstm.wasm.js",
      "tesseract-core-simd-lstm.wasm.js",
      "tesseract-core-lstm.wasm.js",
      "eng.traineddata.gz",
      "fra.traineddata.gz",
    ]);
    for (const f of files.filter((f) => f.name.endsWith(".traineddata.gz")))
      expect(f.path).toMatch(/4\.0\.0_best_int/);
  });

  describe("sur une installation simulée", () => {
    const root = mkdtempSync(join(tmpdir(), "ocr-assets-"));
    const write = (path: string, content: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    };
    write(
      "package.json",
      JSON.stringify({
        dependencies: { "@tesseract.js-data/deu": "^1.0.0", vue: "^3" },
      }),
    );
    write("node_modules/tesseract.js/dist/worker.min.js", "worker");
    write("node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt", "©");
    for (const core of ["relaxedsimd-lstm", "simd-lstm", "lstm"])
      write(
        `node_modules/tesseract.js-core/tesseract-core-${core}.wasm.js`,
        core,
      );
    write(
      "node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz",
      "deu",
    );
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it("prend les modèles des dépendances, et change d'empreinte avec un contenu", () => {
      const files = ocrFiles(root);
      expect(files.map((f) => f.name).slice(-1)).toEqual([
        "deu.traineddata.gz",
      ]);
      const before = ocrFingerprint(files);
      expect(before).toMatch(/^[0-9a-f]{12}$/);
      expect(ocrFingerprint(files)).toBe(before);
      write("node_modules/tesseract.js/dist/worker.min.js", "worker 7.0.1");
      expect(ocrFingerprint(files)).not.toBe(before);
    });

    it("refuse une installation incomplète", () => {
      rmSync(
        join(
          root,
          "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
        ),
      );
      expect(() => ocrFiles(root)).toThrow(/tesseract-core-lstm\.wasm\.js/);
      write(
        "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
        "lstm",
      );
    });

    it("greffon : adresse donnée au code, fichiers écrits et servis en développement", () => {
      const plugin = ocrAssets(root) as unknown as {
        config: (c: { base?: string }) => { define: Record<string, string> };
        generateBundle: (this: { emitFile: (f: unknown) => void }) => void;
        configureServer: (s: {
          middlewares: { use: (h: Middleware) => void };
        }) => void;
      };
      type Middleware = (
        req: { url?: string },
        res: {
          setHeader: (k: string, v: string) => void;
          end: (b: Buffer) => void;
        },
        next: () => void,
      ) => void;

      const base = JSON.parse(
        plugin.config({ base: "/" }).define.__OCR_BASE__!,
      );
      expect(base).toMatch(/^\/assets\/ocr\/[0-9a-f]{12}\/$/);

      const emitted: { fileName: string }[] = [];
      plugin.generateBundle.call({
        emitFile: (f) => emitted.push(f as { fileName: string }),
      });
      expect(emitted.map((f) => f.fileName)).toContain(
        `${base.slice(1)}deu.traineddata.gz`,
      );

      let middleware: Middleware | undefined;
      plugin.configureServer({ middlewares: { use: (h) => (middleware = h) } });
      const res = { setHeader: vi.fn(), end: vi.fn() };
      const next = vi.fn();
      middleware!({ url: `${base}worker.min.js?v=1` }, res, next);
      expect(res.setHeader).toHaveBeenCalledWith(
        "Content-Type",
        "text/javascript",
      );
      expect(String(res.end.mock.calls[0]![0])).toBe("worker 7.0.1");
      middleware!({ url: `${base}deu.traineddata.gz` }, res, next);
      expect(res.setHeader).toHaveBeenLastCalledWith(
        "Content-Type",
        "application/octet-stream",
      );
      middleware!({ url: `${base}../secret` }, res, next);
      middleware!({ url: "/index.html" }, res, next);
      expect(next).toHaveBeenCalledTimes(2);
    });
  });
});
