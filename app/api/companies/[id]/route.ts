import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getTenantContext, isAdmin } from '@/lib/with-tenant';
import { findCompanyByNit, sanitizeNit } from '@/lib/companies';

const updateCompanySchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120).optional(),
  nit: z.string().optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  if (!isAdmin(context)) {
    return NextResponse.json(
      { error: 'Se requieren permisos de administrador' },
      { status: 403 }
    );
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const parsed = updateCompanySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Datos inválidos' },
        { status: 400 }
      );
    }

    const company = await prisma.company.findFirst({
      where: { id, organizationId: context.organization.id },
    });

    if (!company) {
      return NextResponse.json(
        { error: 'Empresa no encontrada' },
        { status: 404 }
      );
    }

    const name =
      parsed.data.name !== undefined ? parsed.data.name.trim() : company.name;
    const nit =
      parsed.data.nit !== undefined ? sanitizeNit(parsed.data.nit) : company.nit;

    if (nit !== company.nit) {
      const otherCompanies = await prisma.company.findMany({
        where: {
          organizationId: context.organization.id,
          id: { not: company.id },
        },
        select: { id: true, nit: true },
      });

      if (findCompanyByNit(otherCompanies, nit)) {
        return NextResponse.json(
          { error: 'Ya existe otra empresa con ese NIT' },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextCompany = await tx.company.update({
        where: { id: company.id },
        data: { name, nit },
        select: {
          id: true,
          name: true,
          nit: true,
          isDefault: true,
          createdAt: true,
        },
      });

      // La empresa principal es la cara de la organización: mantener nombre y
      // NIT sincronizados evita datos contradictorios en el resto de la app.
      if (company.isDefault) {
        await tx.organization.update({
          where: { id: context.organization.id },
          data: { name, nit },
        });
      }

      return nextCompany;
    });

    return NextResponse.json({ success: true, company: updated });
  } catch (error: any) {
    console.error('Update company error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al actualizar la empresa' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  if (!isAdmin(context)) {
    return NextResponse.json(
      { error: 'Se requieren permisos de administrador' },
      { status: 403 }
    );
  }

  try {
    const { id } = await params;
    const company = await prisma.company.findFirst({
      where: { id, organizationId: context.organization.id },
      select: {
        id: true,
        isDefault: true,
        _count: { select: { invoices: true } },
      },
    });

    if (!company) {
      return NextResponse.json(
        { error: 'Empresa no encontrada' },
        { status: 404 }
      );
    }

    if (company.isDefault) {
      return NextResponse.json(
        { error: 'No puedes eliminar la empresa principal del despacho' },
        { status: 400 }
      );
    }

    if (company._count.invoices > 0) {
      return NextResponse.json(
        {
          error:
            'Esta empresa tiene facturas asignadas. Reasígnalas o elimínalas antes de borrar la empresa.',
        },
        { status: 409 }
      );
    }

    await prisma.company.delete({ where: { id: company.id } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Delete company error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al eliminar la empresa' },
      { status: 500 }
    );
  }
}
