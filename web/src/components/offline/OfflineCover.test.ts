import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OfflineCover from "./OfflineCover.vue";

const THUMB = "/api/v1/uploads/tome3.jpg?w=240";

// Cache Storage et les URL `blob:` n'existent pas dans jsdom : simulés au plus près.
const match = vi.fn();
const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();

function mountCover(
  props: Partial<{ url: string; label: string; online: boolean }>,
) {
  return mount(OfflineCover, {
    props: {
      url: THUMB,
      label: "3. Le Roi des pirates",
      online: true,
      ...props,
    },
  });
}

describe("OfflineCover", () => {
  beforeEach(() => {
    match.mockReset().mockResolvedValue(undefined);
    createObjectURL.mockReset().mockReturnValue("blob:tome3");
    revokeObjectURL.mockReset();
    vi.stubGlobal("caches", { match });
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = revokeObjectURL;
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("montre la vignette gardée sur l'appareil, même sans réseau, puis la libère", async () => {
    match.mockResolvedValue({ blob: () => Promise.resolve(new Blob(["x"])) });
    const w = mountCover({ online: false });
    await flushPromises();
    expect(match).toHaveBeenCalledWith(THUMB, { cacheName: "colec-covers" });
    expect(w.find("img").attributes("src")).toBe("blob:tome3");
    expect(w.find("img").attributes("alt")).toBe("");
    w.unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:tome3");
  });

  it("absente du cache, la demande au réseau quand le serveur répond", async () => {
    const w = mountCover({ online: true });
    await flushPromises();
    expect(w.find("img").attributes("src")).toBe(THUMB);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("absente du cache et sans réseau, affiche les initiales du libellé (numéros ignorés)", async () => {
    const w = mountCover({ online: false });
    await flushPromises();
    expect(w.find("img").exists()).toBe(false);
    expect(w.text()).toBe("LR");
  });

  it("sans image envoyée, n'interroge rien et montre les initiales", async () => {
    const w = mountCover({ url: "", label: "One Piece" });
    await flushPromises();
    expect(match).not.toHaveBeenCalled();
    expect(w.find("img").exists()).toBe(false);
    expect(w.text()).toBe("OP");
  });

  it("revient aux initiales quand l'image ne se charge pas", async () => {
    const w = mountCover({ online: true });
    await flushPromises();
    await w.find("img").trigger("error");
    expect(w.find("img").exists()).toBe(false);
    expect(w.text()).toBe("LR");
  });

  it("change d'image avec l'item, en libérant l'ancienne vignette", async () => {
    match.mockResolvedValue({ blob: () => Promise.resolve(new Blob(["x"])) });
    const w = mountCover({ online: false });
    await flushPromises();
    createObjectURL.mockReturnValue("blob:tome4");
    await w.setProps({ url: "/api/v1/uploads/tome4.jpg?w=240" });
    await flushPromises();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:tome3");
    expect(w.find("img").attributes("src")).toBe("blob:tome4");
    w.unmount();
  });

  it("une lecture du cache qui échoue ne casse rien : repli sur le réseau", async () => {
    match.mockRejectedValue(new Error("quota"));
    const w = mountCover({ online: true });
    await flushPromises();
    expect(w.find("img").attributes("src")).toBe(THUMB);
  });
});
