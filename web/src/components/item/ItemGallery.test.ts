import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import ItemGallery from "./ItemGallery.vue";

type Schema = Record<string, unknown>;
const series = fixtures.find((f) => f.name === "Series")!.schema as Schema;

const attributes = {
  title: "Breaking Bad",
  images: {
    poster: ["/api/v1/uploads/p1.jpg", "/api/v1/uploads/p2.jpg"],
    screenshot: ["/api/v1/uploads/s1.jpg"],
    default_image: "/api/v1/uploads/p2.jpg",
  },
};

function mountGallery(props: Record<string, unknown> = {}) {
  return mount(ItemGallery, {
    props: { attributes, schema: series, ...props },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

const lightbox = () => document.body.querySelector("[data-test=lightbox]");

afterEach(() => {
  document.body.innerHTML = "";
});

describe("ItemGallery", () => {
  it("montre un onglet par catégorie du schéma, avec son compte et l'image par défaut", async () => {
    const w = mountGallery();
    await flushPromises();
    expect(w.find("h2").text()).toBe("Images");
    const tabs = w.findAll(".el-tabs__item").map((t) => t.text());
    expect(tabs).toEqual(["Bannière(0)", "Affiche(2)", "Capture d'écran(1)"]);
    const images = w.findAll('[data-test="gallery-image"]');
    expect(images.map((b) => b.find("img").attributes("src"))).toEqual([
      "/api/v1/uploads/p1.jpg?w=240",
      "/api/v1/uploads/p2.jpg?w=240",
      "/api/v1/uploads/s1.jpg?w=240",
    ]);
    expect(images[1]!.attributes("aria-label")).toBe("Agrandir : Affiche 2");
    // Seule l'image par défaut porte le badge.
    expect(images[1]!.classes()).toContain("ring-2");
    expect(images[0]!.classes()).not.toContain("ring-2");
    expect(w.findAll("span").filter((s) => s.text() === "défaut")).toHaveLength(
      1,
    );
    expect(w.text()).toContain("Aucune image dans cette catégorie.");
    w.unmount();
  });

  // Audit C-021 : une catégorie s'affiche par son libellé, plus par sa clé technique.
  it("nomme les catégories dans la langue de l'interface (« Dos » pour back)", async () => {
    const release = fixtures.find((f) => f.name === "VideoRelease")!
      .schema as Schema;
    const w = mountGallery({
      schema: release,
      attributes: { images: { back: ["/api/v1/uploads/b1.jpg"] } },
    });
    await flushPromises();
    const tabs = w.findAll(".el-tabs__item").map((t) => t.text());
    expect(tabs).toContain("Dos(1)");
    expect(tabs.join(" ")).not.toContain("back");
    w.unmount();
  });

  // Audit U-046 : dans un onglet de la fiche, le titre reste pour les lecteurs d'écran (un h2 par panneau).
  it("en mode « bare », titre réservé aux lecteurs d'écran", () => {
    const w = mountGallery({ bare: true });
    expect(w.get("h2").classes()).toEqual(["sr-only"]);
    expect(w.findAll('[data-test="gallery-image"]')).toHaveLength(3);
    w.unmount();
  });

  it("ouvre la visionneuse sur la catégorie de l'image cliquée", async () => {
    const w = mountGallery();
    expect(lightbox()).toBeNull();
    await w.findAll('[data-test="gallery-image"]')[1]!.trigger("click");
    await flushPromises();
    expect(lightbox()).not.toBeNull();
    expect(
      lightbox()!
        .querySelector("[data-test=lightbox-image]")
        ?.getAttribute("src"),
    ).toBe("/api/v1/uploads/p2.jpg");
    const viewer = w.findComponent({ name: "ImageLightbox" });
    expect(viewer.props("urls")).toEqual(attributes.images.poster);
    expect(viewer.props("index")).toBe(1);
    w.unmount();
  });

  it("ne rend rien sans champ galerie dans le schéma", () => {
    const noGallery = mountGallery({ schema: null });
    expect(noGallery.find("section").exists()).toBe(false);
    const noImages = mountGallery({ attributes: { title: "Breaking Bad" } });
    expect(noImages.find("section").exists()).toBe(false);
    noGallery.unmount();
    noImages.unmount();
  });
});
