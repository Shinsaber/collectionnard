import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import { testRouter } from "../../../tests/router";
import type { NavLink } from "./navigation";
import NavCard from "./NavCard.vue";

const links: NavLink[] = [
  { to: "/items", label: "Catalogue", icon: "catalog" },
  { to: "/stats", label: "Statistiques", icon: "stats" },
];

async function build(dense: boolean) {
  const router = testRouter();
  await router.push("/items/e1");
  return mount(NavCard, {
    props: { links, dense },
    global: { plugins: [router] },
    attachTo: document.body,
  });
}

describe("NavCard", () => {
  it.each([true, false])(
    "une ligne par page, la courante marquée, sous-pages comprises (dense : %s)",
    async (dense) => {
      const w = await build(dense);
      const [items, stats] = w.findAll("a");
      expect(w.findAll("a").map((a) => a.text())).toEqual([
        "Catalogue",
        "Statistiques",
      ]);
      expect(items!.attributes("aria-current")).toBe("page");
      expect(items!.classes()).toContain("bg-tint");
      expect(stats!.attributes("aria-current")).toBeUndefined();
      expect(stats!.classes()).not.toContain("bg-tint");
      await expectAccessible(w, "NavCard");
      w.unmount();
    },
  );

  it("en barre latérale : sans chevron, et 44 px au toucher", async () => {
    const w = await build(true);
    expect(w.find(".pi-angle-right").exists()).toBe(false);
    expect(w.get("a").classes()).toContain("pointer-coarse:min-h-11");
    w.unmount();
    const sheet = await build(false);
    expect(sheet.findAll(".pi-angle-right")).toHaveLength(2);
    sheet.unmount();
  });
});
