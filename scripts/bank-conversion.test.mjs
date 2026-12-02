import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountToCents, parseStatement, validBankDate } from '../src/services/banking/statement-parser.ts';
import { createOfx, validateOfx } from '../src/services/banking/ofx-writer.ts';
import { segmentPrintedLines } from '../src/services/banking/line-segmentation.ts';

const account = { bankId: '001', branchId: '0001', accountId: 'TESTE-1', type: 'CHECKING', closingBalance: '200,00', balanceDate: '2026-12-02' };
const row = { id: 'test', date: '2026-12-02', description: 'Lançamento fictício & revisão', amount: '123,45', direction: 'credit', confirmed: true, source: '' };
test('amounts use integer cents, reject ambiguous decimals and validate real dates', () => {
  assert.equal(amountToCents('1.234,56'), 123456); assert.equal(amountToCents('0,01'), 1);
  for (const value of ['1.2,34', '123.45', '123,4', '-1,00', '0,00', 'abc']) assert.equal(amountToCents(value), null);
  assert.equal(validBankDate('2026-02-31'), false); assert.equal(validBankDate('2024-02-29'), true);
});
test('generic parsing requires review and leaves unknown signs unresolved', () => {
  const parsed = parseStatement('02/12/2026 TESTE 123,45 C\n02/12 COMPRA 20,00 D\n02/12 OUTRO 5,00\n02/12 SALDO 200,00\nCabeçalho', 2026);
  assert.equal(parsed.rows.length, 3); assert.equal(parsed.rows[0].direction, 'credit'); assert.equal(parsed.rows[1].direction, 'debit');
  assert.equal(parsed.rows[2].direction, ''); assert.equal(parsed.rows.every(row => row.confirmed === false), true);
  assert.equal(parsed.unrecognized.length, 2); assert.ok(parsed.rows[1].warning);
});
test('multiple values and invalid dates are flagged instead of silently accepted', () => {
  const parsed = parseStatement('31/02/2026 TESTE 10,00 100,00', 2026);
  assert.equal(parsed.rows[0].date, ''); assert.match(parsed.rows[0].warning, /mais de um valor/);
  assert.throws(() => parseStatement('', 0), /ano/);
});

test('conflicting signs remain unresolved and a different year is flagged for review', () => {
  const parsed = parseStatement('02/12/2016 TESTE -123,45 C', 2026);
  assert.equal(parsed.rows[0].direction, ''); assert.equal(parsed.rows[0].confirmed, false);
  assert.match(parsed.rows[0].warning, /ano lido difere/); assert.match(parsed.rows[0].warning, /conflitantes/);
});
test('unconfirmed rows, missing bank data and fabricated/absent balance cannot export', () => {
  assert.throws(() => validateOfx(account, [{ ...row, confirmed: false }]), /Revise/);
  assert.throws(() => validateOfx({ ...account, bankId: '' }, [row]), /banco/);
  assert.throws(() => validateOfx({ ...account, closingBalance: '' }, [row]), /saldo/);
  assert.throws(() => validateOfx({ ...account, balanceDate: '2026-12-01' }, [row]), /anterior/);
});
test('OFX escapes XML, preserves cents and debit sign, includes real ledger balance and deterministic FITIDs', async () => {
  const ofx = await createOfx(account, [row, { ...row, id: 'second', direction: 'debit', amount: '0,01' }]);
  assert.match(ofx, /encoding="UTF-8"/); assert.match(ofx, /<TRNAMT>123.45<\/TRNAMT>/); assert.match(ofx, /<TRNAMT>-0.01<\/TRNAMT>/);
  assert.match(ofx, /fictício &amp; revisão/); assert.match(ofx, /<BALAMT>200.00<\/BALAMT>/);
  const ids = [...ofx.matchAll(/<FITID>(.*?)<\/FITID>/g)].map(match => match[1]);
  const repeated = await createOfx(account, [row, row]);
  const repeatedIds = [...repeated.matchAll(/<FITID>(.*?)<\/FITID>/g)].map(match => match[1]);
  assert.equal(new Set(repeatedIds).size, 2);
  assert.equal(ids[0], repeatedIds[0]);
});
test('document is optional; references and batches preserve zeros without altering existing FITIDs',async()=>{
  const plain=await createOfx(account,[row]);
  assert.doesNotMatch(plain,/<REFNUM>/);
  const withDoc=await createOfx(account,[{...row,documentId:'0000123-A&',lotId:'0012'}]);
  assert.match(withDoc,/<REFNUM>0000123-A&amp;<\/REFNUM>/);assert.match(withDoc,/Lote: 0012/);
  assert.equal(/<FITID>(.*?)<\/FITID>/.exec(plain)[1],/<FITID>(.*?)<\/FITID>/.exec(withDoc)[1]);
  const long='A'.repeat(40);const withLongDoc=await createOfx(account,[{...row,documentId:long}]);
  assert.doesNotMatch(withLongDoc,/<REFNUM>/);assert.ok(withLongDoc.includes(`DOC: ${long}`));
  const withBlank=await createOfx(account,[{...row,documentId:' ',lotId:''}]);assert.doesNotMatch(withBlank,/<REFNUM>|Lote:/);
});
test('line segmentation identifies synthetic rows without sending any images', () => {
  const width = 300, height = 80; const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const top of [10, 45]) for (let y = top; y < top + 12; y++) for (let x = 20; x < 180; x++) { const p = (y * width + x) * 4; data[p] = data[p + 1] = data[p + 2] = 0; }
  const lines = segmentPrintedLines({ data, width, height });
  assert.equal(lines.length, 2); assert.ok(lines[0].y < lines[1].y);
});
