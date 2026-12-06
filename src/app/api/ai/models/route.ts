import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { getAllSelectableAIModels } from '@/lib/ai';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';

    const [{ models, openRouterDiscovery }, settingsRows] = await Promise.all([
      getAllSelectableAIModels({ forceRefresh }),
      prisma.adminSettings
        .findMany({
          where: {
            key: { in: ['ai_default_provider', 'ai_default_model'] },
          },
        })
        .catch(() => []),
    ]);

    const settingsMap: Record<string, string> = {};
    for (const row of settingsRows) {
      settingsMap[row.key] = row.value;
    }

    const selectableModels = models.filter((m) => m.isConfigured);

    return NextResponse.json({
      models: selectableModels,
      allModels: models,
      openRouterFreeModels: openRouterDiscovery.models,
      envPinnedIds: openRouterDiscovery.envPinnedIds,
      liveFreeCount: openRouterDiscovery.liveFreeCount,
      lastSyncedAt: openRouterDiscovery.lastSyncedAt,
      source: openRouterDiscovery.source,
      defaultProvider: settingsMap.ai_default_provider || null,
      defaultModel: settingsMap.ai_default_model || null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load AI models' },
      { status: 500 }
    );
  }
}
