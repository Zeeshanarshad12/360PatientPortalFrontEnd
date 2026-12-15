'use client';

import { Box, Typography, Button, keyframes } from '@mui/material';
import { ConsentForm } from '@/types/ConsentForm';
import PrintIcon from '@mui/icons-material/Print';
import DownloadIcon from '@mui/icons-material/Download';
import { useRef, useState, useEffect } from 'react';
import SignatureDialog from './SignatureDialog';
import {
  saveConsentForm,
  uploadAndSaveConsentFormDocument
} from '@/slices/patientprofileslice';
import { useDispatch } from '@/store/index';
import { Snackbar, Alert } from '@mui/material';
import { useConsentFormContext } from '@/contexts/ConsentFormContext';
import { useCurrentPatient } from '@/contexts/CurrentPatientContext';
import {
  applyPendingConsentFormCount,
  notifyConsentCountUpdated
} from '@/utils/consentFormCountUtils';

// ── Types ─────────────────────────────────────────────────────────────────
interface Props {
  form: (ConsentForm & { Signature?: string }) | null;
  onFormSigned: (
    formId: string,
    Signature: string,
    renderedHTML: string
  ) => void;
  pendingForms: (ConsentForm & { Signature?: string })[];
  onSelectForm: (form: ConsentForm & { Signature?: string }) => void;
  triggerRefresh: () => void;
  noForms?: boolean;
  /** Patient details to pre-fill the form's blanks with (the intake wizard passes the visit's
   * patient). Without it the signed-in patient's name is used and the date of birth stays blank. */
  prefill?: ConsentPrefill;
  /** A patient signing through a one-time-code intake session: there is no portal sign-in, so the portal's
   * own save and document upload are skipped - the intake wizard records the signature for the visit
   * (PatientPortal/SignConsent). */
  intakeSession?: boolean;
  /** Intake wizard: a signed form shows "Sign again", which calls this to put the form back to
   * be signed anew (the new signature replaces the old one). Not offered without it. */
  onResign?: () => void;
}

export type ConsentPrefill = { name?: string; dateOfBirth?: string };

const escapeAttr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const formatLongDate = (value: string | Date) => {
  // A bare yyyy-MM-dd parses as UTC midnight - the day before in US time zones - so read it as local.
  const d =
    value instanceof Date
      ? value
      : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
};

/**
 * What to pre-fill a blank (the editor's "InputTextField") with, from the label just before it:
 * patient name, date of birth, or today's date. A parent/guardian/representative name is the
 * patient's own only when the signed-in user is the patient (UserAccessType "Self"); a witness
 * or anything unrecognised is left for the patient to type. Pre-filled values stay editable.
 */
const prefillFor = (label: string, prefill: ConsentPrefill, isSelf: boolean): string => {
  const l = label.toLowerCase();
  if (/birth|\bdob\b/.test(l)) return prefill.dateOfBirth ? formatLongDate(prefill.dateOfBirth) : '';
  if (/\bdate\b/.test(l)) return formatLongDate(new Date());
  if (/witness|relationship/.test(l)) return '';
  // Someone else's name, not the patient's - "Provider/Doctor Name:" on a release-of-information form is
  // for the patient to fill in. It used to match the generic "name" rule below and got the patient's own name.
  if (/provider|doctor|physician|practitioner|clinic|hospital|facility|pharmacy|employer|spouse|emergency|contact/.test(l)) return '';
  if (/parent|guardian|representative|responsible|legal/.test(l)) return isSelf ? prefill.name ?? '' : '';
  if (/name/.test(l)) return prefill.name ?? '';
  return '';
};

/** The text just before a blank: its label ("Patient Name:", "Date of Birth:"…), tags stripped. */
const labelBefore = (html: string, offset: number): string => {
  const text = html
    .slice(Math.max(0, offset - 300), offset)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ');
  // Only the label belongs to this blank - not an earlier blank's label or a previous sentence.
  // A sentence ends at ". " (not every dot), so "D.O.B." stays whole.
  const parts = text.split(/InputTextField|_{3,}|[;\n]|\.\s/);
  return (parts[parts.length - 1] ?? '').trim().slice(-60);
};

/**
 * The EMR consent editor's merge tags ("Patient Name: PatientFullName", "Date: CurrentDate") -> the
 * patient's values. Only the editor's CamelCase tag names as whole words, never ordinary words
 * such as "Date". A tag with no value (no DOB on the chart) stays as it is. Same tags as
 * Summit Connect's intake (lib/rules/tablet-intake.ts).
 */
const MERGE_TAG =
  /\b(PatientFullName|PatientName|PatientFirstName|PatientLastName|PatientDOB|PatientDob|PatientDateOfBirth|CurrentDate|TodayDate|TodaysDate)\b/g;

const fillMergeTags = (
  html: string,
  prefill: ConsentPrefill & { firstName?: string; lastName?: string }
): string => {
  const dob = prefill.dateOfBirth ? formatLongDate(prefill.dateOfBirth) : '';
  const today = formatLongDate(new Date());
  const values: Record<string, string> = {
    PatientFullName: prefill.name ?? '',
    PatientName: prefill.name ?? '',
    PatientFirstName: prefill.firstName ?? '',
    PatientLastName: prefill.lastName ?? '',
    PatientDOB: dob,
    PatientDob: dob,
    PatientDateOfBirth: dob,
    CurrentDate: today,
    TodayDate: today,
    TodaysDate: today
  };
  // Text between tags only - never inside an attribute.
  return html.replace(/(^|>)([^<]*)/g, (_m, open: string, text: string) =>
    open + text.replace(MERGE_TAG, (tag) => escapeAttr(values[tag] || '') || tag)
  );
};

/** Someone else's name or signature, not the patient's - left blank for them. */
const SOMEONE_ELSE =
  /witness|provider|doctor|physician|practitioner|clinician|clinic|hospital|facility|pharmacy|employer|spouse|emergency|contact|staff|interpreter|translator/;
const DATE_LABEL = /birth|\bdob\b|d\.o\.b|\bdate\b/;

/** "Signature of Patient, Parent, or Legal Guardian:", "Patient Signature:" - not "Date Signed:" or a witness's. */
const isPatientSignatureLabel = (label: string): boolean => {
  const l = label.toLowerCase();
  return /signature|\bsign here\b/.test(l) && !DATE_LABEL.test(l) && !SOMEONE_ELSE.test(l);
};

/** The one signature line the signature is put on (the viewer replaces a run of 10+ underscores with it). */
const SIGNATURE_LINE = '__________';

/**
 * Works out every fill-in blank of a not-yet-signed form, as Summit Connect's intake does
 * (lib/rules/tablet-intake.ts planConsentBlanks): a run of underlined spaces or of 3+ underscores
 * is a blank like the editor's "InputTextField". Exactly one becomes the signature line - the
 * blank labelled as the patient's signature, else the first long underscore line no one else's
 * label claims - and every other blank is a text box. So a witness's line no longer gets the
 * patient's signature, and short "______" lines can be typed in.
 */
const planConsentBlanks = (html: string): string => {
  const marked = html.replace(
    /<u>((?:\s|&nbsp;|&#160;){3,})<\/u>/g,
    'InputTextField'
  );
  const BLANK = /InputTextField|_{3,}/g;
  const kinds = Array.from(marked.matchAll(BLANK)).map((m) => {
    const label = labelBefore(marked, m.index ?? 0).toLowerCase();
    if (isPatientSignatureLabel(label)) return 'signature';
    if (
      m[0].length >= 10 &&
      m[0][0] === '_' &&
      !SOMEONE_ELSE.test(label) &&
      !DATE_LABEL.test(label) &&
      !/name|relationship/.test(label)
    )
      return 'line';
    return 'blank';
  });
  let signatureAt = kinds.indexOf('signature');
  if (signatureAt < 0) signatureAt = kinds.indexOf('line');
  let i = 0;
  return marked.replace(BLANK, () =>
    i++ === signatureAt ? SIGNATURE_LINE : 'InputTextField'
  );
};

// ── Animation ─────────────────────────────────────────────────────────────
const bounce = keyframes`
  0%   { transform: scale(1); opacity: 0.8; }
  50%  { transform: scale(1.4); opacity: 1; }
  100% { transform: scale(1); opacity: 0.8; }
`;

// ── extractBodyText — plain text fallback ─────────────────────────────────
const extractBodyText = (html: string, titleToExclude: string): string => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  return parsed.body.innerText
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l !== titleToExclude.trim())
    .join('\n');
};

// ── sanitizeForPDF ────────────────────────────────────────────────────────
const sanitizeForPDF = (text: string): string =>
  text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x00-\xFF]/g, '');

const escapeRegExp = (str: string): string =>
  str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── loadImageAsPngDataUrl — rasterizes an image (incl. SVG) via canvas so it
// can be embedded with jsPDF's addImage, which does not accept SVG directly.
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
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx || !width || !height) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve({ dataUrl: canvas.toDataURL('image/png'), width, height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });

const buildCheckInputTag = (
  type: 'checkbox' | 'radio',
  fieldId: string,
  groupName: string,
  checked: boolean,
  disabled: boolean
): string => {
  const nameAttr = groupName ? `cf-group-${groupName}` : `cf-field-${fieldId}`;
  return `<input type="${type}" data-field="${type}" data-field-id="${fieldId}" data-field-group="${groupName}" name="${nameAttr}"${
    checked ? ' checked' : ''
  }${disabled ? ' disabled' : ''} style="width:16px;height:16px;accent-color:#1976d2;cursor:${
    disabled ? 'default' : 'pointer'
  };" />`;
};

const buildCheckFieldHtml = (
  type: 'checkbox' | 'radio',
  fieldId: string,
  groupName: string,
  label: string,
  checked: boolean,
  disabled: boolean
): string =>
  `<label style="display:inline-flex;align-items:center;gap:6px;margin:2px 8px 2px 0;cursor:${
    disabled ? 'default' : 'pointer'
  };">${buildCheckInputTag(
    type,
    fieldId,
    groupName,
    checked,
    disabled
  )}&nbsp;&nbsp;<span>${label}&nbsp;&nbsp;</span></label>`;

const renderCheckFields = (html: string, disabled: boolean): string =>
  html.replace(
    /<span class="df-field" data-field-type="(checkbox|radio)" data-field-id="([^"]*)" data-field-group="([^"]*)">([\s\S]*?)<\/span>/g,
    (_match, type, fieldId, groupName, label) =>
      buildCheckFieldHtml(type, fieldId, groupName, label, false, disabled)
  );

const cleanHTMLForExport = (html: string, formTitle: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/_{10,}/g, '')
    .replace(
      /<span\s[^>]*style="[^"]*font-weight\s*:\s*bold[^"]*"[^>]*>([\s\S]*?)<\/span>/gi,
      '<strong>$1</strong>'
    )
    .replace(
      /<span\s[^>]*style="[^"]*font-weight\s*:\s*700[^"]*"[^>]*>([\s\S]*?)<\/span>/gi,
      '<strong>$1</strong>'
    )
    .replace(/\s*style="[^"]*"/gi, '')
    .replace(/\s*class="[^"]*"/gi, '')
    .replace(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi, (match, tag, inner) => {
      const text = inner.replace(/<[^>]*>/g, '').trim();
      return text.toLowerCase() === formTitle.trim().toLowerCase() ? '' : match;
    });

// ── PDF paragraph model ───────────────────────────────────────────────────
interface PdfFieldMarker {
  type: 'checkbox' | 'radio';
  checked: boolean;
}
interface PdfChunk {
  text: string;
  bold: boolean;
  italic: boolean;
  field?: PdfFieldMarker;
}
interface PdfParagraph {
  chunks: PdfChunk[];
  fontSize: number;
  align: 'left' | 'center' | 'right';
  isHeading: boolean;
  isImage?: boolean;
  imageDataUrl?: string;
}

export const generateFormattedPDF = async (
  formData: ConsentForm & { Signature?: string; SignedByName?: string },
  htmlContent: string,
  _signatureDataUrl?: string
): Promise<Blob> => {
  const jsPDFModule = await import('jspdf');
  const jsPDF = (jsPDFModule as any).jsPDF ?? jsPDFModule.default;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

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

  const logo =
    typeof window !== 'undefined'
      ? await loadImageAsPngDataUrl(
          `${window.location.origin}/statics/Logo_PP.svg`
        )
      : null;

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
        'PNG',
        pageW - margin - logoW,
        margin + (headerH - logoH) / 2 - 1,
        logoW,
        logoH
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

  const parseNode = (
    node: Node,
    bold: boolean,
    italic: boolean,
    fontSize: number,
    align: 'left' | 'center' | 'right',
    para: PdfParagraph | null
  ): PdfParagraph | null => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const t = (node as Element).tagName.toLowerCase();
      if (t === 'style' || t === 'script') return para;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (text.trim() && para) para.chunks.push({ text, bold, italic });
      return para;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return para;

    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    let isBold = bold,
      isItalic = italic,
      fSize = fontSize,
      elAlign = align,
      isHeading = false;

    if (tag === 'strong' || tag === 'b') isBold = true;
    if (tag === 'em' || tag === 'i') isItalic = true;

    // Inline style detection — safety net after span→strong conversion
    const sa = el.getAttribute('style') ?? '';
    if (
      sa.includes('font-weight:bold') ||
      sa.includes('font-weight: bold') ||
      sa.includes('font-weight:700') ||
      sa.includes('font-weight: 700')
    )
      isBold = true;
    if (sa.includes('font-style:italic') || sa.includes('font-style: italic'))
      isItalic = true;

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
      if (para && para.chunks.length > 0) paragraphs.push(para);
      return { chunks: [], fontSize: fSize, align: elAlign, isHeading: false };
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') ?? '';
      if (src) {
        if (para && para.chunks.length > 0) paragraphs.push(para);
        paragraphs.push({
          chunks: [],
          fontSize: fSize,
          align: elAlign,
          isHeading: false,
          isImage: true,
          imageDataUrl: src
        });
      }
      return { chunks: [], fontSize: fSize, align: elAlign, isHeading: false };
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
        paragraphs.push(currentPara);
      currentPara = { chunks: [], fontSize: fSize, align: elAlign, isHeading };
    }
    el.childNodes.forEach((child) => {
      currentPara = parseNode(
        child,
        isBold,
        isItalic,
        fSize,
        elAlign,
        currentPara
      );
    });
    if (isBlock) {
      if (currentPara && currentPara.chunks.length > 0)
        paragraphs.push(currentPara);
      return null;
    }
    return currentPara;
  };

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanedHTML, 'text/html');
  let activePara: PdfParagraph | null = null;
  doc.body.childNodes.forEach((node) => {
    activePara = parseNode(node, false, false, 10, 'left', activePara);
  });
  if (activePara && (activePara as PdfParagraph).chunks.length > 0)
    paragraphs.push(activePara as PdfParagraph);

  // ── Render title ──────────────────────────────────────────────────────
  let y = contentTop + 6;
  pdf.setFontSize(16);
  pdf.setFont('helvetica', 'bold');
  pdf.text(sanitizeForPDF(formData.Title), pageW / 2, y, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  y += 14;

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
    return pdf.getTextWidth(sanitizeForPDF(word));
  };

  // ── Render paragraphs ─────────────────────────────────────────────────
  for (const p of paragraphs) {
    // An image in the form (the patient's signature, a letterhead logo): fitted inside a 60 x 20 mm box keeping its own
    // proportions — a fixed 60 x 18 box stretched signatures out of shape — and never drawn larger than its own size
    // (96 dpi), so a small signature isn't blown up into thick, blocky strokes. It starts a little below the text above it.
    if (p.isImage && p.imageDataUrl) {
      const MAX_W = 60;
      const MAX_H = 20;
      const GAP = 2;
      const img = await loadImageAsPngDataUrl(p.imageDataUrl);
      let drawW = MAX_W;
      let drawH = 18;
      if (img && img.width > 0 && img.height > 0) {
        const pxToMm = 25.4 / 96;
        const ratio = img.width / img.height;
        drawW = Math.min(MAX_W, MAX_H * ratio, img.width * pxToMm);
        drawH = drawW / ratio;
      }
      if (y + GAP + drawH + 4 > contentBottom) {
        pdf.addPage();
        y = contentTop + 4;
      }
      try {
        pdf.addImage(img?.dataUrl ?? p.imageDataUrl, 'PNG', margin, y + GAP, drawW, drawH);
        y += GAP + drawH + 4;
      } catch {
        y += 4;
      }
      continue;
    }

    const fullText = p.chunks
      .map((c) => c.text)
      .join('')
      .trim();
    if (!fullText) {
      y += 2;
      continue;
    }

    // Skip duplicate title (already rendered above)
    if (fullText.toLowerCase() === formData.Title.trim().toLowerCase())
      continue;

    const fSize = p.fontSize ?? 10;

    // Heading paragraph
    if (p.isHeading) {
      y += 3;
      pdf.setFontSize(fSize);
      pdf.setFont('helvetica', 'bold');
      const xPos =
        p.align === 'center'
          ? pageW / 2
          : p.align === 'right'
          ? pageW - margin
          : margin;
      const align =
        p.align === 'center'
          ? 'center'
          : p.align === 'right'
          ? 'right'
          : 'left';
      const lines = pdf.splitTextToSize(sanitizeForPDF(fullText), usableW);
      for (const line of lines) {
        if (y + fSize * 0.45 > contentBottom) {
          pdf.addPage();
          y = contentTop + 4;
        }
        pdf.text(sanitizeForPDF(line), xPos, y, { align: align as any });
        y += fSize * 0.5;
      }
      y += 2;
      continue;
    }

    // Normal paragraph — word-level tokens for mixed bold/italic inline
    pdf.setFontSize(fSize);
    interface WordToken {
      word: string;
      bold: boolean;
      italic: boolean;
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
          tokens.push({ word: part, bold: chunk.bold, italic: chunk.italic });
    }

    // Checkbox/radio glyphs are drawn as small vector shapes rather than
    // measured text, so they get a fixed reserved width scaled to the
    // paragraph's font size (roughly matching the surrounding text's
    // x-height) instead of going through getWordWidth.
    const fieldSize = fSize * 0.34;
    const fieldGap = fieldSize * 0.55;
    const fieldTokenWidth = fieldSize + fieldGap;

    // Word-wrap tokens into visual lines
    interface RenderedWord {
      word: string;
      bold: boolean;
      italic: boolean;
      field?: PdfFieldMarker;
    }
    const lines: RenderedWord[][] = [];
    let currentLine: RenderedWord[] = [],
      currentLineWidth = 0;

    for (const token of tokens) {
      if (token.field) {
        if (
          currentLineWidth + fieldTokenWidth > usableW &&
          currentLine.length > 0
        ) {
          lines.push(currentLine);
          currentLine = [];
          currentLineWidth = 0;
        }
        currentLine.push(token);
        currentLineWidth += fieldTokenWidth;
        continue;
      }
      if (/^\s+$/.test(token.word)) {
        if (currentLine.length > 0) {
          currentLine.push(token);
          currentLineWidth += getWordWidth(' ', token.bold, token.italic);
        }
        continue;
      }
      const ww = getWordWidth(token.word, token.bold, token.italic);
      if (currentLineWidth + ww > usableW && currentLine.length > 0) {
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
    for (const rLine of lines) {
      if (y + lineH > contentBottom) {
        pdf.addPage();
        y = contentTop + 4;
      }

      if (p.align !== 'left') {
         const lineText = sanitizeForPDF(
          rLine
            .map((w) =>
              w.field
                ? w.field.type === 'checkbox'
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
        pdf.text(
          lineText,
          p.align === 'center' ? pageW / 2 : pageW - margin,
          y,
          { align: p.align as any }
        );
      } else {
        let xCursor = margin;
        for (const w of rLine) {
          if (w.field) {
            drawField(w.field, xCursor);
            xCursor += fieldTokenWidth;
            continue;
          }
          if (/^\s+$/.test(w.word)) {
            xCursor += getWordWidth(' ', w.bold, w.italic);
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
          xCursor += getWordWidth(w.word, w.bold, w.italic);
        }
      }
      y += lineH;
    }
    y += 1;
  }

  // ── Header + footer on every page ────────────────────────────────────
  const totalPages = (pdf.internal as any).getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    drawHeader(i, totalPages);
    drawFooter();
  }

  return pdf.output('blob');
};

/**
 * The signed form as the PDF that is filed to the patient's documents: the form as the patient filled it in
 * (`renderedHTML`, what onFormSigned hands back) with the signature and "Signed By" put on its signature line -
 * the same output as Download PDF. Used by the viewer's own upload and by the intake wizard, which files it
 * through the intake link when there is no portal sign-in.
 */
export const buildSignedConsentPdf = async (
  form: ConsentForm,
  signature: string,
  renderedHTML: string,
  signedByName?: string | null
): Promise<File> => {
  const signatureImg = `<img src="${signature}" alt="Signature"
      style="max-width:min(250px, 100%); width:auto; height:auto; display:block; margin:4px 0;" />${
        signedByName
          ? `<br/><span style="font-size:13px;font-weight:bold">Signed By: ${signedByName}</span>`
          : ''
      }`;
  let htmlForPDF = renderedHTML;
  htmlForPDF = htmlForPDF.replace(
    /(\s|<br\s*\/?>|<p[^>]*>)\s*_{10,}\s*(<\/p>|<br\s*\/?>|$)/gi,
    (_match, before, after) => `${before}${signatureImg}${after}`
  );
  htmlForPDF = htmlForPDF.replace(
    /((?:<\/strong>|<\/b>|<\/em>|<\/i>|\s))\s*_{10,}\s*(?=<\/p>|<br|$)/gi,
    (_match, before) => `${before}${signatureImg}`
  );
  htmlForPDF = htmlForPDF.replace(/_{10,}/g, signatureImg);
  const pdfBlob = await generateFormattedPDF(
    {
      ...form,
      Signature: signature,
      Status: 'Signed',
      SignedDate: new Date().toISOString(),
      SignedByName: signedByName ?? undefined
    },
    htmlForPDF,
    signature
  );
  // The title can hold a date ("... - visit 11/25/2026"): keep the file name free of path characters.
  return new File(
    [pdfBlob],
    `${form.Title.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '_')}.pdf`,
    { type: 'application/pdf' }
  );
};

// ─────────────────────────────────────────────────────────────────────────
const ConsentFormViewer = ({
  form,
  onFormSigned,
  pendingForms,
  onSelectForm,
  triggerRefresh,
  noForms = false,
  prefill,
  intakeSession = false,
  onResign
}: Props) => {
  const dispatch = useDispatch();
  const contentRef = useRef<HTMLDivElement>(null);

  const [signatureOpen, setSignatureOpen] = useState(false);
  const [renderedContent, setRenderedContent] = useState('');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [snackbarOpen, setSnackbarOpen] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState('');
  const [snackbarSeverity, setSnackbarSeverity] = useState<'success' | 'error'>(
    'success'
  );
  const [showAllSignedMessage, setShowAllSignedMessage] = useState(false);

  const prevPendingCount = useRef<number>(0);
  const hasShownCompletionMessage = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);

  const { decrementPendingCount, setPendingCount } = useConsentFormContext();
  const { patientId, practiceId, firstName, lastName } = useCurrentPatient();

  /** A not-yet-signed form's text as it's shown and saved: merge tags filled with the patient's
   * details, and its blanks worked out (text boxes and the one signature line). */
  const prepareTemplate = (content: string): string => {
    const name = prefill?.name || [firstName, lastName].filter(Boolean).join(' ');
    // The intake prefill is the visit's patient (maybe not the signed-in one): its name only.
    const parts = prefill?.name ? {} : { firstName: firstName ?? '', lastName: lastName ?? '' };
    return planConsentBlanks(
      fillMergeTags(content, { name, dateOfBirth: prefill?.dateOfBirth, ...parts })
    );
  };

  // ── 1. Render content ─────────────────────────────────────────────────
  useEffect(() => {
    if (!form) return;
    let updatedContent =
      form.Status === 'Pending' ? prepareTemplate(form.Content) : form.Content;

    const listStyleFix = `
<style>
  .consent-form-content ul,
  .consent-form-content ul[style] {
    margin-left: 20px !important; padding-left: 8px !important;
    list-style-type: disc !important; list-style-position: outside !important;
  }
  .consent-form-content ol,
  .consent-form-content ol[style] {
    margin-left: 20px !important; padding-left: 8px !important;
    list-style-type: decimal !important; list-style-position: outside !important;
  }
  .consent-form-content li,
  .consent-form-content li[style] { display: list-item !important; margin-bottom: 4px !important; }
  .consent-form-content li p,
  .consent-form-content li > p { display: inline !important; margin: 0 !important; padding: 0 !important; }
</style>`;

    // InputTextField replacement - pre-filled from the patient's details where the label says
    // what the blank is (name, date of birth, date); still editable before signing.
    if (form.Status === 'Pending') {
      const known: ConsentPrefill = {
        name: prefill?.name || [firstName, lastName].filter(Boolean).join(' '),
        dateOfBirth: prefill?.dateOfBirth
      };
      const isSelf =
        typeof window !== 'undefined' && localStorage.getItem('UserAccessType') === 'Self';
      updatedContent = updatedContent.replace(
        /InputTextField/g,
        (_match: string, offset: number, whole: string) => {
          const value = prefillFor(labelBefore(whole, offset), known, isSelf);
          const width = Math.max(120, value.length * 9 + 16);
          return `<input type="text" data-field="dynamic" placeholder="" value="${escapeAttr(value)}"
        style="border:none; border-bottom:2px solid #000; outline:none;
          background:transparent; font-size:inherit; font-family:inherit;
          min-width:120px; width:${width}px; max-width:100%; padding:2px 4px; display:inline-block;
          box-sizing:border-box; color:inherit; cursor:text;"
        oninput="this.style.width='120px'; this.style.width=Math.min(Math.max(120,this.scrollWidth), this.parentElement.clientWidth)+'px'"
      />`;
        }
      );
    } else {
      updatedContent = updatedContent.replace(
        /InputTextField/g,
        `<span style="border-bottom:1.5px solid #555; padding:0 4px; min-width:80px; display:inline-block;">&nbsp;</span>`
      );
    }

    // Checkbox / RadioButton fields — interactive while Pending, disabled
    // (but still showing their previously-saved checked state) once Signed
    updatedContent = renderCheckFields(
      updatedContent,
      form.Status !== 'Pending'
    );

    // Signature replacement — embeds image + Signed By into body
    if (form.Signature) {
      const signatureImg = `<img src="${form.Signature}" alt="Signature"
      style="max-width:min(250px, 100%); width:auto; height:auto; display:block; margin:4px 0;" />${
        form.SignedByName
          ? `<br/><span style="font-size:13px;font-weight:bold">Signed By: ${form.SignedByName}</span>`
          : ''
      }`;
      updatedContent = updatedContent.replace(
        /(\s|<br\s*\/?>|<p[^>]*>)\s*_{10,}\s*(<\/p>|<br\s*\/?>|$)/gi,
        (match, before, after) => `${before}${signatureImg}${after}`
      );
      updatedContent = updatedContent.replace(
        /((?:<\/strong>|<\/b>|<\/em>|<\/i>|\s))\s*_{10,}\s*(?=<\/p>|<br|$)/gi,
        (match, before) => `${before}${signatureImg}`
      );
      updatedContent = updatedContent.replace(/_{10,}/g, signatureImg);
    }

    updatedContent = updatedContent.replace(
      /Patient Signature:/g,
      'Signature:'
    );
    setRenderedContent(listStyleFix + updatedContent);
  }, [form, prefill?.name, prefill?.dateOfBirth, firstName, lastName]);

  // ── 2. Countdown ──────────────────────────────────────────────────────
  useEffect(() => {
    if (countdown === null || countdown <= 0 || !form?.FormID) return;
    const timer = setTimeout(
      () => setCountdown((prev) => (prev !== null ? prev - 1 : null)),
      1000
    );
    if (countdown === 1) {
      setTimeout(() => {
        const remainingPending = pendingForms.filter(
          (f) => f.Status === 'Pending'
        );
        if (remainingPending.length === 0) return;
        const currentIndex = remainingPending.findIndex(
          (f) => f.FormID === form.FormID
        );
        const nextForm =
          currentIndex !== -1 && currentIndex + 1 < remainingPending.length
            ? remainingPending[currentIndex + 1]
            : remainingPending[0];
        setCountdown(null);
        if (nextForm) onSelectForm(nextForm);
      }, 300);
    }
    return () => clearTimeout(timer);
  }, [countdown, pendingForms, form?.FormID]);

  // ── 3. All-signed completion ───────────────────────────────────────────
  useEffect(() => {
    const currentPendingCount = pendingForms.filter(
      (f) => f.Status === 'Pending'
    ).length;
    const allSigned = currentPendingCount === 0 && prevPendingCount.current > 0;
    if (allSigned && !hasShownCompletionMessage.current) {
      setShowAllSignedMessage(true);
      hasShownCompletionMessage.current = true;
      applyPendingConsentFormCount(0, setPendingCount);
      notifyConsentCountUpdated();
    }
    const timer = setTimeout(() => setShowAllSignedMessage(false), 3000);
    prevPendingCount.current = currentPendingCount;
    return () => clearTimeout(timer);
  }, [pendingForms]);

  // ── 4. Print ──────────────────────────────────────────────────────────
  // Renders form body AS-IS — no duplicate acknowledgement block appended.
  // The signature image, Signed By, and all patient details are already
  // embedded in renderedContent by the useEffect signature replacement.
  // Print now reuses the same generateFormattedPDF pipeline as Download —
  // a real PDF file opened in Chrome's native PDF viewer never goes through
  // Chrome's HTML print-rendering path, so none of the browser's own
  // injected header/footer (date, page title, page URL, page count) can
  // appear. Opening a blank window synchronously (before the async PDF
  // generation) keeps this a direct response to the click so popup
  // blockers don't intervene; we navigate it to the PDF once it's ready.
  const handlePrint = async () => {
    if (typeof window === 'undefined' || !form) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    try {
      const pdfBlob = await generateFormattedPDF(
        form,
        renderedContent,
        form.Signature ?? ''
      );
      const url = URL.createObjectURL(pdfBlob);
      printWindow.location.href = url;
    } catch (err) {
      printWindow.close();
      console.error('Failed to generate PDF for printing', err);
    }
  };

  // ── 5. Download PDF ───────────────────────────────────────────────────
  // Uses shared generateFormattedPDF — identical output to Document Viewer.
  // No separate acknowledgement block — form body is the source of truth.
  const handleDownloadPDF = async () => {
    if (!form) return;
    try {
      const pdfBlob = await generateFormattedPDF(
        form,
        renderedContent,
        form.Signature ?? ''
      );
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${form.Title.replace(/\s+/g, '_')}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('PDF download failed:', err);
      setSnackbarMessage('Failed to download PDF. Please try again.');
      setSnackbarSeverity('error');
      setSnackbarOpen(true);
    }
  };

  // ── 6. Signature dialog handlers ──────────────────────────────────────
  const handleOpenSignature = () => setSignatureOpen(true);
  const handleCloseSignature = () => setSignatureOpen(false);

  const handleSaveSignature = async (Signature: string) => {
    if (!form || isSubmittingRef.current) return;
    isSubmittingRef.current = true;

    // Capture dynamic input values BEFORE any await (DOM inputs still exist). The saved text is
    // the template as shown (merge tags filled, blanks worked out), so the inputs line up with it.
    let finalContent = prepareTemplate(form.Content);
    let updatedRendered = renderedContent;
    if (contentRef.current) {
      const inputs = contentRef.current.querySelectorAll(
        'input[data-field="dynamic"]'
      );
      inputs.forEach((input) => {
        const value = (input as HTMLInputElement).value.trim() || '';
        finalContent = finalContent.replace('InputTextField', value);
        updatedRendered = updatedRendered.replace(
          /<input[^>]*data-field="dynamic"[^>]*\/?>(<\/input>)?/i,
          `<span style="border-bottom:1.5px solid #555; padding:0 4px; font-size:inherit; font-family:inherit; display:inline-block; min-width:80px;">${value}</span>`
        );
      });

      // Capture checkbox / radio selections the same way — read from the
      // live DOM, then bake the checked state into both the raw content
      // (still holding untouched df-field spans) and the display copy
      // (already real <input> tags), each disabled going forward.
      const checkInputs = contentRef.current.querySelectorAll(
        'input[data-field="checkbox"], input[data-field="radio"]'
      );
      checkInputs.forEach((input) => {
        const el = input as HTMLInputElement;
        const type = el.getAttribute('data-field') as 'checkbox' | 'radio';
        const fieldId = el.getAttribute('data-field-id') ?? '';
        const groupName = el.getAttribute('data-field-group') ?? '';
        const isChecked = el.checked;

        finalContent = finalContent.replace(
          new RegExp(
            `<span class="df-field" data-field-type="${type}" data-field-id="${escapeRegExp(
              fieldId
            )}" data-field-group="${escapeRegExp(
              groupName
            )}">([\\s\\S]*?)<\\/span>`
          ),
          (_match: string, label: string) =>
            buildCheckFieldHtml(type, fieldId, groupName, label, isChecked, true)
        );

        updatedRendered = updatedRendered.replace(
          new RegExp(
            `<input type="${type}" data-field="${type}" data-field-id="${escapeRegExp(
              fieldId
            )}"[^>]*\\/>`
          ),
          buildCheckInputTag(type, fieldId, groupName, isChecked, true)
        );
      });

      setRenderedContent(updatedRendered);
    }

    const updatedForm: ConsentForm = {
      PatientID: patientId,
      ...form,
      Content: finalContent,
      Signature,
      Status: 'Signed',
      SignedDate: new Date().toISOString()
    };

    if (intakeSession) {
      setSignatureOpen(false);
      onFormSigned(form.FormID, Signature, updatedRendered);
      isSubmittingRef.current = false;
      return;
    }

    try {
      const response = await dispatch(saveConsentForm(updatedForm));

      if (response.payload.result === 'success') {
        setSignatureOpen(false);
        decrementPendingCount();
        setSnackbarMessage('Consent form signed successfully.');
        setSnackbarSeverity('success');
        setSnackbarOpen(true);
        onFormSigned(form.FormID, Signature, updatedRendered);
        triggerRefresh();
        setCountdown(5);

        // ── Upload PDF — uses shared generateFormattedPDF ─────────────
        // Produces identical output to Download PDF so Document Viewer
        // shows the same formatted content (no þÿ, correct bold, header/footer,
        // and no duplicate acknowledgement block)
        let documentFile: File | null = null;
        try {
          const patientFullName =
            firstName && lastName
              ? `${firstName} ${lastName}`
              : firstName ?? lastName ?? null;
          documentFile = await buildSignedConsentPdf(
            form,
            Signature,
            updatedRendered,
            form.SignedByName ?? patientFullName
          );
        } catch (err) {
          console.error('PDF generation for upload failed:', err);
        }

        // unwrap(): a dispatched thunk resolves even when it was rejected, so without it a failed
        // upload (or a PDF that couldn't be generated) passed silently and no document was filed.
        try {
          await dispatch(
            uploadAndSaveConsentFormDocument({
              patientId: patientId ?? '',
              practiceId: practiceId ?? '',
              title: form.Title,
              documentFile
            })
          ).unwrap();
        } catch (err) {
          console.error('Consent form document upload failed:', err);
          setSnackbarMessage('Form signed, but document upload failed.');
          setSnackbarSeverity('error');
          setSnackbarOpen(true);
        }
      } else {
        setSnackbarMessage(response.payload.result);
        setSnackbarSeverity('error');
        setSnackbarOpen(true);
      }
    } catch {
      setSnackbarMessage('Something went wrong while saving.');
      setSnackbarSeverity('error');
      setSnackbarOpen(true);
    } finally {
      isSubmittingRef.current = false;
    }
  };

  // ── 7. Empty states ───────────────────────────────────────────────────
  if (!form) {
    if (noForms) return <Box height="100%" />;
    return (
      <Box
        height="100%"
        display="flex"
        alignItems="center"
        justifyContent="center"
        color="text.secondary"
      >
        <Typography variant="body1">Please select a form to view.</Typography>
      </Box>
    );
  }

  // ── 8. Render ─────────────────────────────────────────────────────────
  return (
    <>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          position: 'relative'
        }}
      >
        {/* Header */}
        <Box
          sx={{
            px: { xs: 2, sm: 3 },
            py: 2,
            borderBottom: '1px solid #ddd',
            bgcolor: 'background.paper',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 1,
            zIndex: 2,
            flexShrink: 0
          }}
        >
          <Typography
            variant="h6"
            fontWeight={600}
            sx={{
              minWidth: 0,
              flex: '1 1 auto',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontSize: { xs: '1rem', sm: '1.25rem' }
            }}
          >
            {form.Title}
          </Typography>
          <Box sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
            {form.Status === 'Signed' && (
              <Button
                onClick={handleDownloadPDF}
                size="small"
                startIcon={<DownloadIcon />}
                sx={{ mr: 1 }}
              >
                Download PDF
              </Button>
            )}
            <Button
              onClick={handlePrint}
              size="small"
              startIcon={<PrintIcon />}
            >
              Print
            </Button>
          </Box>
        </Box>

        {/* Scrollable content */}
        <Box
          ref={contentRef}
          sx={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'hidden',
            px: 3,
            py: 2,
            background: 'linear-gradient(to right, #fefefe, #f5f7fa)',
            borderRadius: 2,
            position: 'relative',
            '& p, & h1, & h2, & h3, & h4, & h5, & h6': { textAlign: 'unset' },
            '& [style*="text-align: center"]': {
              textAlign: 'center !important'
            },
            '& [style*="text-align: right"]': {
              textAlign: 'right  !important'
            },
            '& [style*="text-align: left"]': { textAlign: 'left   !important' },
            '& [style*="text-align:center"]': {
              textAlign: 'center !important'
            },
            '& [style*="text-align:right"]': { textAlign: 'right  !important' },
            '& [style*="text-align:left"]': { textAlign: 'left   !important' },
            '& .center-align, & .text-center': {
              textAlign: 'center !important'
            },
            '& .right-align,  & .text-right': {
              textAlign: 'right  !important'
            },
            '& .left-align,   & .text-left': { textAlign: 'left   !important' },
            '& ul, & ol': {
              marginLeft: '20px !important',
              paddingLeft: '8px !important',
              marginTop: '4px !important',
              marginBottom: '8px !important'
            },
            '& ul': {
              listStyleType: 'disc    !important',
              listStylePosition: 'outside !important'
            },
            '& ol': {
              listStyleType: 'decimal !important',
              listStylePosition: 'outside !important'
            },
            '& li': {
              display: 'list-item !important',
              marginBottom: '4px !important',
              lineHeight: '1.65 !important'
            },
            '& li p, & li > p': {
              display: 'inline !important',
              margin: '0 !important',
              padding: '0 !important'
            },
            '& ul ul, & ol ol, & ul ol, & ol ul': {
              marginLeft: '16px !important',
              paddingLeft: '8px !important',
              marginTop: '2px !important',
              marginBottom: '2px !important'
            }
          }}
        >
          <div
            className="consent-form-content"
            dangerouslySetInnerHTML={{ __html: renderedContent }}
          />
        </Box>

        {/* Footer */}
        <Box
          sx={{
            px: 3,
            py: 2,
            borderTop: '1px solid #ddd',
            bgcolor: 'background.paper',
            flexShrink: 0,
            zIndex: 2,
            textAlign: 'right'
          }}
        >
          {form.Status === 'Pending' && (
            <Button
              variant="contained"
              color="primary"
              sx={{ borderRadius: '5px' }}
              onClick={handleOpenSignature}
            >
              Sign
            </Button>
          )}
          {form.Status === 'Signed' && onResign && (
            <Button
              variant="outlined"
              color="primary"
              sx={{ borderRadius: '5px' }}
              onClick={onResign}
            >
              Sign again
            </Button>
          )}
        </Box>
      </Box>

      {/* Countdown overlay */}
      {countdown !== null &&
        countdown > 0 &&
        pendingForms.some((f) => f.Status === 'Pending') && (
          <Box
            sx={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              bgcolor: 'white',
              opacity: 0.95,
              color: '#1976d2',
              p: 4,
              borderRadius: 3,
              boxShadow: '0px 4px 20px rgba(0,0,0,0.15)',
              textAlign: 'center',
              zIndex: 1300,
              minWidth: { xs: 240, sm: 300 },
              maxWidth: '90vw',
              pointerEvents: 'none'
            }}
          >
            <Typography variant="body1" fontWeight={500}>
              Loading the next consent form in
            </Typography>
            <Typography
              variant="h2"
              sx={{ mt: 1, animation: `${bounce} 1s ease-in-out infinite` }}
            >
              {countdown}
            </Typography>
          </Box>
        )}

      {/* All-signed message */}
      {showAllSignedMessage && (
        <Box
          sx={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            bgcolor: 'white',
            opacity: 0.95,
            color: 'green',
            p: 4,
            borderRadius: 3,
            boxShadow: '0px 4px 20px rgba(0,0,0,0.15)',
            textAlign: 'center',
            zIndex: 1300,
            minWidth: { xs: 240, sm: 300 },
            maxWidth: '90vw',
            transition: 'opacity 0.5s ease-in-out',
            pointerEvents: 'none'
          }}
        >
          <Typography variant="h6" fontWeight={600}>
            🎉 You have completed all pending consent forms!
          </Typography>
        </Box>
      )}

      <SignatureDialog
        open={signatureOpen}
        onClose={handleCloseSignature}
        onSave={handleSaveSignature}
      />

      <Snackbar
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        open={snackbarOpen}
        autoHideDuration={3000}
        onClose={() => setSnackbarOpen(false)}
      >
        <Alert
          onClose={() => setSnackbarOpen(false)}
          severity={snackbarSeverity}
          variant="filled"
        >
          {snackbarMessage}
        </Alert>
      </Snackbar>
    </>
  );
};

export default ConsentFormViewer;
