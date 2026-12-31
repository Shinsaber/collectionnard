// Zoom et déplacement d'un grand dessin en HTML. Le déplacement est le défilement du navigateur : le clavier, le doigt
// et les lecteurs d'écran amènent d'eux-mêmes un élément dans la vue. S'y ajoutent le glissé à la souris et le zoom
// (boutons, Ctrl + molette, pincement d'un pavé tactile).
import { nextTick, onBeforeUnmount, onMounted, ref, type Ref } from "vue";

export const MIN_SCALE = 0.3;
export const MAX_SCALE = 1.6;
/** Échelle de départ la plus petite : dessous, les textes ne se lisent plus et les cibles passent sous 44 px. */
export const READABLE_SCALE = 0.8;

const clamp = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/**
 * `viewport` défile ; `content` a la taille du dessin à l'échelle. `size` : taille du dessin à l'échelle 1 ;
 * `home` : le point, dans ce repère, que l'on montre d'abord.
 */
export function useZoomCanvas(
  viewport: Ref<HTMLElement | null>,
  content: Ref<HTMLElement | null>,
  size: () => { width: number; height: number },
  home: () => { x: number; y: number },
) {
  const scale = ref(1);
  const dragging = ref(false);

  /** Amène le point `at` du dessin sous le point (x, y) de la fenêtre. */
  function place(at: { x: number; y: number }, x: number, y: number) {
    const box = content.value!.getBoundingClientRect();
    viewport.value!.scrollLeft += box.left + at.x * scale.value - x;
    viewport.value!.scrollTop += box.top + at.y * scale.value - y;
  }
  function center() {
    const v = viewport.value!.getBoundingClientRect();
    return { x: v.left + v.width / 2, y: v.top + v.height / 2 };
  }

  /** Change l'échelle sans bouger le point visé : le milieu, ou celui du pointeur. */
  async function zoomTo(next: number, pointer?: { x: number; y: number }) {
    if (!viewport.value || !content.value) return;
    const { x, y } = pointer ?? center();
    const box = content.value.getBoundingClientRect();
    const at = {
      x: (x - box.left) / scale.value,
      y: (y - box.top) / scale.value,
    };
    scale.value = clamp(next);
    await nextTick();
    place(at, x, y);
  }
  const zoomBy = (factor: number) => zoomTo(scale.value * factor);

  /** Échelle qui montre tout le dessin, jamais agrandi. */
  function fitScale(): number {
    const { width, height } = size();
    const v = viewport.value;
    if (!v?.clientWidth || !v.clientHeight) return 1;
    return Math.min(1, v.clientWidth / width, v.clientHeight / height);
  }
  async function showHome(next = scale.value) {
    scale.value = clamp(next);
    await nextTick();
    if (!viewport.value || !content.value) return;
    const { x, y } = center();
    place(home(), x, y);
  }
  const fit = () => showHome(fitScale());
  const recenter = () => showHome(Math.max(READABLE_SCALE, fitScale()));

  function onWheel(e: WheelEvent) {
    // Sans Ctrl, la molette fait défiler, comme partout. Le pincement d'un pavé tactile arrive avec Ctrl.
    if (!e.ctrlKey) return;
    e.preventDefault();
    void zoomTo(scale.value * Math.exp(-e.deltaY / 300), {
      x: e.clientX,
      y: e.clientY,
    });
  }

  let last = { x: 0, y: 0 };
  function onPointerDown(e: PointerEvent) {
    // Au doigt, le navigateur fait déjà défiler ; sur une fiche ou un bouton, c'est un clic.
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    if ((e.target as Element).closest("button, a")) return;
    // Sur la barre de défilement, le navigateur s'en charge.
    const v = viewport.value!;
    const box = v.getBoundingClientRect();
    if (
      e.clientX > box.left + v.clientWidth ||
      e.clientY > box.top + v.clientHeight
    )
      return;
    dragging.value = true;
    last = { x: e.clientX, y: e.clientY };
    v.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: PointerEvent) {
    if (!dragging.value) return;
    viewport.value!.scrollLeft -= e.clientX - last.x;
    viewport.value!.scrollTop -= e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
  }
  const endDrag = () => {
    dragging.value = false;
  };

  const listeners = {
    pointerdown: onPointerDown,
    pointermove: onPointerMove,
    pointerup: endDrag,
    pointercancel: endDrag,
  };
  let bound: HTMLElement | null = null;
  onMounted(() => {
    bound = viewport.value;
    if (!bound) return;
    // Non passif : le navigateur agrandirait la page.
    bound.addEventListener("wheel", onWheel, { passive: false });
    for (const [name, fn] of Object.entries(listeners))
      bound.addEventListener(name, fn as EventListener);
    void recenter();
  });
  onBeforeUnmount(() => {
    bound?.removeEventListener("wheel", onWheel);
    for (const [name, fn] of Object.entries(listeners))
      bound?.removeEventListener(name, fn as EventListener);
  });

  return { scale, dragging, zoomBy, fit, recenter };
}
