import type { FiscalModule } from '@/types/fiscal';

export function detectFiscalDocument(doc: Document): FiscalModule {
  if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('XML inválido ou corrompido.');

  const invoices = Array.from(doc.getElementsByTagNameNS('*', 'infNFe'));
  const communications = Array.from(doc.getElementsByTagNameNS('*', 'infNFCom'));
  const services = Array.from(doc.getElementsByTagName('*')).filter(element => element.localName.toLowerCase() === 'infnfse');
  const count = invoices.length + communications.length + services.length;

  if (count > 1) throw new Error('Há mais de uma nota neste XML. Envie um XML por nota fiscal.');
  if (!count) throw new Error('Tipo de nota não reconhecido. XMLs de eventos, lotes de RPS e outros documentos não entram no resumo.');

  if (services.length) {
    const fiscal = services[0];
    const nodes = Array.from(fiscal.getElementsByTagName('*'));
    if (nodes.some(node => node.localName.toLowerCase() === 'servico')) return 'nfse';
    throw new Error('Layout de NFS-e não suportado. Use um XML com o grupo de serviço no padrão municipal compatível.');
  }

  const fiscal = invoices[0] ?? communications[0];
  const ide = Array.from(fiscal.children).find(node => node.localName === 'ide');
  const model = Array.from(ide?.children ?? []).find(node => node.localName === 'mod')?.textContent?.trim();
  if (invoices.length && model === '55') return 'nfe';
  if (invoices.length && model === '65') return 'nfce';
  if (communications.length && model === '62') return 'nfcom';
  throw new Error('O modelo informado no XML não corresponde a NF-e (55), NFC-e (65) ou NFCom (62).');
}
