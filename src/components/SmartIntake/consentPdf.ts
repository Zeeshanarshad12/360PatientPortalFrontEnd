/**
 * Copied from Summit Connect (DQ_Patient_Access_Console lib/client/consent-pdf.ts) so the portal's Visit Intake files the
 * same signed PDF as the Tablet View; only the jsPDF import (the portal resolves jsPDF 1.x) and the logo differ. Keep the
 * two in step.
 *
 * Originally: the signed consent form as a PDF — ported from the patient portal (DQ_EHR_MYHEALTH_FRONTEND ehr.patientportal.next13
 * src/components/ConsentForms/components/ConsentFormViewer.tsx: generateFormattedPDF and its helpers), so a consent signed
 * on the Tablet View is filed to the patient's documents the same way the portal files one: the form's text with its
 * filled-in blanks and the signature (with "Signed By") on its signature line, a header (form title, logo / page number)
 * and footer on every page, the signing date. Drawn with jsPDF from the form's HTML (text, not a screenshot).
 * Changes from the portal: the console's logo; the form is { Title, SignedDate, SignedByName } (no Redux types); the
 * checkbox-field builders the portal's viewer uses are left out (this only reads HTML). Browser only.
 */

/** What the PDF needs about the form. */
export type ConsentPdfForm = { Title: string; SignedDate?: string; SignedByName?: string | null };

// ── sanitizeForPDF ────────────────────────────────────────────────────────
const sanitizeForPDF = (text: string): string =>
  text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x00-\xFF]/g, '');

// ── gapText — how wide a run of spaces is drawn: one space, or (a gap the form
// sets between fields: "Name: ____          Relationship: ____") as many spaces
// as it has, up to 12, so the fields on one line stay apart as on the form.
const gapText = (space: string): string => {
  const n = space.replace(/[\r\n\t]/g, ' ').length;
  return n >= 3 ? ' '.repeat(Math.min(n, 12)) : ' ';
};

// ── loadImageAsPngDataUrl — rasterizes an image (incl. SVG) via canvas so it
// can be embedded with jsPDF's addImage, which does not accept SVG directly.
// Encoded as JPEG on white (the page is white): jsPDF 1.x embeds a JPEG as it is, while a PNG is decoded and
// recompressed in JavaScript - seconds for a signature canvas or a phone photo, and the form may be drawn up to
// four times (the fit-to-fewer-pages passes). At most MAX_IMAGE_PX on its longer side (a signature is drawn at most
// 60 mm wide: ~250 dpi). `width` / `height` stay the image's own size, which sizes it on the page.
const MAX_IMAGE_PX = 600;
const loadImageAsPngDataUrl = (
  src: string
): Promise<{ dataUrl: string; width: number; height: number } | null> =>
  new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        resolve(null);
        return;
      }
      // An SVG (the logo) is drawn sharper than its tiny own size; anything large is scaled down.
      const scale = Math.min(MAX_IMAGE_PX / Math.max(width, height), 4);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.92), width, height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** Each image rasterized once per document, not again on every fit-to-fewer-pages pass. The logo is kept for the session. */
const logoCache: { promise?: ReturnType<typeof loadImageAsPngDataUrl> } = {};
function loadLogo() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  logoCache.promise ??= loadImageAsPngDataUrl(`${window.location.origin}/statics/Logo_PP.svg`);
  return logoCache.promise;
}

/** Loads jsPDF and the logo ahead of the first Save & Next on a consent, so filing doesn't wait for them. */
export function preloadConsentPdf(): void {
  if (typeof window === 'undefined') return;
  import('jspdf').catch(() => undefined);
  loadLogo();
}

const cleanHTMLForExport = (html: string, formTitle: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/_{10,}/g, '')
    // Inline styles stay: parseNode reads bold, italic, underline and text-align from them (a span can carry several, so
    // turning it into <strong> would lose the rest). Classes go — the PDF can't use them; headings and blank lines are
    // marked with data-block / data-spacer instead (components/patient-wizard/consent-body.tsx).
    .replace(/\s*class="[^"]*"/gi, '')
    .replace(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi, (match, tag, inner) => {
      const text = inner.replace(/<[^>]*>/g, '').trim();
      return text.toLowerCase() === formTitle.trim().toLowerCase() ? '' : match;
    });

// ── PDF paragraph model ───────────────────────────────────────────────────
interface PdfFieldMarker {
  /** 'blank': a fill-in field (the signed copy's <ins data-blank>) — a fixed width holding its value, or a line when left
   * empty, so the fields of rows like "Name: ___  Relationship: ___  Phone #: ___" line up whether filled in or not. */
  /** 'signature': a signature in the line of text, right after its label (an <img data-inline-signature>) — drawn small
   * (SIG_MAX_H tall) on the line instead of as a block of its own. */
  type: 'checkbox' | 'radio' | 'blank' | 'signature';
  checked: boolean;
  value?: string;
  /** signature: the image (PNG data URL once loaded) and its drawn size in mm. */
  src?: string;
  w?: number;
  h?: number;
}

/** An inline signature's largest drawn size (mm): about two lines of text tall. */
const SIG_MAX_H = 10;
const SIG_MAX_W = 45;

/** A fill-in field's width (mm): three of them fit on one line with their labels; a longer value widens its own. */
const BLANK_FIELD_W = 34;
interface PdfChunk {
  text: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  field?: PdfFieldMarker;
}
interface PdfParagraph {
  chunks: PdfChunk[];
  fontSize: number;
  align: 'left' | 'center' | 'right';
  isHeading: boolean;
  isImage?: boolean;
  imageDataUrl?: string;
  /** A picture of the form itself (a letterhead header, an address footer — <img data-consent-image>): its width on the form
   * ("100%", "50%", "300px"), drawn that wide on the page. Unset: a small picture (a signature). */
  imageWidth?: string;
  /** A blank line of the form: drawn as a gap. */
  isSpacer?: boolean;
  /** Ends at a line break inside its paragraph (<br>: a letterhead's list of names, an address): the next line follows it
   * without the gap between paragraphs. */
  softBreak?: boolean;
  /** An empty line of its paragraph (a line break first in it, or right after another): one line's height. */
  blankLine?: boolean;
  /** Its text's colour of its own (a letterhead in grey: the form's "color-rgb(...)" style), else black. */
  color?: [number, number, number];
  /** A row of columns (consent-body.tsx data-columns): each column's share of the width, its paragraphs, and how the
   * columns line up in the row's height. */
  columns?: { widths: number[]; cells: PdfParagraph[][]; valign: 'start' | 'center' | 'end' };
}

/** An element's own text colour ("color: rgb(r, g, b)" / "color: #rrggbb" - the form's "color-..." style), as RGB. */
function cssColor(style: string): [number, number, number] | undefined {
  const s = style.toLowerCase().replace(/\s+/g, '');
  const rgb = /(?:^|;)color:rgba?\((\d{1,3}),(\d{1,3}),(\d{1,3})/.exec(s);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const hex = /(?:^|;)color:#([0-9a-f]{6}|[0-9a-f]{3})(?:;|$)/.exec(s);
  if (!hex) return undefined;
  const h = hex[1].length === 3 ? hex[1].replace(/./g, (x) => x + x) : hex[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Heading sizes (pt) by Draft.js block type, as the form shows them larger than its text (10pt). */
const HEADING_SIZE: Record<string, number> = {
  'header-one': 15,
  'header-two': 13,
  'header-three': 11.5,
  'header-four': 11,
  'header-five': 10.5,
  'header-six': 10.5
};
/** Space (mm) after a paragraph, and for a blank line of the form. */
const PARA_GAP = 2.5;
const SPACER_GAP = 3;

export const generateFormattedPDF = async (formData: ConsentPdfForm, htmlContent: string): Promise<Blob> => {
  // The portal resolves jsPDF 1.x (default export); 2.x+ also exports it by name.
  const jsPDFModule = await import('jspdf');
  const jsPDF = (jsPDFModule as any).jsPDF ?? jsPDFModule.default;
  const newDoc = () => new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  let pdf = newDoc();

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 15;
  const usableW = pageW - margin * 2;
  const headerH = 12;
  const footerH = 12;
  const contentTop = margin + headerH;
  const contentBottom = pageH - margin - footerH;

  const generatedAt = new Date().toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const logo = await loadLogo();
  const imageCache = new Map<string, ReturnType<typeof loadImageAsPngDataUrl>>();
  const loadImage = (src: string) => {
    let p = imageCache.get(src);
    if (!p) imageCache.set(src, (p = loadImageAsPngDataUrl(src)));
    return p;
  };

  // ── Header / Footer ───────────────────────────────────────────────────
  const drawHeader = (pageNum: number, totalPages: number) => {
    pdf.setDrawColor(180, 180, 180);
    pdf.setLineWidth(0.3);
    pdf.line(
      margin,
      margin + headerH - 1,
      pageW - margin,
      margin + headerH - 1
    );
    pdf.setFontSize(8);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(80, 80, 80);
    pdf.text(sanitizeForPDF(formData.Title), margin, margin + 7);
    pdf.setFont('helvetica', 'normal');
    if (logo) {
      const logoH = 8;
      const logoW = logoH * (logo.width / logo.height);
      pdf.addImage(
        logo.dataUrl,
        'JPEG',
        pageW - margin - logoW,
        margin + (headerH - logoH) / 2 - 1,
        logoW,
        logoH,
        'consent-logo'
      );
    } else {
      pdf.text(`Page ${pageNum} of ${totalPages}`, pageW - margin, margin + 7, {
        align: 'right'
      });
    }
    pdf.setTextColor(0, 0, 0);
  };

  const drawFooter = () => {
    pdf.setDrawColor(180, 180, 180);
    pdf.setLineWidth(0.3);
    pdf.line(
      margin,
      pageH - margin - footerH + 1,
      pageW - margin,
      pageH - margin - footerH + 1
    );
    pdf.setFontSize(7.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(120, 120, 120);
    pdf.text(`Generated: ${generatedAt}`, margin, pageH - margin - 3);
    pdf.text(
      'CONFIDENTIAL - Patient Medical Record',
      pageW - margin,
      pageH - margin - 3,
      { align: 'right' }
    );
    pdf.setTextColor(0, 0, 0);
  };

  const cleanedHTML = cleanHTMLForExport(htmlContent, formData.Title);

  // ── Parse HTML into paragraph model ──────────────────────────────────
  const paragraphs: PdfParagraph[] = [];
  /** Where parsed paragraphs go: the form's list, or (while a row's column is parsed) that column's. */
  let target = paragraphs;
  const BLOCK_TAGS = new Set([
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'li',
    'div',
    'blockquote'
  ]);

  // The colour of the text being read: an element with a colour of its own sets it for everything inside it (parseNode).
  let ink: [number, number, number] | undefined;
  const parseNodeInner = (
    node: Node,
    bold: boolean,
    italic: boolean,
    fontSize: number,
    align: 'left' | 'center' | 'right',
    para: PdfParagraph | null,
    underline = false
  ): PdfParagraph | null => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const t = (node as Element).tagName.toLowerCase();
      if (t === 'style' || t === 'script') return para;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      // A space on its own between two parts of a line ("Print Name:" ␣ [field]) is kept, so they don't run together;
      // one before anything on the line is dropped (it's only the markup's own spacing).
      // A line's first text in a size of its own (a letterhead's large name): the line takes that size.
      if (para && para.chunks.length === 0 && text.trim() && fontSize !== para.fontSize) para.fontSize = fontSize;
      if (para && para.chunks.length === 0 && text.trim()) para.color = ink;
      if (para && (text.trim() || (/^[  ]+$/.test(text) && para.chunks.length > 0)))
        para.chunks.push({ text, bold, italic, underline });
      return para;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return para;

    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    let isBold = bold,
      isItalic = italic,
      isUnderline = underline,
      fSize = fontSize,
      isHeading = false,
      elAlign = align;

    if (tag === 'strong' || tag === 'b') isBold = true;
    if (tag === 'em' || tag === 'i') isItalic = true;
    if (tag === 'u') isUnderline = true;

    // The form's own formatting, as inline styles (components/patient-wizard/consent-body.tsx): bold, italic, underline,
    // and a block's alignment.
    const sa = (el.getAttribute('style') ?? '').toLowerCase().replace(/\s+/g, '');
    if (/font-weight:(bold|[6-9]00)/.test(sa)) isBold = true;
    if (sa.includes('font-style:italic')) isItalic = true;
    if (/text-decoration[^;]*underline/.test(sa)) isUnderline = true;
    const alignMatch = /text-align:(left|center|right|justify)/.exec(sa);
    if (alignMatch) elAlign = alignMatch[1] === 'center' ? 'center' : alignMatch[1] === 'right' ? 'right' : 'left';
    // A size of its own ("fontsize-20" on the form: font-size:20pt).
    const sizeMatch = /font-size:([\d.]+)pt/.exec(sa);
    if (sizeMatch) fSize = parseFloat(sizeMatch[1]) || fSize;

    // A row of columns (consent-body.tsx): each column's paragraphs parsed on their own, drawn side by side.
    if (el.hasAttribute('data-columns')) {
      if (para && para.chunks.length > 0) target.push(para);
      const cellEls = Array.from(el.children).filter((c) => c.hasAttribute('data-cell'));
      const raw = (el.getAttribute('data-columns') ?? '').split(',').map(Number);
      const widths = raw.length === cellEls.length && raw.every((w) => w > 0) ? raw : cellEls.map(() => 1);
      const v = el.getAttribute('data-valign');
      const cells: PdfParagraph[][] = [];
      const outer = target;
      for (const cellEl of cellEls) {
        target = [];
        const rest = parseNode(cellEl, isBold, isItalic, fSize, elAlign, null, isUnderline);
        if (rest && rest.chunks.length > 0) target.push(rest);
        cells.push(target);
      }
      target = outer;
      if (cells.length)
        target.push({
          chunks: [],
          fontSize: fSize,
          align: elAlign,
          isHeading: false,
          columns: { widths, cells, valign: v === 'start' || v === 'center' ? v : 'end' }
        });
      return null;
    }

    // A blank line of the form: a gap in the PDF too.
    if (el.hasAttribute('data-spacer')) {
      if (para && para.chunks.length > 0) target.push(para);
      target.push({ chunks: [], fontSize: fSize, align: elAlign, isHeading: false, isSpacer: true });
      return null;
    }
    // A heading block of the form: its size (the screen's heading classes don't reach the PDF).
    const blockType = el.getAttribute('data-block');
    if (blockType && HEADING_SIZE[blockType]) {
      fSize = HEADING_SIZE[blockType];
      isBold = true;
      isHeading = true;
    }

    if (tag === 'h1') {
      fSize = 16;
      isBold = true;
      isHeading = true;
    }
    if (tag === 'h2') {
      fSize = 13;
      isBold = true;
      isHeading = true;
    }
    if (tag === 'h3') {
      fSize = 12;
      isBold = true;
      isHeading = true;
    }
    if (tag === 'h4') {
      fSize = 11;
      isBold = true;
      isHeading = true;
    }

    if (tag === 'br') {
      if (para && para.chunks.length > 0) {
        para.softBreak = true;
        target.push(para);
      } else {
        // A line left empty on the form (a column starting with a line break, so its next line sits level with the
        // picture beside it; two breaks in a row): kept as an empty line, not dropped.
        const before = el.previousSibling;
        if (!before || before.nodeName === 'BR' || (before.nodeType === Node.TEXT_NODE && !before.textContent))
          target.push({ chunks: [], fontSize: fSize, align: elAlign, isHeading: false, blankLine: true, softBreak: true });
      }
      return { chunks: [], fontSize: fSize, align: elAlign, isHeading: false };
    }
    if (tag === 'img' && el.hasAttribute('data-inline-signature')) {
      const src = el.getAttribute('src') ?? '';
      if (src) {
        const line = para ?? { chunks: [], fontSize: fSize, align: elAlign, isHeading: false };
        line.chunks.push({ text: '', bold, italic, field: { type: 'signature', checked: false, src } });
        return line;
      }
      return para;
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') ?? '';
      if (src) {
        if (para && para.chunks.length > 0) target.push(para);
        target.push({
          chunks: [],
          fontSize: fSize,
          align: elAlign,
          isHeading: false,
          isImage: true,
          imageDataUrl: src,
          imageWidth: el.hasAttribute('data-consent-image')
            ? /(?:^|;)\s*width:\s*([\d.]+(?:%|px))/i.exec(el.getAttribute('style') ?? '')?.[1] ?? '100%'
            : undefined
        });
      }
      return { chunks: [], fontSize: fSize, align: elAlign, isHeading: false };
    }

    if (tag === 'ins' && el.hasAttribute('data-blank')) {
      if (para)
        para.chunks.push({
          text: '',
          bold,
          italic,
          field: { type: 'blank', checked: false, value: (el.textContent ?? '').trim() }
        });
      return para;
    }

    if (tag === 'input') {
      const inputType = el.getAttribute('type');
      if ((inputType === 'checkbox' || inputType === 'radio') && para) {
        para.chunks.push({
          text: '',
          bold: false,
          italic: false,
          field: { type: inputType, checked: el.hasAttribute('checked') }
        });
      }
      return para;
    }

    const isBlock = BLOCK_TAGS.has(tag);
    let currentPara = para;
    if (isBlock) {
      if (currentPara && currentPara.chunks.length > 0)
        target.push(currentPara);
      currentPara = { chunks: [], fontSize: fSize, align: elAlign, isHeading };
    }
    el.childNodes.forEach((child) => {
      currentPara = parseNode(
        child,
        isBold,
        isItalic,
        fSize,
        elAlign,
        currentPara,
        isUnderline
      );
    });
    if (isBlock) {
      if (currentPara && currentPara.chunks.length > 0)
        target.push(currentPara);
      return null;
    }
    return currentPara;
  };

  const parseNode: typeof parseNodeInner = (node, ...rest) => {
    const c = node.nodeType === Node.ELEMENT_NODE ? cssColor((node as Element).getAttribute('style') ?? '') : undefined;
    if (!c) return parseNodeInner(node, ...rest);
    const outer = ink;
    ink = c;
    try {
      return parseNodeInner(node, ...rest);
    } finally {
      ink = outer;
    }
  };

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanedHTML, 'text/html');
  let activePara: PdfParagraph | null = null;
  doc.body.childNodes.forEach((node) => {
    activePara = parseNode(node, false, false, 10, 'left', activePara);
  });
  if (activePara && (activePara as PdfParagraph).chunks.length > 0)
    paragraphs.push(activePara as PdfParagraph);

  // Inline signatures: loaded and sized first (keeping their proportions, never larger than their own size at 96 dpi).
  const everyParagraph = (list: PdfParagraph[]): PdfParagraph[] =>
    list.flatMap((p) => (p.columns ? [p, ...p.columns.cells.flatMap(everyParagraph)] : [p]));
  for (const p of everyParagraph(paragraphs))
    for (const c of p.chunks) {
      const f = c.field;
      if (f?.type !== 'signature' || !f.src) continue;
      const img = await loadImage(f.src);
      if (!img || img.width <= 0 || img.height <= 0) {
        f.src = undefined;
        continue;
      }
      const pxToMm = 25.4 / 96;
      const ratio = img.width / img.height;
      f.src = img.dataUrl;
      f.w = Math.min(SIG_MAX_W, SIG_MAX_H * ratio, img.width * pxToMm);
      f.h = f.w / ratio;
    }

  // Drawn at scale k (1 = as designed): text, signatures and spacing k times their size, so a form that runs a few lines
  // onto another page can be drawn a little tighter and fit on one page fewer (see the end).
  let y = 0;
  /** Set while a row's columns are measured on the scratch document: pictures aren't drawn there (only their size counts). */
  let measuring = false;
  const render = async (k: number) => {
    pdf = newDoc();
    const gap = (mm: number) => mm * k * k;
    // No large title in the body: the form's name is already in each page's header, so the content starts right
    // under the header line and the form fits on fewer pages.
    y = contentTop + 6;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);

    // ── Word-width helper ─────────────────────────────────────────────────
    const getWordWidth = (
      word: string,
      bold: boolean,
      italic: boolean
    ): number => {
      const style =
        bold && italic
          ? 'bolditalic'
          : bold
          ? 'bold'
          : italic
          ? 'italic'
          : 'normal';
      pdf.setFont('helvetica', style);
      // Without kerning, as pdf.text draws it: getTextWidth applies the font's kerning pairs (PA, AT, Yo...), so a word
      // such as "PATIENT" measured a little short and the space after it was drawn over ("PATIENTSIGNATURE:").
      return (pdf.getStringUnitWidth(sanitizeForPDF(word), { kerning: {} }) * pdf.internal.getFontSize()) / pdf.internal.scaleFactor;
    };

    // Underlined text: a thin line just under the baseline `y`, `w` wide from x.
    /** The colour of the paragraph being drawn (drawPara), for its underlines too. */
    let inkLine: [number, number, number] | undefined;
    const drawUnderline = (x: number, w: number, fSize: number) => {
      if (w <= 0) return;
      pdf.setDrawColor(...(inkLine ?? ([30, 30, 30] as [number, number, number])));
      pdf.setLineWidth(Math.max(0.18, fSize * 0.02));
      pdf.line(x, y + fSize * 0.08, x + w, y + fSize * 0.08);
    };

    // ── Render paragraphs ─────────────────────────────────────────────────
    /** One paragraph of the form, drawn into the column [left, left + width] (the page's text width, or a column of a row of
     * columns). `breaks`: whether it may start a new page (a column of a row may not — the row is kept on one page). */
    const drawParaInner = async (p: PdfParagraph, left: number, width: number, breaks: boolean): Promise<void> => {
      // An image in the form (the patient's signature, a letterhead logo): fitted inside a 60 x 20 mm box keeping its own
      // proportions — a fixed 60 x 18 box stretched signatures out of shape — and never drawn larger than its own size
      // (96 dpi), so a small signature isn't blown up into thick, blocky strokes. It starts a little below the text above it.
      if (p.isImage && p.imageDataUrl) {
        const MAX_W = 60;
        const MAX_H = 20;
        const GAP = 2;
        const img = await loadImage(p.imageDataUrl);
        let drawW = MAX_W;
        let drawH = 18;
        let x = left;
        if (p.imageWidth && img && img.width > 0 && img.height > 0) {
          // A letterhead / footer picture of the form: as wide on the page as on the form (its share of the text's width, or
          // its own size), no taller than a page, placed as the form aligns it.
          const pxToMm = 25.4 / 96;
          const ratio = img.width / img.height;
          const share = p.imageWidth.endsWith('%') ? Math.min(1, parseFloat(p.imageWidth) / 100) : NaN;
          drawW = Number.isFinite(share) && share > 0
            ? width * share
            : Math.min(width, (parseFloat(p.imageWidth) || img.width) * pxToMm);
          drawH = drawW / ratio;
          const maxH = (contentBottom - contentTop) * 0.6;
          if (drawH > maxH) {
            drawH = maxH;
            drawW = drawH * ratio;
          }
          x = p.align === 'center' ? left + (width - drawW) / 2 : p.align === 'right' ? left + width - drawW : left;
        } else if (img && img.width > 0 && img.height > 0) {
          const pxToMm = 25.4 / 96;
          const ratio = img.width / img.height;
          drawW = Math.min(MAX_W, MAX_H * ratio, img.width * pxToMm);
          drawH = drawW / ratio;
        }
        if (breaks && y + GAP + drawH + 4 > contentBottom) {
          pdf.addPage();
          y = contentTop + 4;
        }
        try {
          if (!measuring) pdf.addImage(img?.dataUrl ?? p.imageDataUrl, img ? 'JPEG' : 'PNG', x, y + GAP, drawW, drawH);
          y += GAP + drawH + 4;
        } catch {
          y += 4;
        }
        return;
      }

      if (p.isSpacer) {
        y += gap(SPACER_GAP);
        return;
      }
      if (p.blankLine) {
        y += (p.fontSize ?? 10) * k * 0.5;
        return;
      }

      const fullText = p.chunks
        .map((c) => c.text)
        .join('')
        .trim();
      // A line of only fields (a fill-in blank, a tick box) has no text but is still drawn.
      if (!fullText && !p.chunks.some((c) => c.field)) {
        y += gap(2);
        return;
      }

      // Skip duplicate title (already rendered above)
      if (fullText.toLowerCase() === formData.Title.trim().toLowerCase())
        return;

      const fSize = (p.fontSize ?? 10) * k;

      // Heading paragraph
      if (p.isHeading) {
        y += gap(3);
        pdf.setFontSize(fSize);
        pdf.setFont('helvetica', 'bold');
        const xPos =
          p.align === 'center'
            ? left + width / 2
            : p.align === 'right'
            ? left + width
            : left;
        const align =
          p.align === 'center'
            ? 'center'
            : p.align === 'right'
            ? 'right'
            : 'left';
        // An underlined heading (every word of it underlined on the form) keeps its underline.
        const textChunks = p.chunks.filter((c) => c.text.trim());
        const headingUnderlined = textChunks.length > 0 && textChunks.every((c) => c.underline);
        const lines = pdf.splitTextToSize(sanitizeForPDF(fullText), width);
        for (const line of lines) {
          if (breaks && y + fSize * 0.45 > contentBottom) {
            pdf.addPage();
            y = contentTop + 4;
          }
          const text = sanitizeForPDF(line);
          pdf.text(text, xPos, y, { align: align as 'left' | 'center' | 'right' });
          if (headingUnderlined) {
            const w = pdf.getTextWidth(text);
            const x0 = align === 'center' ? xPos - w / 2 : align === 'right' ? xPos - w : xPos;
            drawUnderline(x0, w, fSize);
          }
          y += fSize * 0.5;
        }
        y += p.softBreak ? 0 : gap(PARA_GAP);
        return;
      }

      // Normal paragraph — word-level tokens for mixed bold/italic inline
      pdf.setFontSize(fSize);
      interface WordToken {
        word: string;
        bold: boolean;
        italic: boolean;
        underline?: boolean;
        field?: PdfFieldMarker;
      }
      const tokens: WordToken[] = [];
      for (const chunk of p.chunks) {
        if (chunk.field) {
          tokens.push({ word: '', bold: chunk.bold, italic: chunk.italic, field: chunk.field });
          continue;
        }
        const parts = sanitizeForPDF(chunk.text).split(/(\s+)/);
        for (const part of parts)
          if (part)
            tokens.push({ word: part, bold: chunk.bold, italic: chunk.italic, underline: chunk.underline });
      }

      // Checkbox/radio glyphs are drawn as small vector shapes rather than
      // measured text, so they get a fixed reserved width scaled to the
      // paragraph's font size (roughly matching the surrounding text's
      // x-height) instead of going through getWordWidth.
      const fieldSize = fSize * 0.34;
      const fieldGap = fieldSize * 0.55;
      const fieldTokenWidth = fieldSize + fieldGap;
      /** A field's width: a tick box's glyph, or a fill-in field's box (wider when its value needs it). */
      const fieldWidth = (field: PdfFieldMarker, bold: boolean, italic: boolean) =>
        field.type === 'blank'
          ? Math.max(BLANK_FIELD_W, getWordWidth(sanitizeForPDF(field.value ?? ''), bold, italic) + 2)
          : field.type === 'signature'
          ? (field.w ?? 0) * k + 2
          : fieldTokenWidth;

      // Word-wrap tokens into visual lines
      interface RenderedWord {
        word: string;
        bold: boolean;
        italic: boolean;
        underline?: boolean;
        field?: PdfFieldMarker;
      }
      const lines: RenderedWord[][] = [];
      let currentLine: RenderedWord[] = [],
        currentLineWidth = 0;

      for (const token of tokens) {
        if (token.field) {
          const fw = fieldWidth(token.field, token.bold, token.italic);
          if (currentLineWidth + fw > width && currentLine.length > 0) {
            while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].word)) currentLine.pop();
            lines.push(currentLine);
            currentLine = [];
            currentLineWidth = 0;
          }
          currentLine.push(token);
          currentLineWidth += fw;
          continue;
        }
        if (/^\s+$/.test(token.word)) {
          if (currentLine.length > 0) {
            currentLine.push(token);
            currentLineWidth += getWordWidth(gapText(token.word), token.bold, token.italic);
          }
          continue;
        }
        const ww = getWordWidth(token.word, token.bold, token.italic);
        if (currentLineWidth + ww > width && currentLine.length > 0) {
          while (
            currentLine.length > 0 &&
            /^\s+$/.test(currentLine[currentLine.length - 1].word)
          )
            currentLine.pop();
          lines.push(currentLine);
          currentLine = [];
          currentLineWidth = 0;
        }
        currentLine.push(token);
        currentLineWidth += ww;
      }
      if (currentLine.length > 0) {
        while (
          currentLine.length > 0 &&
          /^\s+$/.test(currentLine[currentLine.length - 1].word)
        )
          currentLine.pop();
        lines.push(currentLine);
      }

      // Draws a checkbox/radio glyph at the given x, vertically centered
      // against the current text baseline `y`.
      const drawField = (field: PdfFieldMarker, x: number) => {
        const boxY = y - fieldSize * 0.82;
        pdf.setDrawColor(70, 70, 70);
        pdf.setLineWidth(0.28);
        if (field.type === 'checkbox') {
          pdf.rect(x, boxY, fieldSize, fieldSize);
          if (field.checked) {
            pdf.setLineWidth(0.45);
            pdf.setDrawColor(25, 25, 25);
            pdf.line(
              x + fieldSize * 0.18,
              boxY + fieldSize * 0.52,
              x + fieldSize * 0.42,
              boxY + fieldSize * 0.82
            );
            pdf.line(
              x + fieldSize * 0.42,
              boxY + fieldSize * 0.82,
              x + fieldSize * 0.86,
              boxY + fieldSize * 0.14
            );
          }
        } else {
          const radius = fieldSize / 2;
          const cx = x + radius;
          const cy = boxY + radius;
          pdf.circle(cx, cy, radius);
          if (field.checked) {
            pdf.setFillColor(30, 30, 30);
            pdf.circle(cx, cy, radius * 0.45, 'F');
          }
        }
      };

      const lineH = fSize * 0.5;
      /** The middle of the text's capitals above the baseline (mm): where an inline signature is centered. */
      const textMid = fSize * 0.3528 * 0.36;
      // A line with a signature in it is drawn left to right (the signature placed after its label), whatever its alignment.
      const hasSignature = p.chunks.some((c) => c.field?.type === 'signature');
      for (const rLine of lines) {
        // A signature on the line sits in front of its label, centered on the text (not standing on the baseline above
        // it), so the line only grows by the part of the signature that is taller than the text around it.
        const sigH = Math.max(0, ...rLine.map((w) => (w.field?.type === 'signature' ? (w.field.h ?? 0) * k : 0)));
        const raise = sigH > 0 ? Math.max(0, sigH / 2 + textMid - lineH * 0.7) : 0;
        const drop = sigH > 0 ? Math.max(0, sigH / 2 - textMid - lineH * 0.6) : 0;
        if (breaks && y + raise + lineH > contentBottom) {
          pdf.addPage();
          y = contentTop + 4;
        }
        y += raise;

        if (p.align !== 'left' && !hasSignature) {
           const lineText = sanitizeForPDF(
            rLine
              .map((w) =>
                w.field
                  ? w.field.type === 'blank'
                    ? `${w.field.value || '__________'} `
                    : w.field.type === 'checkbox'
                    ? w.field.checked
                      ? '[x] '
                      : '[ ] '
                    : w.field.checked
                    ? '(x) '
                    : '( ) '
                  : w.word
              )
              .join('')
          );
          const hasBold = rLine.some((w) => w.bold);
          const hasItalic = rLine.some((w) => w.italic);
          const fontStyle =
            hasBold && hasItalic
              ? 'bolditalic'
              : hasBold
              ? 'bold'
              : hasItalic
              ? 'italic'
              : 'normal';
          pdf.setFont('helvetica', fontStyle);
          const xAnchor = p.align === 'center' ? left + width / 2 : left + width;
          pdf.text(lineText, xAnchor, y, { align: p.align });
          // A centered / right-aligned line is drawn as one piece: underlined when all of its words are.
          const lineWords = rLine.filter((w) => !w.field && w.word.trim());
          if (lineWords.length > 0 && lineWords.every((w) => w.underline)) {
            const w = pdf.getTextWidth(lineText.trimEnd());
            drawUnderline(p.align === 'center' ? xAnchor - pdf.getTextWidth(lineText) / 2 : xAnchor - pdf.getTextWidth(lineText), w, fSize);
          }
        } else {
          let xCursor = left;
          for (const w of rLine) {
            if (w.field?.type === 'blank') {
              // Filled in: just its value. Left empty: a line to write on. Either way it takes the field's full width, so the
              // next label on the row starts at the same place as on the rows above and below.
              const fw = fieldWidth(w.field, w.bold, w.italic);
              if (w.field.value) {
                pdf.setFont('helvetica', w.bold && w.italic ? 'bolditalic' : w.bold ? 'bold' : w.italic ? 'italic' : 'normal');
                pdf.text(sanitizeForPDF(w.field.value), xCursor, y);
              } else {
                pdf.setDrawColor(70, 70, 70);
                pdf.setLineWidth(0.25);
                pdf.line(xCursor, y + 0.8, xCursor + fw, y + 0.8);
              }
              xCursor += fw;
              continue;
            }
            if (w.field?.type === 'signature') {
              // Centered on the label's text, right after it.
              const f = w.field;
              if (f.src && f.w && f.h) {
                try {
                  if (!measuring) pdf.addImage(f.src, 'JPEG', xCursor + 1, y - textMid - (f.h * k) / 2, f.w * k, f.h * k);
                } catch {
                  /* an unreadable image is left out; the rest of the line is drawn */
                }
              }
              xCursor += fieldWidth(f, w.bold, w.italic);
              continue;
            }
            if (w.field) {
              drawField(w.field, xCursor);
              xCursor += fieldTokenWidth;
              continue;
            }
            if (/^\s+$/.test(w.word)) {
              const gw = getWordWidth(gapText(w.word), w.bold, w.italic);
              // The space between 2 underlined words is underlined too, so the line runs unbroken.
              const k = rLine.indexOf(w);
              if (w.underline && rLine[k + 1]?.underline && rLine[k - 1]?.underline) drawUnderline(xCursor, gw, fSize);
              xCursor += gw;
              continue;
            }
            const style =
              w.bold && w.italic
                ? 'bolditalic'
                : w.bold
                ? 'bold'
                : w.italic
                ? 'italic'
                : 'normal';
            pdf.setFont('helvetica', style);
            pdf.text(sanitizeForPDF(w.word), xCursor, y);
            const ww = getWordWidth(w.word, w.bold, w.italic);
            if (w.underline) drawUnderline(xCursor, ww, fSize);
            xCursor += ww;
          }
        }
        y += lineH + drop;
      }
      y += p.softBreak ? 0 : gap(PARA_GAP);
    };

    // A paragraph in a colour of its own (a grey letterhead): its text and underlines in it, then back to black.
    const drawPara = async (p: PdfParagraph, left: number, width: number, breaks: boolean): Promise<void> => {
      if (!p.color) return drawParaInner(p, left, width, breaks);
      pdf.setTextColor(...p.color);
      inkLine = p.color;
      try {
        await drawParaInner(p, left, width, breaks);
      } finally {
        pdf.setTextColor(0, 0, 0);
        inkLine = undefined;
      }
    };

    /** A row of columns (consent-body.tsx data-columns: a signature next to its date, a letterhead's columns of names): each
     * column drawn in its share of the width, the row kept on one page and as tall as its tallest column, the others aligned
     * in it (top / center / bottom). Measured first on a scratch document, so nothing is drawn twice on the page. */
    const scratch = newDoc();
    const drawRow = async (p: PdfParagraph) => {
      const row = p.columns!;
      const GAP_X = 4;
      const total = row.widths.reduce((a, b) => a + b, 0) || 1;
      const avail = usableW - GAP_X * (row.cells.length - 1);
      const lefts: number[] = [];
      const widths: number[] = [];
      let x = margin;
      for (const w of row.widths) {
        lefts.push(x);
        widths.push((avail * w) / total);
        x += (avail * w) / total + GAP_X;
      }
      const drawCell = async (c: number) => {
        for (const cp of row.cells[c]) await drawPara(cp, lefts[c], widths[c], false);
      };
      const y0 = y;
      const page = pdf;
      pdf = scratch;
      measuring = true;
      const heights: number[] = [];
      try {
        for (let c = 0; c < row.cells.length; c++) {
          y = y0;
          await drawCell(c);
          heights.push(y - y0);
        }
      } finally {
        pdf = page;
        measuring = false;
      }
      const rowH = Math.max(0, ...heights);
      y = y0;
      if (y + rowH > contentBottom && y > contentTop + 8) {
        pdf.addPage();
        y = contentTop + 4;
      }
      const top = y;
      for (let c = 0; c < row.cells.length; c++) {
        const spare = rowH - heights[c];
        y = top + (row.valign === 'center' ? spare / 2 : row.valign === 'end' ? spare : 0);
        await drawCell(c);
      }
      y = top + rowH;
    };

    for (const p of paragraphs) {
      if (p.columns) await drawRow(p);
      else await drawPara(p, margin, usableW, true);
    }

    // ── Header + footer on every page ────────────────────────────────────
    // `internal.getNumberOfPages` - jsPDF 1.4.1 (this app's version) has no top-level getNumberOfPages; 3.x has both.
    const totalPages: number = pdf.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      drawHeader(i, totalPages);
      drawFooter();
    }
    return totalPages;
  };

  // A form that runs onto another page is drawn again a little tighter (down to 85%: text 8.5pt) when that fits it on
  // one page fewer, so the last page isn't just a few lines; otherwise it stays as designed.
  const pages = await render(1);
  if (pages > 1) {
    let fitted = false;
    for (const k of [0.95, 0.9, 0.85, 0.8, 0.75]) {
      if ((await render(k)) < pages) {
        fitted = true;
        break;
      }
    }
    if (!fitted) await render(1);
  }

  return pdf.output('blob');
};

