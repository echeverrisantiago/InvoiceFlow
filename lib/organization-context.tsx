'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

interface Organization {
  id: string;
  name: string;
  nit: string | null;
  role: 'ADMIN' | 'MEMBER';
}

export interface CompanyInfo {
  id: string;
  name: string;
  nit: string | null;
  isDefault: boolean;
  invoiceCount?: number;
}

export interface SubscriptionInfo {
  status: string;
  plan: string;
  interval: string;
  currentPeriodEnd: string | null;
  isActive: boolean;
  isTrial: boolean;
  isPastDue: boolean;
  graceEndsAt: string | null;
  paymentFailedAt: string | null;
  requiresRenewal: boolean;
  pendingPlan: string | null;
  pendingInterval: string | null;
  pendingEffectiveAt: string | null;
  hasMercadoPagoSubscription: boolean;
}

export interface InvoiceQuotaInfo {
  limit: number;
  used: number;
  remaining: number;
  planName: string;
  periodStart: string | null;
  periodEnd: string | null;
}

interface OrganizationContextType {
  organization: Organization | null;
  companies: CompanyInfo[];
  activeCompanyId: string | null;
  activeCompany: CompanyInfo | null;
  subscription: SubscriptionInfo | null;
  invoiceCount: number;
  unassignedCount: number;
  quota: InvoiceQuotaInfo | null;
  loading: boolean;
  refetch: () => Promise<void>;
  setActiveCompany: (companyId: string | null) => Promise<void>;
}

const OrganizationContext = createContext<OrganizationContextType>({
  organization: null,
  companies: [],
  activeCompanyId: null,
  activeCompany: null,
  subscription: null,
  invoiceCount: 0,
  unassignedCount: 0,
  quota: null,
  loading: true,
  refetch: async () => {},
  setActiveCompany: async () => {},
});

export function useOrganization() {
  const context = useContext(OrganizationContext);
  if (!context) {
    throw new Error('useOrganization must be used within OrganizationProvider');
  }
  return context;
}

export function OrganizationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [companies, setCompanies] = useState<CompanyInfo[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [invoiceCount, setInvoiceCount] = useState(0);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [quota, setQuota] = useState<InvoiceQuotaInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrganization = async () => {
    try {
      // Single fetch — avoids redundant supabase.auth.getUser() client call
      const response = await fetch('/api/organization/current');
      if (response.ok) {
        const data = await response.json();
        setOrganization(data.organization);
        setCompanies(data.companies ?? []);
        setActiveCompanyId(data.activeCompanyId ?? null);
        setSubscription(data.subscription ?? null);
        setInvoiceCount(data.invoiceCount ?? 0);
        setUnassignedCount(data.unassignedCount ?? 0);
        setQuota(data.quota ?? null);
      } else {
        setOrganization(null);
        setCompanies([]);
        setActiveCompanyId(null);
        setSubscription(null);
        setQuota(null);
      }
    } catch (error) {
      console.error('Error fetching organization:', error);
      setOrganization(null);
      setCompanies([]);
      setActiveCompanyId(null);
      setSubscription(null);
      setQuota(null);
    } finally {
      setLoading(false);
    }
  };

  const setActiveCompany = async (companyId: string | null) => {
    const response = await fetch('/api/companies/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyId }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Error al cambiar de empresa');
    }

    setActiveCompanyId(companyId);
  };

  useEffect(() => {
    fetchOrganization();
    // onAuthStateChange removed — it was triggering re-fetches on every navigation
    // refetch() is available manually when needed (e.g. after login/logout)
  }, []);

  const activeCompany =
    companies.find((company) => company.id === activeCompanyId) ?? null;

  return (
    <OrganizationContext.Provider
      value={{
        organization,
        companies,
        activeCompanyId,
        activeCompany,
        subscription,
        invoiceCount,
        unassignedCount,
        quota,
        loading,
        refetch: fetchOrganization,
        setActiveCompany,
      }}
    >
      {children}
    </OrganizationContext.Provider>
  );
}
