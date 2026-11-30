'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function AssignCompanySelect({
  invoiceId,
  companies,
}: {
  invoiceId: string;
  companies: { id: string; name: string; nit: string | null }[];
}) {
  const router = useRouter();
  const [companyId, setCompanyId] = useState('');
  const [rememberSupplier, setRememberSupplier] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleAssign = async () => {
    if (!companyId) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/invoices/${invoiceId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId, rememberSupplier }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Error al asignar la factura');
      }

      toast.success('Factura asignada');
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || 'Error al asignar la factura');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          value={companyId}
          onChange={(event) => setCompanyId(event.target.value)}
          disabled={loading || companies.length === 0}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <option value="">Selecciona empresa</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
              {company.nit ? ` — ${company.nit}` : ''}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          onClick={handleAssign}
          disabled={!companyId || loading || companies.length === 0}
        >
          {loading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : null}
          Asignar
        </Button>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={rememberSupplier}
          onChange={(event) => setRememberSupplier(event.target.checked)}
          disabled={loading}
          className="h-3.5 w-3.5 rounded border-input"
        />
        Recordar este proveedor
      </label>
    </div>
  );
}
