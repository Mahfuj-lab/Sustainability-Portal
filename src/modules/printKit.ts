// Shared corporate print layout for the Human Resource reports (Summary, Total Manpower, Gate pass Report):
// Epyllion logo on the left, unit name + factory address centred, report title / date on the right, and a Prepared / Checked / Approved footer.
export interface PrintBrand { unitName: string; unitAddress?: string; logoUrl?: string }

export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export const CORPORATE_CSS = `
.ch{display:grid;grid-template-columns:150px 1fr 220px;align-items:center;gap:10px;border-bottom:3px solid #059669;padding-bottom:8px;margin-bottom:10px}
.ch .lg img{max-height:54px;max-width:140px;object-fit:contain}.ch .un{text-align:center}
.ch .un b{display:block;font-size:17px;color:#064e3b}.ch .un span{font-size:10.5px;color:#475569}
.ch .rt{text-align:right;font-size:10.5px;color:#334155;line-height:1.5}.ch .rt b{display:block;font-size:13px;color:#064e3b}
.sig{display:grid;grid-template-columns:repeat(3,1fr);gap:48px;margin-top:46px;page-break-inside:avoid}
.sig div{border-top:1px solid #0f172a;padding-top:4px;text-align:center;font-size:11px;font-weight:600}
.cr{margin-top:14px;text-align:center;font-size:9px;color:#64748b}`;

export const corporateHeader = (b: PrintBrand, title: string, detail: string) => {
  const logo = b.logoUrl ? (/^(https?:|data:)/.test(b.logoUrl) ? b.logoUrl : `${window.location.origin}${b.logoUrl.startsWith('/') ? '' : '/'}${b.logoUrl}`) : '';
  return `<div class="ch"><div class="lg">${logo ? `<img src="${esc(logo)}" alt="Epyllion Group" onerror="this.style.display='none'">` : ''}</div>
<div class="un"><b>${esc(b.unitName)}</b><span>${esc(b.unitAddress || '')}</span></div>
<div class="rt"><b>${esc(title)}</b>${esc(detail)}</div></div>`;
};

export const signatureFooter = () => `<div class="sig"><div>Prepared By</div><div>Checked By</div><div>Approved By</div></div>
<div class="cr">Designed &amp; Developed by Md. Mahfuj Rahman Rasel • Printed ${esc(new Date().toLocaleString())}</div>`;

/** Opens the print window; returns false when the browser blocked the pop-up. */
export const openPrintWindow = (html: string): boolean => {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
};

export const PRINT_TRIGGER = `<script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print();},300);});</script>`;
