import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import GraphCard from "./GraphCard.vue";

const node = { id: "p", type: "Person", label: "", attributes: {}, depth: 1 };

describe("GraphCard", () => {
  it("dit le titre, le type, le rang et ce que précise la relation", async () => {
    const w = mount(GraphCard, {
      props: {
        node,
        title: "Akira Toriyama",
        typeName: "Personne",
        rank: "#1.2",
        details: "Rôles Auteur",
      },
      attachTo: document.body,
    });
    expect(w.element.tagName).toBe("BUTTON");
    for (const text of ["Akira Toriyama", "#1.2 Personne", "Rôles Auteur"])
      expect(w.text()).toContain(text);
    await expectAccessible(w, "GraphCard");
    w.unmount();
  });

  it("montre l'item de départ en grand, sans rang ni précision", () => {
    const w = mount(GraphCard, {
      props: {
        node,
        title: "Akira Toriyama",
        typeName: "Personne",
        root: true,
      },
    });
    expect(w.classes()).toContain("ring-accent");
    expect(w.text()).not.toContain("#");
    expect(w.get<HTMLElement>("div").element.style.width).toBe("96px");
  });
});
