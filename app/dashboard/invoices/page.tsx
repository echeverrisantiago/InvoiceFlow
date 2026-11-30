import { getTenantContext } from '@/lib/with-tenant';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  formatCurrency,
  formatShortDate,
  invoiceStatusColors,
  invoiceStatusLabels,
} from '@/lib/utils';
import { Upload, FileText, Eye, Download, Inbox } from 'lucide-react';
import { InvoiceFilters } from '@/components/invoice-filters';
import { InvoicePagination } from '@/components/invoice-pagination';
import type { Prisma, InvoiceStatus } from '@prisma/client';

type PaymentStatus = 'PENDING' | 'PAID' | 'OVERDUE';

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;

async function getInvoices(
  organizationId: string,
  searchParams: { [key: string]: string | undefined },
  activeCompanyId: string | null
) {
  const {
    supplier,
    dateFrom,
    dateTo,
    amountMin,
    amountMax,
    status,
    page: pageStr,
    pageSize: pageSizeStr,
  } = searchParams;

  const page = Math.max(1, parseInt(pageStr ?? '1'));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(pageSizeStr ?? String(DEFAULT_PAGE_SIZE))));
  const skip = (page - 1) * pageSize;

  const where: Prisma.InvoiceWhereInput = {
    organizationId,
    // Las facturas emitidas por una empresa del despacho no son cuentas por
    // pagar y no se muestran en el listado.
    routingStatus: { not: 'DISCARDED' },
  };

  if (activeCompanyId) {
    where.companyId = activeCompanyId;
  }

  if (supplier) {
    where.supplier = { contains: supplier, mode: 'insensitive' };
  }

  if (dateFrom || dateTo) {
    where.issueDate = {};
    if (dateFrom) where.issueDate.gte = new Date(dateFrom);
    if (dateTo) where.issueDate.lte = new Date(dateTo);
  }

  if (amountMin || amountMax) {
    where.total = {};
    if (amountMin) where.total.gte = parseFloat(amountMin);
    if (amountMax) where.total.lte = parseFloat(amountMax);
  }

  if (status) {
    const paymentStatuses = ['PENDING', 'PAID', 'OVERDUE'];
    if (paymentStatuses.includes(status)) {
      where.paymentStatus = status as PaymentStatus;
    } else {
      where.status = status as InvoiceStatus;
    }
  }

  const [invoices, totalCount] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: {
        createdAt: 'desc',
      },
      skip,
      take: pageSize,
      select: {
        id: true,
        supplier: true,
        supplierNit: true,
        customerNit: true,
        issueDate: true,
        dueDate: true,
        total: true,
        status: true,
        paymentStatus: true,
        createdAt: true,
        company: { select: { id: true, name: true } },
      },
    }),
    prisma.invoice.count({ where }),
  ]);

  return {
    invoices,
    totalCount,
    page,
    pageSize,
    totalPages: Math.ceil(totalCount / pageSize),
  };
}

function getDisplayStatus(invoice: {
  status: keyof typeof invoiceStatusLabels;
  paymentStatus: 'PENDING' | 'PAID' | 'OVERDUE';
}) {
  if (invoice.status === 'PROCESSING' || invoice.status === 'FAILED') {
    return invoice.status;
  }

  return invoice.paymentStatus;
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const context = await getTenantContext();

  if (!context) {
    redirect('/login');
  }

  const sp = await searchParams;
  const [{ invoices, totalCount, page, totalPages }, unassignedCount] =
    await Promise.all([
      getInvoices(context.organization.id, sp, context.activeCompanyId),
      prisma.invoice.count({
        where: {
          organizationId: context.organization.id,
          routingStatus: 'UNASSIGNED',
        },
      }),
    ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Facturas</h1>
          <p className="text-muted-foreground">
            {context.activeCompany
              ? `Facturas de ${context.activeCompany.name}`
              : 'Gestiona todas las facturas de tus empresas en un solo lugar'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dashboard/invoices/unassigned">
              <Inbox className="mr-2 h-4 w-4" />
              Sin asignar{unassignedCount > 0 ? ` (${unassignedCount})` : ''}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <a href="/api/invoices/export" target="_blank">
              <Download className="mr-2 h-4 w-4" />
              Exportar Excel
            </a>
          </Button>
          <Button asChild>
            <Link href="/dashboard/invoices/upload">
              <Upload className="mr-2 h-4 w-4" />
              Subir Factura
            </Link>
          </Button>
        </div>
      </div>

      {/* Invoices Table */}
      <Card>
        <CardHeader>
          <CardTitle>Todas las Facturas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <Suspense fallback={null}>
            <InvoiceFilters />
          </Suspense>

          {invoices.length > 0 ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Proveedor</TableHead>
                    {!context.activeCompanyId && <TableHead>Empresa</TableHead>}
                    <TableHead>NIT</TableHead>
                    <TableHead>Fecha Emisión</TableHead>
                    <TableHead>Vencimiento</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((invoice) => {
                    const displayStatus = getDisplayStatus(invoice);

                    return (
                      <TableRow key={invoice.id}>
                        <TableCell className="font-medium">
                          {invoice.supplier || 'Sin proveedor'}
                        </TableCell>
                        {!context.activeCompanyId && (
                          <TableCell>
                            {invoice.company ? (
                              invoice.company.name
                            ) : (
                              <Link
                                href="/dashboard/invoices/unassigned"
                                className="text-amber-700 underline"
                              >
                                Sin asignar
                              </Link>
                            )}
                          </TableCell>
                        )}
                        <TableCell>{invoice.supplierNit || '-'}</TableCell>
                        <TableCell>
                          {invoice.issueDate
                            ? formatShortDate(invoice.issueDate)
                            : '-'}
                        </TableCell>
                        <TableCell>
                          {invoice.dueDate
                            ? formatShortDate(invoice.dueDate)
                            : '-'}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {invoice.total ? formatCurrency(invoice.total) : '-'}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${invoiceStatusColors[displayStatus]}`}
                          >
                            {invoiceStatusLabels[displayStatus]}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/dashboard/invoices/${invoice.id}`}>
                              <Eye className="mr-2 h-4 w-4" />
                              Ver detalle
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <InvoicePagination
                currentPage={page}
                totalPages={totalPages}
                totalCount={totalCount}
              />
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-12">
              <FileText className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                No hay facturas aún
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                Comienza subiendo tu primera factura
              </p>
              <Button asChild>
                <Link href="/dashboard/invoices/upload">
                  <Upload className="mr-2 h-4 w-4" />
                  Subir Factura
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
