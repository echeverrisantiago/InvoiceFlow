import { NextRequest, NextResponse } from 'next/server';
import { getTenantContext } from '@/lib/with-tenant';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { normalizeInvoiceItem } from '@/lib/invoice-normalize';
import type { InvoiceLineItem } from '@/types';

function normalizeInvoiceItems(items: unknown) {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.map((item) =>
    normalizeInvoiceItem(item as Partial<InvoiceLineItem>)
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const context = await getTenantContext();

    if (!context) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      select: {
        id: true,
        organizationId: true,
        subtotal: true,
        iva: true,
        status: true,
        companyId: true,
        routingStatus: true,
        routingSource: true,
        assignedAt: true,
        assignedById: true,
      },
    });

    if (!invoice || invoice.organizationId !== context.organization.id) {
      return NextResponse.json(
        { error: 'Factura no encontrada' },
        { status: 404 }
      );
    }

    // La empresa solo se actualiza si el cliente envía el campo. Así otros
    // consumidores del PATCH no desasignan la factura sin querer.
    const hasCompanyField = Object.prototype.hasOwnProperty.call(
      body,
      'companyId'
    );
    let companyId = invoice.companyId;
    let routingStatus = invoice.routingStatus;
    let routingSource = invoice.routingSource;
    let assignedAt = invoice.assignedAt;
    let assignedById = invoice.assignedById;

    if (hasCompanyField) {
      const rawCompanyId =
        typeof body.companyId === 'string' && body.companyId.trim()
          ? body.companyId.trim()
          : null;

      // Solo tocamos routing/auditoría si la empresa cambió de verdad. Si el
      // usuario edita otro campo, la asignación automática por NIT se conserva
      // y no se cuenta como manual en las métricas.
      if (rawCompanyId !== invoice.companyId) {
        if (rawCompanyId) {
          const company = await prisma.company.findFirst({
            where: {
              id: rawCompanyId,
              organizationId: context.organization.id,
            },
            select: { id: true },
          });

          if (!company) {
            return NextResponse.json(
              { error: 'Empresa no encontrada' },
              { status: 400 }
            );
          }

          companyId = company.id;
          routingStatus = 'ASSIGNED';
          routingSource = 'MANUAL';
          assignedAt = new Date();
          assignedById = context.user.id;
        } else {
          companyId = null;
          routingStatus =
            invoice.routingStatus === 'DISCARDED' ? 'DISCARDED' : 'UNASSIGNED';
          routingSource =
            invoice.routingStatus === 'DISCARDED' ? 'NIT' : 'NONE';
          assignedAt = null;
          assignedById = null;
        }
      }
    }

    const invoiceItems = normalizeInvoiceItems(body.invoiceItems);
    const round2 = (value: number) => Math.round(value * 100) / 100;

    const toNumber = (value: unknown): number | null => {
      if (value === '' || value === null || value === undefined) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };

    // Prefer the totals sent by the client (the detail view already computes
    // them from the extracted values). Fall back to deriving them from the
    // line items using the invoice's effective IVA rate.
    let subtotal = toNumber(body.subtotal);
    let iva = toNumber(body.iva);
    let total = toNumber(body.total);

    if (subtotal === null || iva === null || total === null) {
      const itemBase = round2(
        invoiceItems.reduce((sum, item) => sum + (item.total ?? 0), 0)
      );
      const rate =
        invoice.subtotal && invoice.subtotal > 0
          ? (invoice.iva ?? 0) / invoice.subtotal
          : 0.19;
      subtotal = itemBase;
      iva = round2(itemBase * rate);
      total = round2(itemBase + iva);
    }

    // Si el usuario completa a mano una factura que había fallado, deja de
    // estar en error y se cancelan los reintentos pendientes.
    const manuallyCompleted =
      invoice.status === 'FAILED' && Boolean(body.supplier) && total !== null;

    await prisma.invoice.update({
      where: { id },
      data: {
        supplier: body.supplier || null,
        supplierNit: body.supplierNit || null,
        ...(body.customerName !== undefined
          ? { customerName: body.customerName || null }
          : {}),
        ...(body.customerNit !== undefined
          ? { customerNit: body.customerNit || null }
          : {}),
        issueDate: body.issueDate ? new Date(body.issueDate) : null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        subtotal,
        iva,
        total,
        description: body.description || null,
        internalNotes: body.internalNotes || null,
        invoiceItems: invoiceItems as unknown as Prisma.InputJsonValue,
        paymentStatus: body.paymentStatus,
        ...(hasCompanyField ? { companyId, routingStatus, routingSource, assignedAt, assignedById } : {}),
        ...(manuallyCompleted
          ? { status: 'EXTRACTED' as const, retryCount: 0, nextRetryAt: null }
          : {}),
      },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Invoice update error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al actualizar factura' },
      { status: 500 }
    );
  }
}