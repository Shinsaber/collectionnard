// Routeur en mémoire d'un test de montage : toute page de rédaction se garde (`useLeaveGuard`) et en demande un.
import { createMemoryHistory, createRouter } from "vue-router";

export const testRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
