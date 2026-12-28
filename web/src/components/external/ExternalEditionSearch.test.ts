import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { slowly } from "../../../tests/slowApi";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExternalEditionHit } from "@/api/types";
import ScanButton from "@/components/common/ScanButton.vue";

const api = vi.hoisted(() => ({ searchEditions: vi.fn() }));
vi.mock("@/api/client", () => ({
  externalApi: api,
  extractApiError: () => ({ message: "" }),
}));

import ExternalEditionSearch from "./ExternalEditionSearch.vue";

const glenat: ExternalEditionHit = {
  id: "ark:/12148/cb343384394",
  bnf_ark: "ark:/12148/cb343384394",
  title: "Dragon Ball",
  publishers: ["Glénat"],
  start_year: 1993,
  languages: ["fr"],
  source_url: "https://catalogue.bnf.fr/ark:/12148/cb343384394",
};
const perfect: ExternalEditionHit = {
  id: "ark:/12148/cb39915937c",
  title: "Dragon Ball : perfect edition",
  publishers: ["Glénat"],
  start_year: 2009,
  existing_item_id: "e0000000-0000-0000-0000-000000000108",
  source_url: "https://catalogue.bnf.fr/ark:/12148/cb39915937c",
};
// Roman : L'Étranger, une édition française et une traduction.
const folio: ExternalEditionHit = {
  id: "ark:/12148/cb35084567x",
  title: "L'Étranger",
  publishers: ["Gallimard"],
  start_year: 1972,
  languages: ["fr"],
  collection: "Folio 2",
  isbn: "9782070360024",
  source_url: "https://catalogue.bnf.fr/ark:/12148/cb35084567x",
};
const stranger: ExternalEditionHit = {
  id: "ark:/12148/cb41234567z",
  title: "The Stranger",
  publishers: ["Vintage"],
  start_year: 1989,
  languages: ["en"],
  source_url: "https://catalogue.bnf.fr/ark:/12148/cb41234567z",
};

type Props = {
  modelValue?: ExternalEditionHit[];
  connector?: string;
  code?: "isbn" | "barcode";
  suggestion?: string;
  work?: string;
  byWork?: boolean;
  initialCode?: string;
};

async function mountSearch(props: Props = {}) {
  const w = mount(ExternalEditionSearch, {
    props: { modelValue: [], connector: "bd-manga", code: "isbn", ...props },
    global: { plugins: [ElementPlus] },
  });
  await flushPromises();
  return w;
}
type Search = Awaited<ReturnType<typeof mountSearch>>;

const textInput = (w: Search) => w.find('input[type="text"]');
async function search(w: Search, q: string) {
  await textInput(w).setValue(q);
  await w.find("form").trigger("submit");
  await flushPromises();
}
const rows = (w: Search) => w.findAll('[data-test="edition-hits"] tbody tr');
const checkbox = (w: Search, i: number) =>
  rows(w)[i]!.find('input[type="checkbox"]');
const lastEmitted = (w: Search) => {
  const all = w.emitted("update:modelValue") as [ExternalEditionHit[]][];
  return all[all.length - 1]![0];
};

describe("ExternalEditionSearch", () => {
  beforeEach(() => {
    api.searchEditions.mockReset();
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  // Version 1.0, lot 8c : un livre bilingue dit ses deux langues, et n'est pas caché avec les traductions.
  it("montre les langues par leur nom, un livre bilingue parmi les éditions françaises", async () => {
    api.searchEditions.mockResolvedValue([
      { ...stranger, languages: ["en", "fr"] },
      stranger,
    ]);
    const w = await mountSearch({ connector: "novels" });
    await search(w, "stranger");
    expect(rows(w)).toHaveLength(1);
    expect(rows(w)[0]!.text()).toContain("Anglais, Français");
  });

  it("cherche par titre et liste les éditions, éditeurs et années", async () => {
    api.searchEditions.mockResolvedValue([glenat, perfect]);
    const w = await mountSearch();
    expect(w.find("h3").text()).toBe("Éditions (BnF)");
    await search(w, " dragon ball ");
    expect(api.searchEditions).toHaveBeenCalledWith("bd-manga", {
      q: "dragon ball",
    });
    expect(rows(w)).toHaveLength(2);
    expect(rows(w)[0]!.text()).toContain("Glénat");
    expect(rows(w)[0]!.text()).toContain("1993");
    expect(rows(w)[0]!.text()).not.toContain("Déjà en base");
    expect(rows(w)[1]!.text()).toContain("Déjà en base");
  });

  it("cherche par ISBN, ou par code-barres pour la musique", async () => {
    api.searchEditions.mockResolvedValue([]);
    const books = await mountSearch();
    await books.findAll('input[type="radio"]')[1]!.setValue(true);
    await search(books, "978-2-7234-3335-8");
    expect(api.searchEditions).toHaveBeenLastCalledWith("bd-manga", {
      isbn: "978-2-7234-3335-8",
    });
    expect(books.find('[data-test="edition-hits"]').text()).toContain(
      "Aucune édition trouvée",
    );

    const music = await mountSearch({ connector: "music", code: "barcode" });
    expect(music.text()).toContain("Par code-barres");
    await music.findAll('input[type="radio"]')[1]!.setValue(true);
    await search(music, "724385522918");
    expect(api.searchEditions).toHaveBeenLastCalledWith("music", {
      barcode: "724385522918",
    });
  });

  it("ne cherche pas sous deux caractères", async () => {
    const w = await mountSearch();
    expect(
      w.find('button[type="submit"]').attributes("disabled"),
    ).toBeDefined();
    await search(w, "d");
    expect(api.searchEditions).not.toHaveBeenCalled();
  });

  it("coche une édition, l'affiche parmi les choisies et la retire", async () => {
    api.searchEditions.mockResolvedValue([glenat, perfect]);
    const w = await mountSearch({ modelValue: [glenat] });
    expect(w.find('[data-test="chosen-editions"]').text()).toContain(
      "Dragon Ball · Glénat · 1993",
    );
    await search(w, "dragon ball");
    expect((checkbox(w, 0).element as HTMLInputElement).checked).toBe(true);
    await checkbox(w, 1).setValue(true);
    expect(lastEmitted(w)).toEqual([glenat, perfect]);

    await w
      .find('[data-test="chosen-editions"] button[aria-label^="Retirer"]')
      .trigger("click");
    expect(lastEmitted(w)).toEqual([]);
  });

  it("au-delà de dix éditions choisies, les autres ne se cochent plus", async () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({
      ...glenat,
      id: `ark:/12148/cb${i}`,
      start_year: 1993 + i,
    }));
    api.searchEditions.mockResolvedValue([ten[0]!, perfect]);
    const w = await mountSearch({ modelValue: ten });
    await search(w, "dragon ball");
    expect((checkbox(w, 0).element as HTMLInputElement).disabled).toBe(false);
    expect((checkbox(w, 1).element as HTMLInputElement).disabled).toBe(true);
    const count = w.find('[data-test="edition-count"]');
    expect(count.text()).toContain("10 / 10");
    expect(count.text()).toContain("Limite atteinte");
  });

  // Retour du mainteneur du 2026-12-26 : la limite se lit avant de l'atteindre, au-dessus de la liste.
  it("montre la limite et le nombre d'éditions choisies dès les premiers résultats", async () => {
    api.searchEditions.mockResolvedValue([glenat, perfect]);
    const w = await mountSearch({ modelValue: [glenat] });
    await search(w, "dragon ball");
    const count = w.find('[data-test="edition-count"]');
    expect(count.text()).toContain("1 / 10");
    expect(count.text()).toContain("10 éditions au plus par import");
    expect(count.text()).not.toContain("Limite atteinte");
    expect(
      count.element.compareDocumentPosition(
        w.find('[data-test="edition-hits"]').element,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  // Retour du mainteneur du 2026-12-26 : le tableau dépassait du téléphone, le lien vers la source était rogné.
  it("sur téléphone, montre éditeurs et année sous le titre, sans leurs colonnes", async () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query.includes("767.98"),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    api.searchEditions.mockResolvedValue([glenat]);
    const w = await mountSearch();
    await search(w, "dragon ball");
    expect(rows(w)[0]!.findAll("td")).toHaveLength(3);
    expect(rows(w)[0]!.text()).toContain("Glénat · 1993");
    media.mockRestore();
  });

  it("masque les traductions par défaut, et les montre à la demande", async () => {
    api.searchEditions.mockResolvedValue([folio, stranger]);
    const w = await mountSearch({ connector: "novels" });
    await search(w, "l'étranger");
    expect(rows(w)).toHaveLength(1);
    expect(rows(w)[0]!.text()).toContain("Français · Folio 2 · 9782070360024");
    expect(w.text()).toContain("Afficher les traductions (1)");
    await w.find('[role="switch"]').trigger("click");
    expect(rows(w)).toHaveLength(2);
    expect(rows(w)[1]!.text()).toContain("The Stranger");
  });

  it("indique le tome trouvé par son ISBN", async () => {
    api.searchEditions.mockResolvedValue([
      {
        ...glenat,
        matched_volume: {
          bnf_ark: "ark:/12148/cb356004006",
          number: 1,
          title: "Sangoku",
        },
      },
      {
        ...perfect,
        matched_volume: { bnf_ark: "ark:/12148/x", title: "Hors-série" },
      },
    ]);
    const w = await mountSearch();
    await search(w, "9782723489454");
    expect(rows(w)[0]!.text()).toContain("Tome 1 : Sangoku");
    expect(rows(w)[1]!.text()).toContain("Tome : Hors-série");
  });

  it("le titre de l'œuvre choisie préremplit la recherche et la lance", async () => {
    api.searchEditions.mockResolvedValue([glenat]);
    const w = await mountSearch();
    await w.setProps({ suggestion: "Dragon Ball" });
    await flushPromises();
    expect((textInput(w).element as HTMLInputElement).value).toBe(
      "Dragon Ball",
    );
    expect(api.searchEditions).toHaveBeenCalledWith("bd-manga", {
      q: "Dragon Ball",
    });
    expect(rows(w)).toHaveLength(1);
  });

  it("liste toutes les éditions de l'œuvre choisie quand le connecteur le permet", async () => {
    api.searchEditions.mockResolvedValue([folio, stranger]);
    const w = await mountSearch({
      connector: "novels",
      byWork: true,
      work: "Q181795",
      suggestion: "L'Étranger",
    });
    expect(api.searchEditions).toHaveBeenCalledTimes(1);
    expect(api.searchEditions).toHaveBeenCalledWith("novels", {
      work: "Q181795",
    });
    expect((textInput(w).element as HTMLInputElement).value).toBe("L'Étranger");
    // Une nouvelle suggestion ne relance pas de recherche par titre.
    await w.setProps({ suggestion: "L'Étranger (Folio)" });
    await flushPromises();
    expect(api.searchEditions).toHaveBeenCalledTimes(1);
  });

  it("un code venu de la page « Scanner » est cherché dès l'ouverture", async () => {
    api.searchEditions.mockResolvedValue([glenat]);
    const w = await mountSearch({ initialCode: "9782723489454" });
    expect(api.searchEditions).toHaveBeenCalledWith("bd-manga", {
      isbn: "9782723489454",
    });
    expect(
      (w.findAll('input[type="radio"]')[1]!.element as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it("un code-barres scanné passe en mode code et lance la recherche", async () => {
    api.searchEditions.mockResolvedValue([glenat]);
    const w = await mountSearch({ connector: "music", code: "barcode" });
    w.findComponent(ScanButton).vm.$emit("detected", "724385522918", "ean_13");
    await flushPromises();
    expect(api.searchEditions).toHaveBeenCalledWith("music", {
      barcode: "724385522918",
    });
    expect((textInput(w).element as HTMLInputElement).value).toBe(
      "724385522918",
    );
  });

  // Audit C-030 : l'échec ne laissait rien à l'écran, sous un message éphémère.
  it("une recherche en échec se dit à la place des éditions, « Réessayer » la refait", async () => {
    api.searchEditions
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValue([glenat]);
    const w = await mountSearch();
    await search(w, "dragon ball");
    expect(w.find('[data-test="edition-hits"]').exists()).toBe(false);
    await expectLoadErrorThenRetry(w.element, "Aucune édition trouvée");
    expect(api.searchEditions).toHaveBeenLastCalledWith("bd-manga", {
      q: "dragon ball",
    });
    expect(rows(w)).toHaveLength(1);
  });

  // Audit Q-040 : les éditions de l'œuvre A s'affichaient sous l'œuvre B.
  it("ne montre que les éditions de la dernière œuvre choisie", async () => {
    const slow = slowly(api.searchEditions);
    const w = await mountSearch({
      connector: "novels",
      byWork: true,
      work: "Q1",
    });
    await w.setProps({ work: "Q2" });
    await slow.answer(1, [folio]);
    await slow.answer(0, [glenat, perfect]);
    expect(rows(w)).toHaveLength(1);
    expect(rows(w)[0]!.text()).toContain("L'Étranger");
    // Passé en recherche par code, une réponse tardive par titre ne revient pas.
    await search(w, "étranger");
    await w.findAll('input[type="radio"]')[1]!.setValue(true);
    await slow.answer(2, [folio]);
    expect(w.find('[data-test="edition-hits"]').exists()).toBe(false);
    expect(w.find('button[type="submit"]').classes()).not.toContain(
      "is-loading",
    );
  });
});
