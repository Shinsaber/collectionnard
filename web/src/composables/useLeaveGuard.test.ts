import { flushPromises, mount } from "@vue/test-utils";
import { ElMessageBox } from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { answerConfirm, confirmMessage } from "../../tests/messageBox";
import { useLeaveGuard } from "./useLeaveGuard";

const dirty = ref(false);
async function mountPage(message?: () => string) {
  dirty.value = false;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/saisie",
        component: {
          setup: () => useLeaveGuard(() => dirty.value, message),
          template: "<div />",
        },
      },
      {
        path: "/fiche/:id",
        component: {
          // Deux saisies ouvertes sur la même page (un avis et un commentaire).
          setup() {
            useLeaveGuard(() => dirty.value);
            useLeaveGuard(() => dirty.value);
          },
          template: "<div />",
        },
      },
      { path: "/ailleurs", component: { template: "<div />" } },
    ],
  });
  await router.push("/saisie");
  const w = mount(RouterView, { global: { plugins: [router] } });
  await flushPromises();
  return { w, router };
}
/** Le navigateur ferme-t-il l'onglet sans rien demander ? */
const closes = () =>
  window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("useLeaveGuard", () => {
  afterEach(() => {
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("ne demande rien sans saisie, ni pour un changement de requête", async () => {
    const { w, router } = await mountPage();
    expect(closes()).toBe(true);
    dirty.value = true;
    await router.push("/saisie?tab=autre");
    expect(router.currentRoute.value.query.tab).toBe("autre");
    dirty.value = false;
    await router.push("/ailleurs");
    expect(confirmMessage()).toBeNull();
    w.unmount();
  });

  it("demande avant de changer de page, avec sa propre question au besoin", async () => {
    const { w, router } = await mountPage(() => "Quitter sans publier ?");
    dirty.value = true;
    void router.push("/ailleurs");
    expect(await answerConfirm(false)).toBe("Quitter sans publier ?");
    expect(router.currentRoute.value.path).toBe("/saisie");
    void router.push("/ailleurs");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe("/ailleurs"),
    );
    // La page quittée ne retient plus le navigateur.
    expect(closes()).toBe(true);
    w.unmount();
  });

  it("d'une fiche à l'autre, demande aussi, et une seule fois pour toutes les saisies", async () => {
    const { w, router } = await mountPage();
    await router.push("/fiche/a");
    await flushPromises();
    dirty.value = true;
    void router.push("/fiche/b");
    await answerConfirm(false);
    expect(router.currentRoute.value.path).toBe("/fiche/a");

    const asked = vi.spyOn(ElMessageBox, "confirm");
    void router.push("/fiche/b");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe("/fiche/b"),
    );
    expect(asked).toHaveBeenCalledOnce();
    asked.mockRestore();
    w.unmount();
  });

  it("fait prévenir le navigateur tant qu'il y a quelque chose à perdre", async () => {
    const { w } = await mountPage();
    dirty.value = true;
    await flushPromises();
    expect(closes()).toBe(false);
    dirty.value = false;
    await flushPromises();
    expect(closes()).toBe(true);
    w.unmount();
  });
});
