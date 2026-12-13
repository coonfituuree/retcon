import { api } from "@/shared/api";
import type { NewPassword } from "../model/schemas";

export const passwordRecoveryService = {
  request: (body: { email: string }) =>
    api("/auth/password-recovery/reset", { body, challenge: "password_reset" }),
  reset: (token: string, values: NewPassword) =>
    api("/auth/password-recovery/new", {
      body: { token, ...values },
      challenge: "new_password",
    }),
};
