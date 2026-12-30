import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import { testRouter } from "../../../tests/router";
import ItemTitle from "./ItemTitle.vue";

const mountTitle = (props: { label: string; type?: string; to?: string }) =>
  mount(ItemTitle, {
    props,
    global: { plugins: [testRouter()] },
    attachTo: document.body,
  });

describe("ItemTitle", () => {
  // Retour du 2026-12-30 : hors du lien, le type s'écartait du titre au toucher (cible de 44 px).
  it("tient le titre puis le type dans un seul lien", async () => {
    const w = mountTitle({
      label: "Métro 2033",
      type: "Roman",
      to: "/items/1",
    });
    expect(w.get("a").attributes("href")).toBe("/items/1");
    expect(w.findAll("a > span").map((s) => s.text())).toEqual([
      "Métro 2033",
      "Roman",
    ]);
    await expectAccessible(w, "ItemTitle");
    w.unmount();
  });

  it("sans adresse, ni lien ni cible ; sans type, le titre seul", () => {
    const w = mountTitle({ label: "Métro 2033" });
    expect(w.find("a").exists()).toBe(false);
    expect(w.classes()).not.toContain("pointer-coarse:min-h-11");
    expect(w.findAll("span").map((s) => s.text())).toEqual(["Métro 2033"]);
    w.unmount();
  });
});
