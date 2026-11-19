import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ImageLightbox from "./ImageLightbox.vue";

const urls = [
  "/uploads/breaking-bad-poster.jpg",
  "/uploads/breaking-bad-banner.jpg",
  "/uploads/breaking-bad-screenshot.jpg",
];

/** Monté fermé puis ouvert ; le parent applique `update:visible` (v-model). */
async function openLightbox(list = urls, index = 0) {
  const w = mount(ImageLightbox, {
    props: {
      urls: list,
      index,
      visible: false,
      "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

const q = <T extends Element = HTMLElement>(test: string) =>
  document.body.querySelector<T>(`[data-test="${test}"]`);
const tool = (key: string) => q<HTMLButtonElement>(`lightbox-${key}`)!;
const image = () => q<HTMLImageElement>("lightbox-image")!;
const counter = () => q("lightbox-counter")?.textContent?.trim();

async function click(el: HTMLElement) {
  el.click();
  await flushPromises();
}
async function key(k: string) {
  q("lightbox")!.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true }),
  );
  await flushPromises();
}
/** Image décodée : jsdom ne charge rien, ses dimensions sont posées à la main. */
async function loaded(width = 800, height = 1200) {
  const img = image();
  Object.defineProperty(img, "naturalWidth", { value: width });
  Object.defineProperty(img, "naturalHeight", { value: height });
  img.dispatchEvent(new Event("load"));
  await flushPromises();
}

describe("ImageLightbox", () => {
  beforeEach(() => {
    // jsdom ne calcule aucune mise en page : la scène mesure 1000 × 800.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 800 }),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    document.documentElement.style.overflow = "";
  });

  it("fermée, ne rend rien ; ouverte, montre l'image demandée et bloque le défilement de la page", async () => {
    const w = mount(ImageLightbox, {
      props: { urls, index: 1, visible: false },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    expect(q("lightbox")).toBeNull();
    await w.setProps({ visible: true });
    await flushPromises();
    expect(q("lightbox")!.getAttribute("aria-modal")).toBe("true");
    expect(image().getAttribute("src")).toBe(urls[1]);
    expect(counter()).toBe("2 / 3");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(q("lightbox"));
    w.unmount();
  });

  // Lot E, tranché le 2026-11-14 : montée ouverte, la visionneuse ne s'initialisait pas (image demandée ignorée,
  // page qui défile, pas de focus) ; seul un changement de `visible` l'ouvrait.
  it("montée ouverte, s'ouvre comme après un changement de `visible`", async () => {
    const w = mount(ImageLightbox, {
      props: { urls, index: 2, visible: true },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    expect(image().getAttribute("src")).toBe(urls[2]);
    expect(counter()).toBe("3 / 3");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(q("lightbox"));
    w.unmount();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("garde l'image invisible sous l'indicateur jusqu'à son chargement, puis l'ajuste à l'écran", async () => {
    const w = await openLightbox();
    expect(image().classList.contains("opacity-0")).toBe(true);
    await loaded();
    expect(image().classList.contains("opacity-0")).toBe(false);
    // 800 × 1200 dans 1000 × 800 moins les marges (16 px) : hauteur 768, largeur 512.
    expect(image().style.width).toBe("512px");
    expect(image().style.height).toBe("768px");
    w.unmount();
  });

  it("une image illisible ne laisse pas l'indicateur tourner", async () => {
    const w = await openLightbox();
    expect(image().classList.contains("opacity-0")).toBe(true);
    image().dispatchEvent(new Event("error"));
    await flushPromises();
    expect(image().classList.contains("opacity-0")).toBe(false);
    w.unmount();
  });

  it("passe à l'image suivante ou précédente, en boucle, aux boutons et aux flèches", async () => {
    const w = await openLightbox(urls, 2);
    await click(tool("next"));
    expect(counter()).toBe("1 / 3");
    expect(image().getAttribute("src")).toBe(urls[0]);
    await click(tool("prev"));
    expect(counter()).toBe("3 / 3");
    await key("ArrowLeft");
    expect(counter()).toBe("2 / 3");
    await key("ArrowRight");
    expect(counter()).toBe("3 / 3");
    w.unmount();
  });

  it("une seule image : ni compteur ni navigation", async () => {
    const w = await openLightbox([urls[0]!]);
    expect(q("lightbox-counter")).toBeNull();
    expect(tool("prev").disabled).toBe(true);
    expect(tool("next").disabled).toBe(true);
    await key("ArrowRight");
    expect(image().getAttribute("src")).toBe(urls[0]);
    w.unmount();
  });

  it("agrandit, réduit et ajuste : boutons, clavier et molette", async () => {
    const w = await openLightbox();
    await loaded();
    expect(tool("zoom-out").disabled).toBe(true);
    expect(tool("fit").disabled).toBe(true);

    await click(tool("zoom-in"));
    expect(image().style.transform).toContain("scale(1.4)");
    expect(tool("zoom-out").disabled).toBe(false);
    expect(tool("fit").disabled).toBe(false);

    await key("0");
    expect(image().style.transform).toContain("scale(1)");
    expect(tool("fit").disabled).toBe(true);

    await key("+");
    await click(tool("zoom-out"));
    expect(image().style.transform).toContain("scale(1)");

    q("lightbox-image")!.parentElement!.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -100,
        bubbles: true,
        cancelable: true,
      }),
    );
    await flushPromises();
    expect(image().style.transform).toContain("scale(1.4)");
    w.unmount();
  });

  it("pivote par quarts de tour, et repart droite sur l'image suivante", async () => {
    const w = await openLightbox();
    await loaded();
    await click(tool("rotate-right"));
    expect(image().style.transform).toContain("rotate(90deg)");
    await click(tool("rotate-left"));
    await click(tool("rotate-left"));
    expect(image().style.transform).toContain("rotate(270deg)");
    await click(tool("next"));
    await loaded();
    expect(image().style.transform).toContain("rotate(0deg)");
    w.unmount();
  });

  it("se ferme par le bouton, par Échap ou d'un clic à côté de l'image, et rend le défilement", async () => {
    const w = await openLightbox();
    await click(q<HTMLButtonElement>("lightbox-close")!);
    expect(w.emitted("update:visible")).toEqual([[false]]);
    expect(q("lightbox")).toBeNull();
    expect(document.documentElement.style.overflow).toBe("");

    await w.setProps({ visible: true });
    await flushPromises();
    await key("Escape");
    expect(q("lightbox")).toBeNull();

    await w.setProps({ visible: true });
    await flushPromises();
    await click(q("lightbox-image")!.parentElement!);
    expect(q("lightbox")).toBeNull();
    expect(w.emitted("update:visible")).toEqual([[false], [false], [false]]);
    w.unmount();
  });
});

// Audit U-031 : à la fermeture, le focus retombait en haut de la page ; ouverte, Tab passait dans la page cachée sous
// le voile ; une image agrandie ne se déplaçait qu'au pointeur.
describe("ImageLightbox — clavier", () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 800 }),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    document.documentElement.style.overflow = "";
  });

  it("rend la page inerte pendant l'ouverture, puis le focus au déclencheur", async () => {
    document.body.innerHTML =
      '<div id="app"><button id="trigger">Agrandir</button></div>';
    const trigger = document.getElementById("trigger")!;
    trigger.focus();
    const w = await openLightbox();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(true);
    expect(q("lightbox")!.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(q("lightbox"));

    await key("Escape");
    expect(q("lightbox")).toBeNull();
    expect(document.getElementById("app")!.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(trigger);
    w.unmount();
  });

  it("agrandie, l'image se déplace aux flèches ; ajustée, les flèches changent d'image", async () => {
    const w = await openLightbox();
    await loaded();
    await key("+");
    await key("+");
    const before = image().style.transform;
    await key("ArrowLeft");
    expect(image().style.transform).not.toBe(before);
    expect(counter()).toBe("1 / 3");
    await key("ArrowUp");
    expect(counter()).toBe("1 / 3");

    await key("0");
    await key("ArrowRight");
    expect(counter()).toBe("2 / 3");
    w.unmount();
  });
});
