import type { ActiveRole, OrganizationType, Permission } from './permissions';

/**
 * Tout ce que le serveur sait de la personne connectee pour la requete en cours.
 * Recalcule a CHAQUE requete depuis la base : desactiver un compte prend effet
 * immediatement, sans attendre l'expiration de la session.
 *
 * Coequipiers : recuperez-le avec @CurrentAuth() et filtrez TOUJOURS vos
 * requetes avec auth.organizationId (jamais avec une valeur envoyee par le client).
 */
export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  isPlatformAdmin: boolean;
  mustChangePassword: boolean;
  /** STAFF = equipe ; CLIENT = espace client (meme table users, aucune permission equipe). */
  accountType: 'STAFF' | 'CLIENT';
  /** null tant que la personne n'a pas choisi d'organisation (si elle en a plusieurs). */
  role: ActiveRole | null;
  membershipId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  organizationType: OrganizationType | null;
  permissions: Permission[];
}

/** Contexte garanti avec une organisation active (voir requireOrganization). */
export type OrganizationAuthContext = AuthContext & {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
};
