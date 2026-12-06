import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma, { ensureDatabaseColumns } from '@/lib/db';
import { canViewAdmin, checkReviewerMutation, isPlatformAdmin } from '@/lib/permissions';
import { normalizeUniqueIdCode } from '@/lib/kmps/session';
import {
  DEFAULT_KMPS_KNOWLEDGE_BASE,
  DEFAULT_KMPS_WELCOME,
  getEnvApiKeyForProvider,
  getKmpsConfig,
  getKmpsPublicConfig,
  saveKmpsConfig,
  type KmpsProvider,
} from '@/lib/kmps/config';
import { askKmpsAssistant } from '@/lib/kmps/ai';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureDatabaseColumns();
  const session = await getServerSession(authOptions);
  if (!session?.user || !canViewAdmin(session)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const [config, accessIds, recentLogs] = await Promise.all([
      getKmpsPublicConfig(),
      prisma.kmpsAccessId.findMany({
        orderBy: { createdAt: 'desc' },
      }),
      prisma.kmpsQueryLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);

    return NextResponse.json({
      config,
      accessIds,
      recentLogs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load KMPS admin state' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  await ensureDatabaseColumns();
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const reviewerErr = checkReviewerMutation(session);
  if (reviewerErr) return reviewerErr;

  if (!isPlatformAdmin(session)) {
    return NextResponse.json(
      { error: 'Unauthorized: Only platform administrator can manage KMPS portal settings.' },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request' }, { status: 400 });
  }

  const action = String(body?.action || '');

  try {
    if (action === 'create_access_id') {
      const code = normalizeUniqueIdCode(String(body?.code || ''));
      if (!code || code.length < 3) {
        return NextResponse.json(
          { error: 'Unique ID must be at least 3 characters (e.g., KMPS-6-001).' },
          { status: 400 }
        );
      }

      const existing = await prisma.kmpsAccessId.findUnique({ where: { code } });
      if (existing) {
        return NextResponse.json(
          { error: `Unique ID "${code}" already exists.` },
          { status: 409 }
        );
      }

      const created = await prisma.kmpsAccessId.create({
        data: {
          code,
          studentName: body?.studentName ? String(body.studentName).trim() : null,
          notes: body?.notes ? String(body.notes).trim() : null,
          isActive: true,
        },
      });

      return NextResponse.json({ success: true, accessId: created });
    }

    if (action === 'bulk_create_ids') {
      const rawCodes = String(body?.codes || '');
      const codes = Array.from(
        new Set(
          rawCodes
            .split(/[\s,;]+/)
            .map((c) => normalizeUniqueIdCode(c))
            .filter((c) => c.length >= 3)
        )
      );

      if (codes.length === 0) {
        return NextResponse.json({ error: 'No valid Unique IDs provided.' }, { status: 400 });
      }

      let createdCount = 0;
      for (const code of codes) {
        const exists = await prisma.kmpsAccessId.findUnique({ where: { code } });
        if (!exists) {
          await prisma.kmpsAccessId.create({
            data: { code, isActive: true },
          });
          createdCount += 1;
        }
      }

      return NextResponse.json({ success: true, createdCount });
    }

    if (action === 'toggle_access_id') {
      const id = String(body?.id || '');
      const existing = await prisma.kmpsAccessId.findUnique({ where: { id } });
      if (!existing) {
        return NextResponse.json({ error: 'Unique ID not found.' }, { status: 404 });
      }

      const updated = await prisma.kmpsAccessId.update({
        where: { id },
        data: { isActive: !existing.isActive },
      });

      return NextResponse.json({ success: true, accessId: updated });
    }

    if (action === 'delete_access_id') {
      const id = String(body?.id || '');
      await prisma.kmpsAccessId.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }

    if (action === 'save_config') {
      await saveKmpsConfig({
        provider: body?.provider,
        apiKey: body?.apiKey,
        clearApiKey: Boolean(body?.clearApiKey),
        useEnvFallback:
          typeof body?.useEnvFallback === 'boolean' ? body.useEnvFallback : undefined,
        model: typeof body?.model === 'string' ? body.model : undefined,
        autoRotateFree:
          typeof body?.autoRotateFree === 'boolean' ? body.autoRotateFree : undefined,
        allowStudentModelSwitch:
          typeof body?.allowStudentModelSwitch === 'boolean'
            ? body.allowStudentModelSwitch
            : undefined,
        knowledgeBase:
          typeof body?.knowledgeBase === 'string' ? body.knowledgeBase : undefined,
        welcomeMessage:
          typeof body?.welcomeMessage === 'string' ? body.welcomeMessage : undefined,
        dailyLimit:
          typeof body?.dailyLimit === 'number'
            ? body.dailyLimit
            : parseInt(String(body?.dailyLimit || '30'), 10),
      });

      const updatedConfig = await getKmpsPublicConfig();
      return NextResponse.json({ success: true, config: updatedConfig });
    }

    if (action === 'reset_master_kb') {
      await saveKmpsConfig({
        knowledgeBase: DEFAULT_KMPS_KNOWLEDGE_BASE,
        welcomeMessage: DEFAULT_KMPS_WELCOME,
      });
      const updatedConfig = await getKmpsPublicConfig();
      return NextResponse.json({ success: true, config: updatedConfig });
    }

    if (action === 'test_ai_key') {
      const savedConfig = await getKmpsConfig();
      const testProvider: KmpsProvider =
        body?.provider && ['gemini', 'openrouter', 'groq'].includes(body.provider)
          ? body.provider
          : savedConfig.provider;
      const testUseEnv =
        typeof body?.useEnvFallback === 'boolean'
          ? body.useEnvFallback
          : savedConfig.useEnvFallback;
      const typedKey =
        typeof body?.apiKey === 'string' && !body.apiKey.includes('••••')
          ? body.apiKey.trim()
          : '';
      const effectiveTestKey =
        typedKey ||
        (testProvider === savedConfig.provider ? savedConfig.apiKey : '') ||
        (testUseEnv ? getEnvApiKeyForProvider(testProvider) : '');

      const testRes = await askKmpsAssistant({
        config: {
          ...savedConfig,
          provider: testProvider,
          model: typeof body?.model === 'string' && body.model.trim() ? body.model.trim() : savedConfig.model,
          apiKey: effectiveTestKey,
          useEnvFallback: testUseEnv,
        },
        message: 'What is the full name and phone number of KMPS?',
        history: [],
      });
      return NextResponse.json({
        success: true,
        result: testRes,
      });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to execute KMPS admin action' },
      { status: 500 }
    );
  }
}
