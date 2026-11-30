import { getTenantContext } from '@/lib/with-tenant';
import { prisma } from '@/lib/prisma';
import { getRoutingMetrics } from '@/lib/company-routing';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, invoiceStatusLabels } from '@/lib/utils';
import {
  FileText,
  TrendingUp,
  Users,
  AlertCircle,
  AlertTriangle,
  Inbox,
  Building2,
  CheckCircle2,
} from 'lucide-react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { Prisma } from '@prisma/client';

async function getDashboardData(
  organizationId: string,
  activeCompanyId: string | null
) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const baseWhere: Prisma.InvoiceWhereInput = {
    organizationId,
    routingStatus: { not: 'DISCARDED' },
    ...(activeCompanyId ? { companyId: activeCompanyId } : {}),
  };

  // Get invoices count and total for this month
  const [totalInvoices, monthlyInvoices, totalAmount, upcomingDue, overdueInvoices, overdueTotal] =
    await Promise.all([
      prisma.invoice.count({
        where: {
          ...baseWhere,
          status: { notIn: ['FAILED'] },
        },
      }),
      prisma.invoice.count({
        where: {
          ...baseWhere,
          createdAt: { gte: startOfMonth },
          status: { notIn: ['FAILED'] },
        },
      }),
      prisma.invoice.aggregate({
        where: {
          ...baseWhere,
          createdAt: { gte: startOfMonth },
          status: { notIn: ['FAILED'] },
        },
        _sum: {
          total: true,
        },
      }),
      prisma.invoice.count({
        where: {
          ...baseWhere,
          dueDate: {
            gte: now,
            lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000), // Next 7 days
          },
          paymentStatus: 'PENDING',
          status: { notIn: ['FAILED', 'PROCESSING'] },
        },
      }),
      prisma.invoice.count({
        where: {
          ...baseWhere,
          dueDate: { lt: now },
          paymentStatus: 'PENDING',
          status: { notIn: ['FAILED', 'PROCESSING'] },
        },
      }),
      prisma.invoice.aggregate({
        where: {
          ...baseWhere,
          dueDate: { lt: now },
          paymentStatus: 'PENDING',
          status: { notIn: ['FAILED', 'PROCESSING'] },
        },
        _sum: {
          total: true,
        },
      }),
    ]);

  // Top suppliers this month
  const topSuppliers = await prisma.invoice.groupBy({
    by: ['supplier'],
    where: {
      ...baseWhere,
      createdAt: { gte: startOfMonth },
      supplier: { not: null },
      status: { notIn: ['FAILED'] },
    },
    _sum: {
      total: true,
    },
    _count: {
      id: true,
    },
    orderBy: {
      _sum: {
        total: 'desc',
      },
    },
    take: 5,
  });

  // Recent invoices
  const recentInvoices = await prisma.invoice.findMany({
    where: {
      ...baseWhere,
      status: { notIn: ['FAILED', 'PROCESSING'] },
    },
    orderBy: {
      createdAt: 'desc',
    },
    take: 5,
    select: {
      id: true,
      supplier: true,
      total: true,
      issueDate: true,
      status: true,
      paymentStatus: true,
      company: { select: { name: true } },
    },
  });

  // Routing metrics for the pilot. These are organization-wide, so they still
  // make sense when the user is viewing a single company.
  const [routingMetrics, companyCounts, companies] = await Promise.all([
    getRoutingMetrics(organizationId),
    prisma.invoice.groupBy({
      by: ['companyId'],
      where: {
        organizationId,
        routingStatus: { not: 'DISCARDED' },
      },
      _count: { id: true },
    }),
    prisma.company.findMany({
      where: { organizationId },
      select: { id: true, name: true, isDefault: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    }),
  ]);

  const countByCompany = new Map(
    companyCounts.map((row) => [row.companyId, row._count.id])
  );

  const companyBreakdown = companies.map((company) => ({
    ...company,
    invoiceCount: countByCompany.get(company.id) ?? 0,
  }));

  return {
    totalInvoices,
    monthlyInvoices,
    totalAmount: totalAmount._sum.total || 0,
    upcomingDue,
    overdueInvoices,
    overdueTotal: overdueTotal._sum.total || 0,
    topSuppliers,
    recentInvoices,
    routingMetrics,
    companyBreakdown,
    unassignedInList: countByCompany.get(null) ?? 0,
  };
}

export default async function DashboardPage() {
  const context = await getTenantContext();

  if (!context) {
    redirect('/login');
  }

  const data = await getDashboardData(
    context.organization.id,
    context.activeCompanyId
  );

  const displayName =
    context.activeCompany?.name ?? context.organization.name;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Bienvenido a {displayName}
          {context.activeCompanyId ? ' · empresa activa' : ' · todas las empresas'}
        </p>
      </div>

      {data.routingMetrics.unassigned > 0 && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Inbox className="h-5 w-5 text-amber-700" />
              <p className="text-sm text-amber-900">
                Hay <strong>{data.routingMetrics.unassigned}</strong> factura
                {data.routingMetrics.unassigned === 1 ? '' : 's'} sin asignar.
                Asígnalas para que entren en el dashboard de la empresa correcta.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/invoices/unassigned">Revisar sin asignar</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Stats Grid */}
      <div
        data-onboarding="dashboard-stats"
        className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Facturas Este Mes
            </CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.monthlyInvoices}</div>
            <p className="text-xs text-muted-foreground">
              {data.totalInvoices} en total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Mes</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(data.totalAmount)}
            </div>
            <p className="text-xs text-muted-foreground">
              Facturas procesadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Proveedores Activos
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.topSuppliers.length}</div>
            <p className="text-xs text-muted-foreground">Este mes</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Facturas Vencidas
            </CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">
              {data.overdueInvoices}
            </div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(data.overdueTotal)} en total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Próximas a Vencer
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.upcomingDue}</div>
            <p className="text-xs text-muted-foreground">Próximos 7 días</p>
          </CardContent>
        </Card>
      </div>

      {/* Routing metrics */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            Asignación por NIT
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-sm text-muted-foreground">Automáticas</p>
              <p className="text-2xl font-bold">
                {data.routingMetrics.assignedByNit}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Manuales</p>
              <p className="text-2xl font-bold">
                {data.routingMetrics.assignedManually}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Sin asignar</p>
              <p className="text-2xl font-bold text-amber-600">
                {data.routingMetrics.unassigned}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Descartadas (emitidas)</p>
              <p className="text-2xl font-bold">
                {data.routingMetrics.discarded}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Tasa automática</p>
              <p className="text-2xl font-bold">
                {Math.round(data.routingMetrics.autoAssignmentRate * 100)}%
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {!context.activeCompanyId && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              Facturas por empresa
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.companyBreakdown.length > 0 ? (
              <div className="space-y-3">
                {data.companyBreakdown.map((company) => (
                  <div
                    key={company.id}
                    className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0"
                  >
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{company.name}</p>
                      {company.isDefault && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          Principal
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {company.invoiceCount} factura
                      {company.invoiceCount === 1 ? '' : 's'}
                    </p>
                  </div>
                ))}
                {data.unassignedInList > 0 && (
                  <div className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0">
                    <Link
                      href="/dashboard/invoices/unassigned"
                      className="font-medium text-amber-700 underline"
                    >
                      Sin asignar
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {data.unassignedInList} factura
                      {data.unassignedInList === 1 ? '' : 's'}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Crea una empresa para empezar a organizar tus facturas.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Top Suppliers */}
      <Card>
        <CardHeader>
          <CardTitle>Top Proveedores del Mes</CardTitle>
        </CardHeader>
        <CardContent>
          {data.topSuppliers.length > 0 ? (
            <div className="space-y-4">
              {data.topSuppliers.map((supplier, index) => (
                <div key={index} className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">{supplier.supplier}</p>
                    <p className="text-sm text-muted-foreground">
                      {supplier._count.id} factura
                      {supplier._count.id !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <p className="font-semibold">
                    {formatCurrency(supplier._sum.total || 0)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay datos de proveedores este mes
            </p>
          )}
        </CardContent>
      </Card>

      {/* Recent Invoices */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Facturas Recientes</CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/invoices">Ver Todas</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {data.recentInvoices.length > 0 ? (
            <div className="space-y-4">
              {data.recentInvoices.map((invoice) => (
                <div
                  key={invoice.id}
                  className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0"
                >
                  <div>
                    <p className="font-medium">
                      {invoice.supplier || 'Sin proveedor'}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {invoice.company?.name || 'Sin asignar'}
                      {' · '}
                      {invoice.issueDate
                        ? new Date(invoice.issueDate).toLocaleDateString('es-CO')
                        : 'Sin fecha'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">
                      {formatCurrency(invoice.total || 0)}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {invoice.status === 'PROCESSING' || invoice.status === 'FAILED'
                        ? invoiceStatusLabels[invoice.status]
                        : invoiceStatusLabels[invoice.paymentStatus]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <p className="text-sm text-muted-foreground mb-4">
                No hay facturas aún
              </p>
              <Button asChild data-onboarding="upload-invoice">
                <Link href="/dashboard/invoices/upload">
                  Subir Primera Factura
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
