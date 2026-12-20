import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessage, ElSelect } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { PowChallenge } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";

const api = vi.hoisted(() => ({ challenge: vi.fn(), create: vi.fn() }));
vi.mock("@/api/client", () => ({
  noticeApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));
// jsdom n'a pas crypto.subtle : la preuve de travail est essayée par lib/pow.test.ts, dans l'environnement node.
const solve = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pow", () => ({ solveChallenge: solve }));

import ReportView from "./ReportView.vue";

const challenge: PowChallenge = {
  salt: "a1",
  hash: "h",
  max: 500,
  expires: 1,
  signature: "s",
};
const solution = {
  salt: "a1",
  hash: "h",
  expires: 1,
  signature: "s",
  number: 7,
};

async function mountAt(path = "/report") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/report", component: ReportView }],
  });
  await router.push(path);
  const w = mount(ReportView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

const submit = (w: Awaited<ReturnType<typeof mountAt>>) =>
  w.get('[data-test="notice-submit"]');

async function fill(w: Awaited<ReturnType<typeof mountAt>>, contact = true) {
  await w.get("textarea").setValue("Ce profil menace un autre membre.");
  if (contact) {
    await w.get('input[autocomplete="name"]').setValue("Dominique");
    await w.get('input[type="email"]').setValue("dom@example.org");
  }
  await w.get('[data-test="good-faith"] input').setValue(true);
}

enableAutoUnmount(afterEach);

describe("ReportView", () => {
  beforeEach(() => {
    api.challenge.mockReset().mockResolvedValue(challenge);
    api.create.mockReset().mockResolvedValue("tok/1");
    solve.mockReset().mockResolvedValue(solution);
  });
  afterEach(() => ElMessage.closeAll());

  it("reprend la page d'où l'on vient, envoie le signalement et montre une fois le lien de suivi", async () => {
    const w = await mountAt(
      "/report?url=https://collection.example.org/u/camille",
    );
    expect(w.get("h1").text()).toBe("Signaler un contenu illicite");
    expect((w.get('input[type="url"]').element as HTMLInputElement).value).toBe(
      "https://collection.example.org/u/camille",
    );
    expect(w.find('a[href^="https://www.internet-signalement"]').exists()).toBe(
      true,
    );
    await expectAccessible(w, "ReportView");
    expect(submit(w).attributes("disabled")).toBeDefined();
    await fill(w);
    expect(submit(w).attributes("disabled")).toBeUndefined();

    await w.get("form").trigger("submit");
    await flushPromises();
    expect(solve).toHaveBeenCalledWith(challenge);
    expect(api.create).toHaveBeenCalledWith({
      url: "https://collection.example.org/u/camille",
      category: "harassment",
      explanation: "Ce profil menace un autre membre.",
      name: "Dominique",
      email: "dom@example.org",
      good_faith: true,
      challenge: solution,
    });
    const sent = w.get('[data-test="notice-sent"]');
    expect(w.find('[data-test="notice-form"]').exists()).toBe(false);
    expect((sent.get("input").element as HTMLInputElement).value).toBe(
      `${window.location.origin}/report/status?token=tok%2F1`,
    );
    expect(document.activeElement).toBe(sent.get("h2").element);
  });

  it("n'exige ni nom ni adresse pour un abus sexuel sur mineur", async () => {
    const w = await mountAt("/report?url=https://collection.example.org/x");
    await fill(w, false);
    expect(submit(w).attributes("disabled")).toBeDefined();
    await w
      .findComponent(ElSelect)
      .vm.$emit("update:modelValue", "child_abuse");
    await flushPromises();
    expect(submit(w).attributes("disabled")).toBeUndefined();
    expect(w.text()).toContain("facultatif pour ce type de contenu");
  });

  it("garde le formulaire et dit pourquoi l'envoi échoue", async () => {
    api.create.mockRejectedValue(new Error("vérification anti-robot échouée"));
    const w = await mountAt("/report?url=https://collection.example.org/x");
    await fill(w);
    await w.get("form").trigger("submit");
    await flushPromises();
    expect(w.get(".el-alert").text()).toContain(
      "vérification anti-robot échouée",
    );
    expect(w.find('[data-test="notice-form"]').exists()).toBe(true);
    expect(submit(w).text()).toBe("Envoyer le signalement");
  });

  it("copie le lien de suivi", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    try {
      const w = await mountAt("/report?url=https://collection.example.org/x");
      await fill(w);
      await w.get("form").trigger("submit");
      await flushPromises();
      await w.get('[data-test="copy-link"]').trigger("click");
      await flushPromises();
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/report/status?token=tok%2F1`,
      );
      expect(document.body.textContent).toContain("Lien copié.");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
