import crypto from 'crypto';
import { cookies } from 'next/headers';
import prisma from '@/lib/db';

export const KMPS_COOKIE_NAME = 'kmps_student_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface KmpsSessionPayload {
  accessIdId: string;
  code: string;
  studentName: string | null;
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.NEXTAUTH_SECRET ||
    process.env.PROJECT_REVIEW_PASSCODE ||
    'repohamster-kmps-dev-secret-change-in-prod'
  );
}

export function normalizeUniqueIdCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function signKmpsSessionToken(payload: Omit<KmpsSessionPayload, 'iat' | 'exp'>): string {
  const now = Date.now();
  const fullPayload: KmpsSessionPayload = {
    ...payload,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyKmpsSessionToken(token?: string | null): KmpsSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as KmpsSessionPayload;

    if (!decoded?.accessIdId || !decoded?.code || !decoded?.exp) return null;
    if (decoded.exp <= Date.now()) return null;

    return decoded;
  } catch {
    return null;
  }
}

export async function getActiveKmpsSession(): Promise<{
  accessIdId: string;
  code: string;
  studentName: string | null;
} | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(KMPS_COOKIE_NAME)?.value;
    const payload = verifyKmpsSessionToken(token);
    if (!payload) return null;

    const record = await prisma.kmpsAccessId.findUnique({
      where: { id: payload.accessIdId },
      select: { id: true, code: true, studentName: true, isActive: true },
    });

    if (!record || !record.isActive) return null;

    return {
      accessIdId: record.id,
      code: record.code,
      studentName: record.studentName,
    };
  } catch {
    return null;
  }
}
