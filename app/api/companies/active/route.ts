import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { getTenantContext } from '@/lib/with-tenant';

const ACTIVE_COMPANY_COOKIE = 'active_company_id';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export async function POST(request: NextRequest) {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const rawCompanyId = body?.companyId;
    const companyId =
      typeof rawCompanyId === 'string' && rawCompanyId.trim()
        ? rawCompanyId.trim()
        : null;

    if (companyId) {
      const company = await prisma.company.findFirst({
        where: {
          id: companyId,
          organizationId: context.organization.id,
        },
        select: { id: true },
      });

      if (!company) {
        return NextResponse.json(
          { error: 'Empresa no encontrada' },
          { status: 404 }
        );
      }
    }

    const cookieStore = await cookies();

    if (companyId) {
      cookieStore.set(ACTIVE_COMPANY_COOKIE, companyId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: ONE_YEAR_SECONDS,
      });
    } else {
      cookieStore.delete(ACTIVE_COMPANY_COOKIE);
    }

    return NextResponse.json({ success: true, activeCompanyId: companyId });
  } catch (error: any) {
    console.error('Set active company error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al cambiar de empresa' },
      { status: 500 }
    );
  }
}
