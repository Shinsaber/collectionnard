import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { labelTemplates } from "@/lib/schema";
import SchemaRootCard from "./SchemaRootCard.vue";

type Root = Record<string, unknown>;
const schema = (name: string) =>
  fixtures.find((f) => f.name === name)!.schema as Root;

const ownership = schema("Ownership"); // x-lendable
const wishlist = schema("Wishlist"); // x-reservable
const containsVolume = schema("contains_volume"); // x-completeness
const volume = schema("Volume"); // x-label : trois gabarits

type Props = InstanceType<typeof SchemaRootCard>["$props"];

/** Props tirées d'un schéma réel, comme SchemaBuilder les passe. */
function propsOf(root: Root, over: Partial<Props> = {}) {
  return {
    xLabel: labelTemplates(root).join("\n"),
    title: (root["x-title"] as Record<string, string> | undefined) ?? {},
    description:
      (root["x-description"] as Record<string, string> | undefined) ?? {},
    labels: true,
    completeness: root["x-completeness"] === true,
    lendable: root["x-lendable"] === true,
    reservable: root["x-reservable"] === true,
    unlisted: root["x-unlisted"] === true,
    ...over,
  };
}

// ElInput pose l'`id` du champ natif au montage : un tour de rendu de plus.
async function mountCard(props: ReturnType<typeof propsOf>) {
  const w = mount(SchemaRootCard, {
    props,
    global: { plugins: [ElementPlus] },
  });
  await nextTick();
  return w;
}
type Card = Awaited<ReturnType<typeof mountCard>>;

/** Champ désigné par le texte de son <label for>. */
function field(w: Card, label: string) {
  const l = w.findAll("label").find((x) => x.text().startsWith(label));
  if (!l) throw new Error(`no label « ${label} »`);
  return w.find(`#${l.attributes("for")}`);
}
const inputValue = (w: Card, label: string) =>
  (field(w, label).element as HTMLInputElement).value;
const checkbox = (w: Card, test: string) =>
  w.find(`[data-test="${test}"] input[type="checkbox"]`);

describe("SchemaRootCard", () => {
  it("type de collection : nom et description par langue, prêts et cadeaux, sans composition", async () => {
    const w = await mountCard(propsOf(ownership, { showLendable: true }));
    expect(inputValue(w, "Nom affiché (FR)")).toBe("Possession");
    expect(inputValue(w, "Nom affiché (EN)")).toBe("Ownership");
    expect(inputValue(w, "Description (FR)")).toBe(
      "Items possédés physiquement",
    );
    expect(
      (checkbox(w, "x-lendable").element as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (checkbox(w, "x-reservable").element as HTMLInputElement).checked,
    ).toBe(false);
    expect(w.find('[data-test="x-completeness"]').exists()).toBe(false);
  });

  it("type de relation : la case de composition seule, sans prêts ni cadeaux", async () => {
    const w = await mountCard(
      propsOf(containsVolume, { showCompleteness: true }),
    );
    expect(
      (checkbox(w, "x-completeness").element as HTMLInputElement).checked,
    ).toBe(true);
    expect(w.find('[data-test="x-lendable"]').exists()).toBe(false);
    expect(w.find('[data-test="x-reservable"]').exists()).toBe(false);
  });

  it("sans la saisie par langue, ne garde que le gabarit du libellé", async () => {
    const w = await mountCard(propsOf(volume, { labels: false }));
    expect(
      w.findAll("label").some((l) => l.text().startsWith("Nom affiché")),
    ).toBe(false);
    expect(inputValue(w, "Libellé des instances")).toBe(
      "{number}. {title}\n{title}\n#{number}",
    );
    expect(w.find('[data-test="x-completeness"]').exists()).toBe(false);
    expect(w.find('[data-test="x-lendable"]').exists()).toBe(false);
  });

  it("émet le gabarit x-label saisi", async () => {
    const w = await mountCard(propsOf(volume));
    await field(w, "Libellé des instances").setValue("{title} ({number})");
    expect(w.emitted("update:xLabel")).toEqual([["{title} ({number})"]]);
  });

  it("émet le nom complet par langue, langues hors registre conservées", async () => {
    const title = { fr: "Possession", en: "Ownership", de: "Besitz" };
    const w = await mountCard(propsOf(ownership, { title }));
    await field(w, "Nom affiché (EN)").setValue("Owned");
    expect(w.emitted("update:title")).toEqual([
      [{ fr: "Possession", en: "Owned", de: "Besitz" }],
    ]);
    expect(title.en).toBe("Ownership");
  });

  it("retire la langue d'une description vidée", async () => {
    const w = await mountCard(propsOf(wishlist));
    await field(w, "Description (EN)").setValue("");
    expect(w.emitted("update:description")).toEqual([
      [{ fr: "Items souhaités" }],
    ]);
    expect(w.emitted("update:title")).toBeUndefined();
  });

  it("type d'item : la case « masqué par défaut » (x-unlisted), à cocher ou décocher", async () => {
    const w = await mountCard(propsOf(volume, { showUnlisted: true }));
    const box = checkbox(w, "x-unlisted");
    expect((box.element as HTMLInputElement).checked).toBe(true);
    await box.setValue(false);
    expect(w.emitted("update:unlisted")).toEqual([[false]]);
    const other = await mountCard(propsOf(ownership, { showLendable: true }));
    expect(other.find('[data-test="x-unlisted"]').exists()).toBe(false);
  });

  it("émet chaque case cochée ou décochée", async () => {
    const w = await mountCard(
      propsOf(wishlist, { showLendable: true, showCompleteness: true }),
    );
    await checkbox(w, "x-lendable").setValue(true);
    await checkbox(w, "x-reservable").setValue(false);
    await checkbox(w, "x-completeness").setValue(true);
    expect(w.emitted("update:lendable")).toEqual([[true]]);
    expect(w.emitted("update:reservable")).toEqual([[false]]);
    expect(w.emitted("update:completeness")).toEqual([[true]]);
  });
});

// Audit C-008 : rang des relations (x-sort), saisi pour un type de relation parmi ses champs numériques.
describe("SchemaRootCard — x-sort", () => {
  const includesEpisode = schema("includes_episode"); // x-sort ["disc", "track"]
  const options = [
    { value: "disc", label: "Disque" },
    { value: "track", label: "Piste" },
  ];

  it("propose les champs numériques, dans l'ordre choisi, et émet la liste", async () => {
    const w = await mountCard(
      propsOf(includesEpisode, {
        showSort: true,
        sort: includesEpisode["x-sort"] as string[],
        sortOptions: options,
      }),
    );
    const select = w.find('[data-test="x-sort"]').findComponent({
      name: "ElSelect",
    });
    expect(select.props("modelValue")).toEqual(["disc", "track"]);
    expect(select.props("multipleLimit")).toBe(3);
    select.vm.$emit("update:modelValue", ["track", "disc"]);
    expect(w.emitted("update:sort")).toEqual([[["track", "disc"]]]);
  });

  it("n'apparaît pas hors des types de relation", async () => {
    const w = await mountCard(propsOf(schema("Ownership")));
    expect(w.find('[data-test="x-sort"]').exists()).toBe(false);
  });
});
