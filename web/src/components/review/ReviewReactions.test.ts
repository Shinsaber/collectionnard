import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Review } from "@/api/types";

const react = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  reviewApi: { react },
  extractApiError: () => ({ message: "" }),
}));

import ReviewReactions from "./ReviewReactions.vue";

function review(over: Partial<Review> = {}): Review {
  return {
    id: "r1",
    item_id: "i1",
    rating: 8,
    body: "",
    spoiler: false,
    lang: "fr",
    visibility: "public",
    reactions: { interesting: 3, funny: 1 },
    my_reactions: ["interesting"],
    created_at: "",
    updated_at: "",
    ...over,
  };
}

function mountReactions(r: Review, interactive: boolean) {
  return mount(ReviewReactions, {
    props: { review: r, interactive },
    global: { plugins: [ElementPlus] },
  });
}

const reaction = (w: ReturnType<typeof mountReactions>, kind: string) =>
  w.find(`[data-test="reaction-${kind}"]`);
const count = (w: ReturnType<typeof mountReactions>, kind: string) =>
  reaction(w, kind).find(".font-mono").exists()
    ? reaction(w, kind).find(".font-mono").text()
    : "";

describe("ReviewReactions", () => {
  beforeEach(() => {
    react.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("propose les quatre réactions avec leur compte et celles du lecteur", () => {
    const w = mountReactions(review(), true);
    expect(
      w.find('[data-test="review-reactions"]').attributes("aria-label"),
    ).toBe("Réactions");
    const buttons = w.findAll("button");
    expect(buttons.map((b) => b.attributes("title"))).toEqual([
      "Intéressant",
      "Ça donne envie",
      "Drôle",
      "Désapprouvé",
    ]);
    expect(reaction(w, "interesting").attributes("aria-pressed")).toBe("true");
    expect(reaction(w, "funny").attributes("aria-pressed")).toBe("false");
    expect(count(w, "interesting")).toBe("3");
    expect(count(w, "tempting")).toBe("");
    // Audit U-009 : 44 px au toucher.
    expect(reaction(w, "interesting").classes()).toContain(
      "pointer-coarse:h-11",
    );
  });

  it("ajoute puis retire une réaction, compte à l'appui", async () => {
    const w = mountReactions(review(), true);
    await reaction(w, "funny").trigger("click");
    await flushPromises();
    expect(react).toHaveBeenLastCalledWith("r1", "funny", true);
    expect(count(w, "funny")).toBe("2");
    expect(reaction(w, "funny").attributes("aria-pressed")).toBe("true");

    await reaction(w, "interesting").trigger("click");
    await flushPromises();
    expect(react).toHaveBeenLastCalledWith("r1", "interesting", false);
    expect(count(w, "interesting")).toBe("2");
    expect(reaction(w, "interesting").attributes("aria-pressed")).toBe("false");
  });

  it("en lecture seule, ne montre que les réactions reçues, sans bouton", () => {
    const w = mountReactions(review(), false);
    expect(w.findAll("button")).toHaveLength(0);
    expect(reaction(w, "interesting").exists()).toBe(true);
    expect(count(w, "interesting")).toBe("3");
    expect(reaction(w, "funny").exists()).toBe(true);
    expect(reaction(w, "tempting").exists()).toBe(false);
    expect(reaction(w, "disapprove").exists()).toBe(false);
  });

  it("garde le compte inchangé si le serveur refuse", async () => {
    react.mockRejectedValue(new Error("403"));
    const w = mountReactions(review(), true);
    await reaction(w, "tempting").trigger("click");
    await flushPromises();
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(count(w, "tempting")).toBe("");
    expect(reaction(w, "tempting").attributes("aria-pressed")).toBe("false");
    expect(reaction(w, "tempting").attributes("disabled")).toBeUndefined();
  });

  it("repart des comptes d'un nouvel avis", async () => {
    const w = mountReactions(review(), true);
    await w.setProps({
      review: review({
        id: "r2",
        reactions: { disapprove: 4 },
        my_reactions: [],
      }),
    });
    expect(count(w, "interesting")).toBe("");
    expect(count(w, "disapprove")).toBe("4");
    expect(reaction(w, "interesting").attributes("aria-pressed")).toBe("false");
  });
});
