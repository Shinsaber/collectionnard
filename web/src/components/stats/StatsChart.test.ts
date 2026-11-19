import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import StatsChart from "./StatsChart.vue";

describe("StatsChart", () => {
  it("dessine en SVG et résume les valeurs pour les lecteurs d'écran", async () => {
    const w = mount(StatsChart, {
      props: {
        kind: "bar",
        title: "État",
        labels: ["Neuf", "Bon"],
        values: [3, 1.5],
      },
      attachTo: document.body,
    });
    await flushPromises();
    const img = w.get('[role="img"]');
    expect(img.attributes("aria-label")).toBe("État : Neuf 3, Bon 1,5");
    expect(w.find("svg").exists()).toBe(true);
    w.unmount();
  });

  // Audit U-037 : le résumé coupait toute série à ses 12 premières valeurs ; d'une chronologie de deux ans, le lecteur
  // d'écran n'entendait jamais les mois récents.
  it("résume les 12 derniers mois d'une chronologie, et donne toutes les valeurs dans un tableau replié", async () => {
    const labels = Array.from(
      { length: 24 },
      (_, i) =>
        `${String((i % 12) + 1).padStart(2, "0")}/${2025 + Math.floor(i / 12)}`,
    );
    const values = labels.map((_, i) => i + 1);
    const w = mount(StatsChart, {
      props: { kind: "line", title: "Ajouts", labels, values },
      attachTo: document.body,
    });
    await flushPromises();
    const summary = w.get('[role="img"]').attributes("aria-label")!;
    expect(summary).toMatch(
      /^Ajouts \(les 12 derniers sur 24\) : 01\/2026 13, /,
    );
    expect(summary).toMatch(/12\/2026 24$/);
    expect(summary).not.toContain("2025");

    const details = w.get('[data-test="chart-values"]');
    expect(details.element.hasAttribute("open")).toBe(false);
    expect(details.findAll("tbody tr")).toHaveLength(24);
    const first = details.find("tbody tr");
    expect([first.get("th").text(), first.get("td").text()]).toEqual([
      "01/2025",
      "1",
    ]);
    expect(details.get("caption").text()).toBe("Ajouts");
    await expectAccessible(w, "StatsChart");
    w.unmount();
  });
});
