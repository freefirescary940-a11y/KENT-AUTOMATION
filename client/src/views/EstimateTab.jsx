import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Plus, Trash2, Printer, MessageCircle, Eye, Search, FileDown } from 'lucide-react';
import { Card, CardHeader, CardContent, Button, Input, Select, Textarea, Modal, Pagination } from '@/components/ui';
import { R, num, today } from '@/lib/utils';
import { downloadEstimatePdf } from '@/lib/pdf';

export default function EstimateTab({ state, adminOn, api, reload, toast, confirmDialog }) {
  const { items, estimates: ests } = state;
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pickId, setPickId] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [lines, setLines] = useState([]);
  const [other, setOther] = useState('');
  const [discount, setDiscount] = useState('');
  const [notes, setNotes] = useState('');
  const [viewEst, setViewEst] = useState(null);
  const [busy, setBusy] = useState(false);

  const [estQ, setEstQ] = useState('');
  const [debQ, setDebQ] = useState('');
  const [pg, setPg] = useState(1);
  const [lim, setLim] = useState(10);
  const [pgLoading, setPgLoading] = useState(false);
  const [estPage, setEstPage] = useState({ items: [], total: 0, page: 1, totalPages: 1 });

  useEffect(() => {
    const t = setTimeout(() => { setDebQ(estQ); setPg(1); }, 250);
    return () => clearTimeout(t);
  }, [estQ]);

  const fetchEsts = useCallback(async () => {
    setPgLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(pg), limit: String(lim), q: debQ });
      const res = await api('GET', '/api/estimates/page?' + qs.toString());
      setEstPage(res);
    } catch (e) {} finally { setPgLoading(false); }
  }, [api, pg, lim, debQ]);

  useEffect(() => { fetchEsts(); }, [fetchEsts, ests.length]);

  const addLine = () => {
    const it = items.find((i) => i.id === pickId);
    const q = Math.max(1, Math.floor(num(pickQty)));
    if (!it) return toast('Select an item', 'error');
    if (!it.hsn || !it.partCode) return toast(`Add HSN & Part code for ${it.name} in Setup first`, 'error');
    setLines((prev) => {
      const ex = prev.find((l) => l.itemId === it.id);
      if (ex) return prev.map((l) => l.itemId === it.id ? { ...l, qty: l.qty + q } : l);
      return [...prev, { itemId: it.id, name: it.name, price: it.price, hsn: it.hsn, partCode: it.partCode, qty: q }];
    });
    setPickId('');
    setPickQty('1');
  };

  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0) + Math.max(0, num(other));
  const disc = Math.min(Math.max(0, num(discount)), subtotal);
  const total = subtotal - disc;

  const saveEstimate = async () => {
    if (!customer.trim()) return toast('Enter customer name', 'error');
    if (!subtotal) return toast('Add at least one item or service charge', 'error');
    setBusy(true);
    try {
      const res = await api('POST', '/api/estimates', {
        date: today(),
        customer: customer.trim(),
        phone: phone.trim(),
        address: address.trim(),
        lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty })),
        other: Math.max(0, num(other)),
        discount: disc,
        notes: notes.trim()
      });
      setCustomer(''); setPhone(''); setAddress(''); setLines([]); setOther(''); setDiscount(''); setNotes('');
      toast('Estimate saved', 'success');
      await reload();
      if (res.id) {
        const fresh = (state.estimates || []).find((x) => x.id === res.id);
        if (fresh) setViewEst(fresh);
      }
    } catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const deleteEstimate = async (id) => {
    const ok = await confirmDialog({ title: 'Delete Estimate?', message: 'This estimate will be permanently removed.', danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      await api('DELETE', `/api/estimates/${id}`);
      setViewEst(null);
      toast('Estimate deleted', 'success');
      await reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const shareWa = (x) => {
    const tx = `*Kent Service – Estimate ${x.no}*\nCustomer: ${x.customer}\n` +
      (x.lines || []).map((l) => `${l.name} x${l.qty} = ${R(l.qty * l.price)}`).join('\n') +
      (x.other ? `\nService charge: ${R(x.other)}` : '') +
      (x.discount ? `\nDiscount: -${R(x.discount)}` : '') +
      `\n*Total: ${R(x.total)}*`;
    let ph = String(x.phone || '').replace(/\D/g, '');
    if (ph.length === 10) ph = '91' + ph;
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(tx)}`, '_blank');
  };

  return (
    <div className="space-y-5">
      {adminOn && (
        <Card>
          <CardHeader icon={FileText} title="New Customer Estimate / Quotation" subtitle="Prices include 18% GST" />
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Customer Name *" value={customer} onChange={(e) => setCustomer(e.target.value)} />
              <Input label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">Add Spares / Items</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="w-full sm:flex-1 min-w-0">
                  <Select value={pickId} onChange={(e) => setPickId(e.target.value)}>
                    <option value="">▼ Select item…</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.name} – {R(i.price)}</option>)}
                  </Select>
                </div>
                <div className="flex gap-2">
                  <input type="number" min={1} value={pickQty} onChange={(e) => setPickQty(e.target.value)} className="h-11 sm:h-10 w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-base sm:text-sm" />
                  <Button variant="secondary" className="flex-1 sm:flex-none h-11 sm:h-10" onClick={addLine}><Plus className="h-4 w-4" /> Add</Button>
                </div>
              </div>
              {lines.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {lines.map((l) => (
                    <div key={l.itemId} className="flex items-center justify-between px-3 py-2 text-sm">
                      <span><b>{l.name}</b> × {l.qty} <span className="text-xs text-slate-400">({R(l.price)} ea)</span></span>
                      <div className="flex items-center gap-3">
                        <span className="font-bold">{R(l.qty * l.price)}</span>
                        <Button size="sm" variant="danger" onClick={() => setLines((p) => p.filter((x) => x.itemId !== l.itemId))}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Service / Other Charge (₹)" type="number" min={0} value={other} onChange={(e) => setOther(e.target.value)} />
              <Input label="Discount (₹)" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
            <Textarea label="Notes / Validity" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />

            <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-3">
              <span className="text-sm font-bold text-slate-600 dark:text-slate-400">ESTIMATE TOTAL</span>
              <span className="text-xl font-extrabold text-blue-600 dark:text-blue-400">{R(total)}</span>
            </div>

            <Button className="w-full" onClick={saveEstimate} disabled={busy}>{busy ? 'Saving…' : 'Save Estimate'}</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader icon={FileText} title={`Saved Estimates (${estPage.total})`} subtitle="Server-paginated quotations" />
        <CardContent className="space-y-4">
          <div className="relative">
            <Input placeholder="Search estimate #, customer name or phone…" value={estQ} onChange={(e) => setEstQ(e.target.value)} className="pl-9" />
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          </div>
          <div className={`divide-y divide-slate-100 dark:divide-slate-800 transition-opacity ${pgLoading ? 'opacity-60' : ''}`}>
            {estPage.items.length ? estPage.items.map((x) => (
              <div key={x.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{x.no} · {x.customer}</div>
                  <div className="text-xs text-slate-500">{x.date} {x.phone && `· ${x.phone}`}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold tabular-nums">{R(x.total)}</span>
                  <Button size="sm" variant="primary" onClick={() => { downloadEstimatePdf(x); toast(`Downloaded Estimate-${x.no}.pdf`, 'success'); }}><FileDown className="h-3.5 w-3.5" /> PDF</Button>
                  <Button size="sm" variant="outline" onClick={() => setViewEst(x)}><Eye className="h-3.5 w-3.5" /> View</Button>
                </div>
              </div>
            )) : <p className="py-5 text-center text-sm text-slate-500">No estimates found.</p>}
          </div>
          <Pagination
            page={estPage.page}
            totalPages={estPage.totalPages}
            total={estPage.total}
            limit={lim}
            loading={pgLoading}
            onPage={(p) => setPg(p)}
            onLimit={(l) => { setLim(l); setPg(1); }}
          />
        </CardContent>
      </Card>

      <Modal open={!!viewEst} onClose={() => setViewEst(null)} title={viewEst ? `Estimate ${viewEst.no}` : ''}>
        {viewEst && (
          <div className="space-y-4 text-sm">
            <div className="space-y-1">
              <div className="font-extrabold text-base">Sri Rajammathalli Services</div>
              <div className="text-xs text-slate-500">Date: {viewEst.date}</div>
              <div>Customer: <b>{viewEst.customer}</b></div>
              <div>Phone: {viewEst.phone || '-'} · Address: {viewEst.address || '-'}</div>
            </div>
            <table className="w-full border border-slate-200 dark:border-slate-700 text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 text-xs">
                  <th className="p-2 text-left">Item</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {(viewEst.lines || []).map((l, idx) => (
                  <tr key={idx}><td className="p-2">{l.name}</td><td className="p-2 text-right">{l.qty}</td><td className="p-2 text-right">{R(l.qty * l.price)}</td></tr>
                ))}
                {viewEst.other > 0 && <tr><td colSpan={2} className="p-2">Service Charge</td><td className="p-2 text-right">{R(viewEst.other)}</td></tr>}
                {viewEst.discount > 0 && <tr><td colSpan={2} className="p-2">Discount</td><td className="p-2 text-right">- {R(viewEst.discount)}</td></tr>}
                <tr className="font-extrabold bg-slate-50 dark:bg-slate-800"><td colSpan={2} className="p-2">TOTAL</td><td className="p-2 text-right">{R(viewEst.total)}</td></tr>
              </tbody>
            </table>
            {viewEst.notes && <p className="text-xs text-slate-500">Notes: {viewEst.notes}</p>}
            <div className="flex flex-wrap gap-2 no-print pt-2">
              <Button size="sm" variant="primary" onClick={() => { downloadEstimatePdf(viewEst); toast(`Downloaded Estimate-${viewEst.no}.pdf`, 'success'); }}><FileDown className="h-3.5 w-3.5" /> Download GST PDF</Button>
              <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print</Button>
              <Button size="sm" variant="success" onClick={() => shareWa(viewEst)}><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</Button>
              {adminOn && <Button size="sm" variant="danger" onClick={() => deleteEstimate(viewEst.id)}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
