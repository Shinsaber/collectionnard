import axios, {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authApi, collectionApi, httpForTests, navigation } from "./client";
import {
  closeSession,
  getAccessToken,
  openSession,
  sessionAccount,
} from "./session";

// Phase 8, lot 5b : la page n'a plus de jeton au chargement ; si une session est ouverte sur l'appareil, le cookie en
// redonne un avant le premier appel, un onglet à la fois (Web Locks).
describe("session par cookie", () => {
  const original = httpForTests.defaults.adapter;
  let seen: (string | undefined)[] = [];
  const adapter: AxiosAdapter = (config) => {
    seen.push(config.headers?.Authorization as string | undefined);
    return Promise.resolve({
      status: 200,
      statusText: "",
      data: { id: "c1" },
      headers: {},
      config,
    } as AxiosResponse);
  };
  const refreshed = (token: string) => ({
    data: { token, user: { id: "u1" } },
  });

  beforeEach(() => {
    seen = [];
    httpForTests.defaults.adapter = adapter;
    vi.spyOn(navigation, "toLogin").mockImplementation(() => {});
    closeSession();
  });
  afterEach(() => {
    httpForTests.defaults.adapter = original;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    closeSession();
    localStorage.clear();
  });

  it("au chargement, renouvelle une fois par le cookie avant les appels, qui attendent le même jeton", async () => {
    localStorage.setItem("colec-session", "u1");
    const post = vi.spyOn(axios, "post").mockResolvedValue(refreshed("frais"));
    await Promise.all([collectionApi.get("c1"), collectionApi.get("c2")]);
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith("/api/v1/auth/refresh", undefined, {
      headers: { "X-Colec-Client": "1" },
    });
    expect(seen).toEqual(["Bearer frais", "Bearer frais"]);
    expect(getAccessToken()).toBe("frais");
  });

  it("renouvelle sous un verrou partagé par les onglets", async () => {
    localStorage.setItem("colec-session", "u1");
    const request = vi.fn((_name: string, run: () => Promise<unknown>) =>
      run(),
    );
    vi.stubGlobal("navigator", { ...navigator, locks: { request } });
    vi.spyOn(axios, "post").mockResolvedValue(refreshed("frais"));
    await collectionApi.get("c1");
    expect(request).toHaveBeenCalledWith(
      "colec-session-refresh",
      expect.any(Function),
    );
    expect(seen).toEqual(["Bearer frais"]);
  });

  it("sans session sur l'appareil, ni renouvellement ni jeton", async () => {
    const post = vi.spyOn(axios, "post");
    await collectionApi.get("c1");
    expect(post).not.toHaveBeenCalled();
    expect(seen).toEqual([undefined]);
  });

  it("une session refusée par le serveur se ferme ; une coupure de réseau la garde", async () => {
    localStorage.setItem("colec-session", "u1");
    const refused = new AxiosError("401", "ERR_BAD_REQUEST", undefined, null, {
      status: 401,
      statusText: "",
      data: {},
      headers: {},
      config: {} as InternalAxiosRequestConfig,
    } as AxiosResponse);
    vi.spyOn(axios, "post")
      .mockRejectedValueOnce(new AxiosError("Network Error", "ERR_NETWORK"))
      .mockRejectedValueOnce(refused);
    // Audit S-036 : l'appel échoue avec l'erreur du renouvellement, sans partir sans jeton.
    await expect(collectionApi.get("c1")).rejects.toMatchObject({
      code: "ERR_NETWORK",
    });
    expect(sessionAccount()).toBe("u1");
    expect(seen).toEqual([]);
    await collectionApi.get("c1");
    expect(sessionAccount()).toBeNull();
  });

  it("les routes d'authentification sans session ne renouvellent pas ; la déconnexion présente l'en-tête", async () => {
    openSession("jeton", "u1");
    closeSession();
    localStorage.setItem("colec-session", "u1");
    const post = vi.spyOn(axios, "post");
    let logout: InternalAxiosRequestConfig | undefined;
    httpForTests.defaults.adapter = (config) => {
      logout = config;
      return Promise.resolve({
        status: 204,
        statusText: "",
        data: "",
        headers: {},
        config,
      } as AxiosResponse);
    };
    await authApi.logout();
    expect(post).not.toHaveBeenCalled();
    expect(logout?.url).toBe("/auth/logout");
    expect(logout?.data).toBeUndefined();
    expect(logout?.headers["X-Colec-Client"]).toBe("1");
  });
});
