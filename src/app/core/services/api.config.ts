import { environment } from '../../../environments/environment';

export const API_BASE = environment.apiUrl;
export const API_ORIGIN = environment.apiUrl.replace(/\/api\/?$/, '');
