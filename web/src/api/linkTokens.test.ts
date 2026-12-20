import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  authApi,
  friendLinkApi,
  httpForTests,
  noticeApi,
  sharedApi,
} from "./client";

// Phase 8, lot 5 : le jeton d'un lien public (invitation, partage, lien d'ami, suivi d'un signalement) voyage dans
// l'en-tête X-Token, jamais dans l'adresse d'un appel : le journal d'erreurs de nginx écrit la ligne de requête entière
// quand le serveur échoue, chaîne de requête comprise.
describe("jetons des liens publics", () => {
  const token = "s3cr3t/jeton+lien";
  const original = httpForTests.defaults.adapter;
  let seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = (config) => {
    seen.push(config);
    return Promise.resolve({
      status: 200,
      statusText: "",
      data: { data: [], total: 0 },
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

  it("passent dans l'en-tête X-Token, ni dans le chemin ni dans la requête", async () => {
    await authApi.checkInvitation(token);
    await sharedApi.collection(token);
    await sharedApi.items(token, { page: 2, per_page: 20 });
    await sharedApi.stats(token);
    await friendLinkApi.open(token);
    await noticeApi.status(token);
    expect(seen.map((r) => r.url)).toEqual([
      "/auth/invitation",
      "/share",
      "/share/items",
      "/share/stats",
      "/friend-links",
      "/notices/status",
    ]);
    for (const req of seen) {
      expect(req.headers["X-Token"]).toBe(token);
      expect(JSON.stringify(req.params ?? {})).not.toContain("jeton");
      expect(req.url).not.toContain(encodeURIComponent(token));
    }
    // La pagination du partage reste dans la requête.
    expect(seen[2]!.params).toEqual({ page: 2, per_page: 20 });
  });
});
