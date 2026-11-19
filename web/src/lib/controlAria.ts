// Directive `v-control-aria` (audit U-016) : pose des attributs d'accessibilité sur le contrôle même d'un composant
// d'Element Plus. ElSelect et ElInputNumber gardent les attributs reçus sur leur `div` racine, où un lecteur d'écran
// ne les lit pas ; la directive les reporte sur l'`input` ou la `textarea` intérieurs, et les retire quand la valeur
// est `undefined`.
import type { Directive, DirectiveBinding } from "vue";

export type ControlAria = Record<string, string | undefined>;

export function setControlAria(
  el: HTMLElement,
  { value }: Pick<DirectiveBinding<ControlAria>, "value">,
) {
  const control = el.matches("input, textarea")
    ? el
    : el.querySelector("input:not([type='file']), textarea");
  for (const [name, v] of Object.entries(value)) {
    if (v === undefined) control?.removeAttribute(name);
    else control?.setAttribute(name, v);
  }
}

export const vControlAria: Directive<HTMLElement, ControlAria> = {
  mounted: setControlAria,
  updated: setControlAria,
};
