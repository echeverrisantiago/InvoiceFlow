import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, getClientIp, registerIpLimiter } from '@/lib/ratelimit';
import { buildAcceptanceData, getAcceptanceRequestMeta } from '@/lib/legal-acceptance';

export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(
    registerIpLimiter,
    `ip:${getClientIp(request)}`
  );
  if (limited) return limited;

  try {
    const { authId, email, name, organizationName, acceptedTerms } =
      await request.json();

    // Validate input
    if (!authId || !email || !name || !organizationName) {
      return NextResponse.json(
        { error: 'Faltan campos requeridos' },
        { status: 400 }
      );
    }

    if (acceptedTerms !== true) {
      return NextResponse.json(
        { error: 'Debes aceptar los Términos y la Política de Privacidad' },
        { status: 400 }
      );
    }

    const acceptanceMeta = getAcceptanceRequestMeta(request);

    // Create user and organization in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Create user
      const user = await tx.user.create({
        data: {
          authId,
          email,
          name,
        },
      });

      // Create organization
      const organization = await tx.organization.create({
        data: {
          name: organizationName,
        },
      });

      // Empresa principal del despacho. Se usa como destino por defecto de las
      // facturas y para el NIT de la organización.
      await tx.company.create({
        data: {
          organizationId: organization.id,
          name: organizationName,
          isDefault: true,
        },
      });

      // Add user as admin member
      await tx.organizationMember.create({
        data: {
          userId: user.id,
          organizationId: organization.id,
          role: 'ADMIN',
        },
      });

      // Create initial subscription (trial)
      const trialEndDate = new Date();
      trialEndDate.setDate(trialEndDate.getDate() + 30); // 30 days trial

      await tx.subscription.create({
        data: {
          organizationId: organization.id,
          plan: 'STARTER',
          status: 'TRIALING',
          currentPeriodStart: new Date(),
          currentPeriodEnd: trialEndDate,
        },
      });

      // Inmutable: registro de aceptación (mismo éxito/fallo que el alta)
      await tx.termsAcceptance.create({
        data: buildAcceptanceData({
          userId: user.id,
          source: 'REGISTER',
          ip: acceptanceMeta.ip,
          userAgent: acceptanceMeta.userAgent,
        }),
      });

      return { user, organization };
    });

    return NextResponse.json({
      success: true,
      user: result.user,
      organization: result.organization,
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: error.message || 'Error al crear cuenta' },
      { status: 500 }
    );
  }
}
