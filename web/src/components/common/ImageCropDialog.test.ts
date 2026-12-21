import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import ImageCropDialog from "./ImageCropDialog.vue";

// Sélecteur d'étapes « Redresser | Recadrer » en tête du dialogue.
// Sans cropperjs dans jsdom : un faux, qui rend l'image, le cadre et la scène que le test lui donne.
const fake = vi.hoisted(() => ({
  image: null as unknown,
  selection: null as unknown,
  canvas: null as unknown,
}));
vi.mock("cropperjs", () => ({
  default: class {
    getCropperImage() {
      return fake.image;
    }
    getCropperSelection() {
      return fake.selection;
    }
    getCropperCanvas() {
      return fake.canvas;
    }
  },
}));

const apply = vi.fn();
const Perspective = defineComponent({
  name: "PerspectiveEditor",
  props: { file: { type: Object, default: null } },
  emits: ["done"],
  setup(_, { expose }) {
    expose({ apply, busy: false, canApply: true });
  },
  template: '<div data-test="perspective-stub" />',
});

const file = new File(["x"], "cover.jpg", { type: "image/jpeg" });

function mountDialog() {
  return mount(ImageCropDialog, {
    props: {
      visible: true,
      file,
      category: { name: "poster", ratio: "2/3" },
    },
    attachTo: document.body,
    global: {
      plugins: [ElementPlus],
      stubs: { PerspectiveEditor: Perspective, teleport: true },
    },
  });
}

function stepInput(w: ReturnType<typeof mountDialog>, step: string) {
  return w.find(`[data-test="crop-steps"] input[value="${step}"]`);
}

describe("ImageCropDialog — étapes", () => {
  it("passe du recadrage au redressement et retour par le sélecteur", async () => {
    const w = mountDialog();
    await flushPromises();
    expect(w.find('[data-test="crop-steps"]').exists()).toBe(true);
    expect(w.find('[data-test="perspective-stub"]').exists()).toBe(false);

    await stepInput(w, "straighten").setValue(true);
    await flushPromises();
    const editor = w.findComponent({ name: "PerspectiveEditor" });
    expect(editor.exists()).toBe(true);
    expect(editor.props("file")).toBe(file); // repart de l'image d'origine

    await stepInput(w, "crop").setValue(true);
    await flushPromises();
    expect(w.find('[data-test="perspective-stub"]').exists()).toBe(false);
    expect(w.find('[data-test="crop-container"]').isVisible()).toBe(true);
    w.unmount();
  });

  it("une image redressée passe au recadrage avec le sélecteur sur « Recadrer »", async () => {
    const w = mountDialog();
    await flushPromises();
    await stepInput(w, "straighten").setValue(true);
    await flushPromises();
    w.findComponent({ name: "PerspectiveEditor" }).vm.$emit(
      "done",
      new File(["y"], "cover.jpg", { type: "image/jpeg" }),
    );
    await flushPromises();
    expect(w.find('[data-test="perspective-stub"]').exists()).toBe(false);
    expect((stepInput(w, "crop").element as HTMLInputElement).checked).toBe(
      true,
    );
    w.unmount();
  });

  it("le pied du dialogue commande le redressement : appliquer, ou passer au recadrage", async () => {
    const w = mountDialog();
    await flushPromises();
    await stepInput(w, "straighten").setValue(true);
    await flushPromises();

    await w.find('[data-test="perspective-apply"]').trigger("click");
    expect(apply).toHaveBeenCalledOnce();

    const skip = w
      .findAll(".el-dialog__footer button")
      .find((b) => b.text() === "Passer");
    await skip!.trigger("click");
    await flushPromises();
    expect(w.find('[data-test="perspective-stub"]').exists()).toBe(false);
    expect(w.find('[data-test="perspective-apply"]').exists()).toBe(false);
    w.unmount();
  });
});

// Audit U-024 : le cadre ne se déplaçait qu'au glisser ; au clavier, le recadrage restait celui d'« Ajuster ».
describe("ImageCropDialog — cadre sans glisser", () => {
  afterEach(() => {
    fake.image = fake.selection = fake.canvas = null;
    document.body.innerHTML = "";
  });

  it("agrandit, réduit et déplace le cadre par des boutons nommés", async () => {
    const rect = () => ({ left: 0, top: 0, width: 200, height: 300 });
    const selection = {
      $zoom: vi.fn(),
      $move: vi.fn(),
      $change: vi.fn(),
      aspectRatio: NaN,
    };
    fake.selection = selection;
    fake.image = {
      $ready: () => Promise.resolve(),
      $center: vi.fn(),
      getBoundingClientRect: rect,
    };
    fake.canvas = { getBoundingClientRect: rect };
    Object.defineProperty(URL, "createObjectURL", {
      value: () => "blob:photo",
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: () => {},
      configurable: true,
    });
    // `opened` monte le recadrage : la transition d'entrée doit aller à son terme.
    const w = mount(ImageCropDialog, {
      props: {
        visible: false,
        file,
        category: { name: "poster", ratio: "2/3" },
      },
      attachTo: document.body,
      global: {
        plugins: [ElementPlus],
        stubs: { PerspectiveEditor: Perspective, transition: false },
      },
    });
    await w.setProps({ visible: true });
    const frame = (label: string) =>
      document.querySelector<HTMLButtonElement>(
        `[data-test="crop-frame"] button[aria-label="${label}"]`,
      )!;
    await vi.waitFor(() =>
      expect(frame("Agrandir le cadre").disabled).toBe(false),
    );
    expect(
      document.querySelector('[data-test="crop-frame"]')!.getAttribute("role"),
    ).toBe("group");

    frame("Agrandir le cadre").click();
    frame("Réduire le cadre").click();
    expect(selection.$zoom.mock.calls).toEqual([[0.1], [-0.1]]);
    frame("Déplacer le cadre vers la gauche").click();
    frame("Déplacer le cadre vers le haut").click();
    frame("Déplacer le cadre vers le bas").click();
    frame("Déplacer le cadre vers la droite").click();
    expect(selection.$move.mock.calls).toEqual([
      [-10, 0],
      [0, -10],
      [0, 10],
      [10, 0],
    ]);
    await expectAccessible(document.body, "ImageCropDialog");
    w.unmount();
  });

  // Lot M6 : `$toCanvas()` sans option rend le cadre à sa taille à l'écran (350 px sur un téléphone) ; une couverture
  // s'envoyait ainsi, et un texte se serait lu, à la résolution de l'écran au lieu de celle de la photo.
  it("recadre à la résolution de la photo, réduite à 2000 px", async () => {
    const rect = () => ({ left: 0, top: 0, width: 300, height: 450 });
    const toCanvas = vi.fn(() =>
      Promise.resolve(document.createElement("canvas")),
    );
    fake.selection = {
      $change: vi.fn(),
      $toCanvas: toCanvas,
      width: 300,
      height: 450,
      aspectRatio: NaN,
    };
    // Photo de 3000 × 4500 px affichée au dixième.
    fake.image = {
      $ready: () => Promise.resolve(),
      $center: vi.fn(),
      $getTransform: () => [0.1, 0, 0, 0.1, 0, 0],
      getBoundingClientRect: rect,
    };
    fake.canvas = { getBoundingClientRect: rect };
    Object.defineProperty(URL, "createObjectURL", {
      value: () => "blob:photo",
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: () => {},
      configurable: true,
    });
    const w = mount(ImageCropDialog, {
      props: {
        visible: false,
        file,
        category: { name: "poster", ratio: "2/3" },
      },
      attachTo: document.body,
      global: {
        plugins: [ElementPlus],
        stubs: { PerspectiveEditor: Perspective, transition: false },
      },
    });
    await w.setProps({ visible: true });
    const applyButton = () =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => b.textContent?.trim() === "Recadrer",
      )!;
    await vi.waitFor(() => expect(applyButton().disabled).toBe(false));
    applyButton().click();
    await vi.waitFor(() => expect(toCanvas).toHaveBeenCalled());
    expect(toCanvas).toHaveBeenCalledWith({ width: 1333, height: 2000 });
    w.unmount();
  });

  it("sans catégorie, se titre du nom qu'on lui donne et dit pourquoi il recadre (lot M6)", async () => {
    const w = mount(ImageCropDialog, {
      props: {
        visible: true,
        file,
        category: null,
        label: "Synopsis",
        reason: "Cadrez le texte à lire.",
      },
      attachTo: document.body,
      global: {
        plugins: [ElementPlus],
        stubs: { PerspectiveEditor: Perspective, teleport: true },
      },
    });
    await flushPromises();
    expect(w.find(".el-dialog__title").text()).toBe("Recadrer – Synopsis");
    expect(w.find('[data-test="crop-reason"]').text()).toBe(
      "Cadrez le texte à lire.",
    );
    w.unmount();
  });
});
