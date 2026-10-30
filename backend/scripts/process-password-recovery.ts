import { loadEnvConfig } from '@next/env';
import mongoose from 'mongoose';

/** Traite jusqu'a 10 e-mails de recuperation en attente (npm run mail:recovery). Non planifie automatiquement. */
loadEnvConfig(process.cwd());

async function main() {
  const { connectDb } = await import('../src/lib/db');
  const { processPasswordResetMailJobs } = await import('../src/services/password-reset');
  const { PasswordRecoveryMailModel } = await import('../src/models/password-recovery-mail');
  await connectDb();
  await processPasswordResetMailJobs();
  const queued = await PasswordRecoveryMailModel.countDocuments({
    status: { $in: ['QUEUED', 'FAILED'] },
    attempts: { $lt: 3 },
    expiresAt: { $gt: new Date() },
  });
  console.log(`Traitement terminé. ${queued} message(s) restent en attente de traitement ou de relance.`);
}

main().finally(() => mongoose.disconnect());
