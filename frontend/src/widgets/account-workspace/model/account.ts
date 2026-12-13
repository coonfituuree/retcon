import type { Organization } from "@/entities/organization";
import { userService, type User } from "@/entities/user";
import { api, ApiError } from "@/shared/api";

type Workspace = { organization: Organization; user: Pick<User, "id" | "role"> };
export type Account = { profile: User; workspace: Workspace };

export async function readAccount(signal: AbortSignal): Promise<Account> {
  const [workspace, profile] = await Promise.all([
    api<Workspace>("/workspace", { signal }),
    userService.me(signal),
  ]);
  if (
    workspace.user.id !== profile.id ||
    workspace.organization.id !== profile.tenantId ||
    workspace.user.role !== profile.role
  ) {
    throw new ApiError(403, "");
  }
  return { profile, workspace };
}
