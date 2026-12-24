/**
 * Droits d’accès de la salle de réunion.
 *
 * Règle : personne ne peut activer le micro ou la caméra d’un autre.
 * L’enseignant et le manager peuvent seulement les désactiver.
 * Il n’existe volontairement aucune action « activer ».
 *
 * Fichier sans dépendance Angular : le serveur de signalisation doit appliquer la même fonction.
 */
export type ModerationAction = 'disable-mic' | 'disable-camera' | 'lower-hand' | 'remove';

export interface ModerationCommand {
  action: ModerationAction;
  targetId: string;
}

const ACTIONS: readonly string[] = ['disable-mic', 'disable-camera', 'lower-hand', 'remove'];

export function isModerator(role: string | null | undefined): boolean {
  return role === 'teacher' || role === 'manager' || role === 'super_admin';
}

/** `actorRole` doit venir de la session authentifiée, jamais du message reçu. */
export function canModerateTarget(actorRole: string | null | undefined, actorId: string, command: ModerationCommand): boolean {
  return isModerator(actorRole) && ACTIONS.includes(command.action) && command.targetId !== actorId;
}