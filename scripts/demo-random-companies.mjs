#!/usr/bin/env node
/**
 * Demo multi-empresa en una organización real.
 *
 * Crea 3 empresas aleatorias y reasigna aleatoriamente TODAS las facturas
 * existentes entre la empresa principal y las nuevas. Antes de tocar nada
 * guarda un backup JSON con la asignación original y los IDs de las empresas
 * creadas. Para revertir:
 *
 *   $env:ROLLBACK_DEMO="1"
 *   npx tsx scripts/rollback-demo-assignments.mjs --backup=<ruta-del-json>
 *
 * Uso:
 *   $env:DEMO_RANDOM="1"
 *   npx tsx scripts/demo-random-companies.mjs --org=cmuuid0a10001kz04b5br60a9
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) {
      process.env[match[1]] = match[2].replace(/^"|"$/g, '');
    }
  }
}

if (process.env.DEMO_RANDOM !== '1') {
  console.error('Negado: define DEMO_RANDOM=1 para modificar la organización.');
  process.exit(1);
}

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();

function arg(name, fallback = null) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function normalizeNit(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function nitCheckDigit(base) {
  const weights = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  const digits = String(base).split('').reverse();
  const sum = digits.reduce(
    (acc, digit, index) => acc + Number(digit) * (weights[index] ?? 0),
    0
  );
  const mod = sum % 11;
  return mod === 0 || mod === 1 ? mod : 11 - mod;
}

function randomNit(existing) {
  const used = new Set(existing.map((nit) => normalizeNit(nit)).filter(Boolean));
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const base = String(crypto.randomInt(800_000_000, 1_000_000_000));
    const nit = `${base}-${nitCheckDigit(base)}`;
    if (!used.has(normalizeNit(nit))) {
      used.add(normalizeNit(nit));
      return nit;
    }
  }
  throw new Error('No se pudo generar un NIT único');
}

function shuffle(values) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const NAME_POOL = [
  'Comercializadora Aurora S.A.S',
  'Servicios Delta S.A.S',
  'Inversiones Horizonte S.A.S',
  'Distribuciones El Roble S.A.S',
  'Soluciones Integrales Andinas S.A.S',
  'Grupo Empresarial Central S.A.S',
  'Proyectos y Suministros Norte S.A.S',
  'Logística y Servicios del Caribe S.A.S',
];

async function main() {
  const organizationId = arg('org', process.env.DEMO_ORG_ID);

  if (!organizationId) {
    throw new Error('Falta --org=<organizationId>');
  }

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      nit: true,
      companies: {
        select: { id: true, name: true, nit: true, isDefault: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      },
      _count: { select: { invoices: true } },
    },
  });

  if (!organization) {
    throw new Error(`No existe la organización ${organizationId}`);
  }

  if (organization.companies.length === 0) {
    throw new Error('La organización no tiene empresa principal');
  }

  const mainCompany = organization.companies.find((company) => company.isDefault)
    ?? organization.companies[0];

  const existingNames = new Set(organization.companies.map((c) => c.name));
  const availableNames = NAME_POOL.filter((name) => !existingNames.has(name));
  const names = shuffle(availableNames).slice(0, 3);

  if (names.length < 3) {
    throw new Error('No hay suficientes nombres disponibles para crear 3 empresas');
  }

  const existingNits = organization.companies.map((company) => company.nit);
  const newCompanies = [];

  for (const name of names) {
    const nit = randomNit([...existingNits, ...newCompanies.map((c) => c.nit)]);
    const company = await prisma.company.create({
      data: {
        organizationId,
        name,
        nit,
        isDefault: false,
      },
      select: { id: true, name: true, nit: true, isDefault: true },
    });
    newCompanies.push(company);
  }

  const companies = [mainCompany, ...newCompanies];

  const invoices = await prisma.invoice.findMany({
    where: { organizationId },
    select: {
      id: true,
      fileName: true,
      companyId: true,
      routingStatus: true,
      routingSource: true,
      assignedAt: true,
      assignedById: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(
    process.env.TEMP || process.env.TMP || '.',
    'opencode',
    `entrafactura-demo-backup-${stamp}.json`
  );

  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        organizationId,
        organizationName: organization.name,
        createdAt: new Date().toISOString(),
        createdCompanies: newCompanies,
        invoices,
      },
      null,
      2
    ),
    'utf8'
  );

  const assignments = invoices.map((invoice) => ({
    id: invoice.id,
    company: companies[crypto.randomInt(0, companies.length)],
  }));

  const assignedAt = new Date();
  await prisma.$transaction(
    assignments.map(({ id, company }) =>
      prisma.invoice.update({
        where: { id },
        data: {
          companyId: company.id,
          routingStatus: 'ASSIGNED',
          routingSource: 'MANUAL',
          assignedAt,
          assignedById: null,
        },
      })
    )
  );

  const distribution = new Map();
  for (const { company } of assignments) {
    distribution.set(company.name, (distribution.get(company.name) ?? 0) + 1);
  }

  console.log(`Organización: ${organization.name} (${organization.id})`);
  console.log(`Empresa principal: ${mainCompany.name} (${mainCompany.nit ?? 'sin NIT'})`);
  console.log('\nEmpresas creadas:');
  for (const company of newCompanies) {
    console.log(`- ${company.name} | ${company.nit} | ${company.id}`);
  }
  console.log('\nDistribución aleatoria de facturas:');
  for (const company of companies) {
    console.log(`- ${company.name}: ${distribution.get(company.name) ?? 0}`);
  }
  console.log(`\nBackup: ${backupPath}`);
  console.log('Para revertir, usa el script rollback-demo-assignments.mjs con ese backup.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
