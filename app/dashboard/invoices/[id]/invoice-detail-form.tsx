'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { InvoiceLineItem } from '@/types';
import { formatCurrency, formatDate, toDateInputValue } from '@/lib/utils';
import { isZipFileName } from '@/lib/file-types';
import { useOrganization } from '@/lib/organization-context';

export type EditableInvoice = {
  id: string;
  fileName: string;
  fileUrl: string;
  createdAt: string | Date;
  updatedAt: string | Date;
  supplier: string | null;
  supplierNit: string | null;
  customerName: string | null;
  customerNit: string | null;
  companyId: string | null;
  company: { id: string; name: string } | null;
  routingStatus: 'ASSIGNED' | 'UNASSIGNED' | 'DISCARDED';
  routingSource: 'NIT' | 'MANUAL' | 'NONE';
  assignedAt: string | Date | null;
  assignedBy: {
    name: string | null;
    email: string;
  } | null;
  issueDate: string | Date | null;
  dueDate: string | Date | null;
  subtotal: number | null;
  iva: number | null;
  total: number | null;
  description: string | null;
  internalNotes: string | null;
  invoiceItems: InvoiceLineItem[] | null;
  paymentStatus: 'PENDING' | 'PAID' | 'OVERDUE';
  status: string;
  source: 'EMAIL' | 'MANUAL';
  uploadedBy: {
    name: string | null;
    email: string;
  } | null;
  emailAccount: {
    email: string;
    provider: 'GMAIL' | 'OUTLOOK';
  } | null;
  emailAccountEmail: string | null;
};

function isPdf(fileName: string, fileUrl: string) {
  return fileName.toLowerCase().endsWith('.pdf') || fileUrl.toLowerCase().includes('.pdf');
}

export function InvoiceDetailForm({ invoice }: { invoice: EditableInvoice }) {
  const router = useRouter();
  const { companies } = useOrganization();
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [items, setItems] = useState<InvoiceLineItem[]>(invoice.invoiceItems ?? []);
  const [form, setForm] = useState({
    supplier: invoice.supplier ?? '',
    supplierNit: invoice.supplierNit ?? '',
    customerName: invoice.customerName ?? '',
    customerNit: invoice.customerNit ?? '',
    companyId: invoice.companyId ?? '',
    issueDate: toDateInputValue(invoice.issueDate),
    dueDate: toDateInputValue(invoice.dueDate),
    description: invoice.description ?? '',
    internalNotes: invoice.internalNotes ?? '',
    paymentStatus: invoice.paymentStatus,
  });

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const round2 = (value: number) => Math.round(value * 100) / 100;

  const itemTotals = useMemo(
    () =>
      items.map((item) =>
        item.total != null
          ? round2(item.total)
          : round2((item.quantity ?? 0) * (item.unitPrice ?? 0))
      ),
    [items]
  );

  // Effective IVA rate derived from the extracted values (fallback 19%).
  const derivedIvaRate = useMemo(() => {
    const subtotal = invoice.subtotal ?? 0;
    const iva = invoice.iva ?? 0;
    if (subtotal > 0) return iva / subtotal;
    return 0.19;
  }, [invoice.subtotal, invoice.iva]);

  // The extracted totals are the source of truth; they only change when the
  // user edits the line items.
  const [totals, setTotals] = useState(() => {
    if (
      invoice.subtotal != null ||
      invoice.iva != null ||
      invoice.total != null
    ) {
      return {
        subtotal: round2(invoice.subtotal ?? 0),
        iva: round2(invoice.iva ?? 0),
        total: round2(invoice.total ?? 0),
      };
    }

    const base = round2(
      (invoice.invoiceItems ?? []).reduce((sum, item) => {
        const lineTotal =
          item.total ?? (item.quantity ?? 0) * (item.unitPrice ?? 0);
        return sum + lineTotal;
      }, 0)
    );
    const iva = round2(base * 0.19);
    return { subtotal: base, iva, total: round2(base + iva) };
  });

  // Line item prices are the base (without IVA), so recompute the totals with
  // the invoice's effective IVA rate when the items change.
  const recalcTotals = (nextItems: InvoiceLineItem[]) => {
    const base = round2(
      nextItems.reduce((sum, item) => {
        const lineTotal =
          item.total ?? (item.quantity ?? 0) * (item.unitPrice ?? 0);
        return sum + lineTotal;
      }, 0)
    );
    const iva = round2(base * derivedIvaRate);
    setTotals({ subtotal: base, iva, total: round2(base + iva) });
  };

  const handleSave = async () => {
    setLoading(true);

    try {
      const response = await fetch(`/api/invoices/${invoice.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...form,
          subtotal: totals.subtotal,
          iva: totals.iva,
          total: totals.total,
          invoiceItems: items,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Error al guardar cambios');
      }

      toast.success('Factura actualizada');
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || 'Error al guardar factura');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryExtraction = async () => {
    setRetrying(true);

    try {
      const response = await fetch(`/api/invoices/${invoice.id}/extract`, {
        method: 'POST',
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Error al reintentar la extracción');
      }

      if (data.skipped) {
        toast.info(data.message || 'La factura se omitió.');
        router.push('/dashboard/invoices');
        return;
      }

      toast.success('Factura extraída correctamente');
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || 'Error al reintentar la extracción');
    } finally {
      setRetrying(false);
    }
  };

  const updateItem = (
    index: number,
    field: keyof InvoiceLineItem,
    value: string
  ) => {
    const next = items.map((item, itemIndex) => {
      if (itemIndex !== index) {
        return item;
      }

      if (field === 'description') {
        return { ...item, [field]: value };
      }

      const numeric = value === '' ? null : Number(value);

      if (numeric !== null && numeric <= 0) {
        return item;
      }

      if (field === 'quantity' || field === 'unitPrice') {
        const quantity = field === 'quantity' ? numeric : item.quantity;
        const unitPrice = field === 'unitPrice' ? numeric : item.unitPrice;
        return {
          ...item,
          [field]: numeric,
          total: round2((quantity ?? 0) * (unitPrice ?? 0)),
        };
      }

      return {
        ...item,
        [field]: numeric,
      };
    });

    setItems(next);

    if (field === 'quantity' || field === 'unitPrice') {
      recalcTotals(next);
    }
  };

  const addItem = () => {
    const next = [
      ...items,
      {
        description: '',
        quantity: null,
        unitPrice: null,
        total: 0,
      },
    ];
    setItems(next);
    recalcTotals(next);
  };

  const removeItem = (index: number) => {
    const next = items.filter((_, itemIndex) => itemIndex !== index);
    setItems(next);
    recalcTotals(next);
  };

  const isZip = isZipFileName(invoice.fileName);
  const fileEndpoint = `/api/invoices/${invoice.id}/file`;
  // Todos los archivos se sirven a través de la API, que valida sesión/tenant y
  // devuelve una URL firmada del bucket privado. ZIPs se previsualizan por el
  // endpoint (extrae el PDF embebido).
  const displayUrl = fileEndpoint;
  const downloadName = isZip
    ? invoice.fileName.replace(/\.zip$/i, '.pdf')
    : invoice.fileName;

  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string>(fileEndpoint);
  const [previewIsPdf, setPreviewIsPdf] = useState<boolean>(isPdf(invoice.fileName, ''));
  const [previewLoading, setPreviewLoading] = useState<boolean>(true);

  useEffect(() => {
    let objectUrl: string | null = null;
    setPreviewLoading(true);
    setPreviewError(null);

    (async () => {
      try {
        const res = await fetch(displayUrl);
        if (!res.ok) {
          let message = 'Vista previa no disponible.';
          try {
            const data = await res.json();
            if (data.error) message = data.error;
          } catch {
            /* fallback al mensaje genérico */
          }
          setPreviewError(message);
          return;
        }

        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        setPreviewSrc(objectUrl);
        setPreviewIsPdf(isPdf(invoice.fileName, '') || blob.type.includes('pdf'));
      } catch {
        setPreviewError('Vista previa no disponible. Error al obtener el archivo.');
      } finally {
        setPreviewLoading(false);
      }
    })();

    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [displayUrl, invoice.fileName]);

  const originLabel = (() => {
    if (invoice.source === 'MANUAL') return 'Carga manual';

    const email = invoice.emailAccount?.email || invoice.emailAccountEmail;
    if (!email) return 'Correo desconectado';

    const provider =
      invoice.emailAccount?.provider === 'GMAIL'
        ? 'Gmail'
        : invoice.emailAccount?.provider === 'OUTLOOK'
          ? 'Outlook'
          : 'Correo';

    return `${provider} (${email})`;
  })();

  return (
    <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Datos de la factura</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {invoice.status === 'FAILED' && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 md:col-span-2">
                No pudimos leer esta factura automáticamente. Puedes reintentar
                la extracción o completar los datos a mano.
              </div>
            )}
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="supplier">Proveedor</Label>
              <Input id="supplier" name="supplier" value={form.supplier} onChange={handleChange} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplierNit">NIT</Label>
              <Input id="supplierNit" name="supplierNit" value={form.supplierNit} onChange={handleChange} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="customerName">Cliente (empresa que recibe)</Label>
              <Input
                id="customerName"
                name="customerName"
                value={form.customerName}
                onChange={handleChange}
                placeholder="Ej. Comercializadora La 70 S.A.S"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="customerNit">NIT del cliente</Label>
              <Input
                id="customerNit"
                name="customerNit"
                value={form.customerNit}
                onChange={handleChange}
                placeholder="900123456-7"
                inputMode="numeric"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="companyId">Empresa del despacho</Label>
              <select
                id="companyId"
                name="companyId"
                value={form.companyId}
                onChange={handleChange}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Sin asignar</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                    {company.nit ? ` — ${company.nit}` : ''}
                  </option>
                ))}
              </select>
              {invoice.routingStatus === 'UNASSIGNED' && (
                <p className="text-xs text-amber-700">
                  Esta factura está sin asignar. Elige la empresa correcta para
                  incluirla en sus cuentas por pagar.
                </p>
              )}
              {invoice.routingStatus === 'DISCARDED' && (
                <p className="text-xs text-muted-foreground">
                  Esta factura fue emitida por una empresa del despacho y no
                  cuenta como cuenta por pagar. Puedes asignarla manualmente si
                  fue un error.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentStatus">Estado</Label>
              <select
                id="paymentStatus"
                name="paymentStatus"
                value={form.paymentStatus}
                onChange={handleChange}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="PENDING">Pendiente</option>
                <option value="PAID">Pagada</option>
                <option value="OVERDUE">Vencida</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="issueDate">Fecha de emisión</Label>
              <Input id="issueDate" name="issueDate" type="date" value={form.issueDate} onChange={handleChange} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dueDate">Fecha de vencimiento</Label>
              <Input id="dueDate" name="dueDate" type="date" value={form.dueDate} onChange={handleChange} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="description">Descripción</Label>
              <textarea
                id="description"
                name="description"
                value={form.description}
                onChange={handleChange}
                rows={4}
                className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-4 md:col-span-2">
              <div className="flex items-center justify-between">
                <Label>Ítems de la factura</Label>
                <Button type="button" variant="outline" size="sm" onClick={addItem}>
                  Agregar ítem
                </Button>
              </div>

              {items.length > 0 ? (
                <div className="space-y-3">
                  {items.map((item, index) => (
                    <div key={index} className="grid gap-3 rounded-md border p-4 md:grid-cols-[2fr_0.8fr_1fr_1fr_auto]">
                      <div className="space-y-2">
                        <Label>Descripción</Label>
                        <Input
                          value={item.description}
                          onChange={(event) => updateItem(index, 'description', event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Cantidad</Label>
                        <Input
                          type="number"
                          step="1"
                          min="1"
                          value={item.quantity ?? ''}
                          onChange={(event) => updateItem(index, 'quantity', event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Precio unitario</Label>
                        <Input
                          type="number"
                          step="1"
                          min="1"
                          value={item.unitPrice ?? ''}
                          onChange={(event) => updateItem(index, 'unitPrice', event.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Total</Label>
                        <Input
                          type="number"
                          step="0.01"
                          readOnly
                          value={itemTotals[index] || ''}
                        />
                      </div>
                      <div className="flex items-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeItem(index)}
                        >
                          Eliminar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                  No hay ítems detectados todavía.
                </div>
              )}
            </div>
            <div className="md:col-span-2 flex justify-end">
              <div className="w-full max-w-xs space-y-2 rounded-md border p-4">
                <p className="text-sm font-medium">Resumen de totales</p>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">{formatCurrency(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    IVA ({round2(derivedIvaRate * 100)}%)
                  </span>
                  <span className="font-medium">{formatCurrency(totals.iva)}</span>
                </div>
                <div className="flex justify-between border-t pt-2 text-base">
                  <span className="font-semibold">Total</span>
                  <span className="font-semibold">{formatCurrency(totals.total)}</span>
                </div>
              </div>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="internalNotes">Notas internas</Label>
              <textarea
                id="internalNotes"
                name="internalNotes"
                value={form.internalNotes}
                onChange={handleChange}
                rows={5}
                className="flex min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-2 flex flex-wrap items-center justify-end gap-2">
              {invoice.status === 'FAILED' && (
                <Button
                  variant="outline"
                  onClick={handleRetryExtraction}
                  disabled={retrying || loading}
                >
                  {retrying ? 'Reintentando...' : 'Reintentar extracción'}
                </Button>
              )}
              <Button onClick={handleSave} disabled={loading || retrying}>
                {loading ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Vista previa del archivo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {previewLoading ? (
              <div className="flex min-h-[420px] w-full flex-col items-center justify-center gap-3 rounded-md border bg-muted/30 p-6">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Cargando vista previa...</p>
              </div>
            ) : previewError ? (
              <div className="flex min-h-[200px] w-full flex-col items-center justify-center gap-3 rounded-md border border-dashed bg-muted/40 p-6 text-center">
                <p className="text-sm font-medium text-destructive">Vista previa no disponible</p>
                <p className="text-sm text-muted-foreground">{previewError}</p>
                <p className="text-xs text-muted-foreground">
                  El archivo no pudo mostrarse. Si la factura se importó desde un correo y el
                  mensaje ya no existe, o el archivo fue eliminado del almacenamiento, la vista
                  previa no estará disponible.
                </p>
              </div>
            ) : previewIsPdf ? (
              <iframe
                src={previewSrc}
                title={invoice.fileName}
                className="h-[600px] w-full rounded-md border"
              />
            ) : (
              <img
                src={previewSrc}
                alt={invoice.fileName}
                className="w-full rounded-md border object-contain"
              />
            )}

            <div className="flex gap-3">
              <Button asChild variant="outline">
                <a href={displayUrl} target="_blank" rel="noreferrer">
                  Ver archivo completo
                </a>
              </Button>
              <Button asChild>
                <a href={displayUrl} download={downloadName}>
                  Descargar
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Metadatos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="text-muted-foreground">Estado técnico</p>
              <p className="font-medium">{invoice.status}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Fecha de subida</p>
              <p className="font-medium">{formatDate(invoice.createdAt)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Subida por</p>
              <p className="font-medium">
                {invoice.uploadedBy?.name || invoice.uploadedBy?.email || 'No disponible'}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Origen de la factura</p>
              <p className="font-medium">{originLabel}</p>
            </div>
            {invoice.assignedBy && (
              <div>
                <p className="text-muted-foreground">Asignada manualmente por</p>
                <p className="font-medium">
                  {invoice.assignedBy.name || invoice.assignedBy.email}
                  {invoice.assignedAt
                    ? ` · ${formatDate(invoice.assignedAt)}`
                    : ''}
                </p>
              </div>
            )}
            <div>
              <p className="text-muted-foreground">Archivo</p>
              <p className="font-medium break-all">{invoice.fileName}</p>
            </div>
            {invoice.total !== null && (
              <div>
                <p className="text-muted-foreground">Total actual</p>
                <p className="font-medium">{formatCurrency(invoice.total)}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}