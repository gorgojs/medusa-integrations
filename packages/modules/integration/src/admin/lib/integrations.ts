import { useQuery } from "@tanstack/react-query"
import { sdk } from "./sdk"
import type { AdminIntegrationListResponse, AdminIntegrationResponse } from "../../types"

/**
 * Every registered integration. The list is short, and its names and descriptions are translated
 * only here, so the pages load it whole and search it themselves, see `integrationMatches`.
 */
export function useIntegrationOverview() {
  return useQuery({
    queryKey: ["integration-overview"],
    queryFn: () =>
      sdk.client.fetch<AdminIntegrationListResponse>("/admin/integrations", { query: { limit: 1000 } }),
  })
}

/** One integration: its descriptor (UI schema) and current values. */
export function useIntegration(providerId: string | undefined) {
  return useQuery({
    queryKey: ["integration", providerId],
    queryFn: () => sdk.client.fetch<AdminIntegrationResponse>(`/admin/integrations/${providerId}`),
    enabled: !!providerId,
  })
}
