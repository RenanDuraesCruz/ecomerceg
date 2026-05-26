"use client";

import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";

import { Button } from "@/components/ui/button";

export function SignOutButton({ className }: { className?: string }) {
  return (
    <Button
      variant="outline"
      className={className}
      onClick={async () => {
        await signOut({ redirect: false });
        window.location.href = "/login";
      }}
    >
      <LogOut className="mr-2 h-4 w-4" />
      Sair
    </Button>
  );
}
