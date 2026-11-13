import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox, ElOption } from "element-plus";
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
import { useOfflineStore } from "@/stores/offline";
import OfflineCoversSettings from "./OfflineCoversSettings.vue";

const api = vi.hoisted(() => ({ snapshot: vi.fn() }));
vi.mock("@/api/client", () => ({
  offlineApi: api,
  extractApiError: () => ({ message: "" }),
}));

/** IndexedDB réduite à ce que lib/offlineDb.ts emploie : un magasin clé → valeur. */
function fakeIndexedDB(data: Map<string, unknown>) {
  const request = (result: unknown) => {
    const req: { result: unknown; onsuccess?: () => void } = { result };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  const store = {
    get: (key: string) => request(data.get(key)),
    put: (value: unknown, key: string) => request(void data.set(key, value)),
    clear: () => request(data.clear()),
  };
  const db = { transaction: () => ({ objectStore: () => store }) };
  return { open: () => request(db) };
}

// lib/offlineDb.ts garde la base ouverte : une seule fausse base pour tout le fichier.
const stored = new Map<string, unknown>();
const cache = { delete: vi.fn() };
const caches = { open: vi.fn(), delete: vi.fn() };
const estimate = vi.fn();

const KO = 1024;
const SETTINGS_KEY = "colec-offline-covers";

function mountSettings() {
  return mount(OfflineCoversSettings, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
const usage = (w: ReturnType<typeof mountSettings>) =>
  w.find('[role="status"]').text().replace(/\s+/g, " ");
const savedSettings = () =>
  JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");

describe("OfflineCoversSettings", () => {
  beforeAll(() => {
    vi.stubGlobal("indexedDB", fakeIndexedDB(stored));
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    setActivePinia(createPinia());
    api.snapshot.mockReset();
    stored.clear();
    stored.set("covers", {
      "/api/v1/uploads/a.jpg?w=240": { size: 10 * KO, used: 1 },
      "/api/v1/uploads/b.jpg?w=240": { size: 20 * KO, used: 2 },
    });
    cache.delete.mockReset().mockResolvedValue(true);
    caches.open.mockReset().mockResolvedValue(cache);
    caches.delete.mockReset().mockResolvedValue(true);
    vi.stubGlobal("caches", caches);
    estimate.mockReset().mockResolvedValue({ usage: 3 * KO * KO });
    Object.defineProperty(navigator, "storage", {
      value: { estimate },
      configurable: true,
    });
    localStorage.removeItem(SETTINGS_KEY);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (navigator as { storage?: unknown }).storage;
    localStorage.removeItem(SETTINGS_KEY);
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("dit combien de couvertures sont gardées, sous quel plafond, et l'espace utilisé", async () => {
    const w = mountSettings();
    await flushPromises();
    expect(usage(w)).toBe(
      "2 couverture(s), 30 ko sur 50 Mo · Espace utilisé par l'application : 3 Mo",
    );
    w.unmount();
  });

  it("sans estimation de l'espace (navigateur qui refuse), n'en affiche pas", async () => {
    estimate.mockRejectedValue(new Error("refusé"));
    const w = mountSettings();
    await flushPromises();
    expect(usage(w)).toBe("2 couverture(s), 30 ko sur 50 Mo");
    w.unmount();
  });

  it("désactivées, les couvertures sont retirées de l'appareil et le réglage est gardé", async () => {
    api.snapshot.mockResolvedValue({ user: { id: "u1" } });
    const w = mountSettings();
    await flushPromises();
    await w.find(".el-switch").trigger("click");
    await flushPromises();

    expect(savedSettings()).toEqual({ enabled: false, limitMb: 50 });
    expect(cache.delete).toHaveBeenCalledTimes(2);
    expect(stored.get("covers")).toEqual({});
    expect(usage(w)).toContain("0 couverture(s), 0 o sur 50 Mo");
    expect(w.findComponent({ name: "ElSelect" }).props("disabled")).toBe(true);
    // Serveur joignable : synchronisation forcée pour appliquer le réglage.
    expect(api.snapshot).toHaveBeenCalledOnce();
    w.unmount();
  });

  it("un plafond abaissé retire les moins récemment consultées, sans synchroniser hors ligne", async () => {
    stored.set("covers", {
      "/api/v1/uploads/a.jpg?w=240": { size: 15 * KO * KO, used: 1 },
      "/api/v1/uploads/b.jpg?w=240": { size: 15 * KO * KO, used: 2 },
    });
    useOfflineStore().reachable = false;
    const w = mountSettings();
    await flushPromises();
    const option = w
      .findAllComponents(ElOption)
      .find((o) => o.text().replace(/\s+/g, " ") === "20 Mo")!;
    await option.trigger("click");
    await flushPromises();

    expect(savedSettings()).toEqual({ enabled: true, limitMb: 20 });
    expect(cache.delete).toHaveBeenCalledWith("/api/v1/uploads/a.jpg?w=240");
    expect(Object.keys(stored.get("covers") as object)).toEqual([
      "/api/v1/uploads/b.jpg?w=240",
    ]);
    expect(usage(w)).toContain("1 couverture(s), 15 Mo sur 20 Mo");
    expect(api.snapshot).not.toHaveBeenCalled();
    w.unmount();
  });

  it("« Vider » efface la copie et les couvertures après confirmation", async () => {
    stored.set("snapshot", { user: { id: "u1" } });
    const w = mountSettings();
    await flushPromises();
    await w.find(".el-button--danger").trigger("click");
    await flushPromises();
    (
      document.querySelector(
        ".el-message-box__btns .el-button--danger",
      ) as HTMLButtonElement
    ).click();
    await flushPromises();

    expect(stored.size).toBe(0);
    expect(caches.delete).toHaveBeenCalledWith("colec-covers");
    expect(document.querySelector(".el-message--success")?.textContent).toBe(
      "Données hors ligne supprimées",
    );
    expect(usage(w)).toContain("0 couverture(s)");
    w.unmount();
  });

  it("« Vider » annulé ne touche à rien", async () => {
    vi.spyOn(ElMessageBox, "confirm").mockRejectedValueOnce("cancel");
    const w = mountSettings();
    await flushPromises();
    await w.find(".el-button--danger").trigger("click");
    await flushPromises();

    expect(stored.has("covers")).toBe(true);
    expect(caches.delete).not.toHaveBeenCalled();
    expect(document.querySelector(".el-message--success")).toBeNull();
    w.unmount();
  });
});
