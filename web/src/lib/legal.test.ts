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

  // Audit C-023 : les conditions, que chaque membre accepte, ne placent pas sous la licence du catalogue les textes
  // d'éditeurs (x-third-party) que « Sources et licences » en exclut ; les mentions légales disent qu'un profil se
  // signale (lot 4c). Une langue ajoutée donne ici sa formule.
  const publisherTexts: Record<string, RegExp> = {
    fr: /textes d['’]éditeurs/i,
    en: /publishers['’] texts/i,
  };
  const profileReport: Record<string, RegExp> = {
    fr: /signale un avis, un commentaire, un article ou un profil/,
    en: /reports a review, a comment, an article or a profile/,
  };

  // Audit C-038 : la politique de confidentialité nomme tout ce que closed_accounts garde d'un compte fermé, à la
  // finalité comme aux durées. Une langue ajoutée donne ici ses formules.
  const closedAccount: Record<string, RegExp[]> = {
    fr: [
      /identifiant/,
      /dates de création et de fermeture/,
      /version des conditions acceptée/,
      /qui l['’]a fermé/,
      /cinq ans/,
    ],
    en: [
      /identifier/,
      /creation and closing dates/,
      /version of the terms accepted/,
      /who closed it/,
      /five years/,
    ],
  };

  it("nomme toutes les données gardées d'un compte fermé", async () => {
    for (const lang of LANGS) {
      const formulas = closedAccount[lang];
      expect(formulas, `formules de ${lang}`).toBeDefined();
      const privacy = (await legalTemplate("privacy", lang)).replace(
        /\s+/g,
        " ",
      );
      for (const formula of formulas!)
        expect(privacy, `${lang}/privacy`).toMatch(formula);
    }
  });

  it("exclut les textes d'éditeurs de la licence du catalogue dans les conditions comme dans les sources", async () => {
    for (const lang of LANGS) {
      const formula = publisherTexts[lang];
      expect(formula, `formule de ${lang}`).toBeDefined();
      expect(await legalTemplate("sources", lang), `${lang}/sources`).toMatch(
        formula!,
      );
      const terms = await legalTemplate("terms", lang);
      // La puce (ou le paragraphe) qui donne la licence, pas une autre de la même liste.
      const licence = terms
        .split(/\n(?=- )|\n\n/)
        .find((p) => /by-sa\/4\.0/.test(p));
      expect(licence, `${lang}/terms : puce de la licence`).toMatch(formula!);
    }
  });

  it("dit dans les mentions légales qu'un profil se signale", async () => {
    for (const lang of LANGS) {
      const formula = profileReport[lang];
      expect(formula, `formule de ${lang}`).toBeDefined();
      expect(
        await legalTemplate("legal_notice", lang),
        `${lang}/legal_notice`,
      ).toMatch(formula!);
    }
  });
});
