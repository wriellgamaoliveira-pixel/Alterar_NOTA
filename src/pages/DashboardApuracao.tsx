import ReportHeading from '@/components/shared/ReportHeading';
import { useMemo } from 'react';
import { useBK } from '@/context/BKContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import ReportGrid from '@/components/shared/ReportGrid';

export default function DashboardApuracao() {
  const { documents } = useBK();
  const rows = useMemo(() => {
    const grouped = new Map<string, { company: string; period: string; invoices: number; outputs: number; products: number; icms: number; ipi: number; pis: number; cofins: number; other: number }>();
    documents.filter((document) => document.fiscalStatus !== 'cancelada').forEach((document) => {
      const month = document.issueDate.slice(0, 7);
      const key = `${document.issuerTaxId}|${month}`;
      const current = grouped.get(key) || { company: document.issuerName, period: month, invoices: 0, outputs: 0, products: 0, icms: 0, ipi: 0, pis: 0, cofins: 0, other: 0 };
      current.invoices += 1; current.outputs += document.invoiceValue; current.products += document.productsValue;
      current.icms += document.icmsValue; current.ipi += document.ipiValue; current.pis += document.pisValue;
      current.cofins += document.cofinsValue; current.other += document.otherValue;
      grouped.set(key, current);
    });
    return [...grouped.values()].sort((a, b) => b.period.localeCompare(a.period) || a.company.localeCompare(b.company));
  }, [documents]);

  return <div className="space-y-6 p-6">
    <div><ReportHeading title={<> Dashboard de Apuração </>}>
            <p className="text-sm text-slate-400">Calculado automaticamente com as NF-e da base central; notas canceladas são desconsideradas.</p></ReportHeading></div>
    <Card><CardHeader><CardTitle>Resultado da Apuração</CardTitle></CardHeader><CardContent>
      <ReportGrid report="apuracao" title="Resultado da Apuração"
        rows={rows.map((row, index) => ({ ...row, gridId: index }))} rowKey={row => row.gridId}
        emptyMessage="Importe as NF-e uma única vez no BK para preencher a apuração." columns={[
          { id: 'company', label: 'Empresa', value: row => row.company, width: 260 },
          { id: 'period', label: 'Competência', value: row => row.period ? row.period + '-01' : undefined, kind: 'date',
            format: value => value ? String(value).slice(5, 7) + '/' + String(value).slice(0, 4) : '—' },
          { id: 'invoices', label: 'Notas', value: row => row.invoices, kind: 'number', aggregate: 'sum' },
          { id: 'outputs', label: 'Saídas', value: row => row.outputs, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'products', label: 'Produtos', value: row => row.products, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'icms', label: 'ICMS', value: row => row.icms, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'ipi', label: 'IPI', value: row => row.ipi, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'pis', label: 'PIS', value: row => row.pis, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'cofins', label: 'COFINS', value: row => row.cofins, kind: 'currency', aggregate: 'sum', width: 175 },
          { id: 'other', label: 'Outros', value: row => row.other, kind: 'currency', aggregate: 'sum', width: 175 },
        ]} />
    </CardContent></Card>
  </div>;
}
