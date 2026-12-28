// Validation des champs d'un formulaire généré (DynamicForm) contre leur JSON Schema :
// à la sortie d'un champ (blur), puis à chaque saisie tant qu'il est en erreur, et pour tous
// les champs à l'envoi (`validate`). Les erreurs renvoyées par l'API passent par `setErrors`.
import { reactive, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";
import { labelled } from "@/lib/labelled";
import { fieldHelp, fieldLabel, requiredOneOf } from "@/lib/schema";
import { useLang } from "./useLang";
import {
  checkValue,
  jsonErrorPosition,
  type Issue,
  type Schema,
} from "@/lib/validateValue";

function isAbsent(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function useSchemaValidation(
  schema: ComputedRef<Schema>,
  model: ComputedRef<Record<string, unknown>>,
) {
  const { t } = useI18n();
  const { lang } = useLang();
  const errors = reactive<Record<string, string>>({});
  const touched = reactive<Record<string, boolean>>({});
  /** Saisie JSON en cours (champs objet / liste sans widget) : gardée telle quelle si invalide. */
  const drafts = reactive<Record<string, string>>({});

  function propOf(name: string): Schema | undefined {
    return (schema.value.properties as Record<string, Schema> | undefined)?.[
      name
    ];
  }

  function isRequired(name: string): boolean {
    return ((schema.value.required as string[] | undefined) ?? []).includes(
      name,
    );
  }

  function message(name: string, issue: Issue): string {
    const params = { ...issue.params };
    // Motif du champ lui-même : son aide (x-help) le dit mieux que l'expression.
    // Une valeur d'une liste aussi (« 2 »), jamais une propriété d'un objet.
    const help = /\D/.test(issue.path)
      ? ""
      : fieldHelp(propOf(name), lang.value);
    // Sa première phrase dit le format ; le reste se lit déjà sous le champ.
    if (issue.key === "pattern" && help) params.hint = help.split(". ")[0]!;
    if (issue.key === "type")
      params.type = t(`errors.check.types.${params.type}`);
    // Un nombre de caractères ou d'éléments choisit le pluriel.
    const n = typeof params.n === "number" ? params.n : 1;
    const text = t(`errors.check.${issue.key}`, params, n);
    return issue.path ? labelled(issue.path, text) : text;
  }

  /** Erreur d'un champ pour une valeur, ou "" s'il est valide. */
  function fieldError(name: string, value: unknown): string {
    if (name in drafts) {
      try {
        JSON.parse(drafts[name]!);
      } catch (e) {
        // Ligne et colonne quand le navigateur les donne (audit U-053).
        const at = jsonErrorPosition(e, drafts[name]!);
        return at ? t("errors.check.jsonAt", at) : t("errors.check.json");
      }
    }
    if (isAbsent(value)) return isRequired(name) ? t("errors.required") : "";
    const issue = checkValue(propOf(name), value);
    return issue ? message(name, issue) : "";
  }

  function check(name: string, value: unknown) {
    const e = fieldError(name, value);
    if (e) errors[name] = e;
    else delete errors[name];
  }

  /** Sortie d'un champ : vérifié, puis revérifié à chaque saisie. */
  function touch(name: string) {
    touched[name] = true;
    check(name, model.value[name]);
  }

  /** Après une saisie : revérifie un champ déjà visité ou en erreur. */
  function changed(name: string, value: unknown) {
    if (touched[name] || errors[name]) check(name, value);
    // « Au moins un de ces champs » : saisir l'un efface l'erreur portée par le premier.
    const oneOf = requiredOneOf(schema.value);
    const first = oneOf[0];
    if (first && first !== name && errors[first] && oneOf.includes(name))
      check(first, model.value[first]);
  }

  function clearErrors() {
    for (const key of Object.keys(errors)) delete errors[key];
  }

  /** Tous les champs, avant l'envoi : false si l'un est en erreur. */
  function validate(names: string[]): boolean {
    clearErrors();
    for (const name of names) {
      touched[name] = true;
      check(name, model.value[name]);
    }
    const oneOf = requiredOneOf(schema.value);
    const first = oneOf[0];
    if (first && oneOf.every((k) => isAbsent(model.value[k]) && !errors[k]))
      errors[first] = t("errors.requiredOneOf", {
        fields: oneOf
          .map((k) => fieldLabel(schema.value, k, lang.value))
          .join(", "),
      });
    return Object.keys(errors).length === 0;
  }

  function setErrors(fieldErrors: Record<string, string>) {
    clearErrors();
    Object.assign(errors, fieldErrors);
  }

  return {
    errors,
    drafts,
    touch,
    changed,
    check,
    validate,
    setErrors,
    clearErrors,
  };
}
