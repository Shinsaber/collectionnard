import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConnectorInfo } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm, confirmMessage } from "../../../tests/messageBox";
import ExternalConnectorPicker from "./ExternalConnectorPicker.vue";

function mountPicker(dirty = false, busy = false) {
  return mount(ExternalConnectorPicker, {
    props: {
      connectors: [{ id: "bd-manga" }, { id: "music" }] as ConnectorInfo[],
      modelValue: "bd-manga",
      dirty,
      busy,
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
type Picker = ReturnType<typeof mountPicker>;
const radio = (w: Picker, id: string) =>
  w.get<HTMLInputElement>(`input[value="${id}"]`);

describe("ExternalConnectorPicker", () => {
  afterEach(() => (document.body.innerHTML = ""));

  it("change de source sans question tant que rien n'est choisi", async () => {
    const w = mountPicker();
    await expectAccessible(w, "ExternalConnectorPicker");
    expect(radio(w, "bd-manga").element.checked).toBe(true);
    await radio(w, "music").setValue();
    await flushPromises();
    expect(confirmMessage()).toBeNull();
    expect(w.emitted("update:modelValue")).toEqual([["music"]]);
  });

  // Audit Q-055 : changer de source pendant l'aperçu l'affichait avec les textes de la nouvelle.
  it("ne se change pas pendant un calcul", async () => {
    const w = mountPicker(false, true);
    expect(w.get("fieldset").attributes("disabled")).toBeDefined();
    await expectAccessible(w, "ExternalConnectorPicker occupé");
  });

  // Audit U-060 : une pastille touchée perdait recherche, sélection et corrections sans prévenir.
  it("demande avant de perdre un choix, et garde la source sur un refus", async () => {
    const w = mountPicker(true);
    await radio(w, "music").setValue();
    await answerConfirm(false);
    await vi.waitFor(() =>
      expect(radio(w, "bd-manga").element.checked).toBe(true),
    );
    expect(w.emitted("update:modelValue")).toBeUndefined();

    await radio(w, "music").setValue();
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.emitted("update:modelValue")).toEqual([["music"]]),
    );
  });
});
