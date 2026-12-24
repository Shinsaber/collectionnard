// Version 1.0, lot 8 : sur mobile, le bouton « retour » quittait la page au lieu de fermer le dialogue ouvert, et la
// saisie partait avec lui.
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createRouter, createWebHistory, type Router } from "vue-router";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { answerConfirm, confirmMessage } from "../../tests/messageBox";
import { installOverlayBack, topOverlayClose } from "./overlayBack";

const open = ref(false);
const dirty = ref(false);
const Page = defineComponent({
  setup() {
    const guard = useCloseGuard(
      () => dirty.value,
      () => (open.value = false),
    );
    return { open, guard };
  },
  template: `<button id="b">x</button><ElDialog v-model="open" title="Modifier" :before-close="guard.beforeClose"><input id="champ" /></ElDialog>`,
});

let wrapper: VueWrapper;
let router: Router;
let back: ReturnType<typeof installOverlayBack>;

async function start(...paths: string[]) {
  window.history.replaceState(null, "", "/");
  back = installOverlayBack();
  router = createRouter({
    history: createWebHistory(),
    routes: [{ path: "/:rest(.*)*", component: Page }],
  });
  back.attach(router);
  for (const p of paths) await router.push(p);
  wrapper = mount(
    { template: "<RouterView />" },
    {
      attachTo: document.body,
      global: { plugins: [ElementPlus, router], stubs: { transition: false } },
    },
  );
  await flushPromises();
}

/** Laisse passer les `popstate`, asynchrones dans jsdom. */
const settle = () => new Promise((r) => setTimeout(r, 60));

async function openDialog() {
  open.value = true;
  await vi.waitFor(() => expect(topOverlayClose()).not.toBeNull());
}

beforeEach(() => {
  open.value = false;
  dirty.value = false;
});
afterEach(() => {
  wrapper.unmount();
  back.dispose();
  router.options.history.destroy();
  document.body.innerHTML = "";
});

describe("retour du navigateur", () => {
  it("ferme le dialogue ouvert et reste sur la page", async () => {
    await start("/items", "/items/1");
    await openDialog();
    window.history.back();
    await vi.waitFor(() => expect(open.value).toBe(false));
    expect(window.location.pathname).toBe("/items/1");
    expect(router.currentRoute.value.path).toBe("/items/1");
  });

  it("demande confirmation d'une saisie, qu'un refus garde", async () => {
    await start("/items", "/items/1");
    dirty.value = true;
    await openDialog();
    window.history.back();
    await vi.waitFor(() => expect(confirmMessage()).not.toBeNull());
    expect(open.value).toBe(true);
    await answerConfirm(false);
    await settle();
    expect(open.value).toBe(true);
    expect(router.currentRoute.value.path).toBe("/items/1");
  });

  it("ferme la confirmation seule au retour suivant", async () => {
    await start("/items", "/items/1");
    dirty.value = true;
    await openDialog();
    window.history.back();
    await vi.waitFor(() => expect(confirmMessage()).not.toBeNull());
    window.history.back();
    await vi.waitFor(() =>
      expect(topOverlayClose()?.className).toContain("el-dialog__headerbtn"),
    );
    expect(open.value).toBe(true);
    expect(window.location.pathname).toBe("/items/1");
  });

  it("retrouve la page de deux retours rapprochés", async () => {
    await start("/a", "/items", "/items/1");
    await openDialog();
    window.history.back();
    window.history.back();
    await vi.waitFor(() => expect(open.value).toBe(false));
    await settle();
    expect(window.location.pathname).toBe("/items/1");
  });

  it("revient en arrière sans fenêtre ouverte, et n'arrête pas un lien", async () => {
    await start("/items", "/items/1");
    window.history.back();
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe("/items"),
    );
    await openDialog();
    await router.push("/items/2");
    expect(router.currentRoute.value.path).toBe("/items/2");
  });

  it("garde l'application ouverte à la première page de l'onglet", async () => {
    await start("/items/1");
    window.history.replaceState(
      { ...window.history.state, back: null },
      "",
      "/items/1",
    );
    await openDialog();
    document.querySelector<HTMLElement>("#champ")!.focus();
    await flushPromises();
    expect(window.history.state.back).toBe("/items/1");
    window.history.back();
    await vi.waitFor(() => expect(open.value).toBe(false));
    expect(window.location.pathname).toBe("/items/1");
  });
});

describe("topOverlayClose", () => {
  it("prend la fenêtre du dessus et ignore les cachées", async () => {
    await start("/");
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div class="el-overlay" style="z-index:9000;display:none"><button class="el-dialog__headerbtn"></button></div>
       <div class="el-overlay fade-in-linear-leave-active" style="z-index:9001"><button class="el-message-box__headerbtn"></button></div>
       <div role="dialog" style="z-index:3000"><button data-overlay-close id="v"></button></div>
       <div class="el-overlay" style="z-index:2001"><button class="el-drawer__close-btn"></button></div>`,
    );
    expect(topOverlayClose()?.id).toBe("v");
  });
});
