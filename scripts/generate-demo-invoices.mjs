#!/usr/bin/env node
/**
 * Genera 2 facturas PDF por empresa y las envía por SendGrid al correo
 * conectado, para probar el flujo completo: correo -> adjunto -> extracción ->
 * routing por NIT -> empresa.
 *
 * Uso:
 *   $env:SEND_DEMO="1"
 *   npx tsx scripts/generate-demo-invoices.mjs --org=<organizationId> --to=echeverrisantiago2018@gmail.com
 *
 * Sin `--send` solo genera los PDFs en `demo-invoices/`.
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

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();

function arg(name, fallback = null) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function escapePdfText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, '');
}

/**
 * PDF mínimo con texto real (no imagen) para que `unpdf`/`pdf-parse` pueda
 * extraerlo. Una página A4, Helvetica 12, una línea por elemento.
 */
function createPdfBuffer(lines) {
  const contentLines = ['BT', '/F1 12 Tf', '50 800 Td', '16 TL'];
  for (const line of lines) {
    contentLines.push(`(${escapePdfText(line)}) Tj`, 'T*');
  }
  contentLines.push('ET');
  const content = contentLines.join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'ascii');
}

function formatMoney(value) {
  return `$ ${new Intl.NumberFormat('es-CO').format(value)}`;
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

const SUPPLIERS = [
  { name: 'Claro Colombia S.A.', nit: '800111222-3', concept: 'Servicios de telefonia e internet' },
  { name: 'Movistar Colombia S.A.S', nit: '800197268-5', concept: 'Plan de datos corporativo' },
  { name: 'Terpel S.A.', nit: '800333444-1', concept: 'Combustible y peajes' },
  { name: 'Homecenter S.A.S', nit: '800444555-9', concept: 'Materiales y suministros de oficina' },
  { name: 'Almacenes Exito S.A.', nit: '890900608-9', concept: 'Mercado y elementos de aseo' },
  { name: 'Bancolombia S.A.', nit: '890903938-8', concept: 'Comision bancaria y servicios financieros' },
  { name: 'Seguros Sura S.A.', nit: '800006209-1', concept: 'Poliza de responsabilidad civil' },
  { name: 'Ecopetrol S.A.', nit: '899999068-1', concept: 'Servicios energeticos' },
];

function pickSuppliers(count) {
  const shuffled = [...SUPPLIERS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function buildInvoiceLines({ company, supplier, number, issueDate, dueDate, subtotal }) {
  return [
    'FACTURA ELECTRONICA DE VENTA',
    `No. ${number}`,
    `Fecha de emision: ${issueDate}`,
    `Fecha de vencimiento: ${dueDate}`,
    '',
    `Proveedor: ${supplier.name}`,
    `NIT Proveedor: ${supplier.nit}`,
    'Direccion proveedor: Calle 100 # 10-20, Bogota',
    '',
    `Cliente: ${company.name}`,
    `NIT Cliente: ${company.nit ?? 'sin NIT'}`,
    'Direccion cliente: Carrera 7 # 71-21, Bogota',
    '',
    `Descripcion: ${supplier.concept}`,
    'Cantidad: 1',
    `Valor unitario: ${formatMoney(subtotal)}`,
    `Subtotal: ${formatMoney(subtotal)}`,
    'IVA: $ 0',
    `Total: ${formatMoney(subtotal)}`,
    `Valor a pagar: ${formatMoney(subtotal)}`,
    '',
    'Forma de pago: Transferencia bancaria',
    `CUFE: ${crypto.randomBytes(32).toString('hex')}`,
    '',
    'Esta es una factura de prueba generada para validar EntraFactura.',
  ];
}

async function main() {
  const organizationId = arg('org', process.env.DEMO_ORG_ID);
  const recipient = arg('to', 'echeverrisantiago2018@gmail.com');
  const cc = arg('cc', 'kadei696969@gmail.com');
  const shouldSend = process.argv.includes('--send');

  if (!organizationId) {
    throw new Error('Falta --org=<organizationId>');
  }

  if (shouldSend && process.env.SEND_DEMO !== '1') {
    throw new Error('Define SEND_DEMO=1 para enviar correos');
  }

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      companies: {
        select: { id: true, name: true, nit: true, isDefault: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      },
    },
  });

  if (!organization || organization.companies.length === 0) {
    throw new Error('Organización sin empresas');
  }

  const outDir = path.join(process.cwd(), 'demo-invoices');
  fs.mkdirSync(outDir, { recursive: true });

  const invoices = [];
  let counter = 0;

  for (const company of organization.companies) {
    const suppliers = pickSuppliers(2);
    for (const supplier of suppliers) {
      counter += 1;
      const number = `FV-2026-${String(counter).padStart(4, '0')}`;
      const issue = new Date();
      const due = new Date(issue.getTime() + 30 * 24 * 60 * 60 * 1000);
      const subtotal = Math.round((150_000 + Math.random() * 750_000) / 1000) * 1000;
      const lines = buildInvoiceLines({
        company,
        supplier,
        number,
        issueDate: formatDate(issue),
        dueDate: formatDate(due),
        subtotal,
      });
      const buffer = createPdfBuffer(lines);
      const fileName = `${number}-${company.nit?.replace(/\D/g, '') ?? 'sinnit'}.pdf`;
      const filePath = path.join(outDir, fileName);
      fs.writeFileSync(filePath, buffer);

      invoices.push({
        company,
        supplier,
        number,
        fileName,
        filePath,
        buffer,
        subtotal,
      });
    }
  }

  console.log(`PDFs generados en ${outDir}:`);
  for (const invoice of invoices) {
    console.log(
      `- ${invoice.number} | ${invoice.company.name} | ${invoice.company.nit} | ${invoice.supplier.name} | ${formatMoney(invoice.subtotal)}`
    );
  }

  if (!shouldSend) {
    console.log('\nNo se enviaron correos. Agrega --send y SEND_DEMO=1 para enviarlos.');
    return;
  }

  const sgMail = (await import('@sendgrid/mail')).default;
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);

  for (const invoice of invoices) {
    await sgMail.send({
      to: recipient,
      cc,
      from: {
        email: process.env.SENDGRID_FROM_EMAIL,
        name: 'EntraFactura Demo',
      },
      subject: `Factura ${invoice.number} - ${invoice.company.name}`,
      text: [
        `Adjunto la factura ${invoice.number} de ${invoice.supplier.name}.`,
        `Cliente: ${invoice.company.name}`,
        `NIT cliente: ${invoice.company.nit}`,
        `Total: ${formatMoney(invoice.subtotal)}`,
        '',
        'Correo de prueba para validar el routing multi-empresa de EntraFactura.',
      ].join('\n'),
      attachments: [
        {
          content: invoice.buffer.toString('base64'),
          filename: invoice.fileName,
          type: 'application/pdf',
          disposition: 'attachment',
        },
      ],
    });
    console.log(`Enviado: ${invoice.number} -> ${recipient} (cc ${cc})`);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  console.log('\nCorreos enviados. El cron de correo los procesara en los proximos minutos.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
