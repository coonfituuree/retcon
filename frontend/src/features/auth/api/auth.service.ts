import { api } from "@/shared/api";
import type { Login, Registration } from "../model/schemas";

type Result = {
  verificationRequired?: boolean;
  twoFactorRequired?: boolean;
  status?: "PENDING" | "CONTACTED" | "REJECTED" | "SUSPENDED";
};

export type LoginStep = "login" | "code" | "verify" | "review" | "inactive";

export const authService = {
  async login(body: Login & { code?: string }): Promise<"signedIn" | LoginStep> {
    const result = await api<Result>("/auth/login", { body, challenge: "login" });
    if (result.verificationRequired) return "verify";
    if (result.status === "PENDING" || result.status === "CONTACTED") return "review";
    if (result.status === "REJECTED" || result.status === "SUSPENDED") return "inactive";
    if (result.twoFactorRequired) return "code";
    return "signedIn";
  },
  async register(body: Registration) {
    const result = await api<Result>("/auth/register", { body, challenge: "register" });
    return result.verificationRequired ? ("verify" as const) : ("review" as const);
  },
  async completeGoogle(body: { code: string }) {
    await api("/auth/oauth/complete/google", { body });
  },
};
