import assert from 'node:assert/strict';
import {
  NIF_CONSUMIDOR_FINAL,
  canChangeCustomerNif,
  customerHasSignedFiscalDocuments,
  isSignedFiscalDocumentRecord,
  normalizeNif,
  validateNif,
} from './nifValidator.ts';
import { validateAndBuildCustomer } from './customerValidator.ts';
import { prepareCustomerImportBatch } from './spreadsheetImport.ts';
import type { Customer } from './types.ts';

function runNifValidatorTests(): void {
  console.log('--- INICIANDO TESTES UNITÁRIOS DE VALIDAÇÃO E IMUTABILIDADE DE NIF (ANGOLA) ---');

  // 1. normalizeNif
  assert.equal(normalizeNif('  500.123-456 7 '), '5001234567');
  assert.equal(normalizeNif('005432198la045'), '005432198LA045');
  assert.equal(normalizeNif(' 005.432.198-la-045 '), '005432198LA045');
  assert.equal(normalizeNif(null), '');
  assert.equal(normalizeNif(undefined), '');
  assert.equal(normalizeNif(999999999), '999999999');
  console.log('✓ [PASS] normalizeNif remove espaços/pontos/traços, faz trim e converte para maiúsculas');

  // 2. Consumidor Final (999999999)
  for (const category of [
    'SINGULAR_NACIONAL',
    'EMPRESA',
    'COLETIVO',
    'ESTRANGEIRO',
    'CONSUMIDOR_FINAL',
  ] as const) {
    const res = validateNif('999.999-999', { category });
    assert.equal(res.status, 'VALID');
    assert.equal(res.valid, true);
    assert.equal(res.category, 'CONSUMIDOR_FINAL');
    assert.equal(res.normalizedNif, NIF_CONSUMIDOR_FINAL);
  }

  const cfInvalid1 = validateNif('5001234567', { category: 'CONSUMIDOR_FINAL' });
  assert.equal(cfInvalid1.status, 'INVALID');
  assert.equal(cfInvalid1.valid, false);

  const cfInvalidEmpty = validateNif('', { category: 'CONSUMIDOR_FINAL' });
  assert.equal(cfInvalidEmpty.status, 'INVALID');
  assert.equal(cfInvalidEmpty.valid, false);
  console.log('✓ [PASS] CONSUMIDOR_FINAL e constante 999999999 validados');

  // 3. SINGULAR_NACIONAL
  const singularBi = validateNif('005.432.198-la-045', { category: 'SINGULAR_NACIONAL' });
  assert.equal(singularBi.status, 'VALID');
  assert.equal(singularBi.valid, true);
  assert.equal(singularBi.normalizedNif, '005432198LA045');
  assert.equal(singularBi.requiresConfirmation, false);

  const singular10NoConfirm = validateNif('1234567890', {
    category: 'SINGULAR_NACIONAL',
    confirmedWarnings: false,
  });
  assert.equal(singular10NoConfirm.status, 'WARNING');
  assert.equal(singular10NoConfirm.requiresConfirmation, true);
  assert.equal(singular10NoConfirm.valid, false);
  assert.equal(singular10NoConfirm.canSave, false);

  const singular10Confirmed = validateNif('1234567890', {
    category: 'SINGULAR_NACIONAL',
    confirmedWarnings: true,
  });
  assert.equal(singular10Confirmed.status, 'WARNING');
  assert.equal(singular10Confirmed.requiresConfirmation, true);
  assert.equal(singular10Confirmed.valid, true);
  assert.equal(singular10Confirmed.canSave, true);

  const singularOldBiNoConfirm = validateNif('AB123', {
    category: 'SINGULAR_NACIONAL',
    confirmedWarnings: false,
  });
  assert.equal(singularOldBiNoConfirm.status, 'WARNING');
  assert.equal(singularOldBiNoConfirm.requiresConfirmation, true);
  assert.equal(singularOldBiNoConfirm.valid, false);

  const singularOldBiConfirmed = validateNif('AB123', {
    category: 'SINGULAR_NACIONAL',
    confirmedWarnings: true,
  });
  assert.equal(singularOldBiConfirmed.status, 'WARNING');
  assert.equal(singularOldBiConfirmed.valid, true);

  for (const badSingular of ['', '1234', 'AB12', '1234$%']) {
    const res = validateNif(badSingular, { category: 'SINGULAR_NACIONAL', confirmedWarnings: true });
    assert.equal(res.status, 'INVALID', `Esperado INVALID para singular "${badSingular}"`);
    assert.equal(res.valid, false);
  }
  console.log('✓ [PASS] SINGULAR_NACIONAL (BI válido, 10 dígitos AGT warning, BI antigo warning, inválidos)');

  // 4. EMPRESA | COLETIVO | ESTRANGEIRO
  for (const cat of ['EMPRESA', 'COLETIVO'] as const) {
    const ok5 = validateNif('500.123.456-7', { category: cat });
    assert.equal(ok5.status, 'VALID');
    assert.equal(ok5.valid, true);
    assert.equal(ok5.normalizedNif, '5001234567');

    const warnNon5 = validateNif('7001234567', { category: cat, confirmedWarnings: false });
    assert.equal(warnNon5.status, 'WARNING');
    assert.equal(warnNon5.valid, true, `${cat} sem dígito inicial 5 deve ser não-bloqueante no validador`);

    for (const bad of ['', '500123456', '50012345678', '50012345AB']) {
      const res = validateNif(bad, { category: cat });
      assert.equal(res.status, 'INVALID', `Esperado INVALID para ${cat} "${bad}"`);
      assert.equal(res.valid, false);
    }
  }

  const estrOk = validateNif('2456789012', { category: 'ESTRANGEIRO' });
  assert.equal(estrOk.status, 'VALID');
  assert.equal(estrOk.valid, true);

  const estrBad1 = validateNif('PT508991234', { category: 'ESTRANGEIRO' });
  assert.equal(estrBad1.status, 'INVALID');
  assert.equal(estrBad1.valid, false);
  const estrBad2 = validateNif('12345', { category: 'ESTRANGEIRO' });
  assert.equal(estrBad2.status, 'INVALID');
  console.log('✓ [PASS] EMPRESA, COLETIVO e ESTRANGEIRO (10 dígitos estritos + aviso não-5)');

  // 5. Imutabilidade canChangeCustomerNif e detecção de documentos assinados
  assert.equal(
    canChangeCustomerNif({
      currentNif: '5001234567',
      newNif: '5009998887',
      hasSignedFiscalDocuments: false,
    }).allowed,
    true
  );

  assert.equal(
    canChangeCustomerNif({
      currentNif: '500 123 4567',
      newNif: '500.123.456-7',
      hasSignedFiscalDocuments: true,
    }).allowed,
    true
  );

  for (const generic of ['999999999', 'Consumidor Final', '000000000', '']) {
    assert.equal(
      canChangeCustomerNif({
        currentNif: generic,
        newNif: '5001234567',
        hasSignedFiscalDocuments: true,
      }).allowed,
      true,
      `Deve permitir atribuir NIF quando NIF anterior é "${generic}"`
    );
  }

  const immutableBlock = canChangeCustomerNif({
    currentNif: '5001234567',
    newNif: '5009998887',
    hasSignedFiscalDocuments: true,
  });
  assert.equal(immutableBlock.allowed, false);
  assert.equal(immutableBlock.code, 'CUSTOMER_NIF_IMMUTABLE');

  assert.equal(isSignedFiscalDocumentRecord({ saftHashFull: '', saftHash4: '' }), false);
  assert.equal(isSignedFiscalDocumentRecord({ saftHashFull: 'abc123signature' }), true);
  assert.equal(isSignedFiscalDocumentRecord({ saftHash4: 'aB3k' }), true);
  // 1. Proforma (FP) assinada NÃO bloqueia o NIF
  assert.equal(
    isSignedFiscalDocumentRecord({
      docType: 'FP',
      saftHashFull: 'proforma_hash_preserved',
      saftHash4: 'PF99',
    }),
    false
  );
  assert.equal(
    customerHasSignedFiscalDocuments('cust_1', [
      { customerId: 'cust_1', companyId: 'comp_a', docType: 'FP', saftHashFull: 'proforma_hash', saftHash4: 'PF01' },
    ]),
    false
  );
  // 2. Factura fiscal assinada (FR/FA/FT) bloqueia alteração
  assert.equal(
    customerHasSignedFiscalDocuments('cust_1', [
      { customerId: 'cust_1', companyId: 'comp_a', docType: 'FP', saftHashFull: 'proforma_hash', saftHash4: 'PF01' },
      { customerId: 'cust_1', companyId: 'comp_a', docType: 'FR', saftHashFull: 'fiscal_hash', saftHash4: 'FR01' },
    ]),
    true
  );

  // 4. Tentativa de regressar de NIF real para 999999999 com fatura assinada é bloqueada
  const revertToCfBlocked = canChangeCustomerNif({
    currentNif: '5008889990',
    newNif: '999999999',
    hasSignedFiscalDocuments: true,
  });
  assert.equal(revertToCfBlocked.allowed, false);
  assert.equal(revertToCfBlocked.code, 'CUSTOMER_NIF_IMMUTABLE');

  // 5. Cliente estrangeiro não pode alterar countryCode nem foreignTaxId após emissão fiscal
  const foreignCountryChangeBlocked = canChangeCustomerNif({
    currentNif: 'PT508991234',
    newNif: 'PT508991234',
    currentCustomerType: 'ESTRANGEIRO',
    newCustomerType: 'ESTRANGEIRO',
    currentCountryCode: 'PT',
    newCountryCode: 'ES',
    currentForeignTaxId: 'PT508991234',
    newForeignTaxId: 'PT508991234',
    currentNormalizedNif: 'PT:PT508991234',
    newNormalizedNif: 'ES:PT508991234',
    hasSignedFiscalDocuments: true,
  });
  assert.equal(foreignCountryChangeBlocked.allowed, false);
  assert.equal(foreignCountryChangeBlocked.code, 'CUSTOMER_NIF_IMMUTABLE');

  const foreignTaxIdChangeBlocked = canChangeCustomerNif({
    currentNif: 'PT508991234',
    newNif: 'PT509999999',
    currentCustomerType: 'ESTRANGEIRO',
    newCustomerType: 'ESTRANGEIRO',
    currentCountryCode: 'PT',
    newCountryCode: 'PT',
    currentForeignTaxId: 'PT508991234',
    newForeignTaxId: 'PT509999999',
    currentNormalizedNif: 'PT:PT508991234',
    newNormalizedNif: 'PT:PT509999999',
    hasSignedFiscalDocuments: true,
  });
  assert.equal(foreignTaxIdChangeBlocked.allowed, false);
  assert.equal(foreignTaxIdChangeBlocked.code, 'CUSTOMER_NIF_IMMUTABLE');

  // 10. Isolamento multiempresa: mesmo customerId em comp_A não bloqueia comp_B
  const crossCompInvoices = [
    {
      customerId: 'cust_shared',
      companyId: 'comp_A',
      docType: 'FR',
      saftHashFull: 'hash_comp_a',
      saftHash4: 'A111',
    },
  ];
  assert.equal(
    customerHasSignedFiscalDocuments('cust_shared', crossCompInvoices, { companyId: 'comp_A' }),
    true
  );
  assert.equal(
    customerHasSignedFiscalDocuments('cust_shared', crossCompInvoices, { companyId: 'comp_B' }),
    false
  );

  assert.equal(
    customerHasSignedFiscalDocuments('cust_1', [
      { customerId: 'cust_2', saftHashFull: 'sig_other' },
      { customerId: 'cust_1', saftHashFull: '' },
    ]),
    false
  );
  assert.equal(
    customerHasSignedFiscalDocuments('cust_1', [
      { customerId: 'cust_1', saftHash4: 'Xy12' },
    ]),
    true
  );
  console.log('✓ [PASS] Imutabilidade do NIF (Proforma FP, estrangeiro countryCode/foreignTaxId, reversão 999999999 e isolamento)');

  // 6. Integração com validateAndBuildCustomer
  const compId = 'comp_test_nif';
  const invalidCompanyNif = validateAndBuildCustomer(
    {
      companyId: compId,
      customerType: 'EMPRESA',
      active: true,
      name: 'Alpha Lda',
      nif: '12345',
      phone: '923000111',
      province: 'Luanda',
      address: 'Rua 1',
    },
    { companyId: compId, existingCustomers: [] }
  );
  assert.equal(invalidCompanyNif.ok, false);
  assert.equal(invalidCompanyNif.code, 'INVALID_CUSTOMER_NIF');

  const singularWarnBlocked = validateAndBuildCustomer(
    {
      companyId: compId,
      customerType: 'PARTICULAR',
      active: true,
      name: 'João Manuel',
      nif: '1234567890',
      phone: '923000111',
      address: 'Luanda',
    },
    { companyId: compId, existingCustomers: [] }
  );
  assert.equal(singularWarnBlocked.ok, false);
  assert.equal(singularWarnBlocked.requiresNifConfirmation, true);

  const singularWarnAllowed = validateAndBuildCustomer(
    {
      companyId: compId,
      customerType: 'PARTICULAR',
      active: true,
      name: 'João Manuel',
      nif: '1234567890',
      phone: '923000111',
      address: 'Luanda',
      confirmedNifWarnings: true,
    },
    { companyId: compId, existingCustomers: [] }
  );
  assert.equal(singularWarnAllowed.ok, true);
  assert.equal(singularWarnAllowed.customer?.nif, '1234567890');

  const empresaNon5WarnRequireConfirm = validateAndBuildCustomer(
    {
      companyId: compId,
      customerType: 'EMPRESA',
      active: true,
      name: 'Entidade Especial Lda',
      nif: '7001234567',
      phone: '923000111',
      province: 'Luanda',
      address: 'Av. 4 de Fevereiro',
    },
    { companyId: compId, existingCustomers: [], requireWarningConfirmation: true }
  );
  assert.equal(empresaNon5WarnRequireConfirm.ok, false);
  assert.equal(empresaNon5WarnRequireConfirm.requiresNifConfirmation, true);

  const empresaCreated = validateAndBuildCustomer(
    {
      companyId: compId,
      customerType: 'EMPRESA',
      active: true,
      name: 'Beta Comercial Lda',
      nif: '500.123.456-7',
      phone: '923000111',
      province: 'Luanda',
      address: 'Rua Direita',
    },
    { companyId: compId, existingCustomers: [] }
  );
  assert.equal(empresaCreated.ok, true);
  const existingEmpresa: Customer = empresaCreated.customer!;

  // Tentativa de alterar NIF com documento fiscal assinado -> bloqueado
  const blockedNifChange = validateAndBuildCustomer(
    {
      id: existingEmpresa.id,
      companyId: compId,
      customerType: 'EMPRESA',
      active: true,
      name: 'Beta Comercial Lda',
      nif: '5009998887',
      phone: '923000111',
      province: 'Luanda',
      address: 'Rua Direita',
    },
    {
      companyId: compId,
      existingCustomers: [existingEmpresa],
      previousCustomer: existingEmpresa,
      hasSignedFiscalDocuments: true,
    }
  );
  assert.equal(blockedNifChange.ok, false);
  assert.equal(blockedNifChange.code, 'CUSTOMER_NIF_IMMUTABLE');

  // Edição de morada/telefone mantendo o mesmo NIF com documento assinado -> permitido
  const allowedNonNifEdit = validateAndBuildCustomer(
    {
      id: existingEmpresa.id,
      companyId: compId,
      customerType: 'EMPRESA',
      active: true,
      name: 'Beta Comercial Lda (Atualizada)',
      nif: '5001234567',
      phone: '924111222',
      province: 'Luanda',
      address: 'Rua Nova 12',
    },
    {
      companyId: compId,
      existingCustomers: [existingEmpresa],
      previousCustomer: existingEmpresa,
      hasSignedFiscalDocuments: true,
    }
  );
  assert.equal(allowedNonNifEdit.ok, true);
  assert.equal(allowedNonNifEdit.customer?.nif, '5001234567');

  // Cliente estrangeiro com país != AO preserva foreignTaxId e bloqueia alteração de país com fatura assinada
  const foreignRes = validateAndBuildCustomer(
    {
      companyId: compId,
      customerType: 'ESTRANGEIRO',
      active: true,
      name: 'Fornecedor Ibérico SA',
      nif: '',
      countryCode: 'PT',
      foreignTaxId: 'PT508991234',
      phone: '+351210000000',
      address: 'Lisboa',
    },
    { companyId: compId, existingCustomers: [] }
  );
  assert.equal(foreignRes.ok, true);
  assert.equal(foreignRes.customer?.countryCode, 'PT');
  assert.equal(foreignRes.customer?.foreignTaxId, 'PT508991234');

  const blockedForeignCountryEdit = validateAndBuildCustomer(
    {
      id: foreignRes.customer!.id,
      companyId: compId,
      customerType: 'ESTRANGEIRO',
      active: true,
      name: 'Fornecedor Ibérico SA',
      nif: 'PT508991234',
      countryCode: 'ES',
      foreignTaxId: 'PT508991234',
      phone: '+351210000000',
      address: 'Lisboa',
    },
    {
      companyId: compId,
      existingCustomers: [foreignRes.customer!],
      previousCustomer: foreignRes.customer!,
      hasSignedFiscalDocuments: true,
    }
  );
  assert.equal(blockedForeignCountryEdit.ok, false);
  assert.equal(blockedForeignCountryEdit.code, 'CUSTOMER_NIF_IMMUTABLE');

  // 8 & 9. Importação Excel/CSV respeita imutabilidade do NIF e nunca auto-confirma avisos de NIF
  const proformaCustomer = validateAndBuildCustomer(
    {
      id: 'cust_imp_pf',
      companyId: compId,
      internalCode: 'CLI-0010',
      customerType: 'EMPRESA',
      active: true,
      name: 'Cliente Só Proforma Lda',
      nif: '5001112223',
      phone: '923000100',
      province: 'Luanda',
      address: 'Ingombota',
    },
    { companyId: compId, existingCustomers: [] }
  ).customer!;

  const fiscalCustomer = validateAndBuildCustomer(
    {
      id: 'cust_imp_fr',
      companyId: compId,
      internalCode: 'CLI-0011',
      customerType: 'EMPRESA',
      active: true,
      name: 'Cliente Com Fatura Lda',
      nif: '5004445556',
      phone: '923000200',
      province: 'Luanda',
      address: 'Maianga',
    },
    { companyId: compId, existingCustomers: [proformaCustomer] }
  ).customer!;

  const importInvoices = [
    {
      customerId: 'cust_imp_pf',
      companyId: compId,
      docType: 'FP',
      saftHashFull: 'hash_pf_1',
      saftHash4: 'PF11',
    },
    {
      customerId: 'cust_imp_fr',
      companyId: compId,
      docType: 'FR',
      saftHashFull: 'hash_fr_1',
      saftHash4: 'FR11',
    },
  ];

  const importBatch = prepareCustomerImportBatch({
    parsed: {
      fileName: 'clientes_update.xlsx',
      format: 'XLSX',
      sheetName: 'Clientes',
      headers: ['codigo', 'nome', 'tipo', 'nif', 'telefone', 'morada', 'provincia'],
      rows: [
        // Proforma permite alterar NIF
        ['CLI-0010', 'Cliente Só Proforma Lda', 'EMPRESA', '5001112229', '923000100', 'Ingombota', 'Luanda'],
        // Fatura assinada bloqueia alteração de NIF na importação
        ['CLI-0011', 'Cliente Com Fatura Lda', 'EMPRESA', '5009990001', '923000200', 'Maianga', 'Luanda'],
        // Aviso de NIF (700...) não é confirmado automaticamente na importação
        ['', 'Entidade Aviso Lda', 'EMPRESA', '7001234567', '923000300', 'Talatona', 'Luanda'],
      ],
    },
    companyId: compId,
    existingCustomers: [proformaCustomer, fiscalCustomer],
    duplicateMode: 'UPDATE',
    invoices: importInvoices,
  });

  assert.equal(importBatch.rows[0]?.status, 'UPDATE');
  assert.equal(importBatch.rows[0]?.customer?.nif, '5001112229');
  assert.equal(importBatch.rows[1]?.status, 'ERROR');
  assert.match(importBatch.rows[1]?.errors[0] || '', /documentos fiscais assinados/i);
  assert.equal(importBatch.rows[2]?.status, 'ERROR');
  assert.match(importBatch.rows[2]?.errors[0] || '', /inicia habitualmente por "5"|Confirme/i);
  console.log('✓ [PASS] Importação Excel/CSV respeita imutabilidade fiscal, Proforma e não auto-confirma avisos');

  console.log('✓ [PASS] validateAndBuildCustomer integrado com regras de NIF e imutabilidade');

  console.log('TODOS OS TESTES DE VALIDAÇÃO E IMUTABILIDADE DE NIF PASSARAM!');
}

runNifValidatorTests();
