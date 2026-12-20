import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LegalDocument, LegalKind } from "@/api/types";
import { answerConfirm } from "../../../tests/messageBox";
import { expectAccessible } from "../../../tests/a11y";
import LegalDocumentEditor from "./LegalDocumentEditor.vue";

const api = vi.hoisted(() => ({ get: vi.fn(), publish: vi.fn() }));
vi.mock("@/api/client", () => ({
  legalApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

enableAutoUnmount(afterEach);

const published = (
  kind: LegalKind,
  version: number,
  body: Record<string, string>,
): LegalDocument => ({
  kind,
  version,
  body,
  requires_acceptance: false,
  published_at: "2026-11-20T10:00:00Z",
});

async function mountEditor(kind: LegalKind) {
  const wrapper = mount(LegalDocumentEditor, {
    props: { kind },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
}
const textarea = (w: Awaited<ReturnType<typeof mountEditor>>) =>
  w.get<HTMLTextAreaElement>('textarea[data-test="text"]');
const publishButton = (w: Awaited<ReturnType<typeof mountEditor>>) =>
  w.get('[data-test="publish"]');

describe("LegalDocumentEditor", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.publish.mockReset();
  });

  it("reprend la version publiée et publie la suivante, qui demande une acceptation", async () => {
    api.get.mockResolvedValue(
      published("terms", 2, { fr: "## Règles", en: "## Rules" }),
    );
    api.publish.mockImplementation((kind, data) =>
      Promise.resolve({
        ...published(kind, 3, data.body),
        requires_acceptance: true,
      }),
    );
    const wrapper = await mountEditor("terms");
    expect(wrapper.get('[data-test="current-version"]').text()).toContain(
      "Version 2",
    );
    expect(textarea(wrapper).element.value).toBe("## Règles");
    expect(publishButton(wrapper).attributes("disabled")).toBeDefined();
    await expectAccessible(wrapper, "LegalDocumentEditor");

    await textarea(wrapper).setValue("## Règles\n\nNouvelle règle.");
    expect(wrapper.emitted("dirty")!.slice(-1)[0]).toEqual([true]);
    expect(publishButton(wrapper).text()).toBe("Publier la version 3");
    await publishButton(wrapper).trigger("click");
    expect(await answerConfirm(true)).toContain(
      "chaque membre devra l'accepter",
    );
    await vi.waitFor(() =>
      expect(api.publish).toHaveBeenCalledWith("terms", {
        body: { fr: "## Règles\n\nNouvelle règle.", en: "## Rules" },
        requires_acceptance: true,
      }),
    );
    await flushPromises();
    expect(wrapper.get('[data-test="current-version"]').text()).toContain(
      "Version 3",
    );
    expect(wrapper.emitted("dirty")!.slice(-1)[0]).toEqual([false]);
  });

  it("une correction de forme ne demande pas d'acceptation ; une annulation ne publie rien", async () => {
    api.get.mockResolvedValue(published("terms", 1, { fr: "## Règles" }));
    api.publish.mockImplementation((kind, data) =>
      Promise.resolve(published(kind, 2, data.body)),
    );
    const wrapper = await mountEditor("terms");
    await textarea(wrapper).setValue("## Règles.");
    await wrapper
      .get('[data-test="requires-acceptance"] input')
      .setValue(false);
    await publishButton(wrapper).trigger("click");
    await answerConfirm(false);
    expect(api.publish).not.toHaveBeenCalled();
    await publishButton(wrapper).trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(api.publish).toHaveBeenCalledWith("terms", {
        body: { fr: "## Règles." },
        requires_acceptance: false,
      }),
    );
  });

  it("part du modèle livré, signale ses passages à compléter et en montre l'aperçu", async () => {
    api.get.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    });
    const wrapper = await mountEditor("legal_notice");
    expect(wrapper.get('[data-test="current-version"]').text()).toBe(
      "Aucune version publiée.",
    );
    expect(wrapper.find('[data-test="requires-acceptance"]').exists()).toBe(
      false,
    );
    await wrapper.get('[data-test="from-template"]').trigger("click");
    // Le modèle arrive par un import() dynamique.
    await vi.waitFor(() =>
      expect(textarea(wrapper).element.value).toContain("## Hébergeur"),
    );
    await flushPromises();
    expect(wrapper.find('[data-test="placeholders"]').exists()).toBe(true);

    await wrapper.get('[data-test="preview-mode"] input').setValue(true);
    expect(wrapper.get('[data-test="preview"] h2').text()).toBe("Éditeur");
  });

  it("demande avant de remplacer un texte par le modèle", async () => {
    api.get.mockResolvedValue(published("privacy", 1, { fr: "Mon texte" }));
    const wrapper = await mountEditor("privacy");
    await wrapper.get('[data-test="from-template"]').trigger("click");
    expect(await answerConfirm(false)).toContain(
      "Remplacer le texte en Français",
    );
    expect(textarea(wrapper).element.value).toBe("Mon texte");
  });

  it("une erreur de chargement se réessaie", async () => {
    api.get
      .mockRejectedValueOnce(new Error("réseau coupé"))
      .mockResolvedValue(published("privacy", 1, { fr: "Texte" }));
    const wrapper = await mountEditor("privacy");
    expect(wrapper.get('[data-test="load-error"]').text()).toContain(
      "réseau coupé",
    );
    await wrapper.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(textarea(wrapper).element.value).toBe("Texte");
  });
});
