import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import PerspectiveEditor from "./PerspectiveEditor.vue";

// jsdom ne décode ni ne dessine aucune image : `createImageBitmap` et les URL d'objets sont
// simulés, et le canvas 2D renvoie `null` (tests/setup.ts) sauf quand un test lui donne un
// contexte factice qui fournit des pixels synthétiques. La géométrie est testée dans lib/.
const photo = new File(["jpeg"], "couverture.jpg", { type: "image/jpeg" });

type Bitmap = { width: number; height: number; close: () => void };
const closed: Bitmap[] = [];
function bitmap(width: number, height: number): Bitmap {
  const b = { width, height, close: () => void closed.push(b) };
  return b;
}
const decode = vi.fn(async (src: unknown) =>
  src instanceof HTMLCanvasElement
    ? bitmap(src.width, src.height)
    : bitmap(400, 600),
);

let urls = 0;
const revoked: string[] = [];
const originalURL = {
  create: URL.createObjectURL,
  revoke: URL.revokeObjectURL,
};
const originalCanvas = {
  getContext: HTMLCanvasElement.prototype.getContext,
  toBlob: HTMLCanvasElement.prototype.toBlob,
};

/** Couverture sombre (le quart central) sur une table claire, à la taille demandée. */
function cover(w: number, h: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside =
        x >= w / 4 && x < (3 * w) / 4 && y >= h / 4 && y < (3 * h) / 4;
      const i = (y * w + x) * 4;
      data[i] = inside ? 40 : 225;
      data[i + 1] = inside ? 60 : 220;
      data[i + 2] = inside ? 120 : 210;
      data[i + 3] = 255;
    }
  return data;
}

/** Contexte 2D factice : rien n'est dessiné, les pixels lus sont ceux de `pixels`. */
function fakeCanvas(pixels: (w: number, h: number) => Uint8ClampedArray) {
  const ctx = {
    fillStyle: "",
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    putImageData: vi.fn(),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: pixels(w, h),
    }),
  };
  HTMLCanvasElement.prototype.getContext = (() =>
    ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toBlob = function (
    cb: BlobCallback,
    type?: string,
  ) {
    cb(new Blob(["pixels"], { type }));
  };
  return ctx;
}

/** Monte l'éditeur et attend la fin du chargement (décodage puis détection des bords). */
async function mountEditor(file = photo) {
  const w = mount(PerspectiveEditor, {
    props: { file },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await settled(w);
  return w;
}
type Editor = ReturnType<typeof mount<typeof PerspectiveEditor>>;

/** Coins posés et plus de calcul en cours, ou échec signalé. */
async function settled(w: Editor) {
  await vi.waitFor(() => {
    const done = handles(w).length === 4 || errorToast() !== "";
    expect(done && !w.vm.busy).toBe(true);
  });
  await flushPromises();
}

const handles = (w: Editor) => w.findAll('[data-test="perspective-handle"]');
const corner = (w: Editor, i: number) => {
  const h = handles(w)[i]!;
  return { x: Number(h.attributes("cx")), y: Number(h.attributes("cy")) };
};
const corners = (w: Editor) => [0, 1, 2, 3].map((i) => corner(w, i));
const message = (w: Editor) =>
  w.find('[data-test="perspective-message"]').text();
const errorToast = () =>
  document.body.querySelector(".el-message")?.textContent ?? "";
const exposed = (w: Editor) =>
  w.vm as unknown as { apply: () => Promise<void>; canApply: boolean };

describe("PerspectiveEditor", () => {
  beforeEach(() => {
    urls = 0;
    revoked.length = 0;
    closed.length = 0;
    decode.mockClear();
    URL.createObjectURL = () => `blob:photo-${++urls}`;
    URL.revokeObjectURL = (u: string) => void revoked.push(u);
    vi.stubGlobal("createImageBitmap", decode);
  });
  afterEach(() => {
    URL.createObjectURL = originalURL.create;
    URL.revokeObjectURL = originalURL.revoke;
    HTMLCanvasElement.prototype.getContext = originalCanvas.getContext;
    HTMLCanvasElement.prototype.toBlob = originalCanvas.toBlob;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("sans canvas, pose les coins sur l'image entière et signale l'échec de la détection", async () => {
    const w = await mountEditor();
    expect(w.find("img").attributes("src")).toBe("blob:photo-1");
    expect(w.find("svg").attributes("viewBox")).toBe("0 0 400 600");
    expect(handles(w)).toHaveLength(4);
    expect(corners(w)).toEqual([
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 600 },
      { x: 0, y: 600 },
    ]);
    expect(handles(w)[0]!.attributes("aria-label")).toBe("Coin 1");
    expect(errorToast()).toContain("Redressement impossible");
    expect(exposed(w).canApply).toBe(true);
    w.unmount();
  });

  it("place les coins sur la couverture détectée, à la taille de l'image d'origine", async () => {
    fakeCanvas(cover);
    const w = await mountEditor();
    const [tl, , br] = corners(w);
    // Détection sur une copie réduite, coins rendus en pixels de la photo (400 × 600).
    expect(tl!.x).toBeCloseTo(100, -1);
    expect(tl!.y).toBeCloseTo(150, -1);
    expect(br!.x).toBeCloseTo(300, -1);
    expect(br!.y).toBeCloseTo(450, -1);
    expect(w.find('[data-test="perspective-message"]').exists()).toBe(false);
    expect(errorToast()).toBe("");
    w.unmount();
  });

  it("sans bord visible, invite à placer les coins à la main", async () => {
    fakeCanvas((w, h) => new Uint8ClampedArray(w * h * 4).fill(200));
    const w = await mountEditor();
    expect(message(w)).toBe(
      "Bords non détectés : placez les coins à la main, ou passez.",
    );
    expect(corner(w, 2)).toEqual({ x: 400, y: 600 });
    w.unmount();
  });

  it("déplace un coin au clavier (1 % par appui, 10 % avec Maj), sans sortir de l'image", async () => {
    const w = await mountEditor();
    const first = handles(w)[0]!;
    await first.trigger("keydown", { key: "ArrowRight" });
    expect(corner(w, 0)).toEqual({ x: 6, y: 0 });
    await first.trigger("keydown", { key: "ArrowDown", shiftKey: true });
    expect(corner(w, 0)).toEqual({ x: 6, y: 60 });
    await first.trigger("keydown", { key: "ArrowUp", shiftKey: true });
    await first.trigger("keydown", { key: "ArrowUp" });
    expect(corner(w, 0)).toEqual({ x: 6, y: 0 });
    // Une autre touche ne bouge rien.
    await first.trigger("keydown", { key: "Enter" });
    expect(corner(w, 0)).toEqual({ x: 6, y: 0 });
    expect(corner(w, 1)).toEqual({ x: 400, y: 0 });

    // « Image entière » remet les quatre coins aux bords.
    await w
      .findAll("button")
      .find((b) => b.text() === "Image entière")!
      .trigger("click");
    expect(corner(w, 0)).toEqual({ x: 0, y: 0 });
    w.unmount();
  });

  // Audit U-024 : le coin qui avait le focus ne se distinguait que par sa teinte (1,3:1), et l'aide des flèches
  // n'était pas reliée aux coins.
  it("relie l'aide des flèches à chaque coin et l'entoure d'un anneau de focus sombre et clair", async () => {
    const w = await mountEditor();
    for (const handle of handles(w)) {
      const help = document.getElementById(
        handle.attributes("aria-describedby") ?? "",
      );
      expect(help?.textContent).toContain("Flèches au clavier");
    }
    const rings = w.findAll('[data-test="perspective-focus-ring"]');
    expect(rings).toHaveLength(8);
    expect(
      rings.map((r) =>
        r.classes().find((c) => /^stroke-(ink|surface)$/.test(c)),
      ),
    ).toEqual(Array(4).fill(["stroke-ink", "stroke-surface"]).flat());
    for (const ring of rings)
      expect(ring.classes()).toEqual(
        expect.arrayContaining(["opacity-0", "group-focus-within:opacity-100"]),
      );
    await expectAccessible(w, "PerspectiveEditor");
    w.unmount();
  });

  it("montre la loupe pendant qu'un coin est saisi, du côté opposé au doigt", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 600 }),
    );
    const w = await mountEditor();
    expect(w.find('[data-test="perspective-loupe"]').exists()).toBe(false);
    await handles(w)[0]!.trigger("pointerdown");
    const loupe = w.find('[data-test="perspective-loupe"]');
    expect(loupe.exists()).toBe(true);
    // Coin en haut à gauche : la loupe passe à droite.
    expect(loupe.classes()).toContain("right-2");
    await w.find("svg").trigger("pointerup");
    expect(w.find('[data-test="perspective-loupe"]').exists()).toBe(false);
    w.unmount();
  });

  it("pivote d'un quart de tour : nouvel aperçu, dimensions et coins échangés", async () => {
    fakeCanvas((w, h) => new Uint8ClampedArray(w * h * 4).fill(200));
    const w = await mountEditor();
    await w.find('[data-test="perspective-rotate-right"]').trigger("click");
    await vi.waitFor(() =>
      expect(w.find("svg").attributes("viewBox")).toBe("0 0 600 400"),
    );
    expect(w.vm.busy).toBe(false);
    expect(w.find("img").attributes("src")).toBe("blob:photo-2");
    expect(revoked).toContain("blob:photo-1");
    expect(corners(w)).toEqual([
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 400 },
      { x: 0, y: 400 },
    ]);
    w.unmount();
  });

  it("« Redresser » rend un fichier au format de sortie", async () => {
    fakeCanvas((w, h) => new Uint8ClampedArray(w * h * 4).fill(200));
    vi.stubGlobal(
      "ImageData",
      class {
        constructor(
          public data: Uint8ClampedArray,
          public width: number,
          public height: number,
        ) {}
      },
    );
    const w = await mountEditor();
    await exposed(w).apply();
    await flushPromises();
    const [[file]] = w.emitted("done") as [[File]];
    expect(file.name).toBe("couverture.jpg");
    expect(file.type).toBe("image/jpeg");
    w.unmount();
  });

  it("« Redresser » sans canvas échoue proprement : rien n'est rendu", async () => {
    const w = await mountEditor();
    document.body.querySelectorAll(".el-message").forEach((m) => m.remove());
    await exposed(w).apply();
    await flushPromises();
    expect(w.emitted("done")).toBeUndefined();
    expect(errorToast()).toContain("Redressement impossible");
    expect(w.vm.busy).toBe(false);
    w.unmount();
  });

  it("une photo illisible est signalée, sans coins ni outils", async () => {
    decode.mockRejectedValueOnce(new DOMException("bad image"));
    const w = await mountEditor();
    expect(errorToast()).toContain("Redressement impossible");
    expect(w.find("svg").exists()).toBe(false);
    expect(exposed(w).canApply).toBe(false);
    const disabled = w
      .findAll("button")
      .map((b) => b.attributes("disabled") !== undefined);
    expect(disabled.every(Boolean)).toBe(true);
    w.unmount();
  });

  it("recharge à chaque nouveau fichier et libère l'aperçu et l'image décodée", async () => {
    fakeCanvas((w, h) => new Uint8ClampedArray(w * h * 4).fill(200));
    const w = await mountEditor();
    await w.setProps({
      file: new File(["png"], "dos.png", { type: "image/png" }),
    });
    await settled(w);
    expect(decode).toHaveBeenCalledTimes(2);
    expect(revoked).toEqual(["blob:photo-1"]);
    expect(closed).toHaveLength(1);
    expect(w.find("img").attributes("src")).toBe("blob:photo-2");
    w.unmount();
    expect(revoked).toEqual(["blob:photo-1", "blob:photo-2"]);
    expect(closed).toHaveLength(2);
  });
});
