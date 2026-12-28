import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ExternalPlacementLine from "./ExternalPlacementLine.vue";
import { freaksPlan } from "../../../tests/fixtures/freaks-plan";
import { expectAccessible } from "../../../tests/a11y";
import type { ExternalNode } from "@/api/types";

const mountLine = (node?: ExternalNode, busy = false) =>
  mount(ExternalPlacementLine, {
    props: { label: "Œuvre", node, button: "Changer… l'œuvre de Rouge", busy },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });

describe("ExternalPlacementLine", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("nomme l'œuvre, dit si elle est nouvelle et permet d'en changer", async () => {
    const w = mountLine(freaksPlan.nodes[2]);
    expect(w.get('[data-test="placement-name"]').text()).toBe("Rouge");
    expect(w.text()).toContain("Nouveau");
    await w.get("button").trigger("click");
    expect(w.emitted("change")).toHaveLength(1);
    await expectAccessible(w, "ExternalPlacementLine");
  });

  it("le dit quand rien n'est choisi, et attend la fin du calcul", () => {
    const w = mountLine(undefined, true);
    expect(w.text()).toContain("non défini");
    expect(w.get("button").attributes("disabled")).toBeDefined();
    const known = mountLine({ ...freaksPlan.nodes[2]!, status: "unchanged" });
    expect(known.text()).not.toContain("Nouveau");
  });
});
