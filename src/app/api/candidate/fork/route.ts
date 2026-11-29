import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/db';
import {
  parseGitHubRepo,
  forkChallengeRepository,
  syncForkWithUpstream,
  resetForkToUpstream,
} from '@/lib/github-candidate';
import { checkReviewerMutation } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized: Candidate sign-in required' }, { status: 401 });
  }

  const reviewerErr = checkReviewerMutation(session);
  if (reviewerErr) return reviewerErr;

  try {
    const { repoUrl, assignmentId, action = 'fork' } = await req.json();

    let targetRepoUrl = repoUrl;
    let targetAssignment: any = null;
    if (assignmentId) {
      targetAssignment = await prisma.assignment.findUnique({
        where: { id: assignmentId },
      });
      if (!targetRepoUrl) {
        targetRepoUrl = targetAssignment?.repoUrl;
      }
    } else if (targetRepoUrl) {
      targetAssignment = await prisma.assignment.findFirst({
        where: {
          OR: [
            { repoUrl: targetRepoUrl },
            { repoUrl: { contains: targetRepoUrl.replace('https://github.com/', '') } },
          ],
        },
      });
    }

    if (!targetRepoUrl) {
      return NextResponse.json({ error: 'repoUrl or assignmentId is required' }, { status: 400 });
    }

    const candidateUsername = (session.user as any)?.githubUsername || (session.user as any)?.username;
    const userToken = (session as any)?.accessToken || (session.user as any)?.accessToken;
    const parsed = parseGitHubRepo(targetRepoUrl);

    if (!parsed) {
      return NextResponse.json({ error: 'Invalid repository URL' }, { status: 400 });
    }

    const baseBranch = targetAssignment?.baseBranch || 'main';

    if (action === 'sync') {
      const result = await syncForkWithUpstream(candidateUsername || parsed.owner, parsed.repo, userToken, baseBranch);
      return NextResponse.json(result);
    }

    if (action === 'reset') {
      const result = await resetForkToUpstream(
        parsed.owner,
        parsed.repo,
        candidateUsername || parsed.owner,
        parsed.repo,
        userToken,
        baseBranch
      );
      return NextResponse.json(result);
    }

    const result = await forkChallengeRepository(targetRepoUrl, userToken, candidateUsername);
    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[CANDIDATE FORK API] Error:', err);
    return NextResponse.json(
      { success: false, message: err?.message || 'Failed to manage fork' },
      { status: 500 }
    );
  }
}
