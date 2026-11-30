import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getTenantContext } from '@/lib/with-tenant';
import { normalizeNit } from '@/lib/electronic-invoice';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const companyId =
      typeof body?.companyId === 'string' && body.companyId.trim()
        ? body.companyId.trim()
        : null;

    if (!companyId) {
      return NextResponse.json(
        { error: 'Selecciona una empresa' },
        { status: 400 }
      );
    }

    const [company, invoice] = await Promise.all([
      prisma.company.findFirst({
        where: {
          id: companyId,
          organizationId: context.organization.id,
        },
        select: { id: true },
      }),
      prisma.invoice.findFirst({
        where: {
          id,
          organizationId: context.organization.id,
        },
        select: { id: true, supplierNit: true },
      }),
    ]);

    if (!company) {
      return NextResponse.json(
        { error: 'Empresa no encontrada' },
        { status: 404 }
      );
    }

    if (!invoice) {
      return NextResponse.json(
        { error: 'Factura no encontrada' },
        { status: 404 }
      );
    }

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        companyId: company.id,
        routingStatus: 'ASSIGNED',
        routingSource: 'MANUAL',
        assignedAt: new Date(),
        assignedById: context.user.id,
      },
    });

    // "Recordar proveedor": la próxima factura de este proveedor se asigna
    // automáticamente a la misma empresa, incluso si el PDF no trae el NIT
    // del cliente.
    if (body?.rememberSupplier === true) {
      const supplierNit = normalizeNit(invoice.supplierNit);
      if (supplierNit) {
        await prisma.supplierCompanyRule.upsert({
          where: {
            organizationId_supplierNit: {
              organizationId: context.organization.id,
              supplierNit,
            },
          },
          create: {
            organizationId: context.organization.id,
            supplierNit,
            companyId: company.id,
          },
          update: {
            companyId: company.id,
          },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Assign invoice error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al asignar la factura' },
      { status: 500 }
    );
  }
}
