import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// If DATABASE_URL is defined in environment, PrismaClient picks it up automatically.
// Fallback is only provided if DATABASE_URL is not yet set (e.g. during build or static evaluation).
const defaultDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/repohamster?schema=public';

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: defaultDatabaseUrl,
      },
    },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

// Self-healing migration for PostgreSQL to guarantee schema columns exist
let selfHealPromise: Promise<void> | null = null;
export async function ensureDatabaseColumns(): Promise<void> {
  if (selfHealPromise) return selfHealPromise;
  selfHealPromise = (async () => {
    try {
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "webhookStatus" TEXT DEFAULT 'PENDING';
        ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "webhookError" TEXT;
        ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "guardrailsStatus" TEXT DEFAULT 'PENDING';
        ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "guardrailsError" TEXT;
        ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "workflowStatus" TEXT DEFAULT 'PENDING';
        ALTER TABLE "Assignment" ADD COLUMN IF NOT EXISTS "workflowError" TEXT;

        CREATE TABLE IF NOT EXISTS "ContactSubmission" (
          "id" TEXT PRIMARY KEY,
          "name" TEXT NOT NULL,
          "email" TEXT NOT NULL,
          "roleOrOrg" TEXT,
          "useCase" TEXT,
          "message" TEXT NOT NULL,
          "status" TEXT NOT NULL DEFAULT 'NEW',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS "ContactSubmission_email_idx" ON "ContactSubmission"("email");
        CREATE INDEX IF NOT EXISTS "ContactSubmission_createdAt_idx" ON "ContactSubmission"("createdAt");

        CREATE TABLE IF NOT EXISTS "KmpsAccessId" (
          "id" TEXT PRIMARY KEY,
          "code" TEXT NOT NULL UNIQUE,
          "studentName" TEXT,
          "notes" TEXT,
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "usageCount" INTEGER NOT NULL DEFAULT 0,
          "lastUsedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS "KmpsAccessId_code_idx" ON "KmpsAccessId"("code");
        CREATE INDEX IF NOT EXISTS "KmpsAccessId_isActive_idx" ON "KmpsAccessId"("isActive");

        CREATE TABLE IF NOT EXISTS "KmpsQueryLog" (
          "id" TEXT PRIMARY KEY,
          "accessIdId" TEXT REFERENCES "KmpsAccessId"("id") ON DELETE SET NULL,
          "uniqueCode" TEXT NOT NULL,
          "question" TEXT NOT NULL,
          "answer" TEXT NOT NULL,
          "wasBlocked" BOOLEAN NOT NULL DEFAULT false,
          "provider" TEXT,
          "modelName" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS "KmpsQueryLog_accessIdId_idx" ON "KmpsQueryLog"("accessIdId");
        CREATE INDEX IF NOT EXISTS "KmpsQueryLog_createdAt_idx" ON "KmpsQueryLog"("createdAt");
      `);
    } catch (e: any) {
      console.warn('[DB SELF-HEAL] Non-fatal schema column ensure notice:', e?.message || e);
    }
  })();
  return selfHealPromise;
}

export default prisma;

