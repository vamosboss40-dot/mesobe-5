import { appPath } from "@agent-native/core/client/api-path";
import { useQuery } from "@tanstack/react-query";

import { getTelegramInitData } from "@/lib/telegram";

import type { MesobeStatus } from "../../shared/adsgram";

export async function mesobeApi<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(appPath(`/api/adsgram/${path}`), {
    method: body ? "POST" : "GET",
    headers: {
      "x-telegram-init-data": getTelegramInitData(),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : null,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "Something went wrong. Try again.");
  }
  return data as T;
}

export function useMesobeStatus() {
  return useQuery({
    queryKey: ["mesobe-status"],
    queryFn: async () => ({
      ...(await mesobeApi<MesobeStatus>("status")),
      receivedAt: Date.now(),
    }),
    retry: false,
  });
}

export function formatEtb(mesobe: number, etbPerMesobe: number) {
  return (mesobe * etbPerMesobe).toFixed(2);
}
