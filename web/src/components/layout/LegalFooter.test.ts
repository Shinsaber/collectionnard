import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";
import LegalFooter from "./LegalFooter.vue";

enableAutoUnmount(afterEach);

describe("LegalFooter", () => {
  it("mène aux quatre textes légaux de toute page", async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    await router.push("/items");
    const wrapper = mount(LegalFooter, {
      global: { plugins: [router] },
      attachTo: document.body,
    });
    const links = wrapper.findAll("a");
    expect(links.map((a) => a.attributes("href"))).toEqual([
      "/legal/notice",
      "/legal/terms",
      "/legal/privacy",
      "/legal/sources",
    ]);
    expect(links.map((a) => a.text())).toEqual([
      "Mentions légales",
      "Conditions d'utilisation",
      "Confidentialité",
      "Sources et licences",
    ]);
    expect(wrapper.get("nav").attributes("aria-label")).toBe(
      "Informations légales",
    );
    await links[2]!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/legal/privacy");
    await expectAccessible(wrapper, "LegalFooter");
  });
});
