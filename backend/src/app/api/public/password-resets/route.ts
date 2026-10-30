import { after, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { clientIp } from '@/lib/request-info';
import { privateJson } from '@/lib/private-response';
import { rateLimit } from '@/lib/rate-limit';
import { validateDto } from '@/lib/validation';
import { PasswordResetRequestDto } from '@/dto/password-reset.dto';
import { processPasswordResetMailJobs, requestPasswordReset } from '@/services/password-reset';

/**
 * POST /api/public/password-resets — demande de lien « mot de passe oublié ».
 * Reponse identique pour une adresse connue ou inconnue ; la recherche du compte et l'envoi
 * se font APRES la reponse (after). Limites : 10/min par IP, 3/heure par adresse (en base).
 */
export const POST = apiPublic(async (req: NextRequest) => {
  rateLimit(`password-reset:${clientIp(req) ?? 'anonymous'}`, 10);
  const dto = await validateDto(PasswordResetRequestDto, await req.json());
  const { message, jobId } = await requestPasswordReset(dto);
  if (jobId) {
    after(async () => {
      try {
        await processPasswordResetMailJobs(jobId);
      } catch {
        console.error('Traitement des e-mails de récupération différé.');
      }
    });
  }
  return privateJson({ message }, 202);
});
