import { NextRequest, NextResponse } from 'next/server';
import prisma, { ensureDatabaseColumns } from '@/lib/db';
import { getActiveKmpsSession } from '@/lib/kmps/session';
import { getKmpsConfig, type KmpsProvider } from '@/lib/kmps/config';
import { askKmpsAssistant } from '@/lib/kmps/ai';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  await ensureDatabaseColumns();

  const studentSession = await getActiveKmpsSession();
  if (!studentSession) {
    return NextResponse.json(
      {
        error: 'Your KMPS Unique ID session is missing, expired, or disabled. Please enter your Unique ID again.',
        requiresAuth: true,
      },
      { status: 401 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request' }, { status: 400 });
  }

  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const history = Array.isArray(body?.history) ? body.history : [];
  const requestedProvider =
    typeof body?.provider === 'string' &&
    ['gemini', 'openrouter', 'groq'].includes(body.provider.toLowerCase())
      ? (body.provider.toLowerCase() as KmpsProvider)
      : undefined;
  const requestedModel = typeof body?.model === 'string' ? body.model.trim() : undefined;

  if (!message) {
    return NextResponse.json({ error: 'Please enter a question about KMPS.' }, { status: 400 });
  }

  const config = await getKmpsConfig();

  // Check per-ID 24-hour rolling query quota
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const usedToday = await prisma.kmpsQueryLog.count({
    where: {
      accessIdId: studentSession.accessIdId,
      createdAt: { gte: twentyFourHoursAgo },
    },
  });

  if (usedToday >= config.dailyLimit) {
    return NextResponse.json(
      {
        error: `Daily query limit reached (${usedToday}/${config.dailyLimit}) for ID ${studentSession.code}. Please try again tomorrow.`,
        remainingQueries: 0,
      },
      { status: 429 }
    );
  }

  try {
    const result = await askKmpsAssistant({
      config,
      message,
      history: history.map((h: any) => ({
        role: h.role === 'assistant' ? 'assistant' : 'user',
        content: String(h.content || ''),
      })),
      overrideProvider: requestedProvider,
      overrideModel: requestedModel,
    });

    await prisma.kmpsQueryLog.create({
      data: {
        accessIdId: studentSession.accessIdId,
        uniqueCode: studentSession.code,
        question: message.slice(0, 1000),
        answer: result.reply.slice(0, 4000),
        wasBlocked: !result.allowed,
        provider: result.provider,
        modelName: result.modelName,
      },
    });

    return NextResponse.json({
      reply: result.reply,
      allowed: result.allowed,
      provider: result.provider,
      modelName: result.modelName,
      remainingQueries: Math.max(0, config.dailyLimit - (usedToday + 1)),
    });
  } catch (err: any) {
    console.error('[KMPS CHAT] Assistant failure:', err);
    return NextResponse.json(
      {
        error:
          err?.message ||
          'Unable to reach the configured KMPS AI model right now. Please contact your administrator.',
      },
      { status: 500 }
    );
  }
}
