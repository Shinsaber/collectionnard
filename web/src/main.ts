import { createApp } from "vue";
import { createPinia } from "pinia";
import { installElementPlus } from "./plugins/elementPlus";
import "element-plus/theme-chalk/dark/css-vars.css";
import "primeicons/primeicons.css";
import "@/assets/main.css";

import App from "./App.vue";
import router from "./router";
import { i18n } from "./i18n";
import { langReady } from "./composables/useLang";
import { setupMissingFile } from "./missingFile";
import { setupPwa } from "./pwa";
import { useAuthStore } from "./stores/auth";
// Thème mémorisé (ou du système) posé dès le démarrage : les pages publiques, sans carte
// utilisateur, l'oubliaient au rechargement (retours v0.4.0).
import "./composables/useTheme";

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
// Avant le routeur, qui charge la première page (son fichier peut déjà manquer).
setupMissingFile();
app.use(router);
app.use(i18n);
// Element Plus (MIT) : seuls les composants utilisés, enregistrés globalement par
// plugins/elementPlus.ts ; la locale suit la langue de l'app (ElConfigProvider dans
// App.vue). Le mode sombre suit la classe `html.dark` posée par useTheme (dark/css-vars.css).
installElementPlus(app);

// Monté une fois le catalogue de la langue choisie chargé (les autres que le français arrivent à la demande,
// audit Q-032) : jamais un premier écran en français pour qui a choisi une autre langue.
void langReady.finally(() => {
  app.mount("#app");
  setupPwa();
});

// Déconnexion faite sans réseau (audit S-027) : la session du cookie est révoquée au lancement suivant et au retour
// du réseau.
const auth = useAuthStore(pinia);
void auth.finishLogout();
window.addEventListener("online", () => void auth.finishLogout());
