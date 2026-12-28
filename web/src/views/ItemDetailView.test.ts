import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { useLang } from "@/composables/useLang";
import type { Item } from "@/api/types";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { answerConfirm } from "../../tests/messageBox";
import { slowly } from "../../tests/slowApi";
import ItemCollectionsCard from "@/components/item/ItemCollectionsCard.vue";
import ItemDetailView from "./ItemDetailView.vue";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  relations: vi.fn(),
  collections: vi.fn(),
  listTypes: vi.fn(),
  summary: vi.fn(),
  mine: vi.fn(),
}));
const relationApi = vi.hoisted(() => ({ delete: vi.fn() }));
const apiError = vi.hoisted(() => ({
  value: { message: "" } as { message: string; mergedInto?: string },
}));
vi.mock("@/api/client", () => ({
  itemApi: api,
  relationApi,
  // Cache des méta-types (useMetaTypes) : vide, les fixtures portent déjà leurs types.
  itemTypeApi: { list: api.listTypes },
  relationTypeApi: { list: api.listTypes },
  reviewApi: { summary: api.summary, mine: api.mine },
  articleApi: { list: () => Promise.resolve({ data: [], total: 0 }) },
  extractApiError: () => apiError.value,
}));
// Sections d'avis et d'articles chargées à la demande (`defineAsyncComponent`) : un bouchon par nom
// ne les remplace pas, et leur `import()` se résolvait après la fin du fichier (« Vite module runner
// has been closed », erreur non gérée qui fait échouer la suite selon le moment).
vi.mock("@/components/review/lazy", () => ({
  ReviewSection: { name: "ReviewSection", render: () => null },
  ArticleSection: { name: "ArticleSection", render: () => null },
}));

/** Réponse paginée de `GET /items/{id}/relations` (une page). */
function page<T>(data: T[]) {
  return { data, total: data.length, page: 1, per_page: 100, total_pages: 1 };
}

const publisherType = fixtures.find((f) => f.name === "Publisher")!;

function item(
  attributes: Record<string, unknown>,
  type: (typeof fixtures)[number] = publisherType,
): Item {
  return {
    id: "e0000000-0000-0000-0000-000000000501",
    item_type_id: type.id,
    item_type: {
      id: type.id,
      name: type.name,
      attributes_schema: type.schema as Record<string, unknown>,
      display_order: 140,
      review_type_id: null,
      created_at: "2026-10-17T00:00:00Z",
      updated_at: "2026-10-17T00:00:00Z",
    },
    attributes,
    tags: [{ id: "t1", name: "japon" }] as Item["tags"],
    created_at: "2026-10-17T00:00:00Z",
    updated_at: "2026-10-17T00:00:00Z",
  };
}

// Sous-composants chargés à part (collections, relations, galerie, dialogues) : remplacés.
const stubs = {
  RouterLink: { template: "<a><slot /></a>" },
  ItemCover: true,
  ItemCollectionsCard: true,
  RelationTree: true,
  BatchAddDialog: true,
  ItemGallery: true,
  AddToCollectionDialog: true,
  RelationCreateDialog: true,
  RelationEditDialog: true,
  ReviewSection: true,
  ArticleSection: true,
  ItemEditDialog: true,
  ItemHistoryCard: true,
  NavIcon: true,
};

let router: Router;
const memoryRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
async function mountDetail(
  attributes: Record<string, unknown>,
  path = "/items/e0000000-0000-0000-0000-000000000501",
  type: (typeof fixtures)[number] = publisherType,
) {
  api.get.mockResolvedValue(item(attributes, type));
  router = memoryRouter();
  await router.push(path);
  const w = mount(ItemDetailView, {
    props: { id: "e0000000-0000-0000-0000-000000000501" },
    global: { plugins: [ElementPlus, router], stubs },
  });
  await flushPromises();
  return w;
}

/** Libellé → valeur affichée de chaque attribut de la fiche. */
function rows(
  w: Awaited<ReturnType<typeof mountDetail>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const dl = w.find('[data-test="item-attributes"] > dl');
  const dts = dl.findAll(":scope > dt");
  const dds = dl.findAll(":scope > dd");
  dts.forEach((dt, i) => (out[dt.text()] = dds[i]!.text()));
  return out;
}

describe("ItemDetailView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.relations.mockResolvedValue(page([]));
    api.collections.mockResolvedValue([]);
    api.listTypes.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({ enabled: false, count: 0, rating: null });
    api.mine.mockResolvedValue(null);
    await useLang().setLang("fr");
    await nextTick();
  });

  it("affiche le titre, le type, les étiquettes et les attributs dans l'ordre du schéma", async () => {
    const w = await mountDetail({
      name: "Nintendo",
      country: "JP",
      description: {
        fr: "entreprise japonaise de jeu vidéo",
        en: "Japanese company",
      },
    });
    expect(api.get).toHaveBeenCalledWith(
      "e0000000-0000-0000-0000-000000000501",
    );
    expect(w.find("h1").text()).toBe("Nintendo");
    expect(w.text()).toContain("japon");
    // Attributs présents seulement, libellés x-labels, texte multilingue dans la langue courante.
    expect(rows(w)).toEqual({
      Nom: "Nintendo",
      "Pays (code)": "JP",
      Description: "entreprise japonaise de jeu vidéo",
    });
  });

  it("dit le texte d'un éditeur hors de la licence du catalogue, sous lui seul (lot M6)", async () => {
    const volume = fixtures.find((f) => f.name === "Volume")!;
    const w = await mountDetail(
      { number: 3, title: { fr: "Tome 3" }, back_cover: { fr: "Résumé" } },
      undefined,
      volume,
    );
    const marks = w.findAll('[data-test="third-party"]');
    expect(marks).toHaveLength(1);
    expect(marks[0]!.element.closest("dd")!.textContent).toContain("Résumé");
    expect(marks[0]!.text()).toBe(
      "Texte de l'éditeur, hors de la licence du catalogue",
    );
  });

  it("rend les liens cliquables (libellé, sinon nom du site) et écarte les adresses non http(s)", async () => {
    const w = await mountDetail({
      name: "Nintendo",
      website: "https://www.nintendo.com/fr-fr/",
      links: [
        {
          label: "Wikipédia (fr)",
          url: "https://fr.wikipedia.org/wiki/Nintendo",
        },
        { url: "https://www.nintendo.co.jp/" },
        { label: "piège", url: "javascript:alert(1)" },
      ],
    });
    const anchors = w
      .findAll('[data-test="attribute-links"] a')
      .map((a) => [
        a.text(),
        a.attributes("href"),
        a.attributes("target"),
        a.attributes("rel"),
      ]);
    expect(anchors).toEqual([
      // Champ texte au format URL (site web) : un lien lui aussi.
      [
        "www.nintendo.com",
        "https://www.nintendo.com/fr-fr/",
        "_blank",
        "noopener noreferrer",
      ],
      [
        "Wikipédia (fr)",
        "https://fr.wikipedia.org/wiki/Nintendo",
        "_blank",
        "noopener noreferrer",
      ],
      [
        "www.nintendo.co.jp",
        "https://www.nintendo.co.jp/",
        "_blank",
        "noopener noreferrer",
      ],
    ]);
    expect(w.html()).not.toContain("javascript:");
  });

  // Audit U-027 : un échec laissait une page vide sous un message éphémère.
  it("un échec du chargement se dit, et « Réessayer » recharge la fiche", async () => {
    api.get
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValue(item({ title: "Breaking Bad" }));
    const w = mount(ItemDetailView, {
      props: { id: "e0000000-0000-0000-0000-000000000501" },
      global: { plugins: [ElementPlus, memoryRouter()], stubs },
    });
    await flushPromises();
    expect(w.find("h1").exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').attributes("role")).toBe("alert");
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.find("h1").exists()).toBe(true);
  });

  // Version 1.0, lot 7 : l'adresse d'un doublon fusionné mène à la fiche gardée.
  it("mène à la fiche qui a remplacé un item fusionné", async () => {
    apiError.value = { message: "", mergedInto: "i2" };
    api.get.mockRejectedValue(new Error("404"));
    const own = memoryRouter();
    await own.push("/items/i1");
    const w = mount(ItemDetailView, {
      props: { id: "i1" },
      global: { plugins: [ElementPlus, own], stubs },
    });
    await flushPromises();
    apiError.value = { message: "" };
    expect(own.currentRoute.value.path).toBe("/items/i2");
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
  });

  it("signale un item introuvable sans afficher de fiche", async () => {
    api.get.mockRejectedValue(new Error("404"));
    const w = mount(ItemDetailView, {
      props: { id: "e0000000-0000-0000-0000-000000000999" },
      global: { plugins: [ElementPlus, memoryRouter()], stubs },
    });
    await flushPromises();
    expect(w.find("h1").exists()).toBe(false);
  });
});

describe("ItemDetailView — en-tête A2", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.collections.mockResolvedValue([
      { collection: { id: "c1", name: "Mes mangas" }, attributes: {} },
    ]);
    api.listTypes.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({ enabled: false, count: 0, rating: null });
    api.mine.mockResolvedValue(null);
    await useLang().setLang("fr");
    await nextTick();
  });

  // Audit Q-022 : l'appartenance ne dépend pas de la page des relations (au-delà de 100).
  it("lit l'appartenance à part, même quand elle n'est pas sur la page des relations", async () => {
    const membership = {
      id: "r9",
      relation_type_id: "rt",
      relation_type: {
        id: "rt",
        name: "contains_volume",
        attributes_schema: { type: "object", "x-completeness": true },
      },
      source_item_id: "ed9",
      source_item: {
        id: "ed9",
        item_type_id: "x",
        attributes: { name: "Kana" },
      },
      target_item_id: "e0000000-0000-0000-0000-000000000501",
      attributes: {},
    };
    api.relations.mockImplementation(
      (_id: string, params?: { part_of?: boolean }) =>
        Promise.resolve(
          params?.part_of ? page([membership]) : { ...page([]), total: 140 },
        ),
    );
    const w = await mountDetail({ name: "Tome 3" });
    expect(api.relations).toHaveBeenCalledWith(
      "e0000000-0000-0000-0000-000000000501",
      expect.objectContaining({ part_of: true }),
    );
    expect(w.find('[data-test="part-of"]').text()).toContain("Kana");
  });

  // Audit U-027 : la fiche précédente restait affichée, sous l'adresse de celle qui ne se charge pas.
  it("d'une fiche à une autre qui ne se charge pas : l'échec est dit, sans la fiche précédente", async () => {
    api.relations.mockResolvedValue(page([]));
    const w = await mountDetail({ name: "Glénat" });
    expect(w.find("h1").text()).toBe("Glénat");
    api.get.mockRejectedValueOnce(new Error("réseau"));
    await w.setProps({ id: "e0000000-0000-0000-0000-000000000502" });
    await flushPromises();
    expect(w.find("h1").exists()).toBe(false);
    expect(w.find('[data-test="load-error"]').exists()).toBe(true);
  });

  // Audit U-027 : un échec comptait « 0 » et proposait l'ajout, comme si l'item n'était dans aucune collection.
  it("mes collections qui ne se chargent pas : l'onglet ne compte pas 0, la carte reçoit l'échec et recharge", async () => {
    api.relations.mockResolvedValue(page([]));
    api.collections.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountDetail({ name: "Glénat" });
    const card = () => w.findComponent(ItemCollectionsCard);
    expect(card().props("error")).toBeInstanceOf(Error);
    expect(w.text()).not.toContain("Dans vos collections · 0");
    card().vm.$emit("retry");
    await flushPromises();
    expect(card().props("error")).toBeNull();
    expect(w.text()).toContain("Dans vos collections ·");
  });

  it("déduit l'appartenance des relations x-completeness et ouvre l'onglet des collections", async () => {
    api.relations.mockResolvedValue(
      page([
        {
          id: "r1",
          relation_type_id: "rt",
          relation_type: {
            id: "rt",
            name: "contains_volume",
            attributes_schema: {
              type: "object",
              "x-completeness": true,
              "x-sort": ["order"],
              properties: { order: { type: "integer" } },
            },
          },
          source_item_id: "ed1",
          source_item: {
            id: "ed1",
            item_type_id: "x",
            attributes: { name: "Glénat" },
          },
          target_item_id: "e0000000-0000-0000-0000-000000000501",
          attributes: { order: 3 },
        },
        {
          id: "r2",
          relation_type_id: "other",
          relation_type: {
            id: "other",
            name: "published_by",
            attributes_schema: { type: "object" },
          },
          source_item_id: "p1",
          source_item: {
            id: "p1",
            item_type_id: "x",
            attributes: { name: "Autre" },
          },
          target_item_id: "e0000000-0000-0000-0000-000000000501",
          attributes: {},
        },
      ]),
    );
    const w = await mountDetail({ name: "Tome 3" });
    const partOf = w.find('[data-test="part-of"]');
    expect(partOf.text()).toContain("Fait partie de");
    expect(partOf.text()).toContain("Glénat");
    expect(partOf.text()).toContain("(n° 3)");
    expect(partOf.text()).not.toContain("Autre");
    // Audit C-008 : « n° » passe par t().
    await useLang().setLang("en");
    await nextTick();
    expect(w.find('[data-test="part-of"]').text()).toContain("(no. 3)");
    await useLang().setLang("fr");
    await nextTick();

    const pill = w.find('[data-test="collections-pill"]');
    expect(pill.text()).toBe("Dans 1 de mes collections");
    await pill.trigger("click");
    await flushPromises();
    expect(w.find(".el-tabs__item.is-active").text()).toContain(
      "Dans vos collections",
    );
  });

  it("montre les notes dans le premier bloc et ouvre l'onglet « Avis » au clic", async () => {
    api.relations.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({
      enabled: true,
      count: 6,
      rating: 7.5,
      min_ratings: 5,
      note_only_count: 0,
      criteria: [],
      context_items: [],
    });
    api.mine.mockResolvedValue({ id: "r", rating: 9, visibility: "public" });
    const w = await mountDetail({ name: "Glénat" });
    const header = w.find('[data-test="review-header"]');
    expect(header.find('[data-test="review-header-average"]').text()).toBe(
      "7,5/10",
    );
    expect(header.text()).toContain("6 notes");
    expect(header.find('[data-test="review-header-mine"]').exists()).toBe(true);
    await header.trigger("click");
    await flushPromises();
    const active = w.find(".el-tabs__item.is-active");
    expect(active.text()).toContain("Avis");
  });

  it("annonce le seuil sous 5 notes, et rien si les avis sont fermés", async () => {
    api.relations.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({
      enabled: true,
      count: 2,
      rating: null,
      min_ratings: 5,
      note_only_count: 0,
      criteria: [],
      context_items: [],
    });
    let w = await mountDetail({ name: "Glénat" });
    expect(w.find('[data-test="review-header-count"]').text()).toContain(
      "2 notes",
    );
    expect(w.find('[data-test="review-header-write"]').exists()).toBe(true);

    api.summary.mockResolvedValue({ enabled: false, count: 0, rating: null });
    w = await mountDetail({ name: "Glénat" });
    expect(w.find('[data-test="review-header"]').exists()).toBe(false);
  });
});

// Audit U-029 : l'onglet et la page des relations étaient perdus au retour sur la fiche.
describe("ItemDetailView — état dans l'URL", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.relations.mockResolvedValue({ ...page([]), total: 250, page: 2 });
    api.collections.mockResolvedValue([]);
    api.listTypes.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({ enabled: false, count: 0, rating: null });
    api.mine.mockResolvedValue(null);
  });

  it("reprend l'onglet et la page des relations de l'URL, et y écrit l'onglet choisi", async () => {
    const w = await mountDetail(
      { title: "Breaking Bad" },
      "/items/e0000000-0000-0000-0000-000000000501?tab=history&rpage=2",
    );
    expect(api.relations).toHaveBeenCalledWith(
      "e0000000-0000-0000-0000-000000000501",
      { page: 2, per_page: 100 },
    );
    const tabs = w.findComponent({ name: "ElTabs" });
    expect(tabs.props("modelValue")).toBe("history");
    tabs.vm.$emit("update:modelValue", "collections");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({
      tab: "collections",
      rpage: "2",
    });
  });
});

// Audit U-046 : la fiche passait du h1 aux h3 ; chaque panneau d'onglet a son h2.
describe("ItemDetailView — titres", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.relations.mockResolvedValue(page([]));
    api.collections.mockResolvedValue([]);
    api.listTypes.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({ enabled: false, count: 0, rating: null });
    api.mine.mockResolvedValue(null);
  });

  it("donne un h2 au panneau des relations", async () => {
    const w = await mountDetail({ title: "Breaking Bad" });
    const h2 = w.findAll("h2").map((h) => h.text());
    expect(h2).toContain("Relations");
  });
});

// Audit Q-031 : la suppression d'une relation (composables/useRelationActions, extrait au lot G) n'était affirmée
// nulle part ; ni la pagination ni la relecture après une écriture.
describe("ItemDetailView — actions sur les relations", () => {
  const ITEM = "e0000000-0000-0000-0000-000000000501";
  const relation = {
    id: "r1",
    relation_type_id: "rt",
    relation_type: {
      id: "rt",
      name: "published_by",
      attributes_schema: { type: "object" },
    },
    source_item_id: ITEM,
    target_item_id: "e2",
    target_item: { id: "e2", item_type_id: "x", attributes: { name: "Kana" } },
    attributes: {},
  };
  const relationTree = (w: Awaited<ReturnType<typeof mountDetail>>) =>
    w.findComponent({ name: "RelationTree" });
  const historyVersion = (w: Awaited<ReturnType<typeof mountDetail>>) =>
    w.findComponent({ name: "ItemHistoryCard" }).props("version") as number;
  const message = (type: "success" | "error") =>
    document.body.querySelector(`.el-message--${type}`)?.textContent?.trim();

  beforeEach(async () => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    relationApi.delete.mockReset();
    api.relations.mockResolvedValue(page([relation]));
    api.collections.mockResolvedValue([]);
    api.listTypes.mockResolvedValue(page([]));
    api.summary.mockResolvedValue({ enabled: false, count: 0, rating: null });
    api.mine.mockResolvedValue(null);
    await useLang().setLang("fr");
    await nextTick();
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("supprime une relation après confirmation, la retire de la liste et relit l'historique", async () => {
    relationApi.delete.mockResolvedValue(undefined);
    // Onglet « Historique » ouvert : son panneau, chargé à la demande, est rendu.
    const w = await mountDetail(
      { name: "Glénat" },
      `/items/${ITEM}?tab=history`,
    );
    expect(relationTree(w).props("relations")).toHaveLength(1);
    const version = historyVersion(w);

    relationTree(w).vm.$emit("delete", relation);
    expect(await answerConfirm(true)).toBe(
      "Supprimer la relation avec « Kana » ?",
    );
    await vi.waitFor(() =>
      expect(relationApi.delete).toHaveBeenCalledWith("r1"),
    );
    await vi.waitFor(() =>
      expect(w.text()).toContain("Aucune relation trouvée."),
    );
    expect(w.find(".el-tabs__item").text()).toBe("Relations · 0");
    expect(message("success")).toBe("Relation supprimée");
    expect(historyVersion(w)).toBe(version + 1);
  });

  it("ne supprime rien quand la confirmation est annulée ; une relation entrante nomme sa source", async () => {
    // Relation entrante : l'item lié est la source.
    const incoming = {
      ...relation,
      source_item_id: "e3",
      source_item: {
        id: "e3",
        item_type_id: "x",
        attributes: { name: "Dupuis" },
      },
      target_item_id: ITEM,
      target_item: undefined,
    };
    api.relations.mockResolvedValue(page([incoming]));
    relationApi.delete.mockResolvedValue(undefined);
    const w = await mountDetail({ name: "Glénat" });
    relationTree(w).vm.$emit("delete", incoming);
    expect(await answerConfirm(false)).toBe(
      "Supprimer la relation avec « Dupuis » ?",
    );
    await flushPromises();
    expect(relationApi.delete).not.toHaveBeenCalled();
    expect(relationTree(w).props("relations")).toHaveLength(1);
    // La suppression confirmée qui suit est la seule envoyée.
    relationTree(w).vm.$emit("delete", incoming);
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.text()).toContain("Aucune relation trouvée."),
    );
    expect(relationApi.delete).toHaveBeenCalledTimes(1);
  });

  it("un refus du serveur se dit et garde la relation", async () => {
    relationApi.delete.mockRejectedValue(new Error("403"));
    const w = await mountDetail(
      { name: "Glénat" },
      `/items/${ITEM}?tab=history`,
    );
    const version = historyVersion(w);
    relationTree(w).vm.$emit("delete", relation);
    await answerConfirm(true);
    await vi.waitFor(() => expect(message("error")).toBeDefined());
    expect(relationTree(w).props("relations")).toHaveLength(1);
    expect(historyVersion(w)).toBe(version);
  });

  it("ouvre la modification d'une relation", async () => {
    const w = await mountDetail({ name: "Glénat" });
    relationTree(w).vm.$emit("edit", relation);
    await nextTick();
    const edit = w.findComponent({ name: "RelationEditDialog" });
    expect(edit.props("visible")).toBe(true);
    expect(edit.props("relation")).toEqual(relation);
  });

  it("relit la page courante après une création, puis une autre page à la demande", async () => {
    api.relations.mockImplementation(
      (_id: string, params: { page?: number; part_of?: boolean }) =>
        Promise.resolve(
          params.part_of
            ? page([])
            : { ...page([relation]), total: 250, page: params.page ?? 1 },
        ),
    );
    const w = await mountDetail(
      { name: "Glénat" },
      `/items/${ITEM}?tab=history`,
    );
    const version = historyVersion(w);
    api.relations.mockClear();

    w.findComponent({ name: "RelationCreateDialog" }).vm.$emit("created");
    await flushPromises();
    expect(api.relations).toHaveBeenCalledWith(ITEM, {
      page: 1,
      per_page: 100,
    });
    expect(historyVersion(w)).toBe(version + 1);

    api.relations.mockClear();
    w.findComponent({ name: "ElPagination" }).vm.$emit("current-change", 2);
    await flushPromises();
    expect(api.relations).toHaveBeenCalledWith(ITEM, {
      page: 2,
      per_page: 100,
    });
    expect(router.currentRoute.value.query.rpage).toBe("2");
    // Changer de page n'écrit rien : l'historique n'est pas relu.
    expect(historyVersion(w)).toBe(version + 1);
  });

  it("dit qu'une page de relations est indisponible", async () => {
    const w = await mountDetail({ name: "Glénat" });
    api.relations.mockRejectedValue(new Error("réseau"));
    w.findComponent({ name: "RelationCreateDialog" }).vm.$emit("created");
    await flushPromises();
    expect(message("error")).toBe("Relations indisponibles");
  });

  // Audit Q-040 : la fiche A s'affichait sous l'adresse de B.
  it("passée à une autre fiche, ignore la réponse tardive de la première", async () => {
    const w = await mountDetail({ name: "Glénat" });
    const slow = slowly(api.get);
    await w.setProps({ id: "a" });
    await w.setProps({ id: "b" });
    await slow.answer(1, { ...item({ name: "Fiche B" }), id: "b" });
    expect(w.get("h1").text()).toContain("Fiche B");
    await slow.answer(0, { ...item({ name: "Fiche A" }), id: "a" });
    expect(w.get("h1").text()).toContain("Fiche B");
    expect(api.collections).not.toHaveBeenCalledWith("a");
  });

  it("garde les relations et les notes de la fiche affichée", async () => {
    const w = await mountDetail({ name: "Glénat" });
    const relation = (id: string) => ({
      id,
      relation_type_id: "rt",
      source_item_id: "x",
      target_item_id: "y",
      attributes: {},
    });
    api.get.mockImplementation(async (id: string) => ({
      ...item({ name: id }),
      id,
    }));
    const slow = slowly(api.relations);
    await w.setProps({ id: "a" });
    await flushPromises();
    await w.setProps({ id: "b" });
    await flushPromises();
    // Deux lectures par fiche : une page, et l'appartenance.
    await slow.answer(2, page([relation("rb")]));
    await slow.answer(3, page([]));
    await slow.answer(0, page([relation("ra"), relation("ra2")]));
    await slow.answer(1, page([]));
    const tree = w.findComponent({ name: "RelationTree" });
    expect(
      (tree.props("relations") as { id: string }[]).map((r) => r.id),
    ).toEqual(["rb"]);
  });
});
