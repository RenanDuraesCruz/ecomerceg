import type { DefaultSession } from "next-auth";
import type { PermissionsMap } from "@/lib/permissions";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      accountId: string;
      role: "OWNER" | "MEMBER";
      permissions: PermissionsMap;
      linkedSellerId: string | null;
      active: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    accountId?: string;
    role?: "OWNER" | "MEMBER";
    permissions?: PermissionsMap;
    linkedSellerId?: string | null;
    active?: boolean;
  }
}
