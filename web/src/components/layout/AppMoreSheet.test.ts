import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { Role } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import AppMoreSheet from "./AppMoreSheet.vue";

vi.mock("@/api/client", () => ({
  authApi: { logout: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

const SHEET = [
  "/scan",
  "/stats",
  "/proposals",
  "/members",
  "/loans",
  "/recommendations",
  "/offline",
];

async function openSheet(
  role: Role,
  path = "/",
  stubs: Record<string, boolean> = {},
) {
  useAuthStore().user = {
    id: "u1",
    username: "dominique",
    display_name: "Dominique",
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { render: () => null } }],
  });
  await router.push(path);
  const w = mount(AppMoreSheet, {
    props: {
      modelValue: false,
      "onUpdate:modelValue": (v: boolean) => w.setProps({ modelValue: v }),
    },
    global: { plugins: [ElementPlus, router], stubs },
    attachTo: document.body,
  });
  await w.setProps({ modelValue: true });
  await flushPromises();
  return { w, router };
}

const sheet = () => document.body.querySelector(".app-sheet") as HTMLElement;
const links = (sel = ".app-sheet") =>
  [...document.body.querySelectorAll<HTMLAnchorElement>(`${sel} a`)].map((a) =>
    a.getAttribute("href"),
  );
const adminNav = ".app-sheet nav[aria-labelledby]";

enableAutoUnmount(afterEach);

describe("AppMoreSheet", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
  });

  it("un membre y trouve son compte et les autres pages, sans administration", async () => {
    await openSheet("user");
    expect(sheet().textContent).toContain("Compte et réglages");
    // Carte du compte (profil), puis les pages hors barre d'onglets.
    expect(links()).toEqual(["/profile", ...SHEET]);
    expect(document.body.querySelector(adminNav)).toBeNull();
    expect(sheet().textContent).not.toContain("Administration");
    expect(sheet().querySelector('a[href^="/admin"]')).toBeNull();
    expect(sheet().querySelector('a[href="/moderation"]')).toBeNull();
  });

  it("un administrateur y trouve toute l'administration", async () => {
    await openSheet("admin");
    expect(document.body.querySelector(adminNav)?.textContent).toContain(
      "Administration",
    );
    expect(links(adminNav)).toEqual([
      "/moderation",
      "/admin/users",
      "/admin/domains",
      "/admin/item-types",
      "/admin/import-export",
      "/admin/external-import",
      "/admin/images",
      "/admin/legal",
    ]);
  });

  // Retour du 2026-12-30 : une carte par page prenait trop de place.
  it("range les pages dans une seule carte, comme l'administration", async () => {
    await openSheet("admin");
    const groups = [...sheet().querySelectorAll('[data-test="sheet-group"]')];
    expect(groups.map((g) => g.querySelectorAll("a").length)).toEqual([7, 8]);
    for (const g of groups)
      expect(
        new Set([...g.querySelectorAll("a")].map((a) => a.parentElement)).size,
      ).toBe(1);
    await expectAccessible(sheet(), "Feuille « Plus »");
  });

  it("un modérateur n'y trouve que la modération", async () => {
    await openSheet("moderator");
    expect(links(adminNav)).toEqual(["/moderation"]);
  });

  it("marque la page courante", async () => {
    await openSheet("admin", "/admin/domains");
    const link = (to: string) =>
      sheet().querySelector(`a[href="${to}"]`) as HTMLElement;
    expect(link("/admin/domains").className).toContain("bg-tint");
    expect(link("/stats").className).not.toContain("bg-tint");
  });

  it("se ferme par son bouton de fermeture", async () => {
    // Element Plus ne rend la main au parent qu'à la fin de l'animation : vraie transition, sans le bouchon.
    const { w } = await openSheet("user", "/", { transition: false });
    (sheet().querySelector(".el-drawer__close-btn") as HTMLElement).click();
    await vi.waitFor(() =>
      expect(w.emitted("update:modelValue")).toBeDefined(),
    );
    expect(w.emitted("update:modelValue")).toEqual([[false]]);
  });

  it("se referme dès qu'une navigation a lieu (lien de la feuille ou retour arrière)", async () => {
    const { w, router } = await openSheet("user", "/items");
    (sheet().querySelector('a[href="/stats"]') as HTMLElement).click();
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/stats");
    expect(w.emitted("update:modelValue")).toEqual([[false]]);

    await w.setProps({ modelValue: true });
    router.back();
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe("/items"),
    );
    await flushPromises();
    expect(w.emitted("update:modelValue")).toEqual([[false], [false]]);
  });
});

// Audit U-047 : `aria-current` ne marquait que la route exacte, pas la section d'une sous-page.
describe("AppMoreSheet — emplacement courant", () => {
  it("marque la section d'une sous-page", async () => {
    await openSheet("admin", "/admin/collection-types/d1");
    expect(
      [
        ...document.body.querySelectorAll<HTMLAnchorElement>(
          ".app-sheet a[aria-current]",
        ),
      ].map((a) => [a.getAttribute("href"), a.getAttribute("aria-current")]),
    ).toEqual([["/admin/item-types", "page"]]);
  });
});
