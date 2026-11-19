import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMetaTypes } from "@/stores/metaTypes";
import { formOf, type TypeKind } from "@/views/admin/typeKinds";
import type { ItemType } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import TypeIdentityCard from "./TypeIdentityCard.vue";

vi.mock("@/api/client", () => ({ extractApiError: () => ({ message: "" }) }));

const volume = {
  id: "b15",
  name: "Volume",
  attributes_schema: { "x-title": { fr: "Tome", en: "Volume" } },
} as unknown as ItemType;

function mountCard(kind: TypeKind, nameError?: string) {
  const form = formOf();
  return mount(TypeIdentityCard, {
    props: {
      kind,
      form,
      namePlaceholder: "Ex. Volume",
      nameError,
      "onUpdate:form": () => {},
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
const labels = (w: ReturnType<typeof mountCard>) =>
  w.findAll("label").map((l) => l.text());

describe("TypeIdentityCard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    useMetaTypes().itemTypes = [volume];
  });

  it("montre les champs de chaque sorte de type", async () => {
    expect(labels(mountCard("relation"))).toEqual([
      "Identifiant technique (anglais)",
      "Description",
      "Types source",
      "Types cible",
    ]);
    expect(labels(mountCard("collection"))).toContain("Types d'item permis");
    const item = mountCard("item");
    expect(labels(item)).toContain("Ordre d'affichage");
    await flushPromises();
    await expectAccessible(item, "TypeIdentityCard");
  });

  it("saisit le nom dans le formulaire du parent", async () => {
    const w = mountCard("item");
    await w.get('input[placeholder="Ex. Volume"]').setValue("Comic");
    expect(w.props("form").name).toBe("Comic");
  });

  // Audit U-042 : l'erreur du nom est dite sous le champ, qui prend le focus.
  it("dit l'erreur du nom sous le champ et y place le focus", async () => {
    const w = mountCard("item", "Ce nom est déjà pris par un autre type.");
    await flushPromises();
    const name = w.get('input[placeholder="Ex. Volume"]');
    expect(name.attributes("aria-invalid")).toBe("true");
    expect(w.get('[role="alert"]').text()).toBe(
      "Ce nom est déjà pris par un autre type.",
    );
    (w.vm as unknown as { focusName: () => void }).focusName();
    expect(document.activeElement).toBe(name.element);
  });
});
