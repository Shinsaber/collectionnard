// Sections d'avis et d'articles chargées à la demande (audit Q-021) : markdown-it et DOMPurify, que tire ReviewCard,
// ne partent qu'avec l'onglet qui les montre, plus avec chaque fiche d'item.
import { defineAsyncComponent } from "vue";

export const ReviewSection = defineAsyncComponent(
  () => import("./ReviewSection.vue"),
);
export const ArticleSection = defineAsyncComponent(
  () => import("./ArticleSection.vue"),
);
