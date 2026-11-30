import { prisma } from '@/lib/prisma';
import { nitsMatch, normalizeNit } from '@/lib/electronic-invoice';
import type { InvoiceData } from '@/types';

export interface RoutingCompany {
  id: string;
  nit: string | null;
}

export interface SupplierRoutingRule {
  supplierNit: string;
  companyId: string;
}

export interface RoutingData {
  companies: RoutingCompany[];
  supplierRules: SupplierRoutingRule[];
}

export type RoutingResult =
  | {
      status: 'ASSIGNED';
      companyId: string;
      reason: 'customer-nit' | 'supplier-rule';
    }
  | { status: 'DISCARDED'; reason: 'supplier-nit' }
  | {
      status: 'UNASSIGNED';
      reason: 'missing-customer-nit' | 'unknown-customer-nit';
    };

/**
 * Decide a qué empresa del despacho pertenece una factura.
 *
 * Reglas:
 * 1. Si el NIT del cliente coincide con una empresa, se asigna a esa empresa.
 * 2. Si el proveedor coincide con una empresa y el cliente no, es una factura
 *    emitida por el despacho: se descarta de cuentas por pagar.
 * 3. Si hay una regla "recordar proveedor", se asigna a la empresa recordada.
 * 4. Si no hay coincidencia (o falta el NIT del cliente), queda sin asignar.
 *
 * Si cliente y proveedor coinciden con la misma empresa (factura emitida a sí
 * misma), también se descarta.
 */
export function resolveCompanyForInvoice(
  data: Pick<InvoiceData, 'supplierNit' | 'customerNit'>,
  companies: RoutingCompany[],
  supplierRules: SupplierRoutingRule[] = []
): RoutingResult {
  const customerMatch = companies.find((company) =>
    nitsMatch(data.customerNit, company.nit)
  );
  const supplierMatch = companies.find((company) =>
    nitsMatch(data.supplierNit, company.nit)
  );

  if (customerMatch) {
    if (supplierMatch && supplierMatch.id === customerMatch.id) {
      return { status: 'DISCARDED', reason: 'supplier-nit' };
    }

    return {
      status: 'ASSIGNED',
      companyId: customerMatch.id,
      reason: 'customer-nit',
    };
  }

  if (supplierMatch) {
    return { status: 'DISCARDED', reason: 'supplier-nit' };
  }

  const supplierRule = supplierRules.find((rule) =>
    nitsMatch(data.supplierNit, rule.supplierNit)
  );
  if (supplierRule) {
    const company = companies.find(
      (candidate) => candidate.id === supplierRule.companyId
    );
    if (company) {
      return {
        status: 'ASSIGNED',
        companyId: company.id,
        reason: 'supplier-rule',
      };
    }
  }

  if (!normalizeNit(data.customerNit)) {
    return { status: 'UNASSIGNED', reason: 'missing-customer-nit' };
  }

  return { status: 'UNASSIGNED', reason: 'unknown-customer-nit' };
}

export async function getRoutingData(
  organizationId: string
): Promise<RoutingData> {
  const [companies, supplierRules] = await Promise.all([
    prisma.company.findMany({
      where: { organizationId },
      select: { id: true, nit: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    }),
    prisma.supplierCompanyRule.findMany({
      where: { organizationId },
      select: { supplierNit: true, companyId: true },
    }),
  ]);

  return { companies, supplierRules };
}

export async function getRoutingCompanies(
  organizationId: string
): Promise<RoutingCompany[]> {
  const { companies } = await getRoutingData(organizationId);
  return companies;
}

export interface RoutingMetrics {
  assignedByNit: number;
  assignedManually: number;
  unassigned: number;
  discarded: number;
  totalCompanies: number;
  /** Porcentaje de facturas asignadas automáticamente por NIT. */
  autoAssignmentRate: number;
}

/**
 * Métricas para el piloto multi-empresa: cuántas facturas se asignan solas por
 * NIT, cuántas requieren intervención manual y cuántas quedan sin asignar.
 */
export async function getRoutingMetrics(
  organizationId: string
): Promise<RoutingMetrics> {
  const [assignedByNit, assignedManually, unassigned, discarded, totalCompanies] =
    await Promise.all([
      prisma.invoice.count({
        where: {
          organizationId,
          routingStatus: 'ASSIGNED',
          routingSource: 'NIT',
        },
      }),
      prisma.invoice.count({
        where: {
          organizationId,
          routingStatus: 'ASSIGNED',
          routingSource: 'MANUAL',
        },
      }),
      prisma.invoice.count({
        where: {
          organizationId,
          routingStatus: 'UNASSIGNED',
        },
      }),
      prisma.invoice.count({
        where: {
          organizationId,
          routingStatus: 'DISCARDED',
        },
      }),
      prisma.company.count({ where: { organizationId } }),
    ]);

  const routed = assignedByNit + assignedManually + unassigned;

  return {
    assignedByNit,
    assignedManually,
    unassigned,
    discarded,
    totalCompanies,
    autoAssignmentRate: routed > 0 ? assignedByNit / routed : 0,
  };
}
