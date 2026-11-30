import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { extractInvoiceData } from '@/lib/ia';
import { getInvoiceFileFromEmail } from '@/lib/email-file';
import { nitsMatch } from '@/lib/electronic-invoice';
import {
  getRoutingData,
  resolveCompanyForInvoice,
} from '@/lib/company-routing';
import { getAdminClient } from '@/lib/supabase/admin';
import { resolveInvoiceStoragePath } from '@/lib/invoice-storage';
import { registerExtractionFailure } from '@/lib/extraction-retry';
import type { InvoiceData } from '@/types';

function getPaymentStatusFromDueDate(dueDate: Date): 'PENDING' | 'OVERDUE' {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const parsedDueDate = new Date(dueDate);
  parsedDueDate.setHours(0, 0, 0, 0);

  return parsedDueDate < today ? 'OVERDUE' : 'PENDING';
}

/**
 * Removes an invoice that should not be registered, along with its uploaded
 * file in Supabase Storage (manual uploads) to avoid orphaned objects.
 */
async function discardInvoice(invoice: {
  id: string;
  filePath: string | null;
  fileUrl: string;
  source: string;
}): Promise<void> {
  if (invoice.source !== 'EMAIL') {
    const storagePath = resolveInvoiceStoragePath(invoice);
    if (storagePath) {
      try {
        const supabase = getAdminClient();
        await supabase.storage.from('invoices').remove([storagePath]);
      } catch (error) {
        console.error('Error eliminando archivo de Supabase Storage:', error);
      }
    }
  }

  try {
    await prisma.invoice.delete({ where: { id: invoice.id } });
  } catch (error) {
    console.error('Error eliminando factura omitida:', error);
  }
}

export type InvoiceExtractionOutcome =
  | { kind: 'extracted'; data: InvoiceData }
  | { kind: 'discarded'; message: string }
  | { kind: 'not-invoice'; message: string }
  | { kind: 'retry'; error: string; nextRetryAt: Date; attempt: number }
  | { kind: 'failed'; error: string };

/**
 * Extrae y guarda los datos de una factura. Compartido por el endpoint manual
 * y por el cron de reintentos.
 */
export async function runInvoiceExtraction(
  invoiceId: string
): Promise<InvoiceExtractionOutcome> {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) {
    return { kind: 'failed', error: 'Factura no encontrada' };
  }

  // Email-sourced invoices are fetched live from the inbox; manual uploads live
  // in the private `invoices` bucket.
  let invoiceFile: { buffer: Buffer; mimeType: string; fileName: string } | null = null;

  // Si la cuenta original se eliminó, la resolvemos por el correo de origen.
  let emailAccountId = invoice.emailAccountId;
  if (!emailAccountId && invoice.emailAccountEmail) {
    const account = await prisma.emailAccount.findFirst({
      where: {
        organizationId: invoice.organizationId,
        email: invoice.emailAccountEmail,
        isActive: true,
      },
      select: { id: true },
    });
    emailAccountId = account?.id ?? null;
  }

  if (invoice.source === 'EMAIL' && emailAccountId && invoice.messageId) {
    invoiceFile = await getInvoiceFileFromEmail({
      emailAccountId,
      messageId: invoice.messageId,
      attachmentFilename: invoice.attachmentFilename,
    });
  } else {
    const storagePath = resolveInvoiceStoragePath(invoice);
    if (storagePath) {
      const supabase = getAdminClient();
      const { data, error } = await supabase.storage
        .from('invoices')
        .download(storagePath);

      if (!error && data) {
        invoiceFile = {
          buffer: Buffer.from(await data.arrayBuffer()),
          mimeType: data.type || 'application/pdf',
          fileName: invoice.fileName,
        };
      } else if (error) {
        console.error('Error descargando archivo de Storage:', error);
      }
    }
  }

  const extraction = invoiceFile
    ? await extractInvoiceData(
        invoiceFile.buffer,
        invoiceFile.mimeType,
        invoiceFile.fileName
      )
    : await extractInvoiceData(invoice.fileUrl, undefined, invoice.fileName);

  if (!extraction.success || !extraction.data) {
    // El documento no es una factura: se elimina la fila en lugar de dejarla
    // como error en el listado.
    if (extraction.isInvoice === false) {
      await discardInvoice({
        id: invoice.id,
        filePath: invoice.filePath,
        fileUrl: invoice.fileUrl,
        source: invoice.source,
      });

      return {
        kind: 'not-invoice',
        message:
          'El archivo no parece una factura, así que no se registró. Si estás seguro de que lo es, súbelo de nuevo o edítalo manualmente.',
      };
    }

    const error = extraction.error || 'Error al extraer datos';

    const failure = await registerExtractionFailure({
      invoiceId: invoice.id,
      retryable: Boolean(extraction.retryable),
      retryCount: invoice.retryCount,
      rawResponse: extraction.rawResponse ?? { error },
    });

    if (failure.retryScheduled && failure.nextRetryAt) {
      return {
        kind: 'retry',
        error,
        nextRetryAt: failure.nextRetryAt,
        attempt: failure.attempt,
      };
    }

    return { kind: 'failed', error };
  }

  const { companies, supplierRules } = await getRoutingData(
    invoice.organizationId
  );

  let companyId = invoice.companyId;
  let routingStatus: 'ASSIGNED' | 'UNASSIGNED' | 'DISCARDED' = companyId
    ? 'ASSIGNED'
    : 'UNASSIGNED';
  let routingSource: 'NIT' | 'MANUAL' | 'NONE' = companyId
    ? 'MANUAL'
    : 'NONE';

  if (companyId) {
    // El usuario ya eligió una empresa (carga manual). Si la factura fue
    // emitida por esa misma empresa, no es una cuenta por pagar del despacho:
    // se descarta aunque el cliente también coincida (factura emitida a sí
    // misma). Si la empresa elegida es la receptora, se conserva.
    const selectedCompany = companies.find(
      (company) => company.id === companyId
    );
    if (
      selectedCompany &&
      nitsMatch(extraction.data.supplierNit, selectedCompany.nit)
    ) {
      companyId = null;
      routingStatus = 'DISCARDED';
      routingSource = 'NIT';
    }
  } else {
    const routing = resolveCompanyForInvoice(
      extraction.data,
      companies,
      supplierRules
    );

    if (routing.status === 'DISCARDED') {
      routingStatus = 'DISCARDED';
      routingSource = 'NIT';
    } else if (routing.status === 'ASSIGNED') {
      companyId = routing.companyId;
      routingStatus = 'ASSIGNED';
      routingSource = 'NIT';
    } else {
      routingStatus = 'UNASSIGNED';
      routingSource = 'NONE';
    }
  }

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      supplier: extraction.data.supplier,
      supplierNit: extraction.data.supplierNit,
      customerName: extraction.data.customerName ?? null,
      customerNit: extraction.data.customerNit ?? null,
      issueDate: new Date(extraction.data.issueDate),
      dueDate: new Date(extraction.data.dueDate),
      subtotal: extraction.data.subtotal,
      iva: extraction.data.iva,
      total: extraction.data.total,
      description: extraction.data.description,
      invoiceItems: extraction.data.items as unknown as Prisma.InputJsonValue,
      extractedData: extraction.rawResponse,
      status: 'EXTRACTED',
      paymentStatus: getPaymentStatusFromDueDate(
        new Date(extraction.data.dueDate)
      ),
      companyId,
      routingStatus,
      routingSource,
      retryCount: 0,
      nextRetryAt: null,
    },
  });

  if (routingStatus === 'DISCARDED') {
    return {
      kind: 'discarded',
      message:
        'Esta factura fue emitida por una empresa del despacho, por lo que no se registró como cuenta por pagar.',
    };
  }

  return { kind: 'extracted', data: extraction.data };
}
