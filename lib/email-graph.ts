import { nanoid } from 'nanoid';
import { prisma } from '@/lib/prisma';
import { getInvoiceQuota } from '@/lib/plans';
import { EXTRA_INVOICE_PRICE } from '@/types';
import {
  getAccessTokenForOAuth,
  forceRefreshAccessToken,
  flagNeedsReconnect,
  selectInvoiceAttachments,
  inferMimeType,
  type EmailAccountConfig,
} from '@/lib/email-file';
import { listGraphMessages, getGraphMessage, GraphApiError } from '@/lib/graph';
import { storeInvoiceFromAttachment } from '@/lib/email-processing';
import { getRoutingData } from '@/lib/company-routing';
import type { FetchEmailsResult } from '@/lib/email-sync';

const MAX_EMAILS_PER_RUN = 50;

/**
 * Importa facturas nuevas de una cuenta de Outlook usando Microsoft Graph
 * (solo lectura, scope `Mail.Read`).
 */
export async function fetchNewGraphEmails(
  config: EmailAccountConfig
): Promise<FetchEmailsResult> {
  const errors: string[] = [];
  let processed = 0;
  let skipped = 0;

  const tokenResult = await getAccessTokenForOAuth(config);
  if (!tokenResult.accessToken) {
    return {
      success: false,
      processed: 0,
      skipped: 0,
      errors: [
        tokenResult.needsReconnect
          ? `La cuenta ${config.email} necesita reconexión (${tokenResult.error || 'token inválido'}).`
          : tokenResult.error || 'No se pudo obtener token de acceso OAuth',
      ],
    };
  }
  let accessToken = tokenResult.accessToken;

  /**
   * Microsoft puede rechazar un access token antes de su vencimiento nominal
   * (revocación, rotación, desfase). Se fuerza un refresh y se reintenta una
   * vez; solo si eso falla se pide reconexión.
   */
  const withGraphAuthRetry = async <T>(
    operation: (token: string) => Promise<T>
  ): Promise<T> => {
    try {
      return await operation(accessToken);
    } catch (error) {
      if (!(error instanceof GraphApiError && error.canRetryWithRefresh)) {
        throw error;
      }

      console.warn(
        `[fetchNewGraphEmails] Token rechazado para ${config.email}; refrescando y reintentando.`
      );
      const refreshed = await forceRefreshAccessToken(config);
      if (!refreshed.accessToken) {
        // Si el refresh falló por autenticación, forceRefreshAccessToken ya
        // marcó la cuenta y envió el aviso (si correspondía).
        if (refreshed.needsReconnect) throw error;
        throw new Error(
          refreshed.error || 'No se pudo refrescar el token de Outlook'
        );
      }

      accessToken = refreshed.accessToken;
      return operation(accessToken);
    }
  };

  const { companies, supplierRules } = await getRoutingData(
    config.organizationId
  );

  const quota = await getInvoiceQuota(config.organizationId);
  let remainingQuota = quota.remaining;
  if (remainingQuota <= 0) {
    return {
      success: true,
      processed: 0,
      skipped: 0,
      errors: [
        `Límite de ${quota.limit} facturas/mes del plan ${quota.plan.name} alcanzado; no se importaron correos. Factura extra: $${EXTRA_INVOICE_PRICE.toLocaleString('es-CO')} c/u.`,
      ],
    };
  }

  // Cursor: `receivedDateTime` del último correo procesado, con un minuto de
  // solape (el índice único evita duplicados). En el primer barrido se mira
  // desde la creación de la cuenta (-1 día por el desfase UTC).
  const after = config.lastEmailDate
    ? new Date(config.lastEmailDate.getTime() - 60_000)
    : new Date(config.createdAt.getTime() - 24 * 60 * 60 * 1000);

  try {
    // Graph devuelve los mensajes del más antiguo al más nuevo.
    const messages = await withGraphAuthRetry((token) =>
      listGraphMessages({
        accessToken: token,
        after,
        limit: MAX_EMAILS_PER_RUN,
      })
    );

    console.log(
      `[fetchNewGraphEmails] ${messages.length} mensajes encontrados para ${config.email}.`
    );

    const messageIds = messages.map((message) => message.id);

    // Mensajes ya importados: se omiten antes de descargar adjuntos o llamar a
    // la IA (el cursor mantiene un solape de 60 s).
    const alreadyImported = messageIds.length
      ? await prisma.invoice.findMany({
          where: {
            emailAccountId: config.id,
            messageId: { in: messageIds },
          },
          select: { messageId: true },
        })
      : [];

    const importedMessageIds = new Set(
      alreadyImported
        .map((row) => row.messageId)
        .filter((id): id is string => Boolean(id))
    );

    if (importedMessageIds.size > 0) {
      console.log(
        `[fetchNewGraphEmails] ${importedMessageIds.size} mensaje(s) ya importados: omitidos.`
      );
    }

    let maxReceivedAt = config.lastEmailDate ? config.lastEmailDate.getTime() : 0;

    for (const { id: messageId, receivedAt } of messages) {
      if (remainingQuota <= 0) break;

      if (importedMessageIds.has(messageId)) {
        // Solo se avanza el cursor: nada de descargas ni IA.
        if (receivedAt > maxReceivedAt) {
          maxReceivedAt = receivedAt;
        }
        continue;
      }

      try {
        const message = await withGraphAuthRetry((token) =>
          getGraphMessage({ accessToken: token, messageId })
        );
        if (!message) {
          errors.push(`No se pudo obtener el mensaje ${messageId}`);
          continue;
        }

        if (message.receivedAt > maxReceivedAt) {
          maxReceivedAt = message.receivedAt;
        }

        const invoiceAttachments = selectInvoiceAttachments(message.attachments);

        for (const attachment of invoiceAttachments) {
          if (remainingQuota <= 0) break;

          try {
            const fileName = attachment.filename || `invoice-${nanoid()}.pdf`;
            const mimeType = attachment.contentType || inferMimeType(fileName);

            const outcome = await storeInvoiceFromAttachment({
              config,
              companies,
              supplierRules,
              buffer: attachment.content,
              mimeType,
              fileName,
              messageId,
            });

            if (outcome === 'skipped') {
              skipped++;
            } else if (outcome === 'processed') {
              processed++;
              remainingQuota--;
            }
          } catch (attError: unknown) {
            const msg =
              attError instanceof Error ? attError.message : 'Error desconocido';
            errors.push(
              `Error procesando attachment ${attachment.filename || 'unknown'}: ${msg}`
            );
          }
        }
      } catch (msgError: unknown) {
        if (msgError instanceof GraphApiError && msgError.isAuthError) {
          throw msgError;
        }
        const msg = msgError instanceof Error ? msgError.message : 'Error desconocido';
        errors.push(`Error leyendo mensaje ${messageId}: ${msg}`);
      }
    }

    await prisma.emailAccount.update({
      where: { id: config.id },
      data: {
        ...(maxReceivedAt > 0 ? { lastEmailDate: new Date(maxReceivedAt) } : {}),
        lastCheckedAt: new Date(),
        // Si la cuenta estaba marcada por un fallo transitorio anterior, un
        // sync exitoso la deja sana y quita el banner sin esperar a reconectar.
        needsReconnect: false,
        lastError: null,
        lastErrorAt: null,
      },
    });
    config.needsReconnect = false;

    console.log(
      `[fetchNewGraphEmails] Completado para ${config.email}: ${processed} procesados, ${skipped} omitidos, ${errors.length} errores`
    );
    return { success: true, processed, skipped, errors };
  } catch (error: unknown) {
    if (error instanceof GraphApiError && error.isAuthError) {
      const justFlagged = await flagNeedsReconnect(config, error.message);
      return {
        success: false,
        processed,
        skipped,
        errors: [
          justFlagged
            ? `La cuenta ${config.email} necesita reconexión: ${error.message}`
            : error.message,
        ],
      };
    }

    const msg = error instanceof Error ? error.message : 'Error consultando Microsoft Graph';
    console.error(`[fetchNewGraphEmails] Error para ${config.email}:`, msg);
    return { success: false, processed, skipped, errors: [msg] };
  }
}
