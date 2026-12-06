import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import nextEnv from '@next/env';
const { loadEnvConfig } = nextEnv;

loadEnvConfig(process.cwd());

const prisma = new PrismaClient();

async function main() {
  const kbFile = fs.readFileSync(
    path.resolve('src/lib/kmps/knowledge-base.ts'),
    'utf-8'
  );
  const match = kbFile.match(
    /export const KMPS_MASTER_KNOWLEDGE_BASE = `([\s\S]*?)`;/
  );
  if (!match || !match[1]) {
    throw new Error('Could not extract KMPS_MASTER_KNOWLEDGE_BASE from knowledge-base.ts');
  }

  const masterKb = match[1];
  const welcome =
    'Welcome to the **KMPS Vrindavan — Class 6th AI Study & Info Desk**! Ask me anything about **KMPS Class 6th** (timetables, teachers, uniform rules, fees, events, or NCERT Class 6 syllabus).';

  await prisma.adminSettings.upsert({
    where: { key: 'kmps_knowledge_base' },
    update: {
      value: masterKb,
      description: 'KMPS & Class 6th curriculum knowledge base (deduplicated from details.md)',
    },
    create: {
      key: 'kmps_knowledge_base',
      value: masterKb,
      description: 'KMPS & Class 6th curriculum knowledge base (deduplicated from details.md)',
    },
  });

  await prisma.adminSettings.upsert({
    where: { key: 'kmps_welcome_message' },
    update: {
      value: welcome,
      description: 'KMPS student portal welcome message',
    },
    create: {
      key: 'kmps_welcome_message',
      value: welcome,
      description: 'KMPS student portal welcome message',
    },
  });

  console.log(
    `✓ Synced deduplicated KMPS Master Knowledge Base (${masterKb.length} chars) into AdminSettings.`
  );
}

main()
  .catch((err) => {
    console.error('Failed to sync KMPS Knowledge Base:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
