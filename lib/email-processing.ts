import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { nanoid } from 'nanoid';
import { withTimeout, type EmailAccountConfig } from '@/lib/email-file';
import {
  resolveCompanyForInvoice,
  type RoutingCompany,
  type SupplierRoutingRule,
} from '@/lib/company-routing';
import { registerExtractionFailure } from '@/lib/extraction-retry';

export type AttachmentOutcome = 'processed' | 'skipped' | 'duplicate';

/**
 * Procesa un adjunto de correo: extrae los datos con IA y crea la factura.
 *
 * Compartido por la lectura de Gmail (Gmail API) y de Outlook (Microsoft Graph).
 * La empresa se resuelve por el NIT del cliente (AccountingCustomerParty); si
 * no hay coincidencia, la factura queda en la bandeja "Sin asignar".
 */
export async function storeInvoiceFromAttachment({
  config,
  companies,
  supplierRules = [],
  buffer,
  mimeType,
  fileName,
  messageId,
}: {
  config: EmailAccountConfig;
  companies: RoutingCompany[];
  supplierRules?: SupplierRoutingRule[];
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  /** Id del mensaje en la API del proveedor (Gmail o Microsoft Graph). */
  messageId: string;
}): Promise<AttachmentOutcome> {
  // Si este adjunto ya está importado (mismo correo + archivo), no se vuelve a
  // llamar a la IA. Evita gastar cuota cuando el cursor re-lista un correo.
  const alreadyImported = await prisma.invoice.findFirst({
    where: {
      emailAccountId: config.id,
      messageId,
      attachmentFilename: fileName,
    },
    select: { id: true },
  });

  if (alreadyImported) {
    return 'duplicate';
  }

  const { extractInvoiceData } = await import('@/lib/ia');
  const extraction = await withTimeout(
    extractInvoiceData(buffer, mimeType, fileName),
    120_000,
    'extractInvoiceData'
  );

  // El modelo determinó que el documento no es una factura (publicidad,
  // extracto bancario, logo...): no se registra nada.
  if (extraction.isInvoice === false) {
    return 'skipped';
  }

  const invoiceId = nanoid();
  let invoice;
  try {
    invoice = await prisma.invoice.create({
      data: {
        id: invoiceId,
        organizationId: config.organizationId,
        fileName,
        fileUrl: `/api/invoices/${invoiceId}/file`,
        fileSize: buffer.length,
        source: 'EMAIL',
        status: 'PROCESSING',
        paymentStatus: 'PENDING',
        emailAccountId: config.id,
        emailAccountEmail: config.email,
        messageId,
        attachmentFilename: fileName,
        routingStatus: 'UNASSIGNED',
        routingSource: 'NONE',
      },
    });
  } catch (createError) {
    // Unique constraint (same account + message + attachment): already imported.
    if (
      createError instanceof Prisma.PrismaClientKnownRequestError &&
      createError.code === 'P2002'
    ) {
      return 'duplicate';
    }
    throw createError;
  }

  if (extraction.success && extraction.data) {
    const routing = resolveCompanyForInvoice(
      extraction.data,
      companies,
      supplierRules
    );
    const discarded = routing.status === 'DISCARDED';
    const companyId = routing.status === 'ASSIGNED' ? routing.companyId : null;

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
        paymentStatus:
          new Date(extraction.data.dueDate) < new Date(new Date().setHours(0, 0, 0, 0))
            ? 'OVERDUE'
            : 'PENDING',
        companyId,
        routingStatus: discarded ? 'DISCARDED' : routing.status,
        routingSource:
          discarded || routing.status === 'ASSIGNED' ? 'NIT' : 'NONE',
      },
    });

    // Una factura emitida por una empresa del despacho se guarda como
    // DISCARDED para no volver a procesarla, pero no cuenta como cuenta por
    // pagar ni consume cuota.
    return discarded ? 'skipped' : 'processed';
  }

  await registerExtractionFailure({
    invoiceId: invoice.id,
    retryable: Boolean(extraction.retryable),
    retryCount: 0,
    rawResponse: extraction.rawResponse ?? { error: extraction.error },
  });

  return 'processed';
}
