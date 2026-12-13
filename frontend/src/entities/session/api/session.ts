import type { Session } from "../model/types";
import { api, ApiError } from "@/shared/api";

export const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "true";

export const sessionService = {
  logout: () => api("/auth/logout", { body: {} }),
  logoutAll: () => api("/auth/logout-all", { body: {} }),
  revoke: (id: string) => api("/auth/sessions/" + id, { method: "DELETE" }),
  list: (signal: AbortSignal) => api<Session[]>("/auth/sessions", { signal }),
};

export async function startGoogle(link = false) {
  const action = link ? "link" : "connect";
  const { url } = await api<{ url: string }>(`/auth/oauth/${action}/google`, {
    method: link ? "POST" : "GET",
  });
  if (new URL(url).origin !== "https://accounts.google.com") throw new ApiError(502, "");
  window.location.assign(url);
}
