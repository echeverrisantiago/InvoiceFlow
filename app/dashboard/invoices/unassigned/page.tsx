import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Building2, Inbox } from 'lucide-react';
import { getTenantContext } from '@/lib/with-tenant';
import { prisma } from '@/lib/prisma';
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
import { AssignCompanySelect } from '@/components/assign-company-select';
import {
  formatCurrency,
  formatShortDate,
  invoiceStatusColors,
  invoiceStatusLabels,
} from '@/lib/utils';

function getDisplayStatus(invoice: {
  status: keyof typeof invoiceStatusLabels;
  paymentStatus: 'PENDING' | 'PAID' | 'OVERDUE';
}) {
  if (invoice.status === 'PROCESSING' || invoice.status === 'FAILED') {
    return invoice.status;
  }
  return invoice.paymentStatus;
}

export default async function UnassignedInvoicesPage() {
  const context = await getTenantContext();

  if (!context) {
    redirect('/login');
  }

  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId: context.organization.id,
      routingStatus: 'UNASSIGNED',
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      supplier: true,
      supplierNit: true,
      customerName: true,
      customerNit: true,
      issueDate: true,
      total: true,
      status: true,
      paymentStatus: true,
      createdAt: true,
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
            <Link href="/dashboard/invoices">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Volver a facturas
            </Link>
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Sin asignar</h1>
          <p className="text-muted-foreground">
            Facturas que llegaron por correo pero cuyo NIT no coincide con
            ninguna empresa del despacho.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard/companies">
            <Building2 className="mr-2 h-4 w-4" />
            Administrar empresas
          </Link>
        </Button>
      </div>

      {context.companies.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Aún no tienes empresas. Crea la primera para poder asignar estas
          facturas.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5" />
            {invoices.length} factura{invoices.length === 1 ? '' : 's'} sin asignar
          </CardTitle>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Inbox className="mb-4 h-12 w-12 text-muted-foreground" />
              <h3 className="mb-2 text-lg font-semibold">Todo al día</h3>
              <p className="text-sm text-muted-foreground">
                No hay facturas pendientes de asignar.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Cliente / NIT</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Asignar a</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((invoice) => {
                  const displayStatus = getDisplayStatus(invoice);

                  return (
                    <TableRow key={invoice.id}>
                      <TableCell>
                        <p className="font-medium">
                          {invoice.supplier || 'Sin proveedor'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {invoice.supplierNit || 'Sin NIT proveedor'}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">
                          {invoice.customerName || 'Sin cliente'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {invoice.customerNit || 'Sin NIT cliente'}
                        </p>
                      </TableCell>
                      <TableCell>
                        {invoice.issueDate
                          ? formatShortDate(invoice.issueDate)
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
                      <TableCell>
                        <AssignCompanySelect
                          invoiceId={invoice.id}
                          companies={context.companies}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
