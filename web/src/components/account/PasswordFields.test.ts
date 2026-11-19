import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import PasswordFields from "./PasswordFields.vue";

function mountFields(label?: string) {
  const w = mount(PasswordFields, {
    props: { modelValue: "", ...(label ? { label } : {}) },
    global: { plugins: [ElementPlus] },
  });
  const [first, second] = w.findAll("input");
  return { w, first: first!, second: second! };
}
const lastEmitted = (w: ReturnType<typeof mountFields>["w"]) =>
  w.emitted("update:modelValue")?.slice(-1)[0]?.[0];

describe("PasswordFields", () => {
  it("affiche les deux champs, libellés, avec la longueur minimale", async () => {
    const { w, first, second } = mountFields();
    await flushPromises();
    const labels = w.findAll("label").map((l) => l.text());
    expect(labels).toEqual([
      "Nouveau mot de passe",
      "Confirmer le mot de passe",
    ]);
    expect(w.findAll("label")[0]!.attributes("for")).toBe(
      first.attributes("id"),
    );
    expect(w.findAll("label")[1]!.attributes("for")).toBe(
      second.attributes("id"),
    );
    expect(w.text()).toContain("Au moins 8 caractères.");
    expect(first.attributes("type")).toBe("password");
    expect(mountFields("Mot de passe").w.find("label").text()).toBe(
      "Mot de passe",
    );
  });

  it("émet le mot de passe quand il fait 8 caractères et que la confirmation est identique", async () => {
    const { w, first, second } = mountFields();
    await first.setValue("abcdefgh");
    expect(lastEmitted(w)).toBe("");
    await second.setValue("abcdefgh");
    expect(lastEmitted(w)).toBe("abcdefgh");
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });

  it("n'émet qu'une valeur vide pour un mot de passe trop court, même confirmé", async () => {
    const { w, first, second } = mountFields();
    await first.setValue("abcdefg");
    await second.setValue("abcdefg");
    expect(lastEmitted(w)).toBe("");
    // La consigne passe en rouge une fois le champ quitté.
    expect(w.find("small").classes()).not.toContain("text-danger");
    await first.trigger("blur");
    expect(w.find("small").classes()).toContain("text-danger");
  });

  it("compte les caractères, pas les unités UTF-16", async () => {
    const { w, first, second } = mountFields();
    // 7 emojis = 14 unités UTF-16 : trop court.
    const seven = "😀".repeat(7);
    await first.setValue(seven);
    await second.setValue(seven);
    expect(lastEmitted(w)).toBe("");
    await first.setValue(`${seven}é`);
    await second.setValue(`${seven}é`);
    expect(lastEmitted(w)).toBe(`${seven}é`);
  });

  it("signale deux saisies différentes et retire la valeur émise", async () => {
    const { w, first, second } = mountFields();
    await first.setValue("motdepasse");
    await second.setValue("motdepasse");
    expect(lastEmitted(w)).toBe("motdepasse");
    await second.setValue("motdepasso");
    expect(lastEmitted(w)).toBe("");
    expect(w.find('[role="alert"]').text()).toBe("Les deux saisies diffèrent.");
  });
});

// Audit U-022 : « trop court » n'était dit que par la couleur, et la consigne n'était pas reliée au champ.
describe("PasswordFields — erreurs", () => {
  it("dit qu'un mot de passe est trop court, relié au champ et marqué invalide", async () => {
    const w = mount(PasswordFields, {
      props: { modelValue: "" },
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    const [first, second] = w.findAll("input");
    const described = (input: typeof first) =>
      document.getElementById(input!.attributes("aria-describedby") ?? "")
        ?.textContent ?? "";
    expect(described(first)).toBe("Au moins 8 caractères.");
    expect(first!.attributes("aria-invalid")).toBeUndefined();

    await first!.setValue("abc");
    await first!.trigger("blur");
    expect(first!.attributes("aria-invalid")).toBe("true");
    const alert = w.get('[role="alert"]');
    expect(alert.text()).toBe("Trop court : 8 caractères au moins.");
    expect(described(first).trim()).toBe(alert.text());

    await second!.setValue("abd");
    expect(second!.attributes("aria-invalid")).toBe("true");
    expect(described(second).trim()).toBe("Les deux saisies diffèrent.");
    await expectAccessible(document.body, "PasswordFields");
    w.unmount();
  });
});
