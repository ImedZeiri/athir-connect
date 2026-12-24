/** À garder identique à `home.entities.ts` côté NestJS. `hero` n'a pas de limite. */
export const MEDIA_LIMITS: Record<string, number | undefined> = { gallery1: 10, gallery2: 10, video: 5 };
export const REVIEW_LIMIT = 6;
export const STAT_LIMIT = 5;

/** Libellés proposés pour les statistiques ; leurs traductions sont dans `home-translations.ts`. */
export const STAT_LABEL_KEYS = [
  'students', 'countries', 'languages', 'experience', 'success', 'visas', 'admissions', 'partners',
].map((name) => `home.stats.${name}`);
