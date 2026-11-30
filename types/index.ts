export interface InvoiceLineItem {
  description: string;
  quantity: number | null;
  unitPrice: number | null;
  total: number | null;
}

export interface InvoiceData {
  supplier: string;
  supplierNit: string;
  issueDate: string; // ISO date string
  dueDate: string; // ISO date string
  subtotal: number;
  iva: number;
  total: number;
  description: string;
  items: InvoiceLineItem[];
  // Only populated for electronic invoices (DIAN XML).
  customerName?: string;
  customerNit?: string;
}

export interface ExtractionResult {
  success: boolean;
  data?: InvoiceData;
  error?: string;
  rawResponse?: any;
  /** Where the data came from: DIAN XML parsing or the AI. */
  source?: 'XML' | 'AI';
  /** Error transitorio (p. ej. cuota 429): conviene reintentar más tarde. */
  retryable?: boolean;
  /** `false` cuando el documento no es una factura (publicidad, extracto...). */
  isInvoice?: boolean;
}

export type PlanKey =
  | 'STARTER'
  | 'PRO'
  | 'BUSINESS'
  | 'DESPACHO'
  | 'DESPACHO_PRO';

export type BillingInterval = 'MONTHLY' | 'YEARLY';

export const BILLING_INTERVALS: BillingInterval[] = ['MONTHLY', 'YEARLY'];

export const ANNUAL_DISCOUNT_MONTHS = 2;

export interface PlanDefinition {
  key: PlanKey;
  name: string;
  price: number;
  priceYearly: number;
  maxInvoicesPerMonth: number;
  maxCompanies: number;
  maxEmailAccounts: number;
  features: string[];
  /** Los planes no públicos se usan para ventas asistidas, no en el checkout. */
  public: boolean;
}

export const PLANS: Record<PlanKey, PlanDefinition> = {
  STARTER: {
    key: 'STARTER',
    name: 'Básico',
    price: 69000,
    priceYearly: 690000,
    maxInvoicesPerMonth: 50,
    maxCompanies: 1,
    maxEmailAccounts: 1,
    features: [
      '50 facturas por mes',
      '1 empresa',
      'Extracción de datos con IA',
      'Conexión de 1 correo (Gmail / Outlook)',
      'Almacenamiento seguro en la nube',
      'Alertas de vencimiento',
      'Dashboard completo y análisis',
      'Soporte',
    ],
    public: true,
  },
  PRO: {
    key: 'PRO',
    name: 'Profesional',
    price: 119000,
    priceYearly: 1190000,
    maxInvoicesPerMonth: 200,
    maxCompanies: 3,
    maxEmailAccounts: 2,
    features: [
      '200 facturas por mes',
      'Hasta 3 empresas',
      'Extracción de datos con IA',
      'Conexión de 2 correos (Gmail / Outlook)',
      'Almacenamiento seguro en la nube',
      'Alertas de vencimiento',
      'Dashboard completo y análisis',
      'Soporte',
    ],
    public: true,
  },
  BUSINESS: {
    key: 'BUSINESS',
    name: 'Empresarial',
    price: 265000,
    priceYearly: 2650000,
    maxInvoicesPerMonth: 800,
    maxCompanies: 10,
    maxEmailAccounts: 5,
    features: [
      '800 facturas por mes',
      'Hasta 10 empresas',
      'Extracción de datos con IA',
      'Conexión de 5 correos (Gmail / Outlook)',
      'Almacenamiento seguro en la nube',
      'Alertas de vencimiento',
      'Dashboard completo y análisis',
      'Soporte',
    ],
    public: true,
  },
  // Planes de despacho: todavía no se publican en el checkout. Se usan para
  // ventas asistidas y para que los límites ya estén definidos en el código.
  DESPACHO: {
    key: 'DESPACHO',
    name: 'Despacho',
    price: 499900,
    priceYearly: 4999000,
    maxInvoicesPerMonth: 2500,
    maxCompanies: 30,
    maxEmailAccounts: 10,
    features: [
      '2.500 facturas por mes',
      'Hasta 30 empresas',
      'Asignación automática por NIT',
      'Bandeja de sin asignar',
      'Dashboard consolidado por empresa',
      'Soporte prioritario',
    ],
    public: false,
  },
  DESPACHO_PRO: {
    key: 'DESPACHO_PRO',
    name: 'Despacho Pro',
    price: 899900,
    priceYearly: 8999000,
    maxInvoicesPerMonth: 8000,
    maxCompanies: 100,
    maxEmailAccounts: 20,
    features: [
      '8.000 facturas por mes',
      'Hasta 100 empresas',
      'Asignación automática por NIT',
      'Bandeja de sin asignar',
      'Dashboard consolidado por empresa',
      'Soporte prioritario',
    ],
    public: false,
  },
};

/** Planes que se muestran en el checkout público. */
export const PLAN_KEYS: PlanKey[] = ['STARTER', 'PRO', 'BUSINESS'];

/** Todos los planes, incluidos los de venta asistida. */
export const ALL_PLAN_KEYS: PlanKey[] = [
  'STARTER',
  'PRO',
  'BUSINESS',
  'DESPACHO',
  'DESPACHO_PRO',
];

export const DEFAULT_PLAN: PlanKey = 'STARTER';

export const DEFAULT_INTERVAL: BillingInterval = 'YEARLY';

/** Precio de una empresa adicional (por mes). */
export const EXTRA_COMPANY_PRICE = 20000;

/** Precio de una factura adicional (por factura). */
export const EXTRA_INVOICE_PRICE = 900;

export function isBillingInterval(value: unknown): value is BillingInterval {
  return value === 'MONTHLY' || value === 'YEARLY';
}

/** Valida solo los planes que se pueden comprar en el checkout público. */
export function isPlanKey(value: unknown): value is PlanKey {
  return typeof value === 'string' && PLAN_KEYS.includes(value as PlanKey);
}

/** Valida cualquier plan interno, incluidos los de venta asistida. */
export function isAnyPlanKey(value: unknown): value is PlanKey {
  return typeof value === 'string' && ALL_PLAN_KEYS.includes(value as PlanKey);
}

export function getPlanDefinition(plan?: string | null): PlanDefinition {
  return isAnyPlanKey(plan) ? PLANS[plan] : PLANS[DEFAULT_PLAN];
}

export function getPlanPrice(
  plan: PlanDefinition,
  interval: BillingInterval
): number {
  return interval === 'YEARLY' ? plan.priceYearly : plan.price;
}

export function getIntervalMonths(interval: BillingInterval): number {
  return interval === 'YEARLY' ? 12 : 1;
}

export function getAnnualSavings(plan: PlanDefinition): number {
  return plan.price * 12 - plan.priceYearly;
}

// Kept for backwards compatibility with existing trial UI references.
export const TRIAL_MAX_INVOICES = PLANS.STARTER.maxInvoicesPerMonth;
