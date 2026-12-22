import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm } from "../../../tests/messageBox";
import TextScanDialog from "./TextScanDialog.vue";

// Lot M6 : moteur de lecture simulé (jsdom n'a ni worker ni wasm ni canvas) ; le choix entre les deux lectures et
// le reste de lib/ocr sont les vrais. Caméra et recadrage remplacés par des faux qui exposent ce qu'ils reçoivent.
const ocr = vi.hoisted(() => ({
  createTextReader: vi.fn(),
  correctedZone: vi.fn(),
  read: vi.fn(),
  terminate: vi.fn(),
}));
vi.mock("@/lib/ocr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ocr")>()),
  createTextReader: ocr.createTextReader,
  correctedZone: ocr.correctedZone,
}));
const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/composables/useNotify", () => ({
  useNotify: () => ({ notifyError, notifySuccess: vi.fn() }),
}));
vi.mock("./ImageCropDialog.vue", () => ({
  __esModule: true,
  default: defineComponent({
    name: "ImageCropDialog",
    props: {
      file: { type: Object, default: null },
      category: { type: Object, default: null },
      label: { type: String, default: undefined },
      reason: { type: String, default: undefined },
      visible: { type: Boolean, default: false },
    },
    emits: ["done", "update:visible"],
    template: '<div data-test="crop-dialog" />',
  }),
}));
vi.mock("./CameraCaptureDialog.vue", () => ({
  __esModule: true,
  // Objet de composant simple : un seul `defineComponent` par fichier (vue/one-component-per-file).
  default: {
    name: "CameraCaptureDialog",
    props: {
      category: { type: String, default: "" },
      hint: { type: String, default: undefined },
      visible: { type: Boolean, default: false },
    },
    emits: ["done", "update:visible"],
    template: '<div data-test="camera-dialog" />',
  },
}));

const photo = new File(["jpeg"], "dos.jpg", { type: "image/jpeg" });
const corrected = new Blob(["png"], { type: "image/png" });

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(TextScanDialog, {
    props: {
      visible: false,
      label: "Synopsis",
      lang: "fr",
      ...props,
    },
    attachTo: document.body,
    global: {
      plugins: [ElementPlus],
      stubs: { transition: false },
    },
  });
}
type Dialog = ReturnType<typeof mountDialog>;

const byTest = (name: string) =>
  document.querySelector<HTMLElement>(`[data-test="${name}"]`);

/** Ouvre le dialogue, choisit une image et termine le recadrage : la lecture part. */
async function readZone(w: Dialog) {
  await w.setProps({ visible: true });
  await flushPromises();
  const input = byTest("text-scan-input") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [photo], configurable: true });
  input.dispatchEvent(new Event("change"));
  await flushPromises();
  const crop = w.findComponent({ name: "ImageCropDialog" });
  expect(crop.props("file")).toBe(photo);
  crop.vm.$emit("done", photo);
  await flushPromises();
}

describe("TextScanDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ocr.createTextReader.mockResolvedValue({
      read: ocr.read,
      terminate: ocr.terminate,
    });
    ocr.correctedZone.mockResolvedValue(corrected);
    // Zone corrigée lue la première ; la brute, plus confiante ici, est proposée.
    ocr.read.mockImplementation((image: Blob) =>
      Promise.resolve(
        image === corrected
          ? { text: "Lecture corrigée", confidence: 80 }
          : { text: "Lecture brute", confidence: 90 },
      ),
    );
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("prépare le lecteur de la langue à l'ouverture, lit la zone cadrée deux fois et propose la plus confiante", async () => {
    const w = mountDialog({ lang: "en" });
    await w.setProps({ visible: true });
    await flushPromises();
    expect(ocr.createTextReader).toHaveBeenCalledWith(
      "en",
      expect.any(Function),
    );
    expect(byTest("text-scan-file")).not.toBeNull();
    await expectAccessible(document.body, "TextScanDialog (source)");

    await readZone(w);
    const crop = w.findComponent({ name: "ImageCropDialog" });
    expect(crop.props("category")).toBeNull();
    expect(crop.props("label")).toBe("Synopsis");
    expect(crop.props("reason")).toMatch(/^Cadrez le texte/);
    expect(ocr.correctedZone).toHaveBeenCalledWith(photo);
    expect(ocr.read.mock.calls.map((c) => c[0])).toEqual([corrected, photo]);
    expect(ocr.createTextReader).toHaveBeenCalledTimes(1);

    const text = byTest("text-scan-text") as HTMLTextAreaElement;
    expect(text.value).toBe("Lecture brute");
    await expectAccessible(document.body, "TextScanDialog (résultat)");
    w.unmount();
  });

  it("insère le texte relu : « Insérer » dans un champ vide", async () => {
    const w = mountDialog();
    await readZone(w);
    const text = byTest("text-scan-text") as HTMLTextAreaElement;
    text.value = "Lecture relue";
    text.dispatchEvent(new Event("input"));
    await flushPromises();
    expect(byTest("text-scan-append")).toBeNull();
    const insert = byTest("text-scan-replace")!;
    expect(insert.textContent?.trim()).toBe("Insérer");
    insert.click();
    await flushPromises();
    expect(w.emitted("insert")).toEqual([["Lecture relue", "replace"]]);
    expect(w.emitted("update:visible")).toEqual([[false]]);
    w.unmount();
  });

  it("propose de remplacer ou d'ajouter à la suite d'un texte déjà saisi", async () => {
    const w = mountDialog({ current: "Début." });
    await readZone(w);
    expect(byTest("text-scan-replace")!.textContent?.trim()).toBe("Remplacer");
    byTest("text-scan-append")!.click();
    await flushPromises();
    expect(w.emitted("insert")).toEqual([["Lecture brute", "append"]]);
    w.unmount();
  });

  it("rappelle le champ du texte d'un éditeur et y envoie le texte", async () => {
    const w = mountDialog({ publisherField: "Quatrième de couverture" });
    await readZone(w);
    expect(byTest("text-scan-publisher")!.textContent).toContain(
      "Il a sa place dans « Quatrième de couverture », hors de la licence du catalogue",
    );
    byTest("text-scan-to-publisher")!.click();
    await flushPromises();
    expect(w.emitted("to-publisher")).toEqual([["Lecture brute"]]);
    expect(w.emitted("insert")).toBeUndefined();
    w.unmount();
  });

  it("prend une photo par la caméra de l'application, avec son conseil", async () => {
    const w = mountDialog();
    await w.setProps({ visible: true });
    await flushPromises();
    byTest("text-scan-camera")!.click();
    await flushPromises();
    const camera = w.findComponent({ name: "CameraCaptureDialog" });
    expect(camera.props("visible")).toBe(true);
    expect(camera.props("hint")).toMatch(/texte soit net/);
    camera.vm.$emit("done", photo);
    await flushPromises();
    expect(w.findComponent({ name: "ImageCropDialog" }).props("file")).toBe(
      photo,
    );
    w.unmount();
  });

  it("dit l'échec du chargement, puis relit la même zone", async () => {
    ocr.createTextReader.mockRejectedValueOnce(new Error("Network error"));
    ocr.createTextReader.mockRejectedValueOnce(new Error("Network error"));
    const w = mountDialog();
    await readZone(w);
    expect(byTest("text-scan-error")).not.toBeNull();
    expect(notifyError).toHaveBeenCalledWith(
      expect.any(Error),
      "Lecture du texte impossible",
    );
    byTest("text-scan-retry")!.click();
    await flushPromises();
    expect(ocr.createTextReader).toHaveBeenCalledTimes(3);
    expect((byTest("text-scan-text") as HTMLTextAreaElement).value).toBe(
      "Lecture brute",
    );
    w.unmount();
  });

  it("annonce une zone sans texte", async () => {
    ocr.read.mockResolvedValue({ text: "", confidence: 0 });
    const w = mountDialog();
    await readZone(w);
    expect(byTest("text-scan-empty")).not.toBeNull();
    expect((byTest("text-scan-replace") as HTMLButtonElement).disabled).toBe(
      true,
    );
    w.unmount();
  });

  it("confirme la fermeture quand le texte lu serait perdu, et arrête le lecteur", async () => {
    const w = mountDialog();
    await readZone(w);
    const cancel = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Annuler",
    )!;
    cancel.click();
    expect(await answerConfirm(false)).toBe(
      "Fermer sans insérer le texte lu ?",
    );
    expect(w.emitted("update:visible")).toBeUndefined();
    cancel.click();
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.emitted("update:visible")).toEqual([[false]]),
    );
    await w.setProps({ visible: false });
    await vi.waitFor(() => expect(ocr.terminate).toHaveBeenCalled());
    w.unmount();
  });

  it("ignore une lecture achevée après la fermeture", async () => {
    let finish: (r: { text: string; confidence: number }) => void = () => {};
    ocr.read.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const w = mountDialog();
    await readZone(w);
    expect(byTest("text-scan-reading")).not.toBeNull();
    await w.setProps({ visible: false });
    await flushPromises();
    finish({ text: "Trop tard", confidence: 99 });
    await flushPromises();
    expect(ocr.read).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(ocr.terminate).toHaveBeenCalled());
    w.unmount();
  });

  // Audit Q-033 : quitter la page pendant une lecture démonte le dialogue sans `closed` ; le lecteur (worker, cœur
  // wasm et modèle) restait en mémoire jusqu'au rechargement.
  it("arrête le lecteur quand le dialogue est démonté pendant une lecture", async () => {
    let finish: (r: { text: string; confidence: number }) => void = () => {};
    ocr.read.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const w = mountDialog();
    await readZone(w);
    expect(byTest("text-scan-reading")).not.toBeNull();
    w.unmount();
    await vi.waitFor(() => expect(ocr.terminate).toHaveBeenCalledTimes(1));
    // La lecture qui s'achève ensuite est ignorée : pas de seconde lecture.
    finish({ text: "Trop tard", confidence: 99 });
    await flushPromises();
    expect(ocr.read).toHaveBeenCalledTimes(1);
  });

  it("n'arrête le lecteur qu'une fois, fermé puis démonté", async () => {
    const w = mountDialog();
    await w.setProps({ visible: true });
    await flushPromises();
    await w.setProps({ visible: false });
    await vi.waitFor(() => expect(ocr.terminate).toHaveBeenCalledTimes(1));
    w.unmount();
    await flushPromises();
    expect(ocr.terminate).toHaveBeenCalledTimes(1);
  });
});
