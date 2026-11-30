import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';
import { cache } from 'react';
import { graceEndsAt, isSubscriptionActive } from '@/lib/subscription-status';
import { resolveActiveCompany } from '@/lib/company-context';

export interface TenantSubscription {
  status: string;
  plan: string;
  interval: string;
  currentPeriodEnd: Date | null;
  isActive: boolean;
  isTrial: boolean;
  isPastDue: boolean;
  graceEndsAt: Date | null;
  paymentFailedAt: Date | null;
  requiresRenewal: boolean;
  pendingPlan: string | null;
  pendingInterval: string | null;
  pendingEffectiveAt: Date | null;
  hasMercadoPagoSubscription: boolean;
}

export interface TenantCompany {
  id: string;
  name: string;
  nit: string | null;
  isDefault: boolean;
}

export interface TenantContext {
  user: {
    id: string;
    authId: string;
    email: string;
    name: string | null;
  };
  organization: {
    id: string;
    name: string;
    nit: string | null;
    role: 'ADMIN' | 'MEMBER';
  };
  companies: TenantCompany[];
  /** null = "Todas las empresas". */
  activeCompanyId: string | null;
  activeCompany: TenantCompany | null;
  subscription: TenantSubscription;
}

/**
 * Validates that the user is authenticated and belongs to an organization.
 * Also blocks trial users who haven't changed their temporary password.
 * Cached per-request with React cache() — only executes once per request
 * even if called multiple times (middleware, page, API route).
 */
export const getTenantContext = cache(async (): Promise<TenantContext | null> => {
  const supabase = await createClient();

  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { authId: authUser.id },
    include: {
      memberships: {
        include: { organization: true },
        take: 1,
      },
    },
  });

  if (!user || user.memberships.length === 0) {
    await supabase.auth.signOut();
    return null;
  }

  if (user.isTrialUser && !user.passwordChangedAt) {
    if (user.trialStartedAt) {
      const trialEnd = new Date(user.trialStartedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
      if (new Date() <= trialEnd) {
        return null;
      }
    }
  }

  const membership = user.memberships[0];

  const [subscription, companies] = await Promise.all([
    prisma.subscription.findUnique({
      where: { organizationId: membership.organization.id },
    }),
    prisma.company.findMany({
      where: { organizationId: membership.organization.id },
      select: { id: true, name: true, nit: true, isDefault: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    }),
  ]);

  const cookieStore = await cookies();
  const rawActiveCompanyId = cookieStore.get('active_company_id')?.value;
  const activeCompany = resolveActiveCompany(companies, rawActiveCompanyId);

  const now = new Date();
  const isTrial = subscription?.status === 'TRIALING';
  const isPastDue = subscription?.status === 'PAST_DUE';
  const isActive = isSubscriptionActive(subscription, now);
  const graceEnd = isPastDue ? graceEndsAt(subscription?.currentPeriodEnd) : null;

  return {
    user: {
      id: user.id,
      authId: user.authId,
      email: user.email,
      name: user.name,
    },
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      nit: membership.organization.nit,
      role: membership.role,
    },
    companies,
    activeCompanyId: activeCompany?.id ?? null,
    activeCompany,
    subscription: {
      status: subscription?.status ?? 'NONE',
      plan: subscription?.plan ?? 'STARTER',
      interval: subscription?.interval ?? 'MONTHLY',
      currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
      isActive,
      isTrial,
      isPastDue,
      graceEndsAt: graceEnd,
      paymentFailedAt: subscription?.paymentFailedAt ?? null,
      requiresRenewal: !isActive,
      pendingPlan: subscription?.pendingPlan ?? null,
      pendingInterval: subscription?.pendingInterval ?? null,
      pendingEffectiveAt: subscription?.pendingEffectiveAt ?? null,
      hasMercadoPagoSubscription: Boolean(
        subscription?.mercadoPagoSubscriptionId
      ),
    },
  };
});

/**
 * Wrapper for API routes that require tenant context.
 * Automatically validates authentication and organization membership.
 */
export async function withTenant<T>(
  handler: (context: TenantContext) => Promise<NextResponse<T>>
): Promise<NextResponse<T | { error: string }>> {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json(
      { error: 'No autenticado o sin organización' },
      { status: 401 }
    );
  }

  return handler(context);
}

/**
 * Check if the user has admin role in their organization
 */
export function isAdmin(context: TenantContext): boolean {
  return context.organization.role === 'ADMIN';
}

/**
 * Require admin role for a specific action
 */
export async function requireAdmin(): Promise<
  NextResponse<{ error: string }> | null
> {
  const context = await getTenantContext();

  if (!context) {
    return NextResponse.json(
      { error: 'No autenticado' },
      { status: 401 }
    );
  }

  if (!isAdmin(context)) {
    return NextResponse.json(
      { error: 'Se requieren permisos de administrador' },
      { status: 403 }
    );
  }

  return null;
}
