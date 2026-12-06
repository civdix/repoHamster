import type { Metadata } from 'next';
import prisma, { ensureDatabaseColumns } from '@/lib/db';
import { getActiveKmpsSession } from '@/lib/kmps/session';
import { getKmpsPublicConfig } from '@/lib/kmps/config';
import { getAllSelectableAIModels } from '@/lib/ai/openrouter-models';
import { KmpsStudentPortal } from '@/components/kmps/KmpsStudentPortal';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'KMPS Class 6th Student AI Portal',
  description: 'Restricted KMPS Class 6th student assistant.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function KmpsStudentClass6thPage() {
  await ensureDatabaseColumns();

  const [session, config] = await Promise.all([
    getActiveKmpsSession(),
    getKmpsPublicConfig(),
  ]);

  let remainingQueries = config.dailyLimit;
  if (session) {
    try {
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const usedToday = await prisma.kmpsQueryLog.count({
        where: {
          accessIdId: session.accessIdId,
          createdAt: { gte: twentyFourHoursAgo },
        },
      });
      remainingQueries = Math.max(0, config.dailyLimit - usedToday);
    } catch {}
  }

  let switchableModels: Array<{ id: string; name: string; provider: string }> = [];
  if (config.allowStudentModelSwitch) {
    try {
      const { models } = await getAllSelectableAIModels();
      switchableModels = models
        .filter((m) => m.isConfigured && m.provider !== 'mock' && m.provider !== 'openai')
        .map((m) => ({ id: m.id, name: m.name, provider: m.provider }));
    } catch {}
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <KmpsStudentPortal
        initialSession={session}
        initialWelcomeMessage={config.welcomeMessage}
        initialHasApiKey={config.hasApiKey}
        initialRemainingQueries={remainingQueries}
        initialDailyLimit={config.dailyLimit}
        allowModelSwitch={config.allowStudentModelSwitch}
        defaultProvider={config.provider}
        defaultModel={config.model}
        availableModels={switchableModels}
      />
    </div>
  );
}
