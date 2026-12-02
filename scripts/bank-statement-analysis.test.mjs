import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStatement} from '../src/services/banking/statement-analysis.ts';
import {moneyTokens} from '../src/services/banking/statement-values.ts';
import {statementMetadata} from '../src/services/banking/statement-metadata.ts';

// Fixtures are invented. They contain no text or amounts copied from customers.
const line=(y,parts,source='native',page=1)=>({y,page,source,parts:parts.map(([x,text])=>({x,text,width:text.length*4}))});
const makeDoc=lines=>({lines,text:lines.map(l=>l.parts.map(p=>p.text).join(' ')).join('\n')});
const header=line(0,[[0,'Data'],[100,'Histórico'],[260,'Documento'],[340,'Crédito'],[430,'Débito'],[540,'Saldo']]);
const table=()=>[
  header,line(20,[[0,'01/12/2026'],[100,'Saldo anterior'],[540,'100,00']]),
  line(40,[[0,'02/12/2026'],[100,'Recebimento'],[340,'50,00'],[540,'150,00']]),
  line(60,[[0,'02/12/2026'],[100,'Parcela de crédito'],[430,'-20,00'],[540,'130,00']]),
];

test('signs include currency prefixes, parenthesized suffixes, trailing minus and conflicts',()=>{
  for(const text of ['-R$ 10,00','R$ -10,00','10,00 (-)','(10,00)','10,00 D','10,00-']) assert.equal(moneyTokens(text)[0].direction,'debit');
  for(const text of ['+R$ 10,00','10,00 (+)','10,00 C']) assert.equal(moneyTokens(text)[0].direction,'credit');
  assert.equal(moneyTokens('-10,00 (+)')[0].conflict,true);
  assert.equal(moneyTokens('10,00%').length,0);
});
test('credit/debit columns override misleading history words, and actual balances reconcile',()=>{
  const result=analyzeStatement(makeDoc(table()),2026);
  assert.equal(result.rows.length,2);assert.deepEqual(result.rows.map(r=>r.direction),['credit','debit']);
  assert.equal(result.rows[1].description,'Parcela de crédito');
  assert.equal(result.check.status,'matched');assert.ok(result.rows.every(r=>r.confirmed));
  assert.equal(result.account.closingBalance,'130,00');
});
test('missing same-group dates and wrapped descriptions do not discard transactions',()=>{
  const rows=table();rows[3]=line(60,[[100,'Pagamento'],[430,'-20,00'],[540,'130,00']]);
  rows.splice(3,0,line(53,[[100,'Histórico complementar']]));
  const result=analyzeStatement(makeDoc(rows),2026);
  assert.equal(result.rows.length,2);assert.equal(result.rows[1].date,'2026-12-02');
  assert.match(result.rows[1].description,/Histórico complementar/);
});
test('balance mismatch never auto-confirms or changes a sign to force the ledger',()=>{
  const rows=table();rows[3]=line(60,[[0,'02/12/2026'],[100,'Parcela'],[430,'-20,00'],[540,'135,00']]);
  const result=analyzeStatement(makeDoc(rows),2026);
  assert.equal(result.check.status,'mismatch');assert.ok(result.rows.every(r=>!r.confirmed&&!r.automatic));
  assert.equal(result.rows[1].direction,'debit');
});
test('OCR rows require human review even if their printed balances happen to agree',()=>{
  const result=analyzeStatement(makeDoc(table().map(l=>({...l,source:'ocr'}))),2026);
  assert.equal(result.check.status,'matched');assert.ok(result.rows.every(r=>!r.confirmed&&!r.automatic));
});
test('newest-first ledgers reconcile in reverse order without inverting credit/debit',()=>{
  const rows=[line(0,[[0,'Data'],[100,'Histórico'],[250,'Documento'],[430,'Valor'],[540,'Saldo']]),
    line(20,[[0,'03/12/2026'],[100,'Entrada'],[430,'50,00'],[540,'130,00']]),
    line(40,[[0,'02/12/2026'],[100,'Saída'],[430,'-20,00'],[540,'80,00']])];
  const result=analyzeStatement(makeDoc(rows),2026);
  assert.equal(result.check.status,'partial');assert.equal(result.check.checked,1);assert.equal(result.check.failed,0);
  assert.equal(result.account.closingBalance,'130,00');assert.equal(result.account.balanceDate,'2026-12-03');
  assert.deepEqual(result.rows.map(r=>r.direction),['credit','debit']);assert.ok(result.rows.every(r=>!r.confirmed));
});
test('mobile cards attach written dates, currency signs and multi-line history',()=>{
  const rows=[line(0,[[10,'02 de dezembro de 2026, quarta-feira']]),line(15,[[85,'Recebimento']]),line(18,[[260,'R$ 75,00']]),
    line(40,[[85,'Pagamento']]),line(43,[[260,'-R$ 25,00']]),line(70,[[35,'Saldo do dia'],[260,'R$ 150,00']]),
    line(90,[[35,'Saldo Anterior'],[260,'R$ 100,00']])];
  const result=analyzeStatement(makeDoc(rows),2026);
  assert.equal(result.rows.length,2);assert.equal(result.rows[1].direction,'debit');
  assert.equal(result.check.status,'matched');assert.ok(result.rows.every(r=>r.confirmed));
});
test('issuer metadata excludes a Pix counterparty CNPJ and does not guess unknown banks',()=>{
  const metadata=statementMetadata('Cliente: Empresa fictícia\nAgência: 0001 Conta: 12345-6\nData Histórico Documento Valor\n02/12/2026 PIX CNPJ: 11.222.333/0001-81 10,00');
  assert.equal(metadata.account.accountId,'12345-6');assert.equal(metadata.account.branchId,'0001');
  assert.equal(metadata.account.holderName,'Empresa fictícia');assert.equal(metadata.account.holderTaxId,undefined);assert.equal(metadata.account.bankId,undefined);
  assert.equal(statementMetadata('CNPJ: 11.222.333/0001-81\nAgência | Conta\n0001 | 12345-6\nData Histórico Valor','extrato_Bradesco.pdf').account.bankId,'237');
});
test('a stated header period never silently filters posted transactions in the PDF',()=>{
  const rows=table();rows.unshift(line(-20,[[0,'Período: 01/11/2026 a 30/11/2026']]));
  assert.equal(analyzeStatement(makeDoc(rows),2026).rows.length,2);
});
test('a year inferred only from the default reference is never auto-confirmed',()=>{
  const rows=table().map(l=>({...l,parts:l.parts.map(p=>({...p,text:p.text.replace(/\/2026/g,'')}))}));
  const result=analyzeStatement(makeDoc(rows),2026);
  assert.ok(result.rows.every(row=>!row.confirmed&&!row.automatic));
  assert.ok(result.rows.every(row=>/Ano/.test(row.warning)));
});
test('unreconciled offsetting transactions after the last balance do not count as fully verified',()=>{
  const rows=table();
  rows.push(line(80,[[0,'03/12/2026'],[100,'Entrada sem saldo'],[340,'20,00']]),line(100,[[0,'03/12/2026'],[100,'Saída sem saldo'],[430,'-20,00']]));
  const result=analyzeStatement(makeDoc(rows),2026);
  assert.equal(result.check.status,'partial');assert.ok(result.rows.every(row=>!row.confirmed));
});
test('document aliases preserve identifiers and leading zeros, while blank cells stay blank',()=>{
  for(const alias of ['DOC','Doc.','Dcto.','Docto','Documento']) {
    const lines=table();lines[0]=line(0,[[0,'Data'],[100,'Histórico'],[260,alias],[340,'Crédito'],[430,'Débito'],[540,'Saldo']]);
    lines[2].parts.push({x:260,text:'0000123-A',width:36});
    const result=analyzeStatement(makeDoc(lines),2026);
    assert.equal(result.rows[0].documentId,'0000123-A');assert.equal(result.rows[1].documentId,'');
    assert.equal(result.check.status,'matched');
  }
});
test('batch and document columns remain separate; a batch is never invented as a document',()=>{
  const head=line(0,[[0,'Dia'],[85,'Lote'],[150,'Documento'],[270,'Histórico'],[540,'Valor']]);
  const lines=[head,line(20,[[0,'02/12/2026'],[85,'0012'],[150,'000004567890'],[270,'Pagamento'],[540,'10,00 (-)']])];
  const result=analyzeStatement(makeDoc(lines),2026);
  assert.equal(result.rows[0].lotId,'0012');assert.equal(result.rows[0].documentId,'000004567890');
  lines[0]=line(0,[[0,'Dia'],[85,'Lote'],[270,'Histórico'],[540,'Valor']]);lines[1].parts=lines[1].parts.filter(part=>part.x!==150);
  const batchOnly=analyzeStatement(makeDoc(lines),2026).rows[0];
  assert.equal(batchOnly.lotId,'0012');assert.equal(batchOnly.documentId,undefined);
});
test('one Lote/Documento column preserves its original combined reference',()=>{
  const lines=table();lines[0]=line(0,[[0,'Data'],[100,'Histórico'],[240,'Lote/Documento'],[350,'Crédito'],[430,'Débito'],[540,'Saldo']]);
  lines[2].parts.push({x:240,text:'0012/000045',width:40});
  const result=analyzeStatement(makeDoc(lines),2026);
  assert.equal(result.rows[0].documentId,'0012/000045');assert.equal(result.rows[0].lotId,undefined);
});
test('an absent document column never borrows a history number, account, CPF or CNPJ',()=>{
  const lines=table();lines[0]=line(0,[[0,'Data'],[100,'Histórico'],[340,'Crédito'],[430,'Débito'],[540,'Saldo']]);
  lines[2].parts[1].text='PIX 11222333000181';
  const result=analyzeStatement(makeDoc(lines),2026);
  assert.ok(result.rows.every(row=>row.documentId===undefined));
});
