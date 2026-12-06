import { NextRequest, NextResponse } from 'next/server';
import prisma, { ensureDatabaseColumns } from '@/lib/db';
import {
  KMPS_COOKIE_NAME,
  normalizeUniqueIdCode,
  signKmpsSessionToken,
} from '@/lib/kmps/session';
import { getKmpsPublicConfig } from '@/lib/kmps/config';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  await ensureDatabaseColumns();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request' }, { status: 400 });
  }

  const rawId = typeof body?.uniqueId === 'string' ? body.uniqueId : '';
  const code = normalizeUniqueIdCode(rawId);

  if (!code) {
    return NextResponse.json({ error: 'Please enter your KMPS Unique ID.' }, { status: 400 });
  }

  try {
    const record = await prisma.kmpsAccessId.findUnique({
      where: { code },
    });

    if (!record) {
      return NextResponse.json(
        { error: 'Invalid Unique ID. Please check with your KMPS administrator.' },
        { status: 401 }
      );
    }

    if (!record.isActive) {
      return NextResponse.json(
        { error: 'This Unique ID has been disabled by the administrator.' },
        { status: 403 }
      );
    }

    await prisma.kmpsAccessId.update({
      where: { id: record.id },
      data: {
        usageCount: { increment: 1 },
        lastUsedAt: new Date(),
      },
    });

    const token = signKmpsSessionToken({
      accessIdId: record.id,
      code: record.code,
      studentName: record.studentName,
    });

    const config = await getKmpsPublicConfig();

    const response = NextResponse.json({
      unlocked: true,
      code: record.code,
      studentName: record.studentName,
      welcomeMessage: config.welcomeMessage,
      hasApiKey: config.hasApiKey,
      allowStudentModelSwitch: config.allowStudentModelSwitch,
      dailyLimit: config.dailyLimit,
    });

    response.cookies.set(KMPS_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unable to verify Unique ID.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ unlocked: false });
  response.cookies.set(KMPS_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
