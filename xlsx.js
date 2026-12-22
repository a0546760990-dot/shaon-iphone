// יוצר קובץ Excel (xlsx) בלי ספריות. sheets: [{name, widths, rows:[[ערך | {h:שעות}]]}]
window.makeXlsx = function (sheets) {
  const enc = new TextEncoder(), T = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const x = s => String(s).replace(/[\u0000-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/', NS = M + 'spreadsheetml/2006/main';
  const cell = (v, r, c) => { const a = String.fromCharCode(65 + c) + (r + 1), hd = r === 0 ? ' s="1"' : '';
    if (v == null || v === '') return '';
    if (typeof v === 'object') return `<c r="${a}" s="2"><v>${v.h / 24}</v></c>`;
    if (typeof v === 'number') return `<c r="${a}"><v>${v}</v></c>`;
    return `<c r="${a}"${hd} t="inlineStr"><is><t>${x(v)}</t></is></c>`; };
  const f = {};
  f['[Content_Types].xml'] = `${H}<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const R = M + 'officeDocument/2006/relationships', P = `xmlns="${M}package/2006/relationships"`;
  f['_rels/.rels'] = `${H}<Relationships ${P}><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  f['xl/workbook.xml'] = `${H}<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="s${i + 1}"/>`).join('')}</sheets></workbook>`;
  f['xl/_rels/workbook.xml.rels'] = `${H}<Relationships ${P}>${sheets.map((_, i) => `<Relationship Id="s${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="st" Type="${R}/styles" Target="styles.xml"/></Relationships>`;
  f['xl/styles.xml'] = `${H}<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  sheets.forEach((s, i) => { f[`xl/worksheets/sheet${i + 1}.xml`] = `${H}<worksheet xmlns="${NS}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, n) => `<row r="${n + 1}">${r.map((v, c) => cell(v, n, c)).join('')}</row>`).join('')}</sheetData></worksheet>`; });
  const out = [], cen = []; let off = 0;
  const hdr = (sig, a) => { const b = new DataView(new ArrayBuffer(a.reduce((n, q) => n + q[0], 4))); b.setUint32(0, sig, true); let p = 4; for (const [n, v] of a) { n === 2 ? b.setUint16(p, v, true) : b.setUint32(p, v, true); p += n; } return new Uint8Array(b.buffer); };
  for (const n in f) { const nm = enc.encode(n), d = enc.encode(f[n]), c = crc(d), core = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 0x21], [4, c], [4, d.length], [4, d.length], [2, nm.length], [2, 0]];
    out.push(hdr(0x04034b50, core), nm, d);
    cen.push(hdr(0x02014b50, [[2, 20], ...core, [2, 0], [2, 0], [2, 0], [4, 0], [4, off]]), nm); off += 30 + nm.length + d.length; }
  const cl = cen.reduce((n, b) => n + b.length, 0), k = Object.keys(f).length;
  const all = [...out, ...cen, hdr(0x06054b50, [[2, 0], [2, 0], [2, k], [2, k], [4, cl], [4, off], [2, 0]])];
  let bin = ''; for (const b of all) for (const v of b) bin += String.fromCharCode(v);
  return btoa(bin);
};
