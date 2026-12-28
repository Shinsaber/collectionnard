import { flushPromises } from "@vue/test-utils";
import { AxiosError } from "axios";
import { createPinia, setActivePinia } from "pinia";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeSession, openSession } from "@/api/session";
import type { OfflineSnapshot } from "@/api/types";
import { cachedCover, syncCovers } from "@/lib/offlineCovers";
import { clearOfflineData } from "@/lib/offlineDb";
import { fakeIndexedDB } from "../../tests/indexedDB";
import { useOfflineStore } from "./offline";

const { snapshotMock } = vi.hoisted(() => ({ snapshotMock: vi.fn() }));
vi.mock("@/api/client", () => ({ offlineApi: { snapshot: snapshotMock } }));

const snap = {
  generated_at: "2026-10-16T12:00:00Z",
  user: { id: "u1", username: "shinsaber" },
  item_types: [],
  collection_types: [],
  collections: [],
  items: [],
  entries: [],
} as unknown as OfflineSnapshot;

// lib/offlineDb.ts garde la base ouverte : une seule fausse base pour tout le fichier.
const stored = new Map<string, unknown>();
vi.stubGlobal("indexedDB", fakeIndexedDB(stored));

/** Réponse du serveur retenue jusqu'à `answer`. */
function pending<T>() {
  let answer!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (answer = resolve));
  return { promise, answer };
}

/** Le magasin d'un membre qui a demandé la copie, sans synchro lancée. */
async function followed() {
  const store = useOfflineStore();
  const later = pending<OfflineSnapshot>();
  snapshotMock.mockReturnValueOnce(later.promise);
  void store.follow(true);
  await flushPromises();
  later.answer(snap);
  await flushPromises();
  snapshotMock.mockClear();
  return store;
}

describe("useOfflineStore", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    snapshotMock.mockReset();
    await clearOfflineData();
    stored.clear();
    localStorage.clear();
    openSession("jeton", "u1");
  });
  afterAll(() => vi.unstubAllGlobals());

  it("garde la copie reçue et lance les étapes suivantes", async () => {
    snapshotMock.mockResolvedValue(snap);
    const store = useOfflineStore();
    const step = vi.fn().mockResolvedValue(undefined);
    store.afterSync.push(step);
    await store.follow(true);
    expect(store.snapshot).toEqual(snap);
    expect(stored.get("snapshot")).toEqual(snap);
    expect(store.reachable).toBe(true);
    expect(step).toHaveBeenCalledWith(snap);
    // Pas de nouvel appel dans le délai minimal, sauf synchro forcée.
    await store.sync();
    expect(snapshotMock).toHaveBeenCalledTimes(1);
    await store.sync(true);
    expect(snapshotMock).toHaveBeenCalledTimes(2);
  });

  it("passe hors ligne sur une erreur réseau et garde la copie", async () => {
    const store = await followed();
    snapshotMock.mockRejectedValueOnce(
      new AxiosError("Network Error", "ERR_NETWORK"),
    );
    await store.sync(true);
    expect(store.reachable).toBe(false);
    expect(store.snapshot).toEqual(snap);
  });

  // Audit S-012 : la copie d'un compte ne se lit que sous la session de ce compte.
  it("relit la copie du compte connecté, même avec un jeton expiré", async () => {
    stored.set("snapshot", snap);
    const store = useOfflineStore();
    await store.load();
    expect(store.snapshot).toEqual(snap);
    expect(stored.has("snapshot")).toBe(true);
  });

  it("ignore et efface la copie d'un autre compte", async () => {
    stored.set("snapshot", snap);
    openSession("jeton", "u2");
    const store = useOfflineStore();
    await store.load();
    expect(store.snapshot).toBeNull();
    expect(stored.has("snapshot")).toBe(false);
  });

  it("ignore la copie quand aucune session n'est ouverte sur l'appareil, sans l'effacer", async () => {
    stored.set("snapshot", snap);
    closeSession();
    const store = useOfflineStore();
    await store.load();
    expect(store.snapshot).toBeNull();
    expect(stored.has("snapshot")).toBe(true);
  });

  // Audit C-029 : la copie se téléchargeait sans être demandée, dans tout navigateur.
  describe("réglage du compte", () => {
    it("non demandée, la copie n'est pas téléchargée, et celle de l'appareil est effacée", async () => {
      stored.set("snapshot", snap);
      const store = useOfflineStore();
      await store.follow(false);
      await store.sync(true);
      expect(snapshotMock).not.toHaveBeenCalled();
      expect(stored.size).toBe(0);
      expect(store.snapshot).toBeNull();
    });

    it("réglage inconnu, faute de réseau : la copie se relit sans rien demander au serveur", async () => {
      stored.set("snapshot", snap);
      const store = useOfflineStore();
      await store.follow(undefined);
      expect(store.snapshot).toEqual(snap);
      expect(snapshotMock).not.toHaveBeenCalled();
    });

    it("sans demande, la base du navigateur n'est pas créée pour être lue ou vidée", async () => {
      vi.resetModules();
      const open = vi.fn();
      vi.stubGlobal("indexedDB", {
        open,
        databases: vi.fn().mockResolvedValue([{ name: "autre" }]),
      });
      const fresh = await import("@/lib/offlineDb");
      await expect(fresh.idbGet("snapshot")).resolves.toBeUndefined();
      await fresh.clearOfflineData();
      expect(open).not.toHaveBeenCalled();
      vi.stubGlobal("indexedDB", fakeIndexedDB(stored));
    });
  });

  // Audit S-038 : ce qui était en route à la fermeture de la session réécrivait l'appareil après l'effacement.
  describe("fin de session", () => {
    it("efface la copie de l'appareil et de la mémoire, quel que soit l'appelant", async () => {
      const store = await followed();
      expect(store.snapshot).toEqual(snap);
      await clearOfflineData();
      expect(store.snapshot).toBeNull();
      expect(stored.size).toBe(0);
    });

    it("une synchro en route n'écrit rien, et la session suivante se synchronise sans l'attendre", async () => {
      const store = await followed();
      const old = pending<OfflineSnapshot>();
      snapshotMock.mockReturnValueOnce(old.promise);
      void store.sync(true);
      await flushPromises();
      closeSession();
      await store.clear();
      expect(store.syncing).toBe(false);

      openSession("jeton-2", "u2");
      const next = { ...snap, user: { id: "u2" } } as OfflineSnapshot;
      const later = pending<OfflineSnapshot>();
      snapshotMock.mockReturnValueOnce(later.promise);
      void store.follow(true);
      await flushPromises();
      expect(snapshotMock).toHaveBeenCalledTimes(2);

      old.answer(snap);
      await flushPromises();
      expect(store.snapshot).toBeNull();
      expect(stored.has("snapshot")).toBe(false);
      expect(store.syncing).toBe(true);

      later.answer(next);
      await flushPromises();
      expect(store.snapshot).toEqual(next);
      expect(stored.get("snapshot")).toEqual(next);
      expect(store.syncing).toBe(false);
    });

    it("la déconnexion depuis un autre onglet arrête aussi une synchro en route", async () => {
      const store = await followed();
      stored.clear();
      const later = pending<OfflineSnapshot>();
      snapshotMock.mockReturnValueOnce(later.promise);
      void store.sync(true);
      await flushPromises();
      localStorage.removeItem("colec-session");
      later.answer(snap);
      await flushPromises();
      expect(stored.size).toBe(0);
    });

    it("les couvertures en route ne s'écrivent plus, ni leur index", async () => {
      const put = vi.fn();
      vi.stubGlobal("caches", {
        open: vi.fn().mockResolvedValue({ put, delete: vi.fn() }),
        delete: vi.fn().mockResolvedValue(true),
        match: vi.fn().mockResolvedValue(new Response("x")),
      });
      const image = pending<Response>();
      vi.stubGlobal("fetch", vi.fn().mockReturnValue(image.promise));
      const withCover = {
        ...snap,
        item_types: [
          {
            id: "t",
            attributes_schema: {
              properties: {
                images: {
                  "x-widget": "image-gallery",
                  "x-image-categories": { cover: { ratio: "2/3" } },
                },
              },
            },
          },
        ],
        items: [
          {
            id: "i",
            item_type_id: "t",
            attributes: { images: { cover: ["/api/v1/uploads/a.jpg"] } },
          },
        ],
      } as unknown as OfflineSnapshot;
      const running = syncCovers(withCover);
      await flushPromises();
      expect(fetch).toHaveBeenCalledOnce();
      closeSession();
      await clearOfflineData();
      image.answer(new Response("image"));
      await running;
      expect(put).not.toHaveBeenCalled();
      expect(stored.size).toBe(0);

      // Une consultation notée avant la déconnexion s'écrit une seconde plus tard : plus rien à dater.
      openSession("jeton", "u1");
      vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:x" });
      vi.useFakeTimers();
      await cachedCover("/api/v1/uploads/a.jpg?w=240");
      closeSession();
      await vi.advanceTimersByTimeAsync(1500);
      vi.useRealTimers();
      expect(stored.size).toBe(0);
      vi.stubGlobal("caches", undefined);
    });
  });
});
