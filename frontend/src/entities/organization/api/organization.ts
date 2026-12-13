import { api } from "@/shared/api";
import type { Organization } from "../model/types";

export const organizationService = {
  rename: (name: string) =>
    api<Organization>("/auth/organizations/current", {
      method: "PATCH",
      body: { name },
    }),
};
