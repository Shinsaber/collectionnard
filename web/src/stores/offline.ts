import { defineStore } from "pinia";
import { ref, shallowRef, watch } from "vue";
import axios from "axios";
import { offlineApi } from "@/api/client";
import { sessionAccount } from "@/api/session";
import {
  clearOfflineData,
  idbGet,
  idbSet,
  offlineGeneration,
  offlineGuard,
} from "@/lib/offlineDb";
import { syncCovers } from "@/lib/offlineCovers";
import type { OfflineSnapshot } from "@/api/types";

/** Délai minimal entre deux synchronisations automatiques (ouverture, retour du réseau). */
const SYNC_INTERVAL = 5 * 60_000;

/**
 * Copie hors ligne des collections (lot E5b), pour qui l'a demandée (réglage du compte, audit C-029) : chargée depuis
 * IndexedDB, rafraîchie par GET /me/offline quand le serveur répond. Elle suit la session : effacée avec elle, et
 * rien de ce qui était en route ne la réécrit (`offlineGuard`, audit S-038). `reachable` passe à faux dès qu'un appel échoue
 * faute de réseau (navigator.onLine ne suffit pas : Wi-Fi sans Internet en magasin).
 */
export const useOfflineStore = defineStore("offline", () => {
  // shallowRef : copie volumineuse, jamais modifiée en place (remplacée à chaque synchro).
  const snapshot = shallowRef<OfflineSnapshot | null>(null);
  const reachable = ref(typeof navigator === "undefined" || navigator.onLine);
  const syncing = ref(false);
  let lastSync = 0;
  let wanted = false;
  let listening = false;
  /** Numéro de la dernière synchro lancée : une plus ancienne ne touche plus à `syncing`. */
  let run = 0;
  /** Étapes lancées après chaque synchro réussie (couvertures, lot E5d). */
  const afterSync: ((snap: OfflineSnapshot) => Promise<void>)[] = [syncCovers];

  // Copie effacée (fin de session, réglage coupé, « Vider ») : la mémoire suit l'appareil, quel que soit l'appelant.
  watch(
    offlineGeneration,
    () => {
      snapshot.value = null;
      lastSync = 0;
      run++;
      syncing.value = false;
    },
    { flush: "sync" },
  );

  /**
   * Relit la copie gardée sur l'appareil, si elle est celle du compte de la session (audit S-012). Celle d'un
   * autre compte — session précédente fermée sans que l'appareil ait pu l'effacer — est ignorée et effacée ;
   * sans compte reconnu (aucune session ouverte sur l'appareil), elle est ignorée jusqu'à la prochaine synchronisation.
   */
  async function load() {
    const generation = offlineGeneration.value;
    const stored =
      (await idbGet<OfflineSnapshot>("snapshot").catch(() => undefined)) ??
      null;
    if (generation !== offlineGeneration.value) return;
    const account = sessionAccount();
    if (stored && stored.user?.id !== account) {
      snapshot.value = null;
      if (account) await clearOfflineData();
      return;
    }
    snapshot.value = stored;
  }

  async function sync(force = false) {
    if (!wanted || !sessionAccount()) return;
    if (syncing.value || (!force && Date.now() - lastSync < SYNC_INTERVAL))
      return;
    syncing.value = true;
    const current = offlineGuard();
    const mine = ++run;
    try {
      const snap = await offlineApi.snapshot();
      reachable.value = true;
      if (!current()) return;
      lastSync = Date.now();
      snapshot.value = snap;
      await idbSet("snapshot", snap).catch(() => undefined);
      // Safari efface sinon les données d'un site peu visité au bout de quelques semaines. Pas
      // d'attente : Firefox peut demander la permission à l'utilisateur et ne répondre qu'ensuite.
      void navigator.storage?.persist?.().catch(() => false);
      // Étapes longues (téléchargement des couvertures) : en arrière-plan, sans bloquer la synchro.
      for (const step of afterSync) void step(snap).catch(() => undefined);
    } catch (e) {
      if (!current()) return;
      if (axios.isAxiosError(e) && !e.response) reachable.value = false;
      else throw e;
    } finally {
      // Après un effacement, une autre synchro a pu commencer : ce n'est plus à celle-ci de la dire finie.
      if (mine === run) syncing.value = false;
    }
  }

  function listen() {
    if (listening) return;
    listening = true;
    window.addEventListener("online", () => {
      reachable.value = true;
      sync().catch(() => undefined);
    });
    window.addEventListener("offline", () => (reachable.value = false));
  }

  /**
   * À chaque entrée dans l'application et à chaque changement du réglage du compte : demandée, la copie se relit puis se
   * rafraîchit ; coupée, même depuis un autre appareil, elle quitte celui-ci ; réglage inconnu (compte pas encore lu,
   * faute de réseau), elle se relit seulement.
   */
  async function follow(enabled: boolean | undefined) {
    listen();
    wanted = enabled === true;
    if (enabled === false) return clear();
    await load();
    await sync().catch(() => undefined);
  }

  /** « Vider », réglage coupé : la copie de cet appareil s'efface. La fin d'une session l'efface par `stores/auth`. */
  async function clear() {
    await clearOfflineData();
  }

  return { snapshot, reachable, syncing, afterSync, load, sync, follow, clear };
});
