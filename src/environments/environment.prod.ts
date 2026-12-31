export const environment = {
  production: true,
  // Même origine que le frontend : le reverse-proxy HTTPS doit transmettre
  // /api au serveur Athir. Cela évite le contenu mixte en production.
  apiUrl: '/api',
};
