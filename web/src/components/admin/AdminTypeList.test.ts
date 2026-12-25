import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { i18n } from "@/i18n";
import { typeTitle } from "@/lib/schema";
import { schemaSummary } from "@/views/admin/typeSummary";
import AdminTypeList, { type AdminTypeRow } from "./AdminTypeList.vue";

const BASE = "/admin/item-types";

function row(name: string, order?: number): AdminTypeRow {
  const f = fixtures.find((x) => x.name === name)!;
  const schema = f.schema as Record<string, unknown>;
  return {
    id: f.id,
    title: typeTitle({ name, attributes_schema: schema }, "fr"),
    name,
    description: `Description de ${name}`,
    order,
    ...schemaSummary(schema, "fr", (k, n) => i18n.global.t(k, n)),
  };
}

async function mountList(rows: AdminTypeRow[], path = BASE) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/:any(.*)*",
        component: defineComponent({ template: "<div />" }),
      },
    ],
  });
  await router.push(path);
  const w = mount(AdminTypeList, {
    props: {
      rows,
      loading: false,
      basePath: BASE,
      summaryLabel: "Champs du schéma",
    },
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return { w, router };
}

/** Libellés des colonnes déclarées (jsdom ne dessine pas l'en-tête d'ElTable). */
function columns(w: Awaited<ReturnType<typeof mountList>>["w"]): string[] {
  return w
    .findAllComponents({ name: "ElTableColumn" })
    .map((c) => String(c.props("label") ?? ""));
}

const volume = () => row("Volume", 30);
const edition = () => row("Edition", 20);

describe("AdminTypeList", () => {
  it("affiche chaque type : nom affiché, identifiant, description et champs du schéma", async () => {
    const { w } = await mountList([edition(), volume()]);
    expect(columns(w)).toEqual([
      "Ordre",
      "Type",
      "Description",
      "Champs du schéma",
      "",
    ]);
    const text = w.text();
    expect(text).toContain("Tome");
    expect(text).toContain("Volume");
    expect(text).toContain("Description de Volume");
    expect(volume().countLabel).toBe("16 champs");
    expect(text).toContain(`16 champs : ${volume().summary}`);
    expect(volume().summary).toMatch(/^Numéro, Titre, Sous-titre, Variante, /);
    // Cartes mobiles : liens vers l'éditeur, numéro d'ordre en tête.
    const cards = w.findAll("ul a");
    expect(cards.map((a) => a.attributes("href"))).toEqual([
      `${BASE}/${edition().id}`,
      `${BASE}/${volume().id}`,
    ]);
    expect(cards[1]!.text()).toContain("#30");
  });

  it("n'affiche pas de colonne « Ordre » pour les sortes qui n'en ont pas", async () => {
    const { w } = await mountList([row("Ownership"), row("Wishlist")]);
    expect(columns(w)).not.toContain("Ordre");
    expect(w.find("ul").text()).not.toContain("#");
    expect(w.text()).toContain("Possession");
  });

  it("demande la suppression d'un type au parent sans ouvrir l'éditeur", async () => {
    const { w, router } = await mountList([edition(), volume()]);
    await w.find('button[aria-label="Supprimer : Tome"]').trigger("click");
    await flushPromises();
    expect(w.emitted("remove")).toEqual([[volume()]]);
    expect(router.currentRoute.value.path).toBe(BASE);
  });

  it("ouvre l'éditeur du type par son bouton « Modifier » ou un clic sur la ligne", async () => {
    const { w, router } = await mountList([edition(), volume()]);
    await w.find('button[aria-label="Modifier : Tome"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`${BASE}/${volume().id}`);

    w.findComponent({ name: "ElTable" }).vm.$emit("row-click", edition());
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`${BASE}/${edition().id}`);
    expect(w.emitted("remove")).toBeUndefined();
  });

  it("sans type, n'affiche ni ligne ni carte", async () => {
    const { w } = await mountList([]);
    expect(w.findAll(".el-table__row")).toHaveLength(0);
    expect(w.findAll("ul li")).toHaveLength(0);
  });
});

// Audit U-029 : l'éditeur ramenait toujours à la première page de la liste.
describe("AdminTypeList — page d'origine", () => {
  it("passe la page de la liste à l'éditeur", async () => {
    const { w } = await mountList([volume()], `${BASE}?page=3`);
    const links = w.findAll(`a[href^="${BASE}/"]`);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links)
      expect(link.attributes("href")).toMatch(/\?from=3$/);
    const { w: first } = await mountList([volume()]);
    expect(first.find(`a[href^="${BASE}/"]`).attributes("href")).not.toContain(
      "from",
    );
  });
});
