import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import type { GraphNode } from "@/api/types";
import type { Schema } from "@/lib/schema";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import GraphNodeDialog from "./GraphNodeDialog.vue";

const volumeSchema = fixtures.find((f) => f.name === "Volume")!
  .schema as Schema;

function node(over: Partial<GraphNode> = {}): GraphNode {
  return {
    id: "e0000000-0000-0000-0000-000000000301",
    type: "Volume",
    label: "3. Le Roi",
    depth: 0,
    attributes: {
      isbn: "9782723489003",
      title: { fr: "Le Roi", en: "The King" },
      number: 3,
      images: { front: ["/api/v1/uploads/tome3.jpg"] },
    },
    ...over,
  };
}

async function mountDialog(props: Record<string, unknown> = {}) {
  const w = mount(GraphNodeDialog, {
    props: {
      visible: false,
      node: node(),
      schema: volumeSchema,
      title: "3. Le Roi",
      typeLabel: "Tome",
      ...props,
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

const body = () => document.body;
/** Libellé → valeur de chaque attribut affiché, dans l'ordre. */
const attributes = () =>
  [...body().querySelectorAll(".el-dialog dl > div")].map((d) => [
    d.querySelector("dt")!.textContent!.trim(),
    d.querySelector("dd")!.textContent!.trim(),
  ]);
const button = (text: string) =>
  [...body().querySelectorAll<HTMLButtonElement>(".el-dialog button")].find(
    (b) => b.textContent?.trim() === text,
  )!;

describe("GraphNodeDialog", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("présente le nœud : type, racine, image par défaut et attributs dans l'ordre du schéma", async () => {
    const w = await mountDialog();
    const dialog = body().querySelector(".el-dialog")!;
    expect(dialog.querySelector(".el-dialog__title")!.textContent).toBe(
      "3. Le Roi",
    );
    expect(dialog.querySelector(".el-tag")!.textContent!.trim()).toBe("Tome");
    expect(dialog.textContent).toContain("(racine)");
    const img = dialog.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/v1/uploads/tome3.jpg");
    expect(img.getAttribute("alt")).toBe("3. Le Roi");
    // La galerie donne l'image, elle n'est pas répétée parmi les attributs.
    expect(attributes()).toEqual([
      ["Numéro", "3"],
      ["Titre", "Le Roi"],
      ["ISBN", "9782723489003"],
    ]);
    w.unmount();
  });

  it("hors racine et sans image, n'affiche ni la mention ni d'image ; une valeur vide devient un tiret", async () => {
    const w = await mountDialog({
      node: node({
        depth: 2,
        attributes: { number: 4, subtitle: "", extra: { pages: 2 } },
      }),
      typeLabel: undefined,
    });
    const dialog = body().querySelector(".el-dialog")!;
    expect(dialog.textContent).not.toContain("(racine)");
    expect(dialog.querySelector("img")).toBeNull();
    // Sans nom affiché, le nom du type reçu du graphe.
    expect(dialog.querySelector(".el-tag")!.textContent!.trim()).toBe("Volume");
    expect(attributes()).toEqual([
      ["Numéro", "4"],
      ["Sous-titre", "—"],
      ["extra", '{"pages":2}'],
    ]);
    w.unmount();
  });

  it("liste les relations du nœud, sens compris", async () => {
    const link = { relation: "Contient le tome", title: "Glénat", details: "" };
    const w = await mountDialog({
      links: [
        { ...link, key: "0", outgoing: false, details: "#3" },
        { ...link, key: "1", outgoing: true, title: "Tome 4" },
      ],
    });
    const lines = [
      ...body().querySelectorAll('[data-test="graph-node-links"] li'),
    ].map((li) => li.textContent!.replace(/\s+/g, " ").trim());
    expect(lines).toEqual([
      "Lien vers cette fiche : Contient le tome Glénat · #3",
      "Lien depuis cette fiche : Contient le tome Tome 4",
    ]);
    w.unmount();
  });

  it("ouvre la fiche du nœud, ou se ferme", async () => {
    const w = await mountDialog();
    button("Voir la fiche").click();
    expect(w.emitted("open")).toEqual([
      ["e0000000-0000-0000-0000-000000000301"],
    ]);
    button("Fermer").click();
    expect(w.emitted("update:visible")).toEqual([[false]]);
    w.unmount();
  });
});
