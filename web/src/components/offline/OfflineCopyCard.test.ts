import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/api/types";
import { useAuthStore } from "@/stores/auth";
import { expectAccessible } from "../../../tests/a11y";
import OfflineCopyCard from "./OfflineCopyCard.vue";

const api = vi.hoisted(() => ({ setEnabled: vi.fn() }));
vi.mock("@/api/client", () => ({
  offlineApi: api,
  extractApiError: (e: Error) => ({ message: e.message }),
}));

function mountCard(offlineCopy?: boolean) {
  useAuthStore().user = { id: "u1", offline_copy: offlineCopy } as User;
  return mount(OfflineCopyCard, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
const isOn = (w: ReturnType<typeof mountCard>) =>
  w.get('input[role="switch"]').attributes("aria-checked") === "true";
const message = () => document.querySelector(".el-message")?.textContent;

enableAutoUnmount(afterEach);

// Audit C-029 : la copie hors ligne est un réglage du compte, coupé tant que le membre ne la demande pas.
describe("OfflineCopyCard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.setEnabled.mockReset().mockResolvedValue(undefined);
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("coupée par défaut ; demandée, puis arrêtée", async () => {
    const w = mountCard();
    expect(isOn(w)).toBe(false);
    await expectAccessible(w, "OfflineCopyCard");
    await w.get(".el-switch").trigger("click");
    await flushPromises();
    expect(api.setEnabled).toHaveBeenLastCalledWith(true);
    expect(useAuthStore().user?.offline_copy).toBe(true);
    expect(isOn(w)).toBe(true);
    expect(message()).toContain("Copie hors ligne demandée");
    await w.get(".el-switch").trigger("click");
    await flushPromises();
    expect(api.setEnabled).toHaveBeenLastCalledWith(false);
    expect(isOn(w)).toBe(false);
  });

  it("un échec le dit et laisse le réglage tel quel", async () => {
    api.setEnabled.mockRejectedValue(new Error("serveur en panne"));
    const w = mountCard(true);
    await w.get(".el-switch").trigger("click");
    await flushPromises();
    expect(useAuthStore().user?.offline_copy).toBe(true);
    expect(isOn(w)).toBe(true);
    expect(message()).toContain("serveur en panne");
  });
});
