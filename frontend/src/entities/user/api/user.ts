import { api } from "@/shared/api";
import type { User } from "../model/types";

type Page = { items: User[]; total: number; limit: number };

export const userService = {
  me: (signal: AbortSignal) => api<User>("/auth/me", { signal }),
  updateName: (displayName: string) =>
    api<User>("/auth/me", { method: "PATCH", body: { displayName } }),
  requestVerification: (email: string) =>
    api("/auth/email-confirmation/request", {
      body: { email },
      challenge: "email_confirmation",
    }),
  changeEmail: (email: string, currentPassword?: string) =>
    api("/auth/email-confirmation/change", {
      body: { email, currentPassword },
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api("/auth/change-password", { body: { currentPassword, newPassword } }),
  twoFactor: (enabled: boolean, code?: string) =>
    api<{ twoFactorRequired?: boolean }>("/auth/two-factor", { body: { enabled, code } }),
  list: (page: number, search: string, signal: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page), search, limit: "10" });
    return api<Page>("/auth/users?" + query, { signal });
  },
  create: (body: Pick<User, "email" | "role"> & { password: string }) =>
    api<User>("/auth/users", { body }),
  setAccess: (id: string, body: Pick<User, "active" | "role">) =>
    api<User>("/auth/users/" + id, { method: "PATCH", body }),
};
