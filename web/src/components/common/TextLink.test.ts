import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import { testRouter } from "../../../tests/router";
import BackLink from "./BackLink.vue";
import TextLink from "./TextLink.vue";

enableAutoUnmount(afterEach);

const ZONE = "pointer-coarse:min-h-11";

function build(props: Record<string, unknown>) {
  return mount(TextLink, {
    props,
    slots: { default: "Ouvrir" },
    global: { plugins: [testRouter()] },
    attachTo: document.body,
  });
}

describe("TextLink", () => {
  it("mène à une page de l'application, avec sa zone de toucher", async () => {
    const w = build({ to: "/items/1" });
    expect(w.element.tagName).toBe("A");
    expect(w.attributes("href")).toBe("/items/1");
    expect(w.attributes("type")).toBeUndefined();
    expect(w.classes()).toEqual(expect.arrayContaining(["text-link", ZONE]));
    await expectAccessible(w, "TextLink");
  });

  it("mène à une adresse, et garde les attributs de la page", () => {
    const w = build({
      href: "https://exemple.test/",
      target: "_blank",
      rel: "nofollow ugc noopener noreferrer",
    });
    expect(w.element.tagName).toBe("A");
    expect(w.attributes("href")).toBe("https://exemple.test/");
    expect(w.attributes("target")).toBe("_blank");
    expect(w.attributes("rel")).toBe("nofollow ugc noopener noreferrer");
  });

  it("est un bouton sans adresse, qui n'envoie pas de formulaire", async () => {
    const onClick = vi.fn();
    const w = build({ onClick });
    expect(w.element.tagName).toBe("BUTTON");
    expect(w.attributes("type")).toBe("button");
    await w.trigger("click");
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("suit la phrase quand il est au milieu d'un texte", () => {
    const w = build({ to: "/", inline: true, underline: true });
    expect(w.classes()).not.toContain(ZONE);
    expect(w.classes()).not.toContain("inline-flex");
    expect(w.classes()).toContain("underline");
  });
});

describe("BackLink", () => {
  it("dit où il ramène, sa flèche tue pour un lecteur d'écran", async () => {
    const w = mount(BackLink, {
      props: { to: "/collections", label: "Mes collections" },
      global: { plugins: [testRouter()] },
      attachTo: document.body,
    });
    expect(w.text()).toBe("Mes collections");
    expect(w.attributes("href")).toBe("/collections");
    expect(w.classes()).toContain(ZONE);
    expect(w.get("i").attributes("aria-hidden")).toBe("true");
    await expectAccessible(w, "BackLink");
  });
});
