import { api } from "@/shared/api";

export const verificationService = {
  confirm: (token: string) => api("/auth/email-confirmation", { body: { token } }),
  confirmChange: (token: string) =>
    api("/auth/email-confirmation/change/confirm", { body: { token } }),
};
