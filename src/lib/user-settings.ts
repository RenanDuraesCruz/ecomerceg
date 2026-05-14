import { prisma } from "@/lib/prisma";

export type UserSettings = {
  homeShowWelcome: boolean;
  homeShowCalendar: boolean;
  workOnSaturday: boolean;
  workOnSunday: boolean;
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  homeShowWelcome: true,
  homeShowCalendar: true,
  workOnSaturday: false,
  workOnSunday: false,
};

// Carrega settings do user. Se nunca foi salvo, retorna defaults sem
// persistir — escrita só acontece via PATCH /api/settings.
export async function getUserSettings(userId: string): Promise<UserSettings> {
  const row = await prisma.userSettings.findUnique({
    where: { userId },
    select: {
      homeShowWelcome: true,
      homeShowCalendar: true,
      workOnSaturday: true,
      workOnSunday: true,
    },
  });
  return row ?? DEFAULT_USER_SETTINGS;
}
