/**
 * Resuelve la empresa activa a partir de la cookie `active_company_id`.
 *
 * Reglas:
 * - Sin cookie o cookie vacía = "Todas las empresas" (null).
 * - Cookie con un id que ya no existe o no pertenece al despacho = "Todas".
 * - Cookie válida = esa empresa.
 *
 * Es una función pura para poder probar el selector sin depender de Next.
 */
export function resolveActiveCompany<T extends { id: string }>(
  companies: T[],
  cookieValue?: string | null
): T | null {
  if (!cookieValue) return null;
  return companies.find((company) => company.id === cookieValue) ?? null;
}
