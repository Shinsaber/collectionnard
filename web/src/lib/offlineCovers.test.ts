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
import {
  cachedCover,
  coverThumb,
  enforceCoverSettings,
  loadCoverSettings,
  planEviction,
  saveCoverSettings,
  syncCovers,
  wantedThumbs,
  type CoverIndex,
} from "./offlineCovers";
import { clearOfflineData } from "./offlineDb";
import { openSession } from "@/api/session";
import type { OfflineSnapshot } from "@/api/types";
import { fakeIndexedDB } from "../../tests/indexedDB";

const gallery = {
  properties: {
    images: {
      "x-widget": "image-gallery",
      "x-image-categories": { cover: { ratio: "2/3" } },
    },
  },
};

describe("couvertures hors ligne", () => {
  afterEach(() => localStorage.clear());

  it("retire les moins récemment consultées pour tenir sous le plafond", () => {
    const index = {
      a: { size: 40, used: 3 },
      b: { size: 40, used: 1 },
      c: { size: 40, used: 2 },
    };
    expect(planEviction(index, 200, 50)).toEqual([]);
    expect(planEviction(index, 130, 30)).toEqual(["b"]);
    expect(planEviction(index, 100, 60)).toEqual(["b", "c"]);
    expect(planEviction(index, 50, 60)).toBeNull();
    // Plafond abaissé, sans ajout.
    expect(planEviction(index, 45)).toEqual(["b", "c"]);
  });

  it("ne garde que les vignettes des images envoyées sur le serveur", () => {
    expect(
      coverThumb(gallery, { images: { cover: ["/api/v1/uploads/a.jpg"] } }),
    ).toBe("/api/v1/uploads/a.jpg?w=240");
    expect(
      coverThumb(gallery, { images: { cover: ["https://ext/a.jpg"] } }),
    ).toBe("");
    const snap = {
      item_types: [{ id: "t", attributes_schema: gallery }],
      items: [
        {
          item_type_id: "t",
          attributes: { images: { cover: ["/api/v1/uploads/a.jpg"] } },
        },
        {
          item_type_id: "t",
          attributes: { images: { cover: ["/api/v1/uploads/a.jpg"] } },
        },
        { item_type_id: "t", attributes: {} },
      ],
    } as unknown as OfflineSnapshot;
    expect(wantedThumbs(snap)).toEqual(["/api/v1/uploads/a.jpg?w=240"]);
  });

  it("réglages : défauts, valeurs gardées, plafond inconnu ignoré", () => {
    expect(loadCoverSettings()).toEqual({ enabled: true, limitMb: 50 });
    saveCoverSettings({ enabled: false, limitMb: 100 });
    expect(loadCoverSettings()).toEqual({ enabled: false, limitMb: 100 });
    localStorage.setItem("colec-offline-covers", '{"limitMb": 7}');
    expect(loadCoverSettings().limitMb).toBe(50);
  });
});

// Audit Q-059 : téléchargement, éviction et consultation des vignettes n'étaient pas testés.
describe("vignettes gardées sur l'appareil", () => {
  const MB = 1024 * 1024;
  // lib/offlineDb.ts garde la base ouverte : une seule fausse base pour tout le bloc.
  const stored = new Map<string, unknown>();
  /** Cache Storage réduit à ce que lib/offlineCovers.ts emploie. */
  const files = new Map<string, Response>();
  const cache = {
    put: vi.fn(
      async (url: string, resp: Response) => void files.set(url, resp),
    ),
    delete: vi.fn(async (url: string) => files.delete(url)),
  };
  const get = vi.fn();
  const thumb = (name: string) => `/api/v1/uploads/${name}.jpg?w=240`;
  const index = () => stored.get("covers") as CoverIndex | undefined;
  /** Copie dont chaque item a une couverture. */
  const snapOf = (...names: string[]) =>
    ({
      item_types: [{ id: "t", attributes_schema: gallery }],
      items: names.map((n) => ({
        item_type_id: "t",
        attributes: { images: { cover: [`/api/v1/uploads/${n}.jpg`] } },
      })),
    }) as unknown as OfflineSnapshot;
  /** Vignettes déjà gardées : nom → taille en Mo et dernière consultation. */
  function keep(covers: Record<string, { mb: number; used: number }>) {
    const kept: CoverIndex = {};
    for (const [name, { mb, used }] of Object.entries(covers)) {
      kept[thumb(name)] = { size: mb * MB, used };
      files.set(thumb(name), new Response("image"));
    }
    stored.set("covers", kept);
  }
  const image = (size: number) => ({
    ok: true,
    headers: new Headers({ "Content-Type": "image/jpeg" }),
    blob: async () => ({ size }) as Blob,
  });

  beforeAll(() => {
    vi.stubGlobal("indexedDB", fakeIndexedDB(stored));
    vi.stubGlobal("fetch", get);
  });
  beforeEach(() => {
    vi.stubGlobal("caches", {
      open: async () => cache,
      match: async (url: string) => files.get(url),
      delete: async () => (files.clear(), true),
    });
    stored.clear();
    files.clear();
    vi.clearAllMocks();
    get.mockReset().mockImplementation(async () => image(1000));
    openSession("jeton", "u1");
  });
  afterEach(() => localStorage.clear());
  afterAll(() => vi.unstubAllGlobals());

  it("une synchro retire les vignettes sorties de la copie et télécharge les manquantes", async () => {
    keep({ parti: { mb: 1, used: 5 }, garde: { mb: 1, used: 7 } });
    get.mockImplementation(async (url: string) =>
      url === thumb("absent") ? { ok: false } : image(1000),
    );
    await syncCovers(snapOf("garde", "absent", "neuf"));
    expect([...files.keys()]).toEqual([thumb("garde"), thumb("neuf")]);
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      thumb("absent"),
      thumb("neuf"),
    ]);
    expect(index()).toEqual({
      [thumb("garde")]: { size: MB, used: 7 },
      [thumb("neuf")]: { size: 1000, used: 0 },
    });
  });

  it("une vignette injoignable n'arrête pas les autres", async () => {
    get.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await syncCovers(snapOf("a", "b"));
    expect([...files.keys()]).toEqual([thumb("b")]);
  });

  it("s'arrête au plafond, sans chasser ce qui est déjà gardé", async () => {
    saveCoverSettings({ enabled: true, limitMb: 20 });
    keep({ a: { mb: 12, used: 1 } });
    get.mockImplementation(async () => image(6 * MB));
    await syncCovers(snapOf("a", "b", "c", "d"));
    expect([...files.keys()]).toEqual([thumb("a"), thumb("b")]);
    expect(get).toHaveBeenCalledTimes(2); // `c` dépasse : `d` n'est pas demandée
  });

  it("couvertures refusées : tout s'efface, rien ne se télécharge", async () => {
    saveCoverSettings({ enabled: false, limitMb: 50 });
    keep({ a: { mb: 1, used: 1 } });
    await syncCovers(snapOf("a", "b"));
    expect(files.size).toBe(0);
    expect(index()).toEqual({});
    expect(get).not.toHaveBeenCalled();
  });

  // Audit S-038 : une synchro en cours réécrivait des vignettes après la déconnexion.
  it("une copie effacée pendant un téléchargement n'est plus écrite", async () => {
    get.mockImplementationOnce(async () => {
      await clearOfflineData();
      return image(1000);
    });
    await syncCovers(snapOf("a", "b"));
    expect(cache.put).not.toHaveBeenCalled();
    expect(index()).toBeUndefined();
  });

  it("un compte qui a changé entre-temps n'écrit rien non plus", async () => {
    get.mockImplementationOnce(async () => {
      openSession("autre jeton", "u2");
      return image(1000);
    });
    await syncCovers(snapOf("a"));
    expect(cache.put).not.toHaveBeenCalled();
    expect(index()).toBeUndefined();
  });

  it("un plafond abaissé retire aussitôt les moins récemment vues ; un refus, toutes", async () => {
    keep({
      vieux: { mb: 15, used: 1 },
      recent: { mb: 15, used: 9 },
    });
    saveCoverSettings({ enabled: true, limitMb: 20 });
    await enforceCoverSettings();
    expect([...files.keys()]).toEqual([thumb("recent")]);
    expect(Object.keys(index()!)).toEqual([thumb("recent")]);
    saveCoverSettings({ enabled: false, limitMb: 20 });
    await enforceCoverSettings();
    expect(files.size).toBe(0);
    expect(index()).toEqual({});
  });

  it("une vignette consultée se rend en `blob:`, et sa consultation se note en un seul lot", async () => {
    vi.useFakeTimers({ now: 5000 });
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:vignette");
    try {
      keep({ a: { mb: 1, used: 1 }, b: { mb: 1, used: 2 } });
      expect(await cachedCover(thumb("a"))).toBe("blob:vignette");
      await vi.advanceTimersByTimeAsync(900);
      await cachedCover(thumb("b"));
      await vi.advanceTimersByTimeAsync(900);
      expect(index()![thumb("a")]!.used).toBe(1); // pas encore écrit
      await vi.advanceTimersByTimeAsync(100);
      expect(index()![thumb("a")]!.used).toBe(5000);
      expect(index()![thumb("b")]!.used).toBe(5900);
    } finally {
      createObjectURL.mockRestore();
      vi.useRealTimers();
    }
  });

  it("rien à rendre sans adresse, sans vignette gardée ou sans Cache Storage", async () => {
    expect(await cachedCover("")).toBeNull();
    expect(await cachedCover(thumb("inconnue"))).toBeNull();
    vi.stubGlobal("caches", undefined);
    expect(await cachedCover(thumb("a"))).toBeNull();
    await syncCovers(snapOf("a"));
    await enforceCoverSettings();
    expect(get).not.toHaveBeenCalled();
    expect(index()).toBeUndefined();
  });
});
