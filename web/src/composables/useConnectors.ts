// Connecteurs de l'import externe : la liste vient du serveur (seuls les connecteurs embarqués), le courant de l'adresse
// (`?connector=…`) s'il existe.
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { externalApi } from "@/api/client";
import type { ConnectorInfo } from "@/api/types";
import { useLoad } from "./useLoad";

export function useConnectors() {
  const route = useRoute();
  const connectors = ref<ConnectorInfo[]>([]);
  const connector = ref("bd-manga");
  const info = computed(() =>
    connectors.value.find((c) => c.id === connector.value),
  );

  const { error, load } = useLoad(async () => {
    const list = await externalApi.connectors();
    connectors.value = list;
    const wanted = route.query.connector;
    if (typeof wanted === "string" && list.some((c) => c.id === wanted))
      connector.value = wanted;
    else if (list.length && !list.some((c) => c.id === connector.value))
      connector.value = list[0]!.id;
  });

  return { connectors, connector, info, error, load };
}
