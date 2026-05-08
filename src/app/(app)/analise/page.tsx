import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { AnaliseDashboard } from "./dashboard";

export default async function AnalisePage() {
  const session = await auth();
  const user = session!.user;

  return (
    <>
      <AppTopbar
        title="Análise de Anúncios"
        subtitle="Filtre por período, SKU e compare métricas"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <AnaliseDashboard />
      </main>
    </>
  );
}
