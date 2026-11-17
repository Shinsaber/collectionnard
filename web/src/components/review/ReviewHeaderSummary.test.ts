import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import type { Review, ReviewSummary } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import ReviewHeaderSummary from "./ReviewHeaderSummary.vue";

const summary = (over: Partial<ReviewSummary> = {}): ReviewSummary => ({
  enabled: true,
  count: 12,
  rating: 8.2,
  min_ratings: 5,
  note_only_count: 0,
  criteria: [],
  context_items: [],
  ...over,
});

function mountSummary(s: ReviewSummary, mine: Review | null = null) {
  return mount(ReviewHeaderSummary, {
    props: { summary: s, mine },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

describe("ReviewHeaderSummary", () => {
  // Audit U-034 : l'étiquette « Voir les avis » remplaçait la note et le nombre d'avis dans le nom du bouton.
  it("nomme le bouton par la note, le nombre d'avis et son action", async () => {
    const w = mountSummary(summary(), { id: "r", rating: 7 } as Review);
    const button = w.get('[data-test="review-header"]');
    expect(button.attributes("aria-label")).toBeUndefined();
    expect(button.text()).toContain("8,2/10");
    expect(button.text()).toContain("12 notes");
    expect(button.text()).toMatch(/Voir les avis$/);
    // Les étoiles de la moyenne redisent la note écrite : masquées ; celles de ma note la portent.
    const stars = button.findAll('[role="img"]');
    expect(stars[0]!.attributes("aria-hidden")).toBe("true");
    expect(stars[1]!.attributes("aria-label")).toBe("7 sur 10");
    await expectAccessible(w, "ReviewHeaderSummary");
    await button.trigger("click");
    expect(w.emitted("open")).toHaveLength(1);
    w.unmount();
  });

  it("sans moyenne, dit le seuil et propose d'écrire un avis", () => {
    const w = mountSummary(summary({ count: 2, rating: null }));
    expect(w.get('[data-test="review-header-count"]').text()).toBe(
      "2 notes, moyenne à partir de 5",
    );
    expect(w.find('[data-test="review-header-write"]').exists()).toBe(true);
    w.unmount();
  });
});
