import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElSlider } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/stores/auth";
import type { Item, Review, User, Visibility } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";

const put = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  reviewApi: { put },
  extractApiError: () => ({ message: "" }),
}));

import { testRouter } from "../../../tests/router";
import ReviewForm from "./ReviewForm.vue";

// Critères du type d'avis `ComicReview` du paquet `books` (les types d'avis ne sont pas dans la fixture).
const COMIC_REVIEW = {
  type: "object",
  additionalProperties: false,
  "x-order": ["story", "art"],
  "x-labels": {
    en: { art: "Art", story: "Story" },
    fr: { art: "Dessin", story: "Scénario" },
  },
  properties: {
    art: { type: "integer", minimum: 0, maximum: 10 },
    story: { type: "integer", minimum: 0, maximum: 10 },
  },
};

const editionType = fixtures.find((f) => f.name === "Edition")!;
const edition = (id: string, title: string) =>
  ({
    id,
    item_type_id: editionType.id,
    item_type: {
      id: editionType.id,
      name: "Edition",
      attributes_schema: editionType.schema,
    },
    attributes: { title: { fr: title } },
  }) as unknown as Item;
const editions = [
  edition("e-ed1", "Astérix, édition originale"),
  edition("e-ed2", "Astérix, édition 2024"),
];

function review(over: Partial<Review> = {}): Review {
  return {
    id: "r1",
    item_id: "i1",
    rating: 7,
    body: "Très bon",
    spoiler: false,
    lang: "fr",
    visibility: "public",
    created_at: "",
    updated_at: "",
    ...over,
  };
}

function mountForm(
  props: Partial<InstanceType<typeof ReviewForm>["$props"]> = {},
  profile: Visibility = "private",
) {
  useAuthStore().user = {
    id: "u1",
    username: "moi",
    profile_visibility: profile,
  } as User;
  return mount(ReviewForm, {
    props: {
      itemId: "i1",
      schema: COMIC_REVIEW,
      existing: null,
      contextItems: [],
      contextLabelText: "Lu dans",
      ...props,
    },
    global: { plugins: [ElementPlus, testRouter()] },
    attachTo: document.body,
  });
}

type Wrapper = ReturnType<typeof mountForm>;
const checkedVisibility = (w: Wrapper) =>
  w
    .find('[data-test="review-visibility"] .el-radio.is-checked .font-semibold')
    .text();
async function save(w: Wrapper) {
  await w.find('[data-test="review-form"]').trigger("submit");
  await flushPromises();
}
async function chooseMode(w: Wrapper, label: string) {
  const button = w
    .findAll('[data-test="review-mode"] .el-radio-button')
    .find((b) => b.text() === label)!;
  await button.find("input").setValue(true);
}

describe("ReviewForm", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    put.mockReset();
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("envoie une note globale, anonyme par défaut hors profil public", async () => {
    put.mockResolvedValue(review({ visibility: "anonymous", rating: 5 }));
    const w = mountForm();
    expect(w.find('[data-test="review-mode"]').exists()).toBe(true);
    expect(w.find('[data-test="review-criteria-form"]').exists()).toBe(false);
    expect(w.find('[data-test="review-stars"]').attributes("aria-label")).toBe(
      "5 sur 10",
    );
    expect(checkedVisibility(w)).toBe("Anonyme");
    // Pas d'avis existant : rien à supprimer, pas d'édition à préciser.
    expect(w.findAll("button").some((b) => b.text() === "Supprimer")).toBe(
      false,
    );
    expect(w.find('[data-test="review-context"]').exists()).toBe(false);

    await w
      .find('textarea[data-test="review-body-input"]')
      .setValue("Un classique");
    await w.find('[data-test="review-spoiler-input"] input').setValue(true);
    await save(w);
    expect(put).toHaveBeenCalledWith("i1", {
      body: "Un classique",
      spoiler: true,
      lang: "fr",
      visibility: "anonymous",
      rating: 5,
    });
    expect(w.emitted("saved")).toEqual([
      [review({ visibility: "anonymous", rating: 5 })],
    ]);
    w.unmount();
  });

  // Audit U-049 : `aria-labelledby` restait sur la racine du curseur, qui s'annonçait « curseur entre 0 et 10 ».
  it("nomme le curseur de la note", async () => {
    const w = mountForm();
    await flushPromises();
    expect(w.get('[role="slider"]').attributes("aria-label")).toBe(
      "Note sur 10",
    );
    await expectAccessible(w, "ReviewForm");
    w.unmount();
  });

  it("signe l'avis par défaut quand le profil est public", () => {
    const w = mountForm({}, "public");
    expect(checkedVisibility(w)).toBe("Public");
    w.unmount();
  });

  it("note par critère : seuls les critères notés comptent et partent, sans note globale", async () => {
    put.mockResolvedValue(review());
    const w = mountForm();
    await chooseMode(w, "Par critère");
    const criteria = w.find('[data-test="review-criteria-form"]');
    expect(criteria.findAll("label").map((l) => l.text())).toEqual([
      "Scénario",
      "Dessin",
    ]);
    const sliders = criteria.findAllComponents(ElSlider);
    await sliders[0]!.vm.$emit("update:modelValue", 9);
    expect(
      criteria.find('p [data-test="review-stars"]').attributes("aria-label"),
    ).toBe("9 sur 10");
    await save(w);
    const payload = put.mock.calls[0]![1];
    expect(payload.criteria).toEqual({ story: 9 });
    expect(payload).not.toHaveProperty("rating");
    w.unmount();
  });

  it("sans aucun critère noté, le dit et n'envoie rien ; un critère effacé ne part pas", async () => {
    put.mockResolvedValue(review());
    const w = mountForm();
    await chooseMode(w, "Par critère");
    const form = w.find('[data-test="review-criteria-form"]');
    expect(form.find('[data-test="review-stars"]').exists()).toBe(false);
    await save(w);
    expect(put).not.toHaveBeenCalled();
    expect(w.find('[data-test="review-no-criterion"]').text()).toBe(
      "Notez au moins un critère, ou passez en note globale.",
    );
    await expectAccessible(w, "ReviewForm");
    w.unmount();

    const edit = mountForm({
      existing: review({ criteria: { story: 8, art: 6 } }),
    });
    await edit.find('[data-test="clear-art"]').trigger("click");
    await save(edit);
    expect(put.mock.calls[0]![1].criteria).toEqual({ story: 8 });
    edit.unmount();
  });

  it("reprend un avis détaillé existant, et propose de le supprimer", async () => {
    const w = mountForm({
      existing: review({
        criteria: { story: 8, art: 6 },
        body: "Dessin daté",
        spoiler: true,
        lang: "en",
        visibility: "members",
      }),
    });
    expect(w.find('[data-test="review-criteria-form"]').exists()).toBe(true);
    expect(
      (
        w.find('textarea[data-test="review-body-input"]')
          .element as HTMLTextAreaElement
      ).value,
    ).toBe("Dessin daté");
    expect(w.find('[data-test="review-spoiler-input"]').classes()).toContain(
      "is-checked",
    );
    expect(checkedVisibility(w)).toBe("Membres");

    const remove = w.findAll("button").find((b) => b.text() === "Supprimer")!;
    await remove.trigger("click");
    expect(w.emitted("remove")).toHaveLength(1);
    const cancel = w.findAll("button").find((b) => b.text() === "Annuler")!;
    await cancel.trigger("click");
    expect(w.emitted("cancel")).toHaveLength(1);

    put.mockResolvedValue(review());
    await save(w);
    expect(put).toHaveBeenCalledWith("i1", {
      body: "Dessin daté",
      spoiler: true,
      lang: "en",
      visibility: "members",
      criteria: { story: 8, art: 6 },
    });
    w.unmount();
  });

  it("précise l'édition utilisée, et prévient qu'un avis anonyme ne l'affichera pas", async () => {
    put.mockResolvedValue(review());
    const w = mountForm({ contextItems: editions });
    expect(w.text()).toContain("Lu dans");
    const help = () => w.find('[data-test="review-context-help"]').text();
    expect(help()).toBe(
      "Facultatif. Elle n'est pas affichée si votre avis est anonyme.",
    );
    await flushPromises();
    const option = [
      ...document.body.querySelectorAll<HTMLElement>(
        ".el-select-dropdown__item",
      ),
    ].find((o) => o.textContent?.trim() === "Astérix, édition 2024")!;
    option.click();
    await flushPromises();
    expect(help()).toBe("Avis anonyme : l'édition ne sera pas affichée.");
    await save(w);
    expect(put.mock.calls[0]![1].context_item_id).toBe("e-ed2");
    w.unmount();
  });

  it("sans critère dans le type, ne propose que la note globale", () => {
    const w = mountForm({ schema: { type: "object", properties: {} } });
    expect(w.find('[data-test="review-mode"]').exists()).toBe(false);
    expect(w.find('[data-test="review-criteria-form"]').exists()).toBe(false);
    w.unmount();
  });

  it("garde le formulaire si l'enregistrement échoue", async () => {
    put.mockRejectedValue(new Error("422"));
    const w = mountForm();
    await save(w);
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("saved")).toBeUndefined();
    expect(w.find('[data-test="review-form"]').exists()).toBe(true);
    w.unmount();
  });
});
