/**
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import { resolveCompanyForInvoice } from '@/lib/company-routing';
import { resolveActiveCompany } from '@/lib/company-context';

const companies = [
  { id: 'company-a', nit: '900123456-7' },
  { id: 'company-b', nit: '901987654' },
];

function invoice(supplierNit: string, customerNit: string) {
  return { supplierNit, customerNit };
}

describe('resolveCompanyForInvoice', () => {
  it('asigna a la empresa cuyo NIT coincide con el cliente', () => {
    const result = resolveCompanyForInvoice(
      invoice('800197268', '900.123.456-7'),
      companies
    );

    expect(result).toEqual({
      status: 'ASSIGNED',
      companyId: 'company-a',
      reason: 'customer-nit',
    });
  });

  it('tolera el dígito de verificación del NIT', () => {
    const result = resolveCompanyForInvoice(
      invoice('800197268', '901987654-1'),
      companies
    );

    expect(result.status).toBe('ASSIGNED');
    expect(result).toMatchObject({ companyId: 'company-b' });
  });

  it('descarta una factura emitida por una empresa del despacho', () => {
    const result = resolveCompanyForInvoice(
      invoice('900123456', '800197268'),
      companies
    );

    expect(result).toEqual({ status: 'DISCARDED', reason: 'supplier-nit' });
  });

  it('descarta si cliente y proveedor son la misma empresa', () => {
    const result = resolveCompanyForInvoice(
      invoice('900123456-7', '900123456'),
      companies
    );

    expect(result).toEqual({ status: 'DISCARDED', reason: 'supplier-nit' });
  });

  it('asigna al cliente cuando proveedor y cliente son empresas distintas', () => {
    const result = resolveCompanyForInvoice(
      invoice('901987654', '900123456'),
      companies
    );

    expect(result).toEqual({
      status: 'ASSIGNED',
      companyId: 'company-a',
      reason: 'customer-nit',
    });
  });

  it('deja sin asignar cuando falta el NIT del cliente', () => {
    const result = resolveCompanyForInvoice(invoice('800197268', ''), companies);

    expect(result).toEqual({
      status: 'UNASSIGNED',
      reason: 'missing-customer-nit',
    });
  });

  it('deja sin asignar cuando el NIT del cliente no existe en el despacho', () => {
    const result = resolveCompanyForInvoice(
      invoice('800197268', '999999999'),
      companies
    );

    expect(result).toEqual({
      status: 'UNASSIGNED',
      reason: 'unknown-customer-nit',
    });
  });

  it('deja sin asignar cuando el despacho no tiene empresas', () => {
    const result = resolveCompanyForInvoice(
      invoice('800197268', '900123456'),
      []
    );

    expect(result.status).toBe('UNASSIGNED');
  });

  it('usa la regla de proveedor recordado si falta el NIT del cliente', () => {
    const result = resolveCompanyForInvoice(
      invoice('800197268', ''),
      companies,
      [{ supplierNit: '800197268', companyId: 'company-b' }]
    );

    expect(result).toEqual({
      status: 'ASSIGNED',
      companyId: 'company-b',
      reason: 'supplier-rule',
    });
  });

  it('el NIT del cliente tiene prioridad sobre la regla de proveedor', () => {
    const result = resolveCompanyForInvoice(
      invoice('800197268', '900123456'),
      companies,
      [{ supplierNit: '800197268', companyId: 'company-b' }]
    );

    expect(result).toMatchObject({
      status: 'ASSIGNED',
      companyId: 'company-a',
      reason: 'customer-nit',
    });
  });

  it('la regla de proveedor no evita descartar una factura emitida por una empresa', () => {
    const result = resolveCompanyForInvoice(
      invoice('900123456', ''),
      companies,
      [{ supplierNit: '900123456', companyId: 'company-b' }]
    );

    expect(result).toEqual({ status: 'DISCARDED', reason: 'supplier-nit' });
  });
});

describe('resolveActiveCompany', () => {
  const companies = [{ id: 'company-a' }, { id: 'company-b' }];

  it('devuelve Todas cuando no hay cookie', () => {
    expect(resolveActiveCompany(companies, undefined)).toBeNull();
    expect(resolveActiveCompany(companies, '')).toBeNull();
  });

  it('devuelve la empresa cuando la cookie es válida', () => {
    expect(resolveActiveCompany(companies, 'company-b')).toEqual({
      id: 'company-b',
    });
  });

  it('cae en Todas cuando la cookie no pertenece al despacho', () => {
    expect(resolveActiveCompany(companies, 'company-z')).toBeNull();
  });
});
