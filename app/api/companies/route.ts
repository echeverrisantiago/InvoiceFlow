import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getTenantContext, isAdmin } from '@/lib/with-tenant';
import { getCompanyQuota } from '@/lib/plans';
import { findCompanyByNit, sanitizeNit } from '@/lib/companies';
import { EXTRA_COMPANY_PRICE } from '@/types';

const companySchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  nit: z.string().optional().nullable(),
});

export async function GET() {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const [companies, counts] = await Promise.all([
    prisma.company.findMany({
      where: { organizationId: context.organization.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        nit: true,
        isDefault: true,
        createdAt: true,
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
  ]);

  const countByCompany = new Map(
    counts.map((row) => [row.companyId, row._count.id])
  );

  return NextResponse.json({
    companies: companies.map((company) => ({
      ...company,
      invoiceCount: countByCompany.get(company.id) ?? 0,
    })),
  });
}

export async function POST(request: NextRequest) {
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
    const body = await request.json();
    const parsed = companySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Datos inválidos' },
        { status: 400 }
      );
    }

    const name = parsed.data.name.trim();
    const nit = sanitizeNit(parsed.data.nit);

    const quota = await getCompanyQuota(context.organization.id);
    if (!quota.allowed) {
      return NextResponse.json(
        {
          error: `Tu plan ${quota.plan.name} permite ${quota.limit} empresa(s). Empresa extra: $${EXTRA_COMPANY_PRICE.toLocaleString('es-CO')}/mes o mejora tu plan.`,
          code: 'COMPANY_LIMIT_REACHED',
          limit: quota.limit,
          planName: quota.plan.name,
        },
        { status: 403 }
      );
    }

    const existingCompanies = await prisma.company.findMany({
      where: { organizationId: context.organization.id },
      select: { id: true, nit: true },
    });

    if (findCompanyByNit(existingCompanies, nit)) {
      return NextResponse.json(
        { error: 'Ya existe una empresa con ese NIT' },
        { status: 409 }
      );
    }

    const company = await prisma.company.create({
      data: {
        organizationId: context.organization.id,
        name,
        nit,
        // Si la organización aún no tiene empresas, esta pasa a ser la
        // principal. Normalmente la principal ya existe desde el registro.
        isDefault: existingCompanies.length === 0,
      },
      select: {
        id: true,
        name: true,
        nit: true,
        isDefault: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ success: true, company }, { status: 201 });
  } catch (error: any) {
    console.error('Create company error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al crear la empresa' },
      { status: 500 }
    );
  }
}
