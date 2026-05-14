import { auth } from "@/auth";
import { AppTopbar } from "@/components/app-topbar";
import { getUserSettings } from "@/lib/user-settings";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage() {
  const session = await auth();
  const user = session!.user;
  const settings = await getUserSettings(user.id);

  return (
    <>
      <AppTopbar
        title="Configurações"
        user={{ name: user.name, email: user.email }}
      />
      <main className="flex-1 space-y-6 p-6">
        <SettingsForm initial={settings} />
      </main>
    </>
  );
}
