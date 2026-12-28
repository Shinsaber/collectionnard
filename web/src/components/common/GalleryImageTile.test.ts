import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import GalleryImageTile from "./GalleryImageTile.vue";

function mountTile(url = "/api/v1/uploads/a.jpg", isDefault = false) {
  return mount(GalleryImageTile, {
    props: {
      url,
      index: 1,
      category: "Affiche",
      ratio: "2/3",
      isDefault,
      busy: false,
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

describe("GalleryImageTile", () => {
  it("nomme ses actions par le rang et la catégorie de l'image", async () => {
    const w = mountTile();
    expect(w.get("img").attributes("alt")).toBe("Affiche 2");
    expect(w.get("img").attributes("src")).toBe("/api/v1/uploads/a.jpg?w=240");
    expect(w.get('[data-test="gallery-remove"]').attributes("aria-label")).toBe(
      "Supprimer l'image 2 de Affiche",
    );
    expect(w.find('[data-test="gallery-recrop"]').exists()).toBe(true);
    expect(w.find("[aria-pressed]").attributes("aria-pressed")).toBe("false");
    await expectAccessible(w, "GalleryImageTile");
  });

  it("émet le choix par défaut, la suppression et le recadrage", async () => {
    const w = mountTile(undefined, true);
    expect(w.text()).toContain("défaut");
    await w.get("[aria-pressed]").trigger("click");
    await w.get('[data-test="gallery-remove"]').trigger("click");
    await w.get('[data-test="gallery-recrop"]').trigger("click");
    expect(Object.keys(w.emitted())).toEqual(
      expect.arrayContaining(["setDefault", "remove", "recrop"]),
    );
  });

  it("ne propose pas de recadrer une image hors du serveur", () => {
    expect(
      mountTile("https://exemple.org/c.jpg")
        .find('[data-test="gallery-recrop"]')
        .exists(),
    ).toBe(false);
  });
});
