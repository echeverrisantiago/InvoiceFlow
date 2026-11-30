'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useOrganization } from '@/lib/organization-context';

export function CompanySwitcher() {
  const {
    organization,
    companies,
    activeCompanyId,
    loading,
    setActiveCompany,
  } = useOrganization();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  if (loading) {
    return (
      <div className="mb-3 rounded-lg bg-muted px-3 py-2">
        <div className="h-4 w-24 animate-pulse rounded bg-muted-foreground/20" />
      </div>
    );
  }

  // Con una sola empresa no hace falta un selector: se muestra su nombre.
  if (companies.length <= 1) {
    const company = companies[0];
    return (
      <div className="mb-3 rounded-lg bg-muted px-3 py-2">
        {organization?.name && (
          <p className="truncate text-xs text-muted-foreground">{organization.name}</p>
        )}
        <p className="text-xs font-medium text-muted-foreground">Empresa</p>
        <p className="truncate text-sm font-medium">
          {company?.name ?? organization?.name ?? 'Sin empresa'}
        </p>
        {company?.nit && (
          <p className="truncate text-xs text-muted-foreground">{company.nit}</p>
        )}
      </div>
    );
  }

  const handleChange = async (value: string) => {
    setSaving(true);
    try {
      await setActiveCompany(value || null);
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || 'No se pudo cambiar de empresa');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-3 rounded-lg bg-muted px-3 py-2">
      {organization?.name && (
        <p className="mb-1 truncate text-xs text-muted-foreground">
          {organization.name}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Building2 className="h-4 w-4 text-muted-foreground" />
        <label
          htmlFor="company-switcher"
          className="text-xs font-medium text-muted-foreground"
        >
          Empresa activa
        </label>
        {saving && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
      </div>
      <select
        id="company-switcher"
        value={activeCompanyId ?? ''}
        onChange={(event) => handleChange(event.target.value)}
        disabled={saving}
        className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="">Todas las empresas</option>
        {companies.map((company) => (
          <option key={company.id} value={company.id}>
            {company.name}
            {company.nit ? ` — ${company.nit}` : ''}
          </option>
        ))}
      </select>
      <Link
        href="/dashboard/companies"
        className="mt-1 inline-block text-xs font-medium text-primary hover:underline"
      >
        + Crear empresa
      </Link>
    </div>
  );
}
