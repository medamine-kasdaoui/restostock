import { after, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { clientIp } from '@/lib/request-info';
import { privateJson } from '@/lib/private-response';
import { rateLimit } from '@/lib/rate-limit';
import { validateDto } from '@/lib/validation';
import { PasswordResetConfirmDto } from '@/dto/password-reset.dto';
import { confirmPasswordReset, processPasswordResetMailJobs } from '@/services/password-reset';

/** POST /api/public/password-resets/confirm — nouveau mot de passe ({ token, newPassword }). */
export const POST = apiPublic(async (req: NextRequest) => {
  const ip = clientIp(req);
  rateLimit(`password-reset-confirm:${ip ?? 'anonymous'}`, 10);
  const dto = await validateDto(PasswordResetConfirmDto, await req.json());
  const { message, jobId } = await confirmPasswordReset(dto, ip);
  after(async () => {
    try {
      await processPasswordResetMailJobs(jobId);
    } catch {
      console.error('Traitement des e-mails de récupération différé.');
    }
  });
  return privateJson({ message });
});
