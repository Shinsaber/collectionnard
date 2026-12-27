import { flushPromises } from "@vue/test-utils";
import { ElMessage, ElMessageBox } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerConfirm, confirmMessage } from "../tests/messageBox";
import { reloadToLatest, setupMissingFile } from "./missingFile";
import { useOfflineStore } from "./stores/offline";

// Fichier de l'application introuvable (2026-12-27) : une page restée ouverte pendant un déploiement demande un fichier
// que le serveur n'a plus. La page ne s'ouvrait pas, sans rien dire.
describe("fichier de l'application introuvable", () => {
  const reload = vi.fn();
  const fetchMock = vi.fn();
  let stop: () => void;
  const fail = async () => {
    window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    await flushPromises();
  };

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    reload.mockReset();
    stop = setupMissingFile(reload);
  });
  afterEach(() => {
    stop();
    ElMessageBox.close();
    ElMessage.closeAll();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("le serveur répond : propose de recharger, et recharge", async () => {
    await fail();
    expect(confirmMessage()).toContain("une nouvelle version");
    expect(reload).not.toHaveBeenCalled();
    await answerConfirm(true);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(useOfflineStore().reachable).toBe(true);
  });

  it("« Plus tard » ne recharge pas ; la question revient au fichier manquant suivant, une seule à la fois", async () => {
    await fail();
    await fail();
    expect(document.querySelectorAll(".el-message-box")).toHaveLength(1);
    await answerConfirm(false);
    await vi.waitFor(async () => {
      document.body.innerHTML = "";
      await fail();
      expect(confirmMessage()).toContain("une nouvelle version");
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["sans réseau", () => fetchMock.mockRejectedValue(new TypeError("réseau"))],
    ["serveur en panne", () => fetchMock.mockResolvedValue({ ok: false })],
  ])("%s : le dit, sans proposer de recharger", async (_cas, given) => {
    given();
    await fail();
    expect(confirmMessage()).toBeNull();
    expect(document.querySelector(".el-message")!.textContent).toContain(
      "Serveur injoignable",
    );
    // Le bandeau de l'application mène alors à la copie hors ligne.
    expect(useOfflineStore().reachable).toBe(false);
  });
});

// L'ancien service worker sert l'ancienne page : recharger sans l'avoir remplacé redemanderait le même fichier.
describe("reloadToLatest", () => {
  const reload = vi.fn();
  function worker(state: string) {
    const w = Object.assign(new EventTarget(), {
      state,
      postMessage: vi.fn(),
      go(next: string) {
        w.state = next;
        w.dispatchEvent(new Event("statechange"));
      },
    });
    return w;
  }
  function register(registration: unknown) {
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: () => Promise.resolve(registration) },
    });
  }
  beforeEach(() => void reload.mockReset());
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("sans service worker, recharge aussitôt", async () => {
    await reloadToLatest(reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("cherche la nouvelle version, l'active, puis recharge", async () => {
    const w = worker("installing");
    const update = vi.fn().mockResolvedValue(undefined);
    register({ update, installing: w, waiting: null });
    void reloadToLatest(reload);
    await flushPromises();
    expect(update).toHaveBeenCalledOnce();
    expect(w.postMessage).not.toHaveBeenCalled();

    w.go("installed");
    expect(w.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();

    w.go("activated");
    await flushPromises();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("active celle qui attendait déjà, même si la recherche échoue", async () => {
    const w = worker("installed");
    register({
      update: () => Promise.reject(new Error("réseau")),
      installing: null,
      waiting: w,
    });
    void reloadToLatest(reload);
    await flushPromises();
    expect(w.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    w.go("activated");
    await flushPromises();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("n'attend pas sans fin un service worker qui ne s'active pas", async () => {
    vi.useFakeTimers();
    register({
      update: () => Promise.resolve(),
      installing: null,
      waiting: worker("installed"),
    });
    void reloadToLatest(reload);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(reload).toHaveBeenCalledOnce();
  });
});
