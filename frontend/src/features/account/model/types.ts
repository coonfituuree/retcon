import type { User } from "@/entities/user";
export type AccountProps = { user: User; update: (user: User) => void };
