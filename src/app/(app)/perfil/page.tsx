import { notFound } from "next/navigation";

import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { ProfileForm } from "./profile-form";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const session = await auth();
  const user = session!.user;

  const profile = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  if (!profile) notFound();

  return (
    <>
      <AppTopbar
        title="Meu Perfil"
        user={{ name: profile.name, email: profile.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <ProfileForm
          initial={{
            name: profile.name ?? "",
            email: profile.email,
            createdAt: profile.createdAt.toISOString(),
          }}
        />
      </main>
    </>
  );
}
