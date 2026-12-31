import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { OfflineSnapshot, User } from "@/api/types";
import { useAuthStore } from "@/stores/auth";
import { fakeIndexedDB } from "../../tests/indexedDB";
import { useOfflineStore } from "@/stores/offline";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import OfflineView from "./OfflineView.vue";

const api = vi.hoisted(() => ({
  snapshot: vi.fn(),
  setEnabled: vi.fn(),
  me: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  offlineApi: api,
  authApi: { me: api.me },
  extractApiError: () => ({ message: "" }),
}));

// lib/offlineDb.ts garde la base ouverte : une seule fausse base pour tout le fichier.
const stored = new Map<string, unknown>();

const USER = "a0000000-0000-0000-0000-000000000002";
const fixture = (name: string) => {
  const f = fixtures.find((x) => x.name === name)!;
  return { id: f.id, name: f.name, attributes_schema: f.schema };
};
const volume = fixture("Volume");
const film = fixture("Film");
const ownership = fixture("Ownership");
const wishlist = fixture("Wishlist");

const entry = (collection_id: string, item_id: string, quantity = 1) => ({
  id: `lot-${collection_id}-${item_id}`,
  collection_id,
  item_id,
  quantity,
  attributes: {},
  added_at: "2026-11-01T00:00:00Z",
});

function snapshot(over: Partial<OfflineSnapshot> = {}): OfflineSnapshot {
  return {
    generated_at: "2026-11-12T08:30:00Z",
    user: { id: USER },
    item_types: [volume, film],
    collection_types: [ownership, wishlist],
    collections: [
      { id: "c1", name: "Mes mangas", collection_type_id: ownership.id },
      { id: "c2", name: "À offrir", collection_type_id: wishlist.id },
    ],
    items: [
      {
        id: "v1",
        item_type_id: volume.id,
        attributes: {
          number: 1,
          title: { fr: "Romance Dawn" },
          isbn: "9782723488525",
        },
      },
      {
        id: "v2",
        item_type_id: volume.id,
        attributes: {
          number: 2,
          title: { fr: "Luffy versus la bande à Baggy" },
        },
      },
      {
        id: "f1",
        item_type_id: film.id,
        attributes: { title: { fr: "Le Fabuleux Destin d'Amélie Poulain" } },
      },
    ],
    entries: [entry("c1", "v1", 2), entry("c1", "v2"), entry("c2", "f1")],
    ...over,
  } as unknown as OfflineSnapshot;
}

/** Le membre connecté, qui a demandé la copie (audit C-029) sauf mention contraire. */
const member = (offline_copy = true) => ({ id: USER, offline_copy }) as User;

/** La copie gardée sur l'appareil, relue comme au démarrage de l'application. */
async function keep(snap: OfflineSnapshot | null) {
  if (snap) stored.set("snapshot", snap);
  useAuthStore().user = member();
  // La synchro d'entrée échoue sans bruit ; chaque test prépare la sienne.
  api.snapshot.mockRejectedValueOnce(new Error("pas de réponse préparée"));
  await useOfflineStore().follow(true);
  api.snapshot.mockReset();
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/offline", component: OfflineView },
      { path: "/items/:id", component: { template: "<div />" } },
    ],
  });
  await router.push("/offline");
  const w = mount(OfflineView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
type W = Awaited<ReturnType<typeof mountView>>;

const labels = (w: W) =>
  w.findAll("ul li").map((li) => {
    const title = li.find(".text-\\[15px\\]");
    // Audit U-045 : hors ligne, la fiche n'est pas joignable : le titre passe à la ligne au lieu d'être coupé.
    expect(title.classes()).toContain("break-words");
    expect(title.classes()).not.toContain("truncate");
    return title.text();
  });
const chips = (w: W) =>
  w.findAll('[role="group"] button').map((b) => b.text().replace(/\s+/g, " "));
const syncButton = (w: W) =>
  w.findAll("button").find((b) => /Synchroniser|Réessayer/.test(b.text()))!;

describe("OfflineView", () => {
  beforeAll(() => {
    vi.stubGlobal("indexedDB", fakeIndexedDB(stored));
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    stored.clear();
    // Session ouverte sur l'appareil : son compte reconnaît le propriétaire de la copie (audit S-012, Phase 8 lot 5b).
    localStorage.setItem("colec-session", USER);
  });
  afterEach(() => {
    localStorage.removeItem("colec-session");
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("présente la copie : date, items triés, pastilles par collection avec leurs comptes", async () => {
    await keep(snapshot());
    const w = await mountView();
    const date = new Date("2026-11-12T08:30:00Z").toLocaleString("fr", {
      dateStyle: "medium",
      timeStyle: "short",
    });
    expect(w.text()).toContain(`Données du ${date}`);
    expect(w.text()).toContain("En ligne");
    expect(labels(w)).toEqual([
      "1. Romance Dawn",
      "2. Luffy versus la bande à Baggy",
      "Le Fabuleux Destin d'Amélie Poulain",
    ]);
    expect(w.text()).toContain("3 items");
    expect(chips(w)).toEqual(["Toutes 3", "Mes mangas 2", "À offrir 1"]);
    // En ligne, chaque item mène à sa fiche.
    expect(w.findAll("ul li a")).toHaveLength(3);
  });

  it("cherche sans accents ni casse, et un ISBN saisi avec ses tirets", async () => {
    await keep(snapshot());
    const w = await mountView();
    const search = w.find(
      'input[aria-label="Rechercher dans mes collections"]',
    );
    await search.setValue("AMELIE");
    expect(labels(w)).toEqual(["Le Fabuleux Destin d'Amélie Poulain"]);
    expect(w.text()).toContain("1 item");
    await search.setValue("978-2-7234-8852-5");
    expect(labels(w)).toEqual(["1. Romance Dawn"]);
    await search.setValue("introuvable");
    expect(w.findAll("ul li")).toHaveLength(0);
    expect(w.text()).toContain("Aucun item ne correspond.");
  });

  it("filtre par collection avec les pastilles", async () => {
    await keep(snapshot());
    const w = await mountView();
    const pills = w.findAll('[role="group"] button');
    // Audit U-048 : le groupe de pastilles n'avait pas de nom.
    expect(w.get('[role="group"]').attributes("aria-label")).toBe(
      "Filtrer par collection",
    );
    // Audit U-009 : 44 px au toucher.
    expect(pills[0]!.classes()).toContain("pointer-coarse:min-h-11");
    await pills[2]!.trigger("click");
    expect(labels(w)).toEqual(["Le Fabuleux Destin d'Amélie Poulain"]);
    expect(pills[2]!.attributes("aria-pressed")).toBe("true");
    expect(pills[0]!.attributes("aria-pressed")).toBe("false");
    await pills[0]!.trigger("click");
    expect(labels(w)).toHaveLength(3);
  });

  it("cherche le code lu par le scanner", async () => {
    await keep(snapshot());
    const w = await mountView();
    w.findComponent({ name: "ScanButton" }).vm.$emit(
      "detected",
      "9782723488525",
      "ean_13",
    );
    await flushPromises();
    expect(labels(w)).toEqual(["1. Romance Dawn"]);
  });

  it("au-delà de cent résultats, demande d'affiner la recherche", async () => {
    const items = Array.from({ length: 105 }, (_, i) => ({
      id: `v${i}`,
      item_type_id: volume.id,
      attributes: { number: i, title: { fr: "Tome" } },
    }));
    await keep(
      snapshot({
        items,
        entries: items.map((it) => entry("c1", it.id)),
      } as unknown as Partial<OfflineSnapshot>),
    );
    const w = await mountView();
    expect(w.findAll("ul li")).toHaveLength(100);
    expect(w.text()).toContain("105 items");
    expect(w.text()).toContain("5 autres résultats : affinez la recherche.");
  });

  it("sans réseau, les items ne sont pas des liens et le bouton propose de réessayer", async () => {
    await keep(snapshot());
    useOfflineStore().reachable = false;
    const w = await mountView();
    expect(w.text()).toContain("Pas de réseau");
    expect(w.findAll("ul li a")).toHaveLength(0);
    expect(labels(w)).toHaveLength(3);
    expect(syncButton(w).text()).toBe("Réessayer");
  });

  it("ignore la copie d'un autre compte gardée sur l'appareil", async () => {
    await keep(
      snapshot({
        user: { id: "a0000000-0000-0000-0000-000000000001" },
      } as Partial<OfflineSnapshot>),
    );
    const w = await mountView();
    expect(w.text()).toContain(
      "Aucune copie hors ligne sur cet appareil : demandez-la dans Mon profil, puis ouvrez l'application une fois avec du réseau.",
    );
    expect(w.text()).toContain("Pas encore de copie sur cet appareil");
    expect(w.find("ul").exists()).toBe(false);
    expect(stored.has("snapshot")).toBe(false);
  });

  // Audit C-029 : la copie se demande ; la page le propose au lieu de la dire absente.
  it("non demandée, la page propose de la demander, sans bouton de synchronisation", async () => {
    useAuthStore().user = member(false);
    const w = await mountView();
    expect(w.find('[data-test="sync"]').exists()).toBe(false);
    expect(w.text()).not.toContain("Couvertures hors ligne");
    api.setEnabled.mockResolvedValue(undefined);
    await w.get('[data-test="offline-copy"] .el-switch').trigger("click");
    await flushPromises();
    expect(api.setEnabled).toHaveBeenCalledWith(true);
    expect(w.find('[data-test="sync"]').exists()).toBe(true);
    expect(w.text()).toContain("Couvertures hors ligne");
  });

  // Audit S-036 : page ouverte pendant une panne du serveur, sans copie : « Réessayer » relit le compte.
  it("sans copie ni compte lu, « Réessayer » relit le compte et rouvre l'application", async () => {
    useOfflineStore().reachable = false;
    api.me.mockResolvedValue(member(false));
    const w = await mountView();
    await w.get('[data-test="sync"]').trigger("click");
    await flushPromises();
    expect(api.me).toHaveBeenCalledOnce();
    expect(useOfflineStore().reachable).toBe(true);
    expect(api.snapshot).not.toHaveBeenCalled();
    expect(w.text()).toContain("En ligne");
  });

  it("synchronise à la demande et affiche la nouvelle copie", async () => {
    await keep(null);
    const fresh = snapshot({
      items: [snapshot().items[2]!],
      entries: [entry("c2", "f1")],
    });
    api.snapshot.mockResolvedValue(fresh);
    const w = await mountView();
    expect(w.find("ul").exists()).toBe(false);
    await syncButton(w).trigger("click");
    await flushPromises();
    expect(api.snapshot).toHaveBeenCalledOnce();
    expect(labels(w)).toEqual(["Le Fabuleux Destin d'Amélie Poulain"]);
    expect(stored.get("snapshot")).toEqual(fresh);
  });

  it("une coupure de réseau pendant la synchronisation passe la page hors ligne, sans message d'erreur", async () => {
    await keep(snapshot());
    // Erreur réseau d'axios : pas de réponse du serveur.
    api.snapshot.mockRejectedValue(
      Object.assign(new Error("Network Error"), { isAxiosError: true }),
    );
    const w = await mountView();
    await syncButton(w).trigger("click");
    await flushPromises();
    expect(w.text()).toContain("Pas de réseau");
    expect(syncButton(w).text()).toBe("Réessayer");
    expect(document.body.querySelector(".el-message")).toBeNull();
    expect(labels(w)).toHaveLength(3);
  });

  it("signale une synchronisation refusée par le serveur et garde la copie", async () => {
    await keep(snapshot());
    api.snapshot.mockRejectedValue(
      Object.assign(new Error("500"), {
        isAxiosError: true,
        response: { status: 500 },
      }),
    );
    const w = await mountView();
    await syncButton(w).trigger("click");
    await flushPromises();
    expect(document.body.querySelector(".el-message")?.textContent).toContain(
      "Erreur",
    );
    expect(w.text()).toContain("En ligne");
    expect(labels(w)).toHaveLength(3);
  });
});
