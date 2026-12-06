import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import prisma, { ensureDatabaseColumns } from '@/lib/db';
import { authOptions } from '@/lib/auth';
import { canViewAdmin, isReviewer } from '@/lib/permissions';
import { getKmpsPublicConfig } from '@/lib/kmps/config';
import { getAllSelectableAIModels } from '@/lib/ai/openrouter-models';
import { KmpsAdminConsole } from '@/components/admin/KmpsAdminConsole';

export const dynamic = 'force-dynamic';

export default async function AdminKmpsPage() {
  await ensureDatabaseColumns();
  const session = await getServerSession(authOptions);
  if (!session?.user || !canViewAdmin(session)) {
    redirect('/auth/signin?callbackUrl=/admin/kmps');
  }

  let config = await getKmpsPublicConfig();
  let accessIds: any[] = [];
  let recentLogs: any[] = [];
  let selectableModels: any[] = [];
  let envPinnedIds: string[] = [];
  let liveFreeCount = 0;

  try {
    const [ids, logs, modelInfo] = await Promise.all([
      prisma.kmpsAccessId.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.kmpsQueryLog.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
      getAllSelectableAIModels(),
    ]);

    accessIds = ids.map((id) => ({
      ...id,
      lastUsedAt: id.lastUsedAt ? id.lastUsedAt.toISOString() : null,
      createdAt: id.createdAt.toISOString(),
      updatedAt: id.updatedAt.toISOString(),
    }));

    recentLogs = logs.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
    }));

    selectableModels = modelInfo.models;
    envPinnedIds = modelInfo.openRouterDiscovery.envPinnedIds;
    liveFreeCount = modelInfo.openRouterDiscovery.liveFreeCount;
  } catch (err) {
    console.error('[ADMIN KMPS] Load error:', err);
  }

  return (
    <KmpsAdminConsole
      initialConfig={config}
      initialAccessIds={accessIds}
      initialLogs={recentLogs}
      initialModels={selectableModels}
      initialEnvPinnedIds={envPinnedIds}
      initialLiveFreeCount={liveFreeCount}
      isReadOnly={isReviewer(session)}
    />
  );
}
