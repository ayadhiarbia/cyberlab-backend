export const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api').replace(/\/$/, '');

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: 'STUDENT' | 'TRAINER' | 'ADMIN';
  role_display?: string;
  bio?: string | null;
}

export interface ApiError extends Error {
  status?: number;
}

interface Tokens {
  access: string;
  refresh: string;
}

const TOKEN_KEY = 'krypton.tokens';

export function getTokens(): Tokens | null {
  localStorage.removeItem(TOKEN_KEY);
  const raw = sessionStorage.getItem(TOKEN_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Tokens;
  } catch {
    sessionStorage.removeItem(TOKEN_KEY);
    return null;
  }
}

export function saveTokens(tokens: Tokens): void {
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
}

export function clearTokens(): void {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

async function refreshAccessToken(): Promise<boolean> {
  const tokens = getTokens();
  if (!tokens?.refresh) return false;
  const response = await fetch(`${API_BASE}/accounts/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: tokens.refresh }),
  });
  if (!response.ok) {
    clearTokens();
    return false;
  }
  const updated = (await response.json()) as Partial<Tokens>;
  if (!updated.access) {
    clearTokens();
    return false;
  }
  saveTokens({ access: updated.access, refresh: updated.refresh || tokens.refresh });
  return true;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const send = async (retry: boolean): Promise<Response> => {
    const headers = new Headers(options.headers);
    const tokens = getTokens();
    if (tokens?.access) headers.set('Authorization', `Bearer ${tokens.access}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    let response: Response;
    try {
      response = await fetch(url, { ...options, headers });
    } catch {
      const error = new Error(`Impossible de joindre l'API (${API_BASE}). Vérifiez que le backend est démarré.`) as ApiError;
      throw error;
    }
    if (response.status === 401 && retry && tokens?.refresh) {
      if (await refreshAccessToken()) return send(false);
      clearTokens();
    }
    return response;
  };

  const response = await send(true);
  if (!response.ok) {
    let detail = `Erreur ${response.status}`;
    try {
      const body = await response.json() as Record<string, unknown>;
      const message = body.detail ?? body.non_field_errors ?? body;
      detail = typeof message === 'string' ? message : JSON.stringify(message);
    } catch {
      if (response.statusText) detail = response.statusText;
    }
    const error = new Error(detail) as ApiError;
    error.status = response.status;
    throw error;
  }
  if (response.status === 204 || response.status === 205) return undefined as T;
  const text = await response.text();
  return text ? JSON.parse(text) as T : undefined as T;
}

export function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export function asList<T>(value: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  return value?.results ?? [];
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Une erreur inattendue est survenue.';
}

export function isStaff(user: User): boolean {
  return user.role === 'TRAINER' || user.role === 'ADMIN';
}
