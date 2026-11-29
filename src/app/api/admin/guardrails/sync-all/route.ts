import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/db';
import { autoInstallAIGuardrails } from '@/lib/github-guardrails';
import { isPlatformAdmin, isReviewer } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

function isAuthorized(req: NextRequest, session: any) {
  const authHeader = req.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`) {
    return true;
  }
  return isPlatformAdmin(session);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (session && isReviewer(session)) {
    return NextResponse.json(
      { error: 'Read-only mode: Guardrail synchronization is disabled during project review.' },
      { status: 403 }
    );
  }

  if (!isAuthorized(req, session)) {
    return NextResponse.json(
      { error: 'Unauthorized: Platform administrator @repohamster required' },
      { status: 401 }
    );
  }

  try {
    const assignments = await prisma.assignment.findMany({
      orderBy: { createdAt: 'desc' },
    });

    const sessionToken = (session as any)?.accessToken || (session?.user as any)?.accessToken;
    const adminToken = process.env.GITHUB_TOKEN || sessionToken;

    let updatedCount = 0;
    let verifiedCount = 0;
    let failedCount = 0;
    const details: Array<{
      id: string;
      slug: string;
      title: string;
      repoUrl: string;
      status: 'UPDATED' | 'VERIFIED' | 'FAILED';
      message: string;
    }> = [];

    // Run sequentially or in small concurrency batches to avoid GitHub secondary rate limits
    for (const assignment of assignments) {
      try {
        const result = await autoInstallAIGuardrails(assignment.repoUrl, adminToken, {
          language: assignment.language,
          framework: assignment.framework || undefined,
          assignmentId: assignment.id,
        });

        const isOk = result.success;
        const wasUpdated = (result.filesCommitted && result.filesCommitted.length > 0) || false;

        if (isOk) {
          if (wasUpdated) {
            updatedCount++;
          } else {
            verifiedCount++;
          }
        } else {
          failedCount++;
        }

        await prisma.assignment.update({
          where: { id: assignment.id },
          data: {
            guardrailsStatus: isOk ? 'ACTIVE' : 'FAILED',
            guardrailsError: isOk ? null : result.message,
          },
        }).catch((err) => console.warn('[SYNC-ALL GUARDRAILS] DB update warning:', err));

        details.push({
          id: assignment.id,
          slug: assignment.slug,
          title: assignment.title,
          repoUrl: assignment.repoUrl,
          status: isOk ? (wasUpdated ? 'UPDATED' : 'VERIFIED') : 'FAILED',
          message: result.message,
        });
      } catch (err: any) {
        failedCount++;
        details.push({
          id: assignment.id,
          slug: assignment.slug,
          title: assignment.title,
          repoUrl: assignment.repoUrl,
          status: 'FAILED',
          message: err?.message || 'Unknown synchronization error',
        });
      }
    }

    return NextResponse.json({
      success: failedCount === 0,
      totalScanned: assignments.length,
      updatedCount,
      verifiedCount,
      failedCount,
      details,
    });
  } catch (err: any) {
    console.error('[SYNC-ALL GUARDRAILS] Handler error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to complete bulk guardrails synchronization' },
      { status: 500 }
    );
  }
}
