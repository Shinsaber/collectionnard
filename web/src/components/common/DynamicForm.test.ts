import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, {
  ElInput,
  ElMessage,
  ElSelect,
  ElSlider,
} from "element-plus";
import { describe, expect, it } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";
import mainCss from "@/assets/main.css?raw";
import DynamicForm from "./DynamicForm.vue";
import I18nTextField from "./I18nTextField.vue";
import ImageGalleryField from "./ImageGalleryField.vue";

type Schema = Record<string, unknown>;

const serieSchema = fixtures.find((f) => f.name === "Series")!.schema as Schema;

function mountForm(schema: Schema, modelValue: Record<string, unknown> = {}) {
  return mount(DynamicForm, {
    props: { schema, modelValue },
    global: { plugins: [ElementPlus] },
  });
}

/** Dernière valeur émise par `update:modelValue`. */
function lastEmitted(w: ReturnType<typeof mountForm>): unknown {
  const events = w.emitted("update:modelValue")!;
  return events[events.length - 1]![0];
}

function labels(wrapper: ReturnType<typeof mountForm>): string[] {
  return wrapper.findAll('label[id$="-label"]').map((l) =>
    l
      .text()
      .replace(/\s*\*$/, "")
      .trim(),
  );
}

describe("DynamicForm", () => {
  it("rend les champs du schéma Series avec les libellés x-labels (fr) et les widgets", () => {
    const w = mountForm(serieSchema);

    expect(labels(w)).toEqual([
      "Titre",
      "Description",
      "Année de début",
      "Année de fin",
      "État",
      "Titre original",
      "Pays d'origine",
      "Langue originale",
      "Genres",
      "Saisons",
      "Épisodes",
      "Images",
      "Liens",
      "Identifiants externes",
      "Sources",
    ]);
    // titre est requis → astérisque
    const titre = w.findAll('label[id$="-label"]')[0]!;
    expect(titre.find('span[aria-hidden="true"]').text()).toBe("*");
    // titre et description : widget i18n-text → deux zones de texte FR / EN chacun ; identifiants et
    // sources : JSON ; pays : liste de valeurs
    expect(w.findAll("textarea")).toHaveLength(6);
    // images : galerie avec les 3 catégories déclarées dans x-image-categories (dans l'ordre de
    // l'objet, celui que PostgreSQL rend : les clés d'un JSONB sont triées)
    const cats = w
      .findAll('input[type="file"]')
      .map((i) => i.attributes("aria-label"));
    // Nommées par leur libellé (audit C-021), plus par leur clé.
    expect([...cats].sort()).toEqual([
      "Fichier image pour Affiche",
      "Fichier image pour Bannière",
      "Fichier image pour Capture d'écran",
    ]);
  });

  it("texte multilingue : un onglet par langue, ● si renseignée, une seule zone visible", async () => {
    const w = mountForm(serieSchema, {
      title: { fr: "Un professeur de chimie…" },
    });
    const tabs = w.findAll('[role="tab"]').slice(0, 2);
    expect(tabs.map((b) => b.text())).toEqual(["● fr renseigné", "○ en vide"]);
    expect(tabs[0]!.attributes("aria-selected")).toBe("true");
    const panels = w.findAll('[role="tabpanel"]');
    expect(panels[0]!.attributes("style") ?? "").not.toContain("display: none");
    expect(panels[1]!.attributes("style")).toContain("display: none");

    await tabs[1]!.trigger("click");
    expect(tabs[1]!.attributes("aria-selected")).toBe("true");
    expect(panels[1]!.attributes("style") ?? "").not.toContain("display: none");
    expect(panels[0]!.attributes("style")).toContain("display: none");
  });

  it("respecte x-order puis ajoute les clés restantes", () => {
    const w = mountForm({
      type: "object",
      "x-order": ["b", "a"],
      properties: {
        a: { type: "string" },
        b: { type: "string" },
        c_long_name: { type: "string" },
      },
    });
    expect(labels(w)).toEqual(["B", "A", "C Long Name"]);
  });

  it("choisit le widget selon le type : enum → Select, min+max → Slider, texte → InputText", () => {
    const w = mountForm({
      type: "object",
      properties: {
        kind: { type: "string", enum: ["TV", "web"] },
        note: { type: "integer", minimum: 0, maximum: 10 },
        name: { type: "string" },
      },
    });
    expect(w.findComponent(ElSelect).exists()).toBe(true);
    expect(w.findComponent(ElSlider).exists()).toBe(true);
    expect(w.findComponent(ElInput).exists()).toBe(true);
  });

  it("émet update:modelValue en fusionnant la valeur modifiée", async () => {
    const w = mountForm(
      { type: "object", properties: { titre: { type: "string" } } },
      { titre: "Avant", autre: 1 },
    );
    await w.findComponent(ElInput).vm.$emit("update:modelValue", "Après");
    const emitted = w.emitted("update:modelValue");
    expect(emitted).toBeTruthy();
    expect(emitted![0]![0]).toEqual({ titre: "Après", autre: 1 });
  });

  it("validate() signale les champs requis manquants et les URL invalides", async () => {
    const w = mountForm(
      {
        type: "object",
        required: ["titre"],
        properties: {
          titre: { type: "string" },
          site: { type: "string", format: "uri" },
        },
      },
      { site: "pas une url" },
    );
    const vm = w.vm as unknown as {
      validate: () => boolean;
      setErrors: (e: Record<string, string>) => void;
    };
    expect(vm.validate()).toBe(false);
    await w.vm.$nextTick();
    const texts = w.text();
    expect(texts).toContain("Ce champ est requis");
    expect(texts).toContain("URL invalide");

    await w.setProps({
      modelValue: { titre: "Ok", site: "https://example.org" },
    });
    expect(vm.validate()).toBe(true);

    vm.setErrors({ titre: "déjà pris" });
    await w.vm.$nextTick();
    expect(w.text()).toContain("déjà pris");
  });

  it("vérifie un motif à la sortie du champ, puis à chaque saisie ; signale un JSON invalide", async () => {
    const w = mountForm(
      {
        type: "object",
        properties: {
          code: {
            type: "string",
            pattern: "^[0-9]{3}$",
            "x-help": {
              fr: "Trois chiffres. Au dos du livre",
              en: "Three digits",
            },
          },
          ids: {
            type: "object",
            additionalProperties: false,
            properties: { wd: { type: "string", pattern: "^Q[0-9]+$" } },
          },
        },
      },
      { code: "12a" },
    );
    const code = w.find("input");
    expect(w.text()).not.toContain("Format attendu");
    await code.trigger("focus");
    await code.trigger("blur");
    expect(w.text()).toContain("Format attendu : Trois chiffres");
    // L'erreur ne reprend que la première phrase de l'aide (version 1.0, lot 8b).
    expect(w.get('[role="alert"]').text()).not.toContain("Au dos");
    // Version 1.0, lot 8 : l'aide (x-help) est sous le champ, que son contrôle désigne.
    const hint = w.get('[data-test="field-help"]').element.parentElement!;
    expect(hint.textContent).toContain("Trois chiffres");
    expect(code.attributes("aria-describedby")).toContain(hint.id);
    // En erreur : revérifié à chaque saisie, le message disparaît dès que la valeur convient.
    await code.setValue("123");
    expect(w.text()).not.toContain("Format attendu");

    const json = w.find("textarea");
    await json.setValue('{"wd": ');
    expect(w.text()).toContain("JSON invalide");
    expect((json.element as HTMLTextAreaElement).value).toBe('{"wd": '); // saisie gardée
    expect(
      w.emitted("update:modelValue")!.some((e) => "ids" in (e[0] as object)),
    ).toBe(false);
    await json.setValue('{"wd": "x"}');
    expect(w.text()).toContain("wd : Format attendu : ^Q[0-9]+$");

    const vm = w.vm as unknown as { validate: () => boolean };
    await w.setProps({ modelValue: { code: "123", ids: { wd: "Q1" } } });
    await json.setValue('{"wd": "Q1"}');
    expect(vm.validate()).toBe(true);
  });

  it("champ liens : ajoute, vérifie l'adresse et retire une ligne", async () => {
    const publisher = fixtures.find((f) => f.name === "Publisher")!
      .schema as Schema;
    const w = mountForm(publisher, {
      name: "Nintendo",
      links: [
        { label: "Wikipédia", url: "https://fr.wikipedia.org/wiki/Nintendo" },
      ],
    });
    expect(w.findAll('[data-test="link-row"]')).toHaveLength(1);
    const add = w
      .findAll("button")
      .find((b) => b.text() === "Ajouter un lien")!;
    await add.trigger("click");
    const added = lastEmitted(w) as Record<string, unknown>;
    expect(added.links).toEqual([
      { label: "Wikipédia", url: "https://fr.wikipedia.org/wiki/Nintendo" },
      { url: "" },
    ]);

    // Adresse invalide : signalée avant l'envoi, avec la ligne concernée.
    await w.setProps({
      modelValue: { name: "Nintendo", links: [{ url: "nintendo.com" }] },
    });
    const vm = w.vm as unknown as { validate: () => boolean };
    expect(vm.validate()).toBe(false);
    await w.vm.$nextTick();
    expect(w.text()).toContain("1.url : URL invalide");

    // Retirer le dernier lien : champ absent (pas de tableau vide).
    await w.find('[aria-label="Retirer le lien 1"]').trigger("click");
    expect((lastEmitted(w) as Record<string, unknown>).links).toBe(undefined);
  });

  // Audit U-020 : un curseur vide affichait sa borne basse, et ne revenait plus à « non renseigné ».
  it("curseur : une valeur absente se montre absente, « Effacer » la retire d'un champ facultatif", async () => {
    const w = mountForm({
      type: "object",
      required: ["progress"],
      "x-order": ["priority", "progress"],
      properties: {
        priority: { type: "integer", minimum: 1, maximum: 5 },
        progress: { type: "integer", minimum: 0, maximum: 100 },
      },
    });
    const [priority] = w.findAll("output");
    expect(priority!.text()).toBe("—");
    expect(w.findAllComponents(ElSlider)[0]!.classes()).toContain("opacity-50");
    expect(w.find('[role="slider"]').attributes("aria-valuetext")).toBe(
      "Non renseigné",
    );
    expect(w.find('[data-test="clear-priority"]').exists()).toBe(false);

    await w.setProps({ modelValue: { priority: 1, progress: 30 } });
    expect(priority!.text()).toBe("1");
    expect(w.findAllComponents(ElSlider)[0]!.classes()).not.toContain(
      "opacity-50",
    );
    // Requis : on ne l'efface pas.
    expect(w.find('[data-test="clear-progress"]').exists()).toBe(false);
    await w.get('[data-test="clear-priority"]').trigger("click");
    expect(lastEmitted(w)).toEqual({ priority: undefined, progress: 30 });
  });

  // Audit U-017 : une galerie qui envoie une image retient le formulaire.
  it("relaie l'envoi d'une image en cours, et refuse validate() tant qu'il dure", async () => {
    const w = mountForm({
      type: "object",
      properties: {
        images: {
          type: "object",
          "x-widget": "image-gallery",
          "x-image-categories": { cover: { ratio: "2/3" } },
        },
      },
    });
    const vm = w.vm as unknown as { validate: () => boolean };
    await w.findComponent(ImageGalleryField).vm.$emit("busy", true);
    expect(w.emitted("busy")).toEqual([[true]]);
    expect(vm.validate()).toBe(false);
    expect(document.body.textContent).toContain("Une image s'envoie encore");

    await w.findComponent(ImageGalleryField).vm.$emit("busy", false);
    expect(w.emitted("busy")).toEqual([[true], [false]]);
    expect(vm.validate()).toBe(true);
    ElMessage.closeAll();
  });

  // Audit U-016 : un champ en erreur s'annonçait comme un champ normal, et un envoi refusé ne menait nulle part.
  it("relie l'erreur à son champ, marque requis et invalide, et place le focus sur le premier en erreur", async () => {
    const w = mount(DynamicForm, {
      props: {
        schema: {
          type: "object",
          "x-order": ["title", "kind", "count", "note"],
          required: ["title", "kind", "count"],
          properties: {
            title: { type: "string" },
            kind: { type: "string", enum: ["tv", "web"] },
            count: { type: "integer" },
            note: { type: "string" },
          },
        },
        modelValue: {},
      },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    const control = (name: string) => w.get(`input[id$="-${name}"]`);
    const required = ["title", "kind", "count"];
    for (const name of required)
      expect(control(name).attributes("aria-required")).toBe("true");
    expect(control("note").attributes("aria-required")).toBeUndefined();
    expect(control("title").attributes("aria-invalid")).toBeUndefined();

    const vm = w.vm as unknown as { validate: () => boolean };
    expect(vm.validate()).toBe(false);
    await flushPromises();
    for (const name of required) {
      const input = control(name);
      expect(input.attributes("aria-invalid")).toBe("true");
      const message = document.getElementById(
        input.attributes("aria-describedby") ?? "",
      );
      expect(message?.textContent).toContain("Ce champ est requis");
    }
    expect(document.activeElement).toBe(control("title").element);
    await expectAccessible(w, "DynamicForm");

    // Le titre rempli : le focus va au premier champ qui reste en erreur.
    await w.setProps({ modelValue: { title: "Breaking Bad" } });
    expect(vm.validate()).toBe(false);
    await flushPromises();
    expect(control("title").attributes("aria-invalid")).toBeUndefined();
    expect(document.activeElement).toBe(control("kind").element);
    w.unmount();
  });

  // Audit U-016 : Element Plus ne colore un champ en erreur que dans un ElFormItem, que DynamicForm n'emploie pas.
  it("main.css colore le contour des champs marqués en erreur", () => {
    for (const selector of [
      ".el-input.is-error .el-input__wrapper",
      ".el-input-number.is-error .el-input__wrapper",
      ".el-select.is-error .el-select__wrapper",
      ".el-textarea.is-error .el-textarea__inner",
    ])
      expect(mainCss).toContain(selector);
  });

  // Audit U-053 : un champ JSON se saisissait sans exemple, et son erreur ne disait pas où.
  it("champ JSON : vide sans valeur, exemple relié, position de l'erreur", async () => {
    const w = mountForm(serieSchema);
    await flushPromises();
    const json = w.get<HTMLTextAreaElement>('textarea[id$="-external_ids"]');
    expect(json.element.value).toBe("");
    const hint = () =>
      (json.attributes("aria-describedby") ?? "")
        .split(" ")
        .map((id) => w.find(`[id="${id}"]`).text())
        .join(" | ");
    expect(hint()).toBe(
      'Exemple : {"bnf_ark":"…","imdb":"…","tvmaze":"…","wikidata":"…"}',
    );
    await json.setValue('{"wikidata" "Q1"}');
    expect(hint()).toBe(
      'JSON invalide (ligne 1, colonne 13) | Exemple : {"bnf_ark":"…","imdb":"…","tvmaze":"…","wikidata":"…"}',
    );
    expect(json.attributes("aria-invalid")).toBe("true");
  });

  // Audit U-054 : les EAN et ISBN ouvraient le clavier alphabétique du téléphone.
  it("ouvre le pavé numérique pour un identifiant en chiffres seuls", async () => {
    const volume = fixtures.find((f) => f.name === "Volume")!.schema as Schema;
    const w = mountForm(volume);
    const serie = mountForm(serieSchema);
    await flushPromises();
    expect(w.get('input[id$="-isbn"]').attributes("inputmode")).toBe("numeric");
    expect(
      serie.get('input[id$="-original_title"]').attributes("inputmode"),
    ).toBeUndefined();
  });

  it("dit sous la quatrième de couverture qu'elle est hors de la licence, reliée à ses zones (lot M6)", async () => {
    const volume = fixtures.find((f) => f.name === "Volume")!.schema as Schema;
    const w = mount(DynamicForm, {
      props: { schema: volume, modelValue: {} },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    const zones = w.findAll('textarea[id*="-back_cover-"]');
    expect(zones.length).toBeGreaterThan(1);
    for (const zone of zones) {
      const id = zone.attributes("aria-describedby")!;
      expect(w.get(`[id="${id}"]`).text()).toBe(
        "Texte de l'éditeur, hors de la licence du catalogue",
      );
    }
    // Le titre, texte des membres, n'a pas la mention.
    expect(
      w.get('textarea[id$="-title-fr"]').attributes("aria-describedby"),
    ).toBeUndefined();
    await expectAccessible(w, "DynamicForm (Tome)");
    w.unmount();
  });

  it("met le texte lu dans un autre champ au texte d'un éditeur, à la suite de ce qu'il contient (lot M6)", async () => {
    const volume = fixtures.find((f) => f.name === "Volume")!.schema as Schema;
    const w = mountForm(volume, { back_cover: { fr: "Début." } });
    await flushPromises();
    const title = w
      .findAllComponents(I18nTextField)
      .find((f) => f.props("id").endsWith("-title"))!;
    expect(title.props("publisherField")).toBe("Quatrième de couverture");
    title.vm.$emit("to-publisher", "fr", "Texte lu.");
    title.vm.$emit("to-publisher", "en", "Read text.");
    expect(w.emitted("update:modelValue")).toEqual([
      [{ back_cover: { fr: "Début.\n\nTexte lu." } }],
      [{ back_cover: { fr: "Début.", en: "Read text." } }],
    ]);
  });
  it("affiche un message quand le schéma n'a aucun attribut", () => {
    const w = mountForm({ type: "object" });
    expect(w.text()).toContain("Aucun attribut défini");
  });
});

describe("DynamicForm — tableau d'enum (rôles)", () => {
  const rolesSchema = fixtures.find((f) => f.name === "credited")!
    .schema as Schema;

  it("rend une sélection multiple ; la vider rend le champ absent", async () => {
    const w = mountForm(rolesSchema, { roles: ["writer", "artist"] });
    const select = w.findComponent(ElSelect);
    expect(select.props("multiple")).toBe(true);
    expect(select.props("modelValue")).toEqual(["writer", "artist"]);

    await select.vm.$emit("update:modelValue", []);
    const emitted = w.emitted("update:modelValue")!;
    expect(emitted[emitted.length - 1]![0]).toEqual({ roles: undefined });
  });
});

// Un avis se note à 0 sans bouger le curseur, déjà à sa borne basse quand il est vide.
describe("DynamicForm — curseur vide", () => {
  const schema = {
    type: "object",
    properties: { art: { type: "integer", minimum: 0, maximum: 10 } },
  };
  it("un clic ou la touche Début sur un curseur vide donne la borne basse", async () => {
    for (const event of ["click", "keydown"]) {
      const w = mountForm(schema);
      await w
        .findComponent(ElSlider)
        .trigger(event, event === "keydown" ? { key: "Home" } : {});
      await flushPromises();
      expect(lastEmitted(w), event).toEqual({ art: 0 });
    }
  });
  it("ne touche pas à une valeur déjà donnée", async () => {
    const w = mountForm(schema, { art: 7 });
    await w.findComponent(ElSlider).trigger("click");
    await flushPromises();
    expect(w.emitted("update:modelValue") ?? []).not.toContainEqual([
      { art: 0 },
    ]);
  });
});

// Version 1.0, lot 2 : un tome porte un numéro ou un titre (anyOf racine de Volume).
describe("DynamicForm — au moins un de ces champs", () => {
  const volume = fixtures.find((f) => f.name === "Volume")!.schema as Schema;
  const message = "Renseignez au moins un de ces champs : Numéro, Titre";
  const valid = (w: ReturnType<typeof mountForm>) =>
    (w.vm as unknown as { validate: () => boolean }).validate();

  it("refuse le formulaire vide, l'erreur sur le premier champ, et l'accepte avec l'un ou l'autre", async () => {
    const w = mountForm(volume);
    expect(valid(w)).toBe(false);
    await flushPromises();
    const alert = w.find('[data-field="number"] [role="alert"]');
    expect(alert.text()).toBe(message);
    expect(w.findAll('[role="alert"]')).toHaveLength(1);

    await w.setProps({ modelValue: { title: { fr: "Akira" } } });
    w.findComponent(I18nTextField).vm.$emit("update:modelValue", {
      fr: "Akira",
    });
    await flushPromises();
    expect(w.find('[role="alert"]').exists()).toBe(false);
    expect(valid(w)).toBe(true);
    await w.setProps({ modelValue: { number: 3 } });
    expect(valid(w)).toBe(true);
  });

  it("montre un nombre tel qu'il est écrit, sans décimales ajoutées", async () => {
    const shown = (w: ReturnType<typeof mountForm>, key: string) =>
      (w.find(`[data-field="${key}"] input`).element as HTMLInputElement).value;
    const w = mountForm(volume, { number: 1, retail_price: 8.7 });
    await flushPromises();
    expect([shown(w, "number"), shown(w, "retail_price")]).toEqual([
      "1",
      "8.7",
    ]);
    const half = mountForm(volume, { number: 12.5 });
    await flushPromises();
    expect(shown(half, "number")).toBe("12.5");
  });

  // Version 1.0, lot 8b : une liste de valeurs se saisissait en JSON.
  it("liste de valeurs : étiquettes, et l'aide du champ quand l'une d'elles est refusée", async () => {
    const isbn = {
      type: "array",
      items: { type: "string", pattern: "^[0-9]{13}$" },
      "x-help": { fr: "13 chiffres, sans tirets" },
    };
    const w = mountForm({ type: "object", properties: { isbn } });
    await w.get("input").setValue("978");
    await w.get("input").trigger("blur");
    expect(w.emitted("update:modelValue")?.slice(-1)[0]).toEqual([
      { isbn: ["978"] },
    ]);
    await w.setProps({ modelValue: { isbn: ["978"] } });
    const vm = w.vm as unknown as { validate: () => boolean };
    expect(vm.validate()).toBe(false);
    await flushPromises();
    expect(w.get('[role="alert"]').text()).toBe(
      "1 : Format attendu : 13 chiffres, sans tirets",
    );
    expect(w.get("input").attributes("aria-invalid")).toBe("true");
  });
});
