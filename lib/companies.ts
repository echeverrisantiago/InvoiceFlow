import { nitsMatch } from '@/lib/electronic-invoice';

/**
 * Normaliza un NIT para guardarlo: conserva dígitos, puntos, guiones y
 * espacios, y devuelve null cuando queda vacío.
 */
export function sanitizeNit(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  const sanitized = raw.replace(/[^0-9.\-\s]/g, '').slice(0, 30).trim();
  return sanitized || null;
}

export function findCompanyByNit<T extends { id: string; nit: string | null }>(
  companies: T[],
  nit: string | null
): T | undefined {
  if (!nit) return undefined;
  return companies.find((company) => nitsMatch(company.nit, nit));
}
