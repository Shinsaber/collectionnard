import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { InternalAxiosRequestConfig } from "axios";
import { httpForTests as http, itemApi } from "./client";
import { useLang } from "@/composables/useLang";

describe("langue des appels", () => {
  const original = http.defaults.adapter;
  let seen: InternalAxiosRequestConfig[] = [];
  beforeEach(() => {
    seen = [];
    http.defaults.adapter = (config) => {
      seen.push(config);
      return Promise.resolve({
        data: { data: [], total: 0 },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      });
    };
  });
  afterEach(async () => {
    http.defaults.adapter = original;
    await useLang().setLang("fr");
  });

  it("envoie la langue de l'interface, dans laquelle le serveur trie les titres", async () => {
    await itemApi.list();
    await useLang().setLang("en");
    await itemApi.list();
    expect(seen.map((c) => c.headers["Accept-Language"])).toEqual(["fr", "en"]);
  });
});
