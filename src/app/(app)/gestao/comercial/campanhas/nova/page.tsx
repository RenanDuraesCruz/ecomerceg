import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { prisma } from "@/lib/prisma";
import { CampaignForm } from "../campaign-form";

export const dynamic = "force-dynamic";

export default async function NovaCampanhaPage() {
  const session = await auth();
  const user = session!.user;

  const sellers = await prisma.seller.findMany({
    where: { userId: user.id, active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  return (
    <>
      <AppTopbar
        title="Nova campanha"
        user={{ name: user.name, email: user.email }}
        backHref="/gestao/comercial/campanhas"
        parents={[
          { label: "Gestão", href: "/gestao" },
          { label: "Comercial", href: "/gestao/comercial" },
          { label: "Campanhas", href: "/gestao/comercial/campanhas" },
        ]}
      />
      <main className="flex-1 space-y-6 p-6">
        <CampaignForm sellers={sellers} mode="create" />
      </main>
    </>
  );
}
