import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScanButton from "./ScanButton.vue";

// Le vrai dialogue du scanner est monté ; ce que jsdom n'a pas est simulé : la caméra
// (`navigator.mediaDevices`, lecture de la vidéo), le détecteur natif `BarcodeDetector`
// et `createImageBitmap` (lecture dans une photo).
const ISBN = "9782505000945";
const detect = vi.fn();
class FakeDetector {
  static getSupportedFormats = async () => ["ean_13", "ean_8"];
  detect = detect;
}
const track = { stop: vi.fn(), getCapabilities: () => ({}) };
const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
const getUserMedia = vi.fn();

function setCamera(available: boolean) {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: available ? { getUserMedia } : undefined,
  });
}

function mountButton(props: { continuous?: boolean; label?: string } = {}) {
  return mount(ScanButton, {
    props,
    attachTo: document.body,
    // Transitions réelles : le dialogue démarre la caméra à la fin de son ouverture.
    global: { plugins: [ElementPlus], stubs: { transition: false } },
  });
}
const dialogText = () =>
  document.body.querySelector(".el-dialog")?.textContent ?? "";

describe("ScanButton", () => {
  beforeEach(() => {
    detect.mockReset();
    getUserMedia.mockReset().mockResolvedValue(stream);
    track.stop.mockReset();
    vi.stubGlobal("BarcodeDetector", FakeDetector);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 10, height: 10, close: vi.fn() })),
    );
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(
      4,
    );
    setCamera(true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    document.body.innerHTML = "";
  });

  it("bouton à icône seule avec un libellé accessible, ou avec son texte", () => {
    const icon = mountButton();
    const b = icon.find('[data-test="scan-button"]');
    expect(b.attributes("aria-label")).toBe("Scanner un code-barres");
    expect(b.text()).toBe("");
    // Toujours collé à un champ : il en prend la bordure (retour du mainteneur sur les captures du lot 2).
    expect(b.classes()).toContain("field-btn");
    // Rien n'est ouvert ni demandé à la caméra avant le clic.
    expect(document.body.querySelector(".el-dialog")).toBeNull();
    expect(getUserMedia).not.toHaveBeenCalled();
    icon.unmount();

    const labelled = mountButton({ label: "Scanner" });
    expect(labelled.find('[data-test="scan-button"]').text()).toBe("Scanner");
    labelled.unmount();
  });

  it("ouvre le scanner, relaie le code lu deux fois par la caméra et referme le dialogue", async () => {
    detect.mockResolvedValue([{ rawValue: ` ${ISBN} `, format: "ean_13" }]);
    const w = mountButton();
    await w.find('[data-test="scan-button"]').trigger("click");
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    expect(dialogText()).toContain("Scanner un code-barres");
    await vi.waitFor(() => expect(w.emitted("detected")).toBeTruthy());
    expect(w.emitted("detected")).toEqual([[ISBN, "ean_13"]]);
    // Fermé à la fin de la lecture : la caméra est rendue.
    await vi.waitFor(() => expect(track.stop).toHaveBeenCalled());
    w.unmount();
  });

  it("sans caméra, le dit et ne relaie rien ; une photo reste possible", async () => {
    setCamera(false);
    detect.mockResolvedValue([{ rawValue: ISBN, format: "ean_13" }]);
    const w = mountButton({ continuous: true });
    await w.find('[data-test="scan-button"]').trigger("click");
    await vi.waitFor(() =>
      expect(
        document.body.querySelector('[data-test="scan-message"]')?.textContent,
      ).toContain("Aucune caméra disponible"),
    );
    expect(detect).not.toHaveBeenCalled();
    expect(w.emitted("detected")).toBeUndefined();
    // Audit U-028 : région d'annonce toujours présente dans le dialogue (code lu, résultat de la page Scanner).
    expect(
      document.body
        .querySelector('[data-test="scan-result"]')
        ?.getAttribute("role"),
    ).toBe("status");

    // Repli : lecture dans une photo, relayée elle aussi.
    const input =
      document.body.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["x"], "code.jpg", { type: "image/jpeg" });
    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change"));
    await flushPromises();
    expect(w.emitted("detected")).toEqual([[ISBN, "ean_13"]]);
    // Mode continu : le dialogue reste ouvert pour le code suivant.
    expect(dialogText()).toContain("Code lu : " + ISBN);
    w.unmount();
  });
});
