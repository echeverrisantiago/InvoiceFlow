'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useOrganization } from '@/lib/organization-context';
import { EXTRA_COMPANY_PRICE } from '@/types';

export interface CompanyRow {
  id: string;
  name: string;
  nit: string | null;
  isDefault: boolean;
  invoiceCount: number;
}

export interface CompanyQuotaInfo {
  limit: number;
  used: number;
  remaining: number;
  planName: string;
}

export function CompaniesManager({
  initialCompanies,
  isAdmin,
  quota,
}: {
  initialCompanies: CompanyRow[];
  isAdmin: boolean;
  quota: CompanyQuotaInfo;
}) {
  const router = useRouter();
  const { refetch } = useOrganization();
  const [companies, setCompanies] = useState(initialCompanies);
  const [name, setName] = useState('');
  const [nit, setNit] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editNit, setEditNit] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refresh = async () => {
    const response = await fetch('/api/companies');
    if (response.ok) {
      const data = await response.json();
      setCompanies(data.companies ?? []);
    }
    await refetch();
    router.refresh();
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) return;

    setCreating(true);
    try {
      const response = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, nit }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Error al crear la empresa');
      }

      toast.success('Empresa creada');
      setName('');
      setNit('');
      await refresh();
    } catch (error: any) {
      toast.error(error.message || 'Error al crear la empresa');
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (company: CompanyRow) => {
    setEditingId(company.id);
    setEditName(company.name);
    setEditNit(company.nit ?? '');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
    setEditNit('');
  };

  const handleUpdate = async (companyId: string) => {
    setSavingId(companyId);
    try {
      const response = await fetch(`/api/companies/${companyId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName, nit: editNit }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Error al actualizar la empresa');
      }

      toast.success('Empresa actualizada');
      cancelEdit();
      await refresh();
    } catch (error: any) {
      toast.error(error.message || 'Error al actualizar la empresa');
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (company: CompanyRow) => {
    if (
      !window.confirm(
        `¿Eliminar la empresa "${company.name}"? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }

    setDeletingId(company.id);
    try {
      const response = await fetch(`/api/companies/${company.id}`, {
        method: 'DELETE',
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Error al eliminar la empresa');
      }

      toast.success('Empresa eliminada');
      await refresh();
    } catch (error: any) {
      toast.error(error.message || 'Error al eliminar la empresa');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Empresas del despacho</CardTitle>
              <CardDescription>
                Las facturas que llegan al correo se asignan por el NIT de la
                empresa que las recibe.
              </CardDescription>
            </div>
            <div className="rounded-lg bg-muted px-3 py-2 text-sm">
              <strong>{quota.used}</strong> de <strong>{quota.limit}</strong>{' '}
              empresas · Plan {quota.planName}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {quota.remaining <= 0 && isAdmin && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Alcanzaste el límite de empresas de tu plan. Empresa extra: $
              {EXTRA_COMPANY_PRICE.toLocaleString('es-CO')}/mes o{' '}
              <Link href="/dashboard/settings/billing" className="font-medium underline">
                mejora tu plan
              </Link>
              .
            </div>
          )}

          {isAdmin && (
            <form onSubmit={handleCreate} className="grid gap-3 rounded-lg border p-4 md:grid-cols-[2fr_1fr_auto]">
              <div className="space-y-2">
                <Label htmlFor="company-name">Nombre de la empresa</Label>
                <Input
                  id="company-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Ej. Comercializadora La 70 S.A.S"
                  disabled={creating || quota.remaining <= 0}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="company-nit">NIT</Label>
                <Input
                  id="company-nit"
                  value={nit}
                  onChange={(event) => setNit(event.target.value)}
                  placeholder="900123456-7"
                  inputMode="numeric"
                  disabled={creating || quota.remaining <= 0}
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  disabled={creating || quota.remaining <= 0 || !name.trim()}
                  className="w-full md:w-auto"
                >
                  {creating ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  Agregar
                </Button>
              </div>
            </form>
          )}

          {companies.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Building2 className="mb-4 h-12 w-12 text-muted-foreground" />
              <h3 className="mb-2 text-lg font-semibold">Aún no hay empresas</h3>
              <p className="text-sm text-muted-foreground">
                Crea la primera empresa para organizar tus facturas por NIT.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>NIT</TableHead>
                  <TableHead className="text-right">Facturas</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((company) => {
                  const isEditing = editingId === company.id;
                  const isSaving = savingId === company.id;
                  const isDeleting = deletingId === company.id;

                  return (
                    <TableRow key={company.id}>
                      <TableCell>
                        {isEditing ? (
                          <Input
                            value={editName}
                            onChange={(event) => setEditName(event.target.value)}
                            disabled={isSaving}
                          />
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{company.name}</span>
                            {company.isDefault && (
                              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                Principal
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        {isEditing ? (
                          <Input
                            value={editNit}
                            onChange={(event) => setEditNit(event.target.value)}
                            disabled={isSaving}
                            inputMode="numeric"
                            placeholder="900123456-7"
                          />
                        ) : (
                          company.nit || '-'
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {company.invoiceCount}
                      </TableCell>
                      <TableCell className="text-right">
                        {isEditing ? (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              onClick={() => handleUpdate(company.id)}
                              disabled={isSaving || !editName.trim()}
                            >
                              {isSaving ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              ) : null}
                              Guardar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={cancelEdit}
                              disabled={isSaving}
                            >
                              <X className="mr-2 h-4 w-4" />
                              Cancelar
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-2">
                            {isAdmin && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => startEdit(company)}
                                  disabled={isDeleting}
                                >
                                  <Pencil className="mr-2 h-4 w-4" />
                                  Editar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDelete(company)}
                                  disabled={
                                    isDeleting ||
                                    company.isDefault ||
                                    company.invoiceCount > 0
                                  }
                                  title={
                                    company.isDefault
                                      ? 'La empresa principal no se puede eliminar'
                                      : company.invoiceCount > 0
                                        ? 'Reasigna las facturas antes de eliminar'
                                        : 'Eliminar empresa'
                                  }
                                >
                                  {isDeleting ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="mr-2 h-4 w-4" />
                                  )}
                                  Eliminar
                                </Button>
                              </>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
