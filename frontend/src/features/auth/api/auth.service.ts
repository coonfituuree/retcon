import { api } from "@/shared/api";
import type { Login, Registration } from "../model/schemas";

type Result = { verificationRequired?: boolean; twoFactorRequired?: boolean };

export const authService = {
  async login(body: Login & { code?: string }): Promise<"signedIn" | "verify" | "code"> {
    const result = await api<Result>("/auth/login", { body, challenge: "login" });
    if (result.verificationRequired) return "verify";
    if (result.twoFactorRequired) return "code";
    return "signedIn";
  },
  async register(body: Registration) {
    const result = await api<Result>("/auth/register", { body, challenge: "register" });
    return result.verificationRequired ? "verify" : "signedIn";
  },
  async completeGoogle(body: { code: string }) {
    await api("/auth/oauth/complete/google", { body });
  },
};
