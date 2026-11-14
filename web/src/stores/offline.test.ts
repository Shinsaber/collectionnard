import { AxiosError } from "axios";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfflineSnapshot } from "@/api/types";

const { snapshotMock } = vi.hoisted(() => ({ snapshotMock: vi.fn() }));
vi.mock("@/api/client", () => ({ offlineApi: { snapshot: snapshotMock } }));
const db = vi.hoisted(() => ({
  idbGet: vi.fn(),
  idbSet: vi.fn(),
  clearOfflineData: vi.fn(),
}));
vi.mock("@/lib/offlineDb", () => ({ ...db, COVERS_CACHE: "colec-covers" }));

import { setTokens } from "@/api/tokens";
import { useOfflineStore } from "./offline";

/** Jeton d'accès au format du serveur (JWT) : seul son sujet compte ici. */
function accessTokenOf(userId: string): string {
  const part = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return [
    part({ alg: "HS256", typ: "JWT" }),
    part({ sub: userId, role: "user", exp: 1 }),
    "signature",
  ].join(".");
}

const snap = {
  generated_at: "2026-10-16T12:00:00Z",
  user: { id: "u1", username: "shinsaber" },
  item_types: [],
  collection_types: [],
  collections: [],
  items: [],
  entries: [],
} as unknown as OfflineSnapshot;

describe("useOfflineStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    snapshotMock.mockReset();
    db.idbGet.mockReset().mockResolvedValue(undefined);
    db.idbSet.mockReset().mockResolvedValue(undefined);
    db.clearOfflineData.mockReset().mockResolvedValue(undefined);
    localStorage.clear();
  });

  it("garde la copie reçue et lance les étapes suivantes", async () => {
    snapshotMock.mockResolvedValue(snap);
    const store = useOfflineStore();
    const step = vi.fn().mockResolvedValue(undefined);
    store.afterSync.push(step);
    await store.sync();
    expect(store.snapshot).toEqual(snap);
    expect(store.reachable).toBe(true);
    expect(step).toHaveBeenCalledWith(snap);
    // Pas de nouvel appel dans le délai minimal, sauf synchro forcée.
    await store.sync();
    expect(snapshotMock).toHaveBeenCalledTimes(1);
    await store.sync(true);
    expect(snapshotMock).toHaveBeenCalledTimes(2);
  });

  it("passe hors ligne sur une erreur réseau et garde la copie", async () => {
    snapshotMock.mockResolvedValueOnce(snap);
    const store = useOfflineStore();
    await store.sync();
    snapshotMock.mockRejectedValueOnce(
      new AxiosError("Network Error", "ERR_NETWORK"),
    );
    await store.sync(true);
    expect(store.reachable).toBe(false);
    expect(store.snapshot).toEqual(snap);
  });

  // Audit S-012 : la copie d'un compte ne se lit que sous la session de ce compte.
  it("relit la copie du compte connecté, même avec un jeton expiré", async () => {
    db.idbGet.mockResolvedValue(snap);
    setTokens(accessTokenOf("u1"), "refresh");
    const store = useOfflineStore();
    await store.load();
    expect(db.idbGet).toHaveBeenCalledWith("snapshot");
    expect(store.snapshot).toEqual(snap);
    expect(db.clearOfflineData).not.toHaveBeenCalled();
  });

  it("ignore et efface la copie d'un autre compte", async () => {
    db.idbGet.mockResolvedValue(snap);
    setTokens(accessTokenOf("u2"), "refresh");
    const store = useOfflineStore();
    await store.load();
    expect(store.snapshot).toBeNull();
    expect(db.clearOfflineData).toHaveBeenCalledTimes(1);
  });

  it("ignore la copie quand le compte de la session est inconnu, sans l'effacer", async () => {
    db.idbGet.mockResolvedValue(snap);
    setTokens("jeton-illisible", "refresh");
    const store = useOfflineStore();
    await store.load();
    expect(store.snapshot).toBeNull();
    expect(db.clearOfflineData).not.toHaveBeenCalled();
  });

  it("efface la copie à la déconnexion", async () => {
    snapshotMock.mockResolvedValue(snap);
    const store = useOfflineStore();
    await store.sync();
    await store.clear();
    expect(store.snapshot).toBeNull();
  });
});
