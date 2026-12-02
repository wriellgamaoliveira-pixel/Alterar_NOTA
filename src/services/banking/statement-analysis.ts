import { parseStatement } from './statement-parser.ts';
import { parseStatementTable } from './statement-table.ts';
import { parseStatementCards } from './statement-cards.ts';
import { statementMetadata } from './statement-metadata.ts';
import type { StatementPdf } from './types';

export function analyzeStatement(document: StatementPdf, year: number, fileName = '') {
  parseStatement('',year);
  const metadata = statementMetadata(document.text, fileName);
  const inferredYear = Number((metadata.from || metadata.to || '').slice(0,4)) || year;
  const specialized = parseStatementTable(document.lines, inferredYear, metadata) || parseStatementCards(document.lines, inferredYear);
  if (specialized) return {...specialized,metadata,account:{...metadata.account,...specialized.account}};
  return {...parseStatement(document.text,year),account:metadata.account,metadata,layout:'Leitura genérica — conferência necessária',
    check:{status:'partial' as const,checked:0,failed:0,message:'Layout sem conciliação automática; confirme os campos e os sinais.'}};
}
