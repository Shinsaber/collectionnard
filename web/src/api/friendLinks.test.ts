import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { friendLinkApi, httpForTests } from "./client";

// Audit S-010 : le jeton d'un lien d'ami ne va jamais dans le chemin d'une requête, que les journaux
// (nginx, serveur) gardent ; il voyage dans la chaîne de requête ou dans le corps.
describe("friendLinkApi — jeton hors du chemin", () => {
  const token = "s3cr3t/jeton+ami";
  const original = httpForTests.defaults.adapter;
  let seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = (config) => {
    seen.push(config);
    return Promise.resolve({
      status: 200,
      statusText: "",
      data: { id: "l1" },
      headers: {},
      config,
    });
  };

  beforeEach(() => {
    seen = [];
    httpForTests.defaults.adapter = adapter;
  });
  afterEach(() => {
    httpForTests.defaults.adapter = original;
  });

  it("ouvre un lien : GET /friend-links?token=…", async () => {
    await friendLinkApi.open(token);
    expect(seen).toHaveLength(1);
    const req = seen[0]!;
    expect(req.method).toBe("get");
    expect(req.url).toBe("/friend-links");
    expect(req.params).toEqual({ token });
  });

  it("accepte un lien : POST /friend-links/accept, jeton dans le corps", async () => {
    await friendLinkApi.accept(token);
    expect(seen).toHaveLength(1);
    const req = seen[0]!;
    expect(req.method).toBe("post");
    expect(req.url).toBe("/friend-links/accept");
    expect(req.params).toBeUndefined();
    expect(JSON.parse(req.data as string)).toEqual({ token });
  });

  it("aucun chemin ne porte le jeton, même encodé", async () => {
    await friendLinkApi.open(token);
    await friendLinkApi.accept(token);
    for (const req of seen) {
      expect(req.url).not.toContain(token);
      expect(req.url).not.toContain(encodeURIComponent(token));
    }
  });
});
