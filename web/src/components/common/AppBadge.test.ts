import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import type { BadgeTone } from "@/lib/badge";
import AppBadge from "./AppBadge.vue";

const build = (props: { tone?: BadgeTone; caps?: boolean } = {}) =>
  mount(AppBadge, {
    props,
    slots: { default: "En retard" },
    attachTo: document.body,
  });

describe("AppBadge", () => {
  it("teintée par défaut, en 12 px", async () => {
    const w = build();
    expect(w.text()).toBe("En retard");
    expect(w.classes()).toEqual(
      expect.arrayContaining(["bg-tint", "text-tint-ink", "text-xs"]),
    );
    await expectAccessible(w, "AppBadge");
    w.unmount();
  });

  it.each<[BadgeTone, string]>([
    ["soft", "text-ink"],
    ["muted", "text-muted"],
    ["accent", "text-accent-ink"],
    ["primary", "text-primary-ink"],
    ["danger", "text-danger"],
  ])("prend la couleur %s", (tone, text) => {
    const w = build({ tone });
    expect(w.classes()).toContain(text);
    expect(w.classes()).not.toContain("bg-tint");
    w.unmount();
  });

  it("en petites capitales", () => {
    const w = build({ caps: true });
    expect(w.classes()).toEqual(
      expect.arrayContaining(["font-mono", "uppercase"]),
    );
    expect(w.classes()).not.toContain("text-xs");
    w.unmount();
  });
});
