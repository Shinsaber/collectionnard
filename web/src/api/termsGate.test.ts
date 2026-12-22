import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectionApi, httpForTests, termsGate } from "./client";
import { closeSession, getAccessToken, openSession } from "./session";

// Audit S-026 : le serveur refuse les écritures d'un membre qui n'a pas accepté la dernière version des conditions
// (403 `terms_pending`), même depuis un onglet resté ouvert pendant la publication. Le client prévient le routeur, qui
// mène à l'écran d'acceptation ; la session reste ouverte et l'erreur va à l'appelant.

function forbidden(code: string) {
  const adapter: AxiosAdapter = (config: InternalAxiosRequestConfig) => {
    const response = {
      status: 403,
      statusText: "",
      data: { error: code, message: "" },
      headers: {},
      config,
    } as AxiosResponse;
    return Promise.reject(
      new AxiosError("refusé", "ERR_BAD_REQUEST", config, null, response),
    );
  };
  return adapter;
}

describe("conditions d'utilisation à accepter", () => {
  const original = httpForTests.defaults.adapter;
  const onPending = vi.fn();

  beforeEach(() => {
    onPending.mockReset();
    vi.spyOn(termsGate, "onPending").mockImplementation(onPending);
    openSession("jeton", "u1");
  });

  afterEach(() => {
    httpForTests.defaults.adapter = original;
    vi.restoreAllMocks();
    closeSession();
  });

  it("un 403 `terms_pending` prévient le routeur et rend l'erreur à l'appelant", async () => {
    httpForTests.defaults.adapter = forbidden("terms_pending");
    await expect(
      collectionApi.create({ name: "Mes BD", collection_type_id: "t1" }),
    ).rejects.toMatchObject({ response: { status: 403 } });
    expect(onPending).toHaveBeenCalledOnce();
    // La session n'est pas fermée : le membre accepte, puis reprend.
    expect(getAccessToken()).toBe("jeton");
  });

  it("un autre 403 ne mène nulle part", async () => {
    httpForTests.defaults.adapter = forbidden("forbidden");
    await expect(
      collectionApi.create({ name: "Mes BD", collection_type_id: "t1" }),
    ).rejects.toMatchObject({ response: { status: 403 } });
    expect(onPending).not.toHaveBeenCalled();
  });
});
