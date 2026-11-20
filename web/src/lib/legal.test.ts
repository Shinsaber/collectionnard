import { describe, expect, it } from "vitest";
import type { LegalDocument } from "@/api/types";
import { LANGS } from "@/i18n/langs";
import {
  LEGAL_KINDS,
  isLegalPage,
  legalPath,
  legalTemplate,
  legalText,
} from "./legal";

const doc = (body: Record<string, string>): LegalDocument => ({
  kind: "terms",
  version: 1,
  body,
  requires_acceptance: true,
  published_at: "2026-11-20T10:00:00Z",
});

describe("textes légaux", () => {
  it("relie chaque sorte à sa page publique", () => {
    expect(LEGAL_KINDS).toEqual([
      "legal_notice",
      "terms",
      "privacy",
      "sources",
    ]);
    expect(LEGAL_KINDS.map(legalPath)).toEqual([
      "/legal/notice",
      "/legal/terms",
      "/legal/privacy",
      "/legal/sources",
    ]);
    expect(isLegalPage("privacy")).toBe(true);
    expect(isLegalPage("legal_notice")).toBe(false);
    expect(isLegalPage("toString")).toBe(false);
  });

  it("choisit la langue du lecteur, sinon une autre qui a le texte", () => {
    expect(legalText(doc({ fr: "Bonjour", en: "Hello" }), "en")).toEqual({
      text: "Hello",
      lang: "en",
    });
    expect(legalText(doc({ fr: "Bonjour", en: "  " }), "en")).toEqual({
      text: "Bonjour",
      lang: "fr",
    });
    expect(legalText(doc({ en: "Hello" }), "fr")).toEqual({
      text: "Hello",
      lang: "en",
    });
    expect(legalText(doc({}), "fr")).toBeNull();
  });

  it("livre un modèle de chaque texte dans chaque langue", async () => {
    for (const kind of LEGAL_KINDS)
      for (const lang of LANGS) {
        const text = await legalTemplate(kind, lang);
        expect(text, `${lang}/${kind}`).toMatch(/^## /m);
      }
  });
});
