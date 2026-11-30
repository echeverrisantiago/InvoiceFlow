import { ChatGroq } from '@langchain/groq';
import { HumanMessage } from '@langchain/core/messages';
import type { ExtractionResult, InvoiceData } from '@/types';
import {
  isElectronicInvoiceFile,
  isXmlFile,
  isZipFile,
  fileNameFromUrl,
} from '@/lib/file-types';
import { parseExtractionResponse } from '@/lib/extraction-parse';
import { normalizeInvoiceData } from '@/lib/invoice-normalize';
import {
  GeminiError,
  generateGeminiContent,
  geminiMimeType,
  isGeminiConfigured,
  type GeminiPart,
} from '@/lib/gemini';
import {
  OpenRouterError,
  generateOpenRouterContent,
  isOpenRouterConfigured,
  type OpenRouterPart,
} from '@/lib/openrouter';

/** Límite de la API para adjuntar un archivo inline (base64 incluido). */
const MAX_INLINE_BYTES = 14 * 1024 * 1024;

let visionModel: ChatGroq | null = null;
let textModel: ChatGroq | null = null;

// Los clientes se crean bajo demanda: así la app funciona solo con Gemini y
// no falla al importar el módulo si GROQ_API_KEY no está definida.
function getVisionModel(): ChatGroq {
  if (!visionModel) {
    visionModel = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY!,
      model: process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b',
      temperature: 0,
      // El plan gratuito rechaza peticiones con salida esperada > 1000 tokens/min.
      maxTokens: 900,
    });
  }
  return visionModel;
}

function getTextModel(): ChatGroq {
  if (!textModel) {
    textModel = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY!,
      model: process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b',
      temperature: 0,
      maxTokens: 2000,
    });
  }
  return textModel;
}

/**
 * Reintento inmediato ante límites de tasa de Groq (429).
 *
 * Solo se espera dentro de la petición si la espera es corta (límites por
 * minuto). Si la cuota es diaria, se propaga el error y la factura queda
 * programada para reintentarse desde el cron.
 */
const MAX_INLINE_RETRIES = 1;
const MAX_INLINE_WAIT_MS = 25_000;

function isRateLimitError(error: unknown): boolean {
  const e = error as any;
  if (!e || typeof e !== 'object') return false;
  return (
    e.status === 429 ||
    e.statusCode === 429 ||
    e.name === 'RateLimitQuotaExhaustedError' ||
    e?.error?.error?.code === 'rate_limit_exceeded' ||
    e?.response?.status === 429
  );
}

function retryAfterSeconds(error: unknown): number | null {
  const e = error as any;
  const raw =
    e?.headers?.['retry-after'] ??
    e?.response?.headers?.['retry-after'] ??
    e?.headers?.get?.('retry-after');

  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function invokeWithRateLimitRetry<T>(invoke: () => Promise<T>): Promise<T> {
  let attempt = 0;

  while (true) {
    try {
      return await invoke();
    } catch (error) {
      if (!isRateLimitError(error) || attempt >= MAX_INLINE_RETRIES) {
        throw error;
      }

      const seconds = retryAfterSeconds(error);

      // Esperas largas (cuota diaria): no bloqueamos la petición; el cron
      // reintentará la factura más adelante.
      if (seconds !== null && seconds * 1000 > MAX_INLINE_WAIT_MS) {
        throw error;
      }

      const waitMs = Math.min(
        (seconds ?? (attempt + 1) * 5) * 1000,
        MAX_INLINE_WAIT_MS
      );
      console.warn(
        `[ia] Límite de Groq (429). Reintentando en ${Math.round(waitMs / 1000)}s...`
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      attempt++;
    }
  }
}

const EXTRACTION_PROMPT = `Eres un asistente experto en extraer información de facturas colombianas. Analiza el documento proporcionado (PDF o imagen) y responde SOLO con este JSON:

{
  "isInvoice": true,
  "documentType": "FACTURA",
  "supplier": "Nombre del proveedor/emisor",
  "supplierNit": "NIT del proveedor (solo números y dígito de verificación)",
  "customerName": "Nombre de la empresa que recibe la factura (cliente)",
  "customerNit": "NIT de la empresa que recibe la factura (cliente)",
  "issueDate": "Fecha de emisión (formato ISO: YYYY-MM-DD)",
  "dueDate": "Fecha de vencimiento (formato ISO: YYYY-MM-DD)",
  "subtotal": 0,
  "iva": 0,
  "total": 0,
  "description": "Descripción breve de los productos/servicios",
  "items": [
    {
      "description": "Nombre del producto o servicio",
      "quantity": 1,
      "unitPrice": 0,
      "total": 0
    }
  ]
}

PRIMERO decide qué es el documento:
- "FACTURA": factura de venta, cuenta de cobro, comprobante de pago o recibo de compra. Aunque esté girada, borrosa o sea una foto, si muestra proveedor y valores, ES una factura.
- "EXTRACTO": extracto bancario o de tarjeta.
- "PUBLICIDAD": imagen promocional o anuncio.
- "ENCUESTA": encuesta, invitación o notificación.
- "OTRO": cualquier otra cosa (logo, firma, captura de chat, etc.).

Si NO es una factura:
- "isInvoice": false
- deja supplier, supplierNit, fechas, montos, description e items en null/[].
- NO inventes datos.

IMPORTANTE (solo si es factura):
- Fechas en formato colombiano suelen ser DD/MM/YYYY - conviértelas a YYYY-MM-DD
- Si no encuentras la fecha de vencimiento, calcula 30 días después de la fecha de emisión
- Montos deben ser números sin puntos, comas ni símbolos (ej: 150000 no 150.000)
- NIT debe incluir dígito de verificación si está disponible
- En una factura recibida, "customerNit" es el NIT de la empresa que la recibe (tu empresa o despacho), no el del proveedor. Búscalo aunque esté en el encabezado o en los datos del adquiriente.
- Si falta algún dato, usa null
- Si hay varios productos o servicios, agrégalos en "items"
- Si una línea no tiene cantidad (saldo anterior, cuota, ajuste), usa "quantity": 1 y "unitPrice" igual al total de la línea
- Si no puedes identificar la cantidad o precio unitario de un ítem, usa null pero conserva la descripción
- Valida que subtotal + iva ≈ total (con tolerancia del 1%)

Responde SOLO con el JSON, sin texto adicional.`;

interface ElectronicInvoiceOutcome {
  data?: InvoiceData;
  pdfBuffer?: Buffer;
  /** Metadatos del XML cuando hay que leer los montos del PDF (total 0). */
  xmlMetadata?: InvoiceData;
  xmlText?: string;
  error?: string;
}

/**
 * Tries to read a Colombian electronic invoice (DIAN UBL 2.1) from a ZIP or a
 * standalone XML, without calling the AI. Returns the parsed data when possible
 * and, for ZIPs, the embedded PDF so the AI can be used as a fallback.
 */
async function tryElectronicInvoice(
  buffer: Buffer,
  contentType: string,
  fileName: string
): Promise<ElectronicInvoiceOutcome> {
  const { parseInvoiceFromZip, parseDianInvoiceXml, shouldUsePdfFallback } =
    await import('@/lib/electronic-invoice');

  if (isZipFile(contentType, fileName)) {
    const result = parseInvoiceFromZip(buffer);

    // El XML no trae los cobros (total 0): se usa el PDF como fuente real,
    // pero se conservan los metadatos fiables del XML (fechas, NIT...).
    if (result.pdf && shouldUsePdfFallback(result.data ?? null, true)) {
      return { pdfBuffer: result.pdf.buffer, xmlMetadata: result.data };
    }

    if (result.data) {
      return { data: result.data, pdfBuffer: result.pdf?.buffer };
    }
    if (result.pdf) {
      return { pdfBuffer: result.pdf.buffer };
    }
    return {
      error: 'El ZIP no contiene una factura electrónica XML válida ni un PDF.',
    };
  }

  if (isXmlFile(contentType, fileName)) {
    const xmlText = buffer.toString('utf8');
    const data = parseDianInvoiceXml(xmlText);
    if (data) {
      return { data };
    }
    // Fall back to the text model using the raw XML.
    return { xmlText };
  }

  return { error: 'Formato de factura electrónica no reconocido.' };
}

interface ExtractionInput {
  buffer: Buffer;
  contentType: string;
  fileName: string;
  isPdf: boolean;
  /** Texto ya extraído (XML crudo, o PDF que no se puede enviar inline). */
  preExtractedText?: string;
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  const { extractText } = await import('unpdf');
  const { text } = await extractText(new Uint8Array(buffer));
  return (Array.isArray(text) ? text.join('\n') : String(text)).trim();
}

async function extractWithGemini(input: ExtractionInput): Promise<string> {
  const parts: GeminiPart[] = [{ text: EXTRACTION_PROMPT }];

  if (input.preExtractedText) {
    parts.push({
      text: `Contenido del documento:\n${input.preExtractedText}`,
    });
    return generateGeminiContent(parts);
  }

  // PDF pequeño: se envía completo. Gemini lo lee de forma nativa, incluso si
  // es un escaneo sin texto extraíble.
  if (input.isPdf && input.buffer.length <= MAX_INLINE_BYTES) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: input.buffer.toString('base64'),
      },
    });
    return generateGeminiContent(parts);
  }

  // PDF demasiado grande para inline: se envía el texto extraído.
  if (input.isPdf) {
    const pdfText = await extractPdfText(input.buffer);
    if (!pdfText) {
      throw new Error(
        'El PDF es demasiado grande y no contiene texto extraíble'
      );
    }
    parts.push({
      text: `Contenido del documento:\n${pdfText.slice(0, 100_000)}`,
    });
    return generateGeminiContent(parts);
  }

  parts.push({
    inlineData: {
      mimeType: geminiMimeType(input.contentType, input.fileName),
      data: input.buffer.toString('base64'),
    },
  });
  return generateGeminiContent(parts);
}

async function extractWithOpenRouter(
  input: ExtractionInput
): Promise<string> {
  const parts: OpenRouterPart[] = [{ text: EXTRACTION_PROMPT }];

  if (input.preExtractedText) {
    parts.push({
      text: `Contenido del documento:\n${input.preExtractedText}`,
    });
    return generateOpenRouterContent(parts);
  }

  // PDF pequeño: OpenRouter reenvía el archivo de forma nativa a Gemini,
  // incluso si es un escaneo sin texto extraíble.
  if (input.isPdf && input.buffer.length <= MAX_INLINE_BYTES) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: input.buffer.toString('base64'),
      },
    });
    return generateOpenRouterContent(parts);
  }

  // PDF demasiado grande para inline: se envía el texto extraído.
  if (input.isPdf) {
    const pdfText = await extractPdfText(input.buffer);
    if (!pdfText) {
      throw new Error(
        'El PDF es demasiado grande y no contiene texto extraíble'
      );
    }
    parts.push({
      text: `Contenido del documento:\n${pdfText.slice(0, 100_000)}`,
    });
    return generateOpenRouterContent(parts);
  }

  parts.push({
    inlineData: {
      mimeType: geminiMimeType(input.contentType, input.fileName),
      data: input.buffer.toString('base64'),
    },
  });
  return generateOpenRouterContent(parts);
}

async function extractWithGroq(input: ExtractionInput): Promise<string> {
  if (input.isPdf || input.preExtractedText) {
    let pdfText: string;

    if (input.preExtractedText) {
      pdfText = input.preExtractedText;
    } else {
      try {
        pdfText = await extractPdfText(input.buffer);
      } catch (pdfError: any) {
        throw new Error(`Error al leer PDF: ${pdfError.message}`);
      }

      if (!pdfText) {
        throw new Error(
          'El PDF no contiene texto extraíble (puede ser una imagen escaneada)'
        );
      }
    }

    const message = new HumanMessage(
      `${EXTRACTION_PROMPT}\n\nContenido del documento:\n${pdfText.slice(0, 8000)}`
    );
    const result = await invokeWithRateLimitRetry(() =>
      getTextModel().invoke([message])
    );
    return result.content.toString();
  }

  const base64 = input.buffer.toString('base64');
  const mimeType = geminiMimeType(input.contentType, input.fileName);
  const message = new HumanMessage({
    content: [
      { type: 'text', text: EXTRACTION_PROMPT },
      {
        type: 'image_url',
        image_url: { url: `data:${mimeType};base64,${base64}` },
      },
    ],
  });
  const result = await invokeWithRateLimitRetry(() =>
    getVisionModel().invoke([message])
  );
  return result.content.toString();
}

type AiProvider = 'openrouter' | 'gemini' | 'groq';

/**
 * Proveedor primario. OpenRouter lee PDFs e imágenes nativamente (los reenvía
 * a Gemini); Groq queda como respaldo y Gemini sigue disponible con
 * `AI_PROVIDER=gemini`.
 */
function resolveProvider(): AiProvider {
  const configured = (process.env.AI_PROVIDER || '').toLowerCase().trim();

  if (configured === 'groq') return 'groq';
  if (configured === 'gemini') {
    return isGeminiConfigured() ? 'gemini' : 'groq';
  }
  if (configured === 'openrouter') {
    if (isOpenRouterConfigured()) return 'openrouter';

    // En producción no se cae a Gemini en silencio: si falta la key, la
    // extracción debe fallar de forma visible (y reintentarse).
    if (process.env.NODE_ENV !== 'production' && isGeminiConfigured()) {
      console.warn(
        '[ia] AI_PROVIDER=openrouter pero falta OPENROUTER_API_KEY; usando Gemini en desarrollo.'
      );
      return 'gemini';
    }
    return 'groq';
  }

  // Sin AI_PROVIDER: OpenRouter si está configurado, luego Gemini, luego Groq.
  if (isOpenRouterConfigured()) return 'openrouter';
  return isGeminiConfigured() ? 'gemini' : 'groq';
}

async function extractWithProviderChain(
  input: ExtractionInput
): Promise<string> {
  const configuredProvider = (process.env.AI_PROVIDER || '')
    .toLowerCase()
    .trim();

  if (
    configuredProvider === 'openrouter' &&
    process.env.NODE_ENV === 'production' &&
    !isOpenRouterConfigured()
  ) {
    throw new Error(
      'Falta OPENROUTER_API_KEY (AI_PROVIDER=openrouter) en producción'
    );
  }

  const provider = resolveProvider();

  if (provider === 'groq') {
    if (!process.env.GROQ_API_KEY?.trim()) {
      throw new Error(
        'No hay proveedor de IA configurado (OPENROUTER_API_KEY, GEMINI_API_KEY o GROQ_API_KEY)'
      );
    }
    return extractWithGroq(input);
  }

  const extractPrimary =
    provider === 'openrouter' ? extractWithOpenRouter : extractWithGemini;
  const primaryName = provider === 'openrouter' ? 'OpenRouter' : 'Gemini';

  try {
    return await extractPrimary(input);
  } catch (error) {
    const canFallback = Boolean(process.env.GROQ_API_KEY?.trim());
    if (!canFallback) throw error;

    console.warn(
      `[ia] ${primaryName} falló (${errorMessage(error)}). Usando Groq como respaldo.`
    );

    try {
      return await extractWithGroq(input);
    } catch (fallbackError) {
      // Si el fallo del proveedor principal era transitorio (429, 5xx,
      // timeout), se conserva esa señal para que el cron reintente la factura.
      const primaryWasRetryable =
        (provider === 'openrouter' &&
          error instanceof OpenRouterError &&
          error.retryable) ||
        (provider === 'gemini' &&
          error instanceof GeminiError &&
          error.retryable);

      if (primaryWasRetryable) {
        console.error(`[ia] ${primaryName} y Groq fallaron.`, fallbackError);
        throw error;
      }
      throw fallbackError;
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * El XML de una factura electrónica es fiable para metadatos (NIT, fechas),
 * aunque su total venga en 0 y haya que leer los cobros del PDF. Se conservan
 * esos campos y se dejan los montos/ítems que extrajo la IA.
 */
function mergeXmlMetadata(
  data: InvoiceData,
  xmlData?: InvoiceData
): InvoiceData {
  if (!xmlData) return data;

  return {
    ...data,
    supplier: xmlData.supplier || data.supplier,
    supplierNit: xmlData.supplierNit || data.supplierNit,
    issueDate: xmlData.issueDate || data.issueDate,
    dueDate: xmlData.dueDate || data.dueDate,
    customerName: xmlData.customerName ?? data.customerName,
    customerNit: xmlData.customerNit ?? data.customerNit,
  };
}

function isRetryableAiError(error: unknown): boolean {
  if (error instanceof OpenRouterError) return error.retryable;
  if (error instanceof GeminiError) return error.retryable;
  if (isRateLimitError(error)) return true;

  const e = error as any;
  const status = e?.status ?? e?.statusCode ?? e?.response?.status;
  if (typeof status === 'number' && (status === 408 || status >= 500)) {
    return true;
  }

  const code = e?.code ?? e?.cause?.code;
  return code === 'ETIMEDOUT' || code === 'ECONNRESET' || code === 'ENOTFOUND';
}

export async function extractInvoiceData(
  fileOrBuffer: string | Buffer,
  contentTypeHint?: string,
  fileNameHint?: string
): Promise<ExtractionResult> {
  try {
    let buffer: Buffer;
    let contentType: string;
    let fileName: string;
    let isPdf: boolean;

    if (typeof fileOrBuffer === 'string') {
      const response = await fetch(fileOrBuffer);

      if (!response.ok) {
        return {
          success: false,
          error: `Error al obtener archivo: HTTP ${response.status}`,
        };
      }

      contentType = response.headers.get('content-type') || '';
      fileName = fileNameHint || fileNameFromUrl(fileOrBuffer) || '';
      const arrayBuffer = await response.arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
      isPdf = contentType.includes('pdf') || fileName.toLowerCase().endsWith('.pdf');
    } else {
      buffer = fileOrBuffer;
      contentType = contentTypeHint || '';
      fileName = fileNameHint || '';
      isPdf = contentType.includes('pdf') || fileName.toLowerCase().endsWith('.pdf');
    }

    // Detect if response is HTML (error page) instead of a real file
    if (contentType.includes('text/html')) {
      return {
        success: false,
        error: 'La URL del archivo devuelve HTML en lugar del archivo. Verifica que el bucket de Supabase es público.',
      };
    }

    // Electronic invoicing: read the DIAN XML instead of using the AI.
    let preExtractedText: string | undefined;
    let xmlData: InvoiceData | undefined;
    if (isElectronicInvoiceFile(contentType, fileName)) {
      const outcome = await tryElectronicInvoice(buffer, contentType, fileName);

      if (outcome.data) {
        return {
          success: true,
          data: normalizeInvoiceData(outcome.data),
          rawResponse: { source: 'XML', fileName: fileName || undefined },
          source: 'XML',
        };
      }

      if (outcome.pdfBuffer) {
        // ZIP without a usable XML: fall back to the AI using the embedded PDF.
        buffer = outcome.pdfBuffer;
        contentType = 'application/pdf';
        isPdf = true;
        xmlData = outcome.xmlMetadata;
      } else if (outcome.xmlText) {
        // Standalone XML that could not be parsed: let the text model try.
        preExtractedText = outcome.xmlText.slice(0, 8000);
      } else {
        return {
          success: false,
          error: outcome.error || 'No se pudieron extraer datos de la factura electrónica',
        };
      }
    }

    const content = await extractWithProviderChain({
      buffer,
      contentType,
      fileName,
      isPdf,
      preExtractedText,
    });

    const parsed = parseExtractionResponse(content);

    if (parsed.kind === 'invalid') {
      return {
        success: false,
        error: parsed.error,
        rawResponse: parsed.raw,
      };
    }

    if (parsed.kind === 'not-invoice') {
      return {
        success: false,
        isInvoice: false,
        error: `El documento no parece una factura (${parsed.documentType || 'otro'})`,
        rawResponse: parsed.raw,
      };
    }

    if (parsed.kind === 'incomplete') {
      return {
        success: false,
        error: 'Datos incompletos en la extracción',
        rawResponse: parsed.data,
      };
    }

    const data = mergeXmlMetadata(parsed.data, xmlData);

    // Validate math (subtotal + iva ≈ total)
    if (data.subtotal && data.iva && data.total) {
      const calculatedTotal = data.subtotal + data.iva;
      const difference = Math.abs(calculatedTotal - data.total);
      const tolerance = data.total * 0.01; // 1%

      if (difference > tolerance) {
        console.warn('Math validation warning:', {
          subtotal: data.subtotal,
          iva: data.iva,
          total: data.total,
          calculatedTotal,
          difference,
        });
      }
    }

    return {
      success: true,
      data,
      rawResponse: data,
      source: 'AI',
    };
  } catch (error: any) {
    console.error('AI extraction error:', error);
    return {
      success: false,
      error: error.message || 'Error al extraer datos con IA',
      rawResponse: error,
      retryable: isRetryableAiError(error),
    };
  }
}
