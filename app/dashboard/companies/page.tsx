import { redirect } from 'next/navigation';
import { getTenantContext, isAdmin } from '@/lib/with-tenant';
import { prisma } from '@/lib/prisma';
import { getCompanyQuota } from '@/lib/plans';
import {
  CompaniesManager,
  type CompanyRow,
} from '@/components/companies-manager';

export default async function CompaniesPage() {
  const context = await getTenantContext();

  if (!context) {
    redirect('/login');
  }

  const [companies, counts, quota] = await Promise.all([
    prisma.company.findMany({
      where: { organizationId: context.organization.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        nit: true,
        isDefault: true,
      },
    }),
    prisma.invoice.groupBy({
      by: ['companyId'],
      where: {
        organizationId: context.organization.id,
        routingStatus: { not: 'DISCARDED' },
      },
      _count: { id: true },
    }),
    getCompanyQuota(context.organization.id),
  ]);

  const countByCompany = new Map(
    counts.map((row) => [row.companyId, row._count.id])
  );

  const rows: CompanyRow[] = companies.map((company) => ({
    ...company,
    invoiceCount: countByCompany.get(company.id) ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Empresas</h1>
        <p className="text-muted-foreground">
          Administra las empresas cliente de tu despacho. Un solo correo puede
          recibir las facturas de todas; el NIT decide a cuál pertenecen.
        </p>
      </div>

      <CompaniesManager
        initialCompanies={rows}
        isAdmin={isAdmin(context)}
        quota={{
          limit: quota.limit,
          used: quota.used,
          remaining: quota.remaining,
          planName: quota.plan.name,
        }}
      />
    </div>
  );
}
