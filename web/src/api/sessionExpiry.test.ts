import axios, {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeIndexedDB } from "../../tests/indexedDB";
import { COVERS_CACHE } from "@/lib/offlineDb";
import { collectionApi, httpForTests, navigation, publicApi } from "./client";
import { getAccessToken, openSession, sessionAccount } from "./session";

// Audit S-012 : la copie hors ligne suit la session. Une session fermée par le serveur (expirée, révoquée,
// compte désactivé) efface de l'appareil les collections copiées et les couvertures gardées, comme une
// déconnexion volontaire ; une coupure de réseau ne ferme pas la session et garde la copie.

function refused(config?: InternalAxiosRequestConfig, status = 401) {
  const response = {
    status,
    statusText: "",
    data: { error: "unauthorized" },
    headers: {},
    config,
  } as AxiosResponse;
  return new AxiosError("refusé", "ERR_BAD_REQUEST", config, null, response);
}

/** Le serveur refuse tout jeton d'accès. */
const adapter: AxiosAdapter = (config) => Promise.reject(refused(config));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("session fermée par le serveur", () => {
  const original = httpForTests.defaults.adapter;
  const stored = new Map<string, unknown>();
  const deleteCache = vi.fn();

  beforeEach(() => {
    stored.clear();
    stored.set("snapshot", { user: { id: "u1" }, collections: [{ id: "c1" }] });
    stored.set("covers", { "/api/v1/uploads/a.jpg?w=240": { size: 1 } });
    deleteCache.mockReset().mockResolvedValue(true);
    vi.stubGlobal("indexedDB", fakeIndexedDB(stored));
    vi.stubGlobal("caches", { delete: deleteCache });
    httpForTests.defaults.adapter = adapter;
    // Audit Q-024 : jsdom ne navigue pas, l'espion dit si la page serait quittée.
    vi.spyOn(navigation, "toLogin").mockImplementation(() => {});
    openSession("vieux-jeton", "u1");
  });

  afterEach(() => {
    httpForTests.defaults.adapter = original;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("un 401 non renouvelable vide la copie hors ligne et le cache des couvertures", async () => {
    sessionStorage.setItem(
      "colec-scan-entries",
      '[{"code":"1","format":"ean_13","status":"missing","items":[]}]',
    );
    vi.spyOn(axios, "post").mockRejectedValue(refused());
    await expect(collectionApi.get("c1")).rejects.toMatchObject({
      sessionExpired: true,
    });
    await vi.waitFor(() => expect(stored.size).toBe(0));
    expect(deleteCache).toHaveBeenCalledWith(COVERS_CACHE);
    expect(getAccessToken()).toBeNull();
    expect(sessionAccount()).toBeNull();
    // Audit U-030 : la liste du scanner part avec la session.
    expect(sessionStorage.getItem("colec-scan-entries")).toBeNull();
    // La page n'est quittée qu'une fois la copie effacée.
    await vi.waitFor(() => expect(navigation.toLogin).toHaveBeenCalledOnce());
  });

  it("une session révoquée après un renouvellement réussi la vide aussi", async () => {
    vi.spyOn(axios, "post").mockResolvedValue({
      data: { token: "nouveau-jeton", user: { id: "u1" } },
    });
    await expect(collectionApi.get("c1")).rejects.toMatchObject({
      sessionExpired: true,
    });
    // Phase 8, lot 5b : le renouvellement présente le cookie, que le navigateur envoie seul, et l'en-tête du client.
    expect(axios.post).toHaveBeenCalledWith("/api/v1/auth/refresh", undefined, {
      headers: { "X-Colec-Client": "1" },
    });
    await vi.waitFor(() => expect(stored.size).toBe(0));
    expect(deleteCache).toHaveBeenCalledWith(COVERS_CACHE);
    await vi.waitFor(() => expect(navigation.toLogin).toHaveBeenCalledOnce());
  });

  it("une lecture publique rejouée sans session la vide aussi, sans quitter la page", async () => {
    vi.spyOn(axios, "post").mockRejectedValue(refused());
    // Le serveur refuse le jeton, puis sert la lecture publique à l'anonyme.
    httpForTests.defaults.adapter = (config) =>
      config.headers?.Authorization
        ? Promise.reject(refused(config))
        : Promise.resolve({
            status: 200,
            statusText: "",
            data: { id: "c1" },
            headers: {},
            config,
          });
    await expect(publicApi.collection("c1")).resolves.toEqual({ id: "c1" });
    await vi.waitFor(() => expect(stored.size).toBe(0));
    expect(deleteCache).toHaveBeenCalledWith(COVERS_CACHE);
    expect(navigation.toLogin).not.toHaveBeenCalled();
  });

  // Audit S-036 : tout statut reçu fermait la session, un 502 pendant un redémarrage de l'API ou un 429 compris. Seuls
  // 401 et 403 la disent fermée ; sinon l'appel échoue avec l'erreur du renouvellement, et un nouvel essai passe.
  it.each([
    ["une coupure de réseau", new AxiosError("Network Error", "ERR_NETWORK")],
    ["un 502", refused(undefined, 502)],
    ["un 429", refused(undefined, 429)],
  ])(
    "%s pendant le renouvellement garde la session et la copie",
    async (_name, failure) => {
      vi.spyOn(axios, "post").mockRejectedValue(failure);
      await expect(collectionApi.get("c1")).rejects.toBe(failure);
      await settle();
      await settle();
      expect(sessionAccount()).toBe("u1");
      expect(stored.has("snapshot")).toBe(true);
      expect(stored.has("covers")).toBe(true);
      expect(deleteCache).not.toHaveBeenCalled();
      expect(navigation.toLogin).not.toHaveBeenCalled();
    },
  );

  it("un 502 pendant le renouvellement laisse une lecture publique se rejouer sans jeton, session gardée", async () => {
    vi.spyOn(axios, "post").mockRejectedValue(refused(undefined, 502));
    httpForTests.defaults.adapter = (config) =>
      config.headers?.Authorization
        ? Promise.reject(refused(config))
        : Promise.resolve({
            status: 200,
            statusText: "",
            data: { id: "c1" },
            headers: {},
            config,
          });
    await expect(publicApi.collection("c1")).resolves.toEqual({ id: "c1" });
    await settle();
    expect(sessionAccount()).toBe("u1");
    expect(stored.has("snapshot")).toBe(true);
  });
});
