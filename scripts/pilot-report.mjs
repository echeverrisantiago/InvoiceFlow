#!/usr/bin/env node
/**
 * Reporte del piloto E7 (multi-empresa) para una organización real.
 *
 * No modifica datos: solo lee facturas, empresas y métricas.
 *
 * Uso:
 *   npx tsx scripts/pilot-report.mjs --org=<organizationId>
 *   npx tsx scripts/pilot-report.mjs            # lista organizaciones
 *
 * Opcional:
 *   --out=docs/validacion/piloto-e7-report.md
 */

import fs from 'node:fs';
import path from 'node:path';

const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) {
      process.env[match[1]] = match[2].replace(/^"|"$/g, '');
    }
  }
}

const { prisma } = await import('../lib/prisma.ts');
const { getRoutingMetrics } = await import('../lib/company-routing.ts');
const { getInvoiceQuota } = await import('../lib/plans.ts');
const { nitsMatch } = await import('../lib/electronic-invoice.ts');

function arg(name, fallback = null) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function fmtNumber(value) {
  return new Intl.NumberFormat('es-CO').format(value ?? 0);
}

function fmtDate(value) {
  if (!value) return '-';
  return new Intl.DateTimeFormat('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function minutesBetween(start, end) {
  return (new Date(end).getTime() - new Date(start).getTime()) / 60000;
}

async function listOrganizations() {
  const organizations = await prisma.organization.findMany({
    select: {
      id: true,
      name: true,
      nit: true,
      _count: { select: { companies: true, invoices: true } },
      subscription: { select: { plan: true, status: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  console.log('Organizaciones disponibles:\n');
  for (const org of organizations) {
    console.log(
      `${org.id}  ${org.name}  (${org._count.companies} empresas, ${org._count.invoices} facturas, plan ${org.subscription?.plan ?? '-'} / ${org.subscription?.status ?? '-'})`
    );
  }
  console.log('\nEjecuta: npx tsx scripts/pilot-report.mjs --org=<id>');
}

async function buildReport(organizationId) {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      nit: true,
      subscription: { select: { plan: true, status: true, interval: true } },
      emailAccounts: { select: { id: true, provider: true, email: true } },
    },
  });

  if (!organization) {
    throw new Error(`No existe la organización ${organizationId}`);
  }

  const [metrics, quota, companies, invoices, unassigned] = await Promise.all([
    getRoutingMetrics(organizationId),
    getInvoiceQuota(organizationId),
    prisma.company.findMany({
      where: { organizationId },
      select: { id: true, name: true, nit: true, isDefault: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    }),
    prisma.invoice.findMany({
      where: {
        organizationId,
        routingStatus: { not: 'DISCARDED' },
      },
      select: {
        id: true,
        supplier: true,
        supplierNit: true,
        customerName: true,
        customerNit: true,
        createdAt: true,
        assignedAt: true,
        routingStatus: true,
        routingSource: true,
        company: { select: { name: true, nit: true } },
      },
    }),
    prisma.invoice.findMany({
      where: { organizationId, routingStatus: 'UNASSIGNED' },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        supplier: true,
        supplierNit: true,
        customerName: true,
        customerNit: true,
        createdAt: true,
      },
    }),
  ]);

  const companyCounts = new Map();
  for (const invoice of invoices) {
    const key = invoice.company?.name ?? 'Sin asignar';
    companyCounts.set(key, (companyCounts.get(key) ?? 0) + 1);
  }

  // Solo asignaciones manuales que no fueron una preselección al subir el
  // archivo (estas se asignan en el mismo instante de creación).
  const manualDurations = invoices
    .filter(
      (invoice) =>
        invoice.routingSource === 'MANUAL' &&
        invoice.assignedAt &&
        minutesBetween(invoice.createdAt, invoice.assignedAt) > 1
    )
    .map((invoice) => minutesBetween(invoice.createdAt, invoice.assignedAt));

  const avgManual =
    manualDurations.length > 0
      ? manualDurations.reduce((sum, value) => sum + value, 0) /
        manualDurations.length
      : null;
  const medianManual = median(manualDurations);

  const falsePositives = invoices.filter(
    (invoice) =>
      invoice.routingSource === 'NIT' &&
      invoice.customerNit &&
      invoice.company?.nit &&
      !nitsMatch(invoice.customerNit, invoice.company.nit)
  );

  const totalPayable = invoices.length;
  const autoRate = Math.round(metrics.autoAssignmentRate * 100);
  const unassignedRate =
    totalPayable > 0 ? Math.round((metrics.unassigned / totalPayable) * 100) : 0;

  const companyRows = companies
    .map((company) => {
      const count = companyCounts.get(company.name) ?? 0;
      return `| ${company.name}${company.isDefault ? ' (principal)' : ''} | ${company.nit ?? '-'} | ${fmtNumber(count)} |`;
    })
    .join('\n');

  const unassignedRows = unassigned
    .map(
      (invoice) =>
        `| ${invoice.supplier ?? 'Sin proveedor'} | ${invoice.supplierNit ?? '-'} | ${invoice.customerName ?? '-'} | ${invoice.customerNit ?? '-'} | ${fmtDate(invoice.createdAt)} |`
    )
    .join('\n');

  const criteria = [
    {
      label: 'Tasa de asignación automática ≥ 70%',
      value: `${autoRate}%`,
      ok: autoRate >= 70,
    },
    {
      label: 'Falsos positivos = 0',
      value: String(falsePositives.length),
      ok: falsePositives.length === 0,
    },
    {
      label: 'Tiempo mediano de asignación manual ≤ 30 s',
      value:
        medianManual == null
          ? 'sin datos'
          : `${Math.round(medianManual * 60)} s`,
      ok: medianManual != null && medianManual * 60 <= 30,
    },
    {
      label: 'Facturas sin asignar ≤ 20%',
      value: `${unassignedRate}%`,
      ok: unassignedRate <= 20,
    },
    {
      label: 'El contador pagaría por el producto',
      value: 'pendiente de entrevista',
      ok: null,
    },
  ];

  return `# Reporte de piloto E7 — ${organization.name}

- **Organización:** ${organization.name} (\`${organization.id}\`)
- **NIT:** ${organization.nit ?? 'sin configurar'}
- **Plan:** ${organization.subscription?.plan ?? '-'} / ${organization.subscription?.status ?? '-'}
- **Correos conectados:** ${organization.emailAccounts.length}
- **Fecha del reporte:** ${new Date().toISOString()}
- **Tipo:** datos reales de la organización; el reporte no modifica nada.

## Métricas de routing

| Métrica | Valor |
|---|---:|
| Facturas registradas (sin descartadas) | ${fmtNumber(totalPayable)} |
| Asignadas automáticamente (NIT / regla proveedor) | ${fmtNumber(metrics.assignedByNit)} |
| Asignadas manualmente | ${fmtNumber(metrics.assignedManually)} |
| Sin asignar | ${fmtNumber(metrics.unassigned)} |
| Descartadas (emitidas por una empresa) | ${fmtNumber(metrics.discarded)} |
| Tasa automática | ${autoRate}% |
| Tiempo promedio de asignación manual | ${avgManual == null ? 'sin datos' : `${avgManual.toFixed(1)} min`} |
| Tiempo mediano de asignación manual | ${medianManual == null ? 'sin datos' : `${medianManual.toFixed(1)} min`} |
| Falsos positivos detectados | ${falsePositives.length} |

## Facturas por empresa

| Empresa | NIT | Facturas |
|---|---|---:|
${companyRows || '| - | - | 0 |'}

## Bandeja "Sin asignar" (últimas 20)

${
  unassignedRows
    ? `| Proveedor | NIT proveedor | Cliente | NIT cliente | Creada |\n|---|---|---|---|---|\n${unassignedRows}`
    : 'No hay facturas sin asignar.'
}

## Uso del plan este mes

- Facturas usadas: **${fmtNumber(quota.used)} / ${fmtNumber(quota.limit)}**
- Restantes: **${fmtNumber(quota.remaining)}**

## Criterios go/no-go

| Criterio | Valor | Estado |
|---|---|---|
${criteria
  .map(
    (criterion) =>
      `| ${criterion.label} | ${criterion.value} | ${criterion.ok == null ? '⏳' : criterion.ok ? '✅' : '❌'} |`
  )
  .join('\n')}

## Lectura rápida

- Si la tasa automática es alta y los falsos positivos son 0, el routing por NIT
  está funcionando para este contador.
- Si hay muchas facturas sin asignar, revisar si los PDFs traen el NIT del
  cliente o si falta crear alguna empresa.
- Si el tiempo manual es alto, revisar la bandeja "Sin asignar" y la opción
  "Recordar proveedor".
- La decisión de precio/plan se toma con la entrevista, no solo con este reporte.
`;
}

async function main() {
  const organizationId = arg('org', process.env.PILOT_ORG_ID);

  if (!organizationId) {
    await listOrganizations();
    return;
  }

  const report = await buildReport(organizationId);
  const out = arg('out', 'docs/validacion/piloto-e7-report.md');
  const outPath = path.isAbsolute(out) ? out : path.join(process.cwd(), out);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, report, 'utf8');

  console.log(report);
  console.log(`\nReporte guardado en: ${outPath}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
