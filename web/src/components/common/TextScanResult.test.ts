import { enableAutoUnmount, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import type { Lang } from "@/i18n/langs";
import { expectAccessible } from "../../../tests/a11y";
import TextScanResult from "./TextScanResult.vue";

// Lot M6 : résultat d'une lecture, les deux lectures modifiables chacune de leur côté.
enableAutoUnmount(afterEach);

function mountResult(props: Record<string, unknown> = {}) {
  const w = mount(TextScanResult, {
    props: {
      texts: ["Première lecture", "Seconde lecture"] as [string, string],
      shown: 0 as 0 | 1,
      lang: "fr" as Lang,
      "onUpdate:texts": (v: [string, string]) => w.setProps({ texts: v }),
      "onUpdate:shown": (v: 0 | 1) => w.setProps({ shown: v }),
      ...props,
    },
    attachTo: document.body,
    global: { plugins: [ElementPlus] },
  });
  return w;
}

const textarea = (w: ReturnType<typeof mountResult>) =>
  w.find('textarea[data-test="text-scan-text"]');

describe("TextScanResult", () => {
  it("montre la lecture proposée, étiquetée par sa langue", async () => {
    const w = mountResult();
    expect(w.find("label").text()).toBe("Texte lu (FR)");
    const area = textarea(w);
    expect((area.element as HTMLTextAreaElement).value).toBe(
      "Première lecture",
    );
    expect(area.attributes("lang")).toBe("fr");
    expect(w.find('[data-test="text-scan-empty"]').exists()).toBe(false);
    expect(w.find('[data-test="text-scan-publisher"]').exists()).toBe(false);
    await expectAccessible(w, "TextScanResult");
  });

  it("passe d'une lecture à l'autre, chacune gardant ses corrections", async () => {
    const w = mountResult();
    await textarea(w).setValue("Première lecture, corrigée");
    expect(w.props("texts")).toEqual([
      "Première lecture, corrigée",
      "Seconde lecture",
    ]);
    const other = w.find('[data-test="text-scan-other"]');
    expect(other.text()).toBe("Voir l'autre lecture");
    await other.trigger("click");
    expect(w.props("shown")).toBe(1);
    expect((textarea(w).element as HTMLTextAreaElement).value).toBe(
      "Seconde lecture",
    );
    await textarea(w).setValue("Seconde, corrigée");
    expect(w.props("texts")).toEqual([
      "Première lecture, corrigée",
      "Seconde, corrigée",
    ]);
    expect(w.find('[data-test="text-scan-other"]').text()).toBe(
      "Revenir à la première lecture",
    );
  });

  it("ne propose pas une autre lecture vide ou identique", () => {
    for (const second of ["", "  Première lecture "]) {
      const w = mountResult({ texts: ["Première lecture", second] });
      expect(w.find('[data-test="text-scan-other"]').exists()).toBe(false);
    }
  });

  it("dit qu'aucun texte n'a été lu et demande une autre photo", async () => {
    const w = mountResult({
      texts: ["", ""],
      publisherField: "Quatrième de couverture",
    });
    expect(w.find('[data-test="text-scan-empty"]').text()).toMatch(
      /^Aucun texte lu/,
    );
    expect(
      w.find('[data-test="text-scan-to-publisher"]').attributes("disabled"),
    ).toBeDefined();
    await w.find('[data-test="text-scan-again"]').trigger("click");
    expect(w.emitted("other-photo")).toHaveLength(1);
  });

  it("rappelle le champ du texte d'un éditeur", async () => {
    const w = mountResult({ publisherField: "Quatrième de couverture" });
    expect(w.find('[data-test="text-scan-publisher"]').text()).toContain(
      "Texte d'un éditeur ? Il a sa place dans « Quatrième de couverture »",
    );
    const to = w.find('[data-test="text-scan-to-publisher"]');
    expect(to.text()).toBe("Mettre dans « Quatrième de couverture »");
    await to.trigger("click");
    expect(w.emitted("to-publisher")).toHaveLength(1);
    await expectAccessible(w, "TextScanResult (texte d'un éditeur)");
  });
});
