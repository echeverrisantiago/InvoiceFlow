'use client';

import { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Upload, FileText, Loader2, CheckCircle2 } from 'lucide-react';
import { useOrganization } from '@/lib/organization-context';
import { EXTRA_INVOICE_PRICE } from '@/types';

export default function UploadInvoicePage() {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<string>('');
  const [companyId, setCompanyId] = useState('');
  const router = useRouter();
  const { subscription, quota, companies, activeCompanyId } = useOrganization();
  const defaultCompany =
    companies.find((company) => company.isDefault) ?? companies[0] ?? null;

  useEffect(() => {
    if (activeCompanyId) {
      setCompanyId(activeCompanyId);
    }
  }, [activeCompanyId]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFile(acceptedFiles[0]);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'image/png': ['.png'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'application/zip': ['.zip'],
      'application/x-zip-compressed': ['.zip'],
      'application/xml': ['.xml'],
      'text/xml': ['.xml'],
    },
    maxFiles: 1,
    maxSize: 10 * 1024 * 1024, // 10MB
  });

  const handleUpload = async () => {
    if (!file) return;

    setUploading(true);
    setProgress('Subiendo archivo...');

    try {
      // Create form data
      const formData = new FormData();
      formData.append('file', file);
      if (companyId) formData.append('companyId', companyId);

      // Upload file
      const uploadResponse = await fetch('/api/invoices/upload', {
        method: 'POST',
        body: formData,
      });

      if (!uploadResponse.ok) {
        const errorData = await uploadResponse.json();
        const error = new Error(errorData.error || 'Error al subir archivo');
        (error as any).status = uploadResponse.status;
        (error as any).code = errorData.code;
        throw error;
      }

      const { invoiceId } = await uploadResponse.json();
      setProgress('Extrayendo datos...');

      // Trigger extraction
      const extractResponse = await fetch(`/api/invoices/${invoiceId}/extract`, {
        method: 'POST',
      });

      const extractData = await extractResponse.json().catch(() => ({}));

      if (!extractResponse.ok) {
        throw new Error(extractData.error || 'Error al extraer datos');
      }

      if (extractData.skipped) {
        setProgress('');
        toast.info(
          extractData.message ||
            'Esta factura fue emitida por tu empresa, por lo que no se registró.'
        );
        setTimeout(() => {
          router.push('/dashboard/invoices');
          router.refresh();
        }, 1200);
        return;
      }

      setProgress('¡Completado!');
      toast.success('Factura procesada exitosamente');
      
      // Redirect to invoices list
      setTimeout(() => {
        router.push('/dashboard/invoices');
        router.refresh();
      }, 1000);
    } catch (error: any) {
      console.error('Upload error:', error);
      toast.error(error.message || 'Error al procesar factura');
      if (error.status === 402) {
        const notice =
          error.code === 'TRIAL_LIMIT_REACHED'
            ? 'trial_limit'
            : error.code === 'PLAN_LIMIT_REACHED'
              ? 'plan_limit'
              : 'subscription_required';
        router.push(`/dashboard/settings/billing?notice=${notice}`);
      }
      setProgress('');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Subir Factura</h1>
        <p className="text-muted-foreground">
          Sube un PDF, imagen, ZIP o XML de tu factura para extraer los datos automáticamente
        </p>
      </div>

      {/* NIT missing banner */}
      {defaultCompany && !defaultCompany.nit && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="py-4">
            <p className="text-sm text-amber-800">
              Tu empresa principal aún no tiene NIT configurado. Configúralo en{' '}
              <Link href="/dashboard/companies" className="font-medium underline">
                Empresas
              </Link>{' '}
              para asignar automáticamente las facturas por NIT y no registrar como
              cuenta por pagar las que tú emites.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Plan usage banner */}
      {subscription?.isActive && quota && (
        <Card className={quota.remaining <= 0 ? 'border-red-200 bg-red-50' : 'border-primary/20 bg-primary/5'}>
          <CardContent className="py-4">
            {quota.remaining <= 0 ? (
              <p className="text-sm text-red-700">
                Has alcanzado el límite de <strong>{quota.limit} facturas</strong> de tu
                plan en este período. Factura extra: $
                {EXTRA_INVOICE_PRICE.toLocaleString('es-CO')} c/u o{' '}
                <Link
                  href="/dashboard/settings/billing"
                  className="font-medium underline"
                >
                  mejora tu plan
                </Link>
                .
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Has usado{' '}
                <strong className="text-foreground">
                  {quota.used} de {quota.limit}
                </strong>{' '}
                facturas de tu plan{subscription.isTrial ? ' (prueba)' : ''} en este
                período.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Upload Card */}
      <Card>
        <CardHeader>
          <CardTitle>Selecciona un archivo</CardTitle>
          <CardDescription>
            Formatos aceptados: PDF, PNG, JPG, ZIP y XML (factura electrónica). Tamaño máximo: 10MB
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Empresa destino */}
          <div className="space-y-2">
            <Label htmlFor="companyId">Empresa</Label>
            <select
              id="companyId"
              value={companyId}
              onChange={(event) => setCompanyId(event.target.value)}
              disabled={uploading}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Sin asignar (se asignará por NIT)</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                  {company.nit ? ` — ${company.nit}` : ''}
                </option>
              ))}
            </select>
            {companies.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Aún no tienes empresas.{' '}
                <Link href="/dashboard/companies" className="font-medium text-primary underline">
                  Crea la primera
                </Link>{' '}
                para organizar tus facturas.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Si no eliges una empresa, intentaremos asignarla por el NIT del cliente.
              </p>
            )}
          </div>

          {/* Dropzone */}
          <div
            {...getRootProps()}
            className={`
              border-2 border-dashed rounded-lg p-12 text-center cursor-pointer
              transition-colors
              ${
                isDragActive
                  ? 'border-primary bg-primary/5'
                  : 'border-muted-foreground/25 hover:border-primary/50'
              }
            `}
          >
            <input {...getInputProps()} />
            <div className="flex flex-col items-center">
              <Upload className="h-12 w-12 text-muted-foreground mb-4" />
              {isDragActive ? (
                <p className="text-lg font-medium">Suelta el archivo aquí</p>
              ) : (
                <>
                  <p className="text-lg font-medium mb-2">
                    Arrastra tu factura aquí
                  </p>
                  <p className="text-sm text-muted-foreground">
                    o haz clic para seleccionar un archivo
                  </p>
                </>
              )}
            </div>
          </div>

          {/* File preview */}
          {file && (
            <div className="flex items-center gap-3 rounded-lg border p-4">
              <FileText className="h-8 w-8 text-primary" />
              <div className="flex-1">
                <p className="font-medium">{file.name}</p>
                <p className="text-sm text-muted-foreground">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </p>
              </div>
              {!uploading && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFile(null)}
                >
                  Eliminar
                </Button>
              )}
            </div>
          )}

          {/* Progress */}
          {uploading && (
            <div className="flex items-center gap-3 rounded-lg border border-primary bg-primary/5 p-4">
              {progress === '¡Completado!' ? (
                <CheckCircle2 className="h-5 w-5 text-green-600" />
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              )}
              <p className="text-sm font-medium">{progress}</p>
            </div>
          )}

          {/* Upload button */}
          <Button
            onClick={handleUpload}
            disabled={!file || uploading}
            className="w-full"
            size="lg"
          >
            {uploading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Procesando...
              </>
            ) : (
              <>
                <Upload className="mr-2 h-4 w-4" />
                Subir y Procesar
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Info Card */}
      <Card>
        <CardHeader>
          <CardTitle>¿Cómo funciona?</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex gap-3">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              1
            </div>
            <p>
              <strong>Sube tu factura:</strong> PDF, imagen, ZIP o XML de tu factura
            </p>
          </div>
          <div className="flex gap-3">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              2
            </div>
            <p>
              <strong>Se extraen los datos:</strong> del XML si es factura electrónica, o con IA para PDF e imágenes
            </p>
          </div>
          <div className="flex gap-3">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              3
            </div>
            <p>
              <strong>Guardado automático:</strong> Se guarda de forma segura en la nube
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
