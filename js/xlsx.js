/* =========================================================
   PEMBUAT FILE EXCEL (.xlsx) SEDERHANA — tanpa pustaka luar
   Menghasilkan paket OOXML (ZIP tanpa kompresi + XML) yang bisa
   dibuka di Excel, LibreOffice, dan Google Sheets.
   Dipakai untuk ekspor riwayat di panel admin.

   buatXlsx([
     {
       nama:    "Nama Sheet",                 // maks. 31 karakter
       lebar:   [6, 20, ...],                 // lebar tiap kolom
       baris:   [[sel, sel, ...], ...],       // baris pertama = judul kolom
       tinggi:  { 0: 28 },                    // (opsional) tinggi baris (indeks 0) dalam pt
       bekukan: { kolom: 2, baris: 1 },       // (opsional) panel beku
       filter:  true,                         // (opsional) filter pada baris pertama
       muatLebar: false,                      // (opsional) jangan paksa muat satu halaman saat dicetak (untuk sheet lebar)
     }, ...
   ])  →  Blob

   sel: string | number | Date | null | { v: nilai, s: gaya }
   gaya s: { bold, italic, color, size, fill, numFmt, h, v, wrap, border }
           color/fill = hex tanpa "#" (mis. "6D5DFC")
           h = left|center|right, v = top|center|bottom
   ========================================================= */
const buatXlsx = (() => {
  const enc = new TextEncoder();

  /* ---------- ZIP (tanpa kompresi) ---------- */
  const tabelCrc = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (buf) => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = tabelCrc[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };

  function zip(files) {
    const d = new Date();
    const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const bagian = [], pusat = [];
    let offset = 0;
    for (const f of files) {
      const nama = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, nama.length, true); lh.setUint16(28, 0, true);
      bagian.push(new Uint8Array(lh.buffer), nama, data);

      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, nama.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      pusat.push(new Uint8Array(ch.buffer), nama);
      offset += 30 + nama.length + data.length;
    }
    const ukuranPusat = pusat.reduce((a, p) => a + p.length, 0);
    const akhir = new DataView(new ArrayBuffer(22));
    akhir.setUint32(0, 0x06054b50, true); akhir.setUint16(4, 0, true); akhir.setUint16(6, 0, true);
    akhir.setUint16(8, files.length, true); akhir.setUint16(10, files.length, true);
    akhir.setUint32(12, ukuranPusat, true); akhir.setUint32(16, offset, true); akhir.setUint16(20, 0, true);
    return new Blob([...bagian, ...pusat, new Uint8Array(akhir.buffer)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }

  /* ---------- Bantuan XML ---------- */
  const esc = (t) => String(t)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const huruf = (i) => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
  const namaSheet = (n) => String(n).replace(/[\[\]:*?\/\\']/g, " ").trim().slice(0, 31) || "Sheet";
  const serial = (d) => Math.round(((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569) * 1e6) / 1e6;
  const FORMAT_BAWAAN = { "0.00": 2, "0%": 9, "0.00%": 10 };

  return function buatXlsx(sheets) {
    /* ----- registri gaya ----- */
    const fonts = ['<font><sz val="10"/><name val="Arial"/><family val="2"/></font>'];
    const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    const borders = [
      "<border><left/><right/><top/><bottom/><diagonal/></border>",
      '<border><left style="thin"><color rgb="FFD9D6EC"/></left><right style="thin"><color rgb="FFD9D6EC"/></right>' +
        '<top style="thin"><color rgb="FFD9D6EC"/></top><bottom style="thin"><color rgb="FFD9D6EC"/></bottom><diagonal/></border>',
    ];
    const numFmts = [];
    const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    const peta = { font: new Map(), fill: new Map(), fmt: new Map(), xf: new Map() };
    const daftar = (map, list, kunci, xml) => { if (!map.has(kunci)) { map.set(kunci, list.length); list.push(xml); } return map.get(kunci); };

    function gaya(s) {
      if (!s) return 0;
      const fontKey = [!!s.bold, !!s.italic, s.color || "", s.size || 10].join("|");
      const fontId = fontKey === "false|false||10" ? 0 : daftar(peta.font, fonts, fontKey,
        `<font>${s.bold ? "<b/>" : ""}${s.italic ? "<i/>" : ""}<sz val="${s.size || 10}"/>${s.color ? `<color rgb="FF${s.color}"/>` : ""}<name val="Arial"/><family val="2"/></font>`);
      const fillId = s.fill ? daftar(peta.fill, fills, s.fill,
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      let fmtId = 0;
      if (s.numFmt) {
        if (FORMAT_BAWAAN[s.numFmt] !== undefined) fmtId = FORMAT_BAWAAN[s.numFmt];
        else {
          if (!peta.fmt.has(s.numFmt)) { peta.fmt.set(s.numFmt, 164 + numFmts.length); numFmts.push(s.numFmt); }
          fmtId = peta.fmt.get(s.numFmt);
        }
      }
      const borderId = s.border ? 1 : 0;
      const rata = s.h || s.v || s.wrap;
      const kunci = [fontId, fillId, fmtId, borderId, s.h || "", s.v || "", s.wrap ? 1 : 0].join("|");
      if (peta.xf.has(kunci)) return peta.xf.get(kunci);
      const attr = `numFmtId="${fmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"` +
        `${fmtId ? ' applyNumberFormat="1"' : ""}${fontId ? ' applyFont="1"' : ""}${fillId ? ' applyFill="1"' : ""}` +
        `${borderId ? ' applyBorder="1"' : ""}${rata ? ' applyAlignment="1"' : ""}`;
      const xml = rata
        ? `<xf ${attr}><alignment${s.h ? ` horizontal="${s.h}"` : ""}${s.v ? ` vertical="${s.v}"` : ""}${s.wrap ? ' wrapText="1"' : ""}/></xf>`
        : `<xf ${attr}/>`;
      xfs.push(xml);
      peta.xf.set(kunci, xfs.length - 1);
      return xfs.length - 1;
    }

    /* ----- sel ----- */
    function sel(ref, isi) {
      let v = isi, s = 0;
      if (isi !== null && typeof isi === "object" && !(isi instanceof Date)) { v = isi.v; s = gaya(isi.s); }
      const sa = s ? ` s="${s}"` : "";
      if (v === null || v === undefined || v === "") return s ? `<c r="${ref}"${sa}/>` : "";
      if (v instanceof Date) return isNaN(v) ? "" : `<c r="${ref}"${sa}><v>${serial(v)}</v></c>`;
      if (typeof v === "number") return isFinite(v) ? `<c r="${ref}"${sa}><v>${v}</v></c>` : "";
      return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }

    /* ----- sheet ----- */
    const info = sheets.map((sh) => {
      const nBaris = Math.max(sh.baris.length, 1);
      let nKolom = 1;
      for (const b of sh.baris) if (b.length > nKolom) nKolom = b.length;
      return { nama: namaSheet(sh.nama), nBaris, nKolom, akhir: `${huruf(nKolom - 1)}${nBaris}` };
    });

    function xmlSheet(sh, i) {
      const { nKolom, nBaris, akhir } = info[i];
      let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        (sh.muatLebar === false ? "" : '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>') +
        `<dimension ref="A1:${akhir}"/>` +
        `<sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ""}>`;
      const bk = sh.bekukan;
      if (bk && (bk.kolom || bk.baris)) {
        const xs = bk.kolom || 0, ys = bk.baris || 0, tl = `${huruf(xs)}${ys + 1}`;
        const panel = xs && ys ? "bottomRight" : ys ? "bottomLeft" : "topRight";
        x += `<pane${xs ? ` xSplit="${xs}"` : ""}${ys ? ` ySplit="${ys}"` : ""} topLeftCell="${tl}" activePane="${panel}" state="frozen"/>`;
        x += xs && ys
          ? `<selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="${tl}" sqref="${tl}"/>`
          : `<selection pane="${panel}" activeCell="${tl}" sqref="${tl}"/>`;
      }
      x += '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>';
      if (sh.lebar && sh.lebar.length) {
        x += "<cols>" + sh.lebar.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join("") + "</cols>";
      }
      x += "<sheetData>";
      sh.baris.forEach((b, r) => {
        const ht = sh.tinggi && sh.tinggi[r];
        x += `<row r="${r + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ""}>`;
        b.forEach((isi, k) => { x += sel(`${huruf(k)}${r + 1}`, isi); });
        x += "</row>";
      });
      x += "</sheetData>";
      if (sh.filter) x += `<autoFilter ref="A1:${huruf(nKolom - 1)}${nBaris}"/>`;
      x += '<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' +
        (sh.muatLebar === false ? '<pageSetup orientation="landscape"/>' : '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>') + "</worksheet>";
      return x;
    }

    const sheetXml = sheets.map(xmlSheet);          // harus dijalankan lebih dulu: mengisi registri gaya

    /* ----- styles.xml ----- */
    const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (numFmts.length ? `<numFmts count="${numFmts.length}">${numFmts.map((c, k) => `<numFmt numFmtId="${164 + k}" formatCode="${esc(c)}"/>`).join("")}</numFmts>` : "") +
      `<fonts count="${fonts.length}">${fonts.join("")}</fonts>` +
      `<fills count="${fills.length}">${fills.join("")}</fills>` +
      `<borders count="${borders.length}">${borders.join("")}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

    /* ----- workbook & relasi ----- */
    const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const namaDefinisi = sheets.map((sh, i) => (sh.filter
      ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(info[i].nama)}'!$A$1:$${huruf(info[i].nKolom - 1)}$${info[i].nBaris}</definedName>` : "")).join("");
    const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}">` +
      '<bookViews><workbookView activeTab="0"/></bookViews>' +
      `<sheets>${sheets.map((_, i) => `<sheet name="${esc(info[i].nama)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
      (namaDefinisi ? `<definedNames>${namaDefinisi}</definedNames>` : "") + "</workbook>";
    const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`;
    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';

    return zip([
      { name: "[Content_Types].xml", text: contentTypes },
      { name: "_rels/.rels", text: rootRels },
      { name: "xl/workbook.xml", text: workbookXml },
      { name: "xl/_rels/workbook.xml.rels", text: workbookRels },
      { name: "xl/styles.xml", text: stylesXml },
      ...sheetXml.map((t, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: t })),
    ]);
  };
})();
