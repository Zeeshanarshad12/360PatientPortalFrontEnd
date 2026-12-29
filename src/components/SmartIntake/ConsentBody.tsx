import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { blankKey, fillMergeTags, type ConsentBlankPlan } from './consentRules';

/**
 * A consent form's text as the EMR stores it - Draft.js raw content (`{ blocks, entityMap }`, the EMR's
 * consent editor output) - rendered for filling in and signing. Ported from Summit Connect's Tablet View
 * (DQ_Patient_Access_Console components/patient-wizard/consent-body.tsx) so the portal's Visit Intake shows,
 * fills and signs a form the same way; Tailwind classes became inline styles. The element structure and the
 * data-* markers are kept as they are: the signed copy (ConsentStep signedFormHtml) and its PDF (consentPdf.ts)
 * read them. Anything that isn't Draft.js content is shown as plain text.
 */
type DraftStyleRange = { offset: number; length: number; style: string };
type DraftBlock = {
  key?: string;
  text: string;
  type: string;
  inlineStyleRanges?: DraftStyleRange[];
  entityRanges?: { offset: number; length: number; key: number | string }[];
  data?: { textAlign?: string; 'text-align'?: string; [key: string]: unknown };
};
type DraftEntity = { type?: string; data?: Record<string, unknown> };

/** An image the EMR's form editor placed in its own block (an "atomic" block whose entity is an IMAGE: e.g. a letterhead
 * header or an address footer). Same rules as Summit Connect (lib/rules/consent-content.ts consentImageOf). */
type ConsentImage = { src: string; alt: string; width: string; align: 'left' | 'center' | 'right' };

/** Only pictures the form itself carries: an inline data: image (what the EMR editor stores) or an https address. Anything
 * else (javascript:, data:text/html ...) is dropped. */
function safeImageSrc(src: unknown): string | null {
  if (typeof src !== 'string') return null;
  const s = src.trim();
  if (/^data:image\/(png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i.test(s)) return s;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return null;
}

/** The image of an "atomic" block, or null when it isn't one (or its source isn't allowed). */
function consentImageOf(block: DraftBlock, entityMap: Record<string, DraftEntity>): ConsentImage | null {
  if (block.type !== 'atomic') return null;
  const key = block.entityRanges?.[0]?.key;
  const entity = key == null ? undefined : entityMap[String(key)];
  if (!entity || !/^image$/i.test(entity.type ?? '')) return null;
  const src = safeImageSrc(entity.data?.src);
  if (!src) return null;
  const w = String(entity.data?.width ?? '');
  const width = /^\d+(\.\d+)?(%|px)?$/.test(w) ? (/^\d+(\.\d+)?$/.test(w) ? `${w}px` : w) : '100%';
  const rawAlign = String(entity.data?.alignment ?? block.data?.textAlign ?? block.data?.['text-align'] ?? 'center').toLowerCase();
  const align = rawAlign === 'left' || rawAlign === 'right' ? rawAlign : 'center';
  return { src, alt: typeof entity.data?.alt === 'string' ? entity.data.alt : '', width, align };
}

/** A tick box the EMR's consent editor places (a Checkbox / RadioButton entity): its label is the field's name, else the
 * text it covers. Radio buttons of one group are one choice. */
type CheckField =
  | { type: 'checkbox' | 'radio'; label: string; group: string }
  /** A picture inside a line of text (an IMAGE entity on a text block, not an "atomic" block of its own): a letterhead logo in a
   * column beside the practice's name. */
  | { type: 'image'; image: ConsentImage };

function parseDraftContent(body: string): { blocks: DraftBlock[]; entityMap: Record<string, DraftEntity> } | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as { blocks?: unknown; entityMap?: unknown };
    if (!Array.isArray(parsed.blocks)) return null;
    const entityMap = parsed.entityMap && typeof parsed.entityMap === 'object' ? (parsed.entityMap as Record<string, DraftEntity>) : {};
    return { blocks: parsed.blocks as DraftBlock[], entityMap };
  } catch {
    return null;
  }
}

/** The block's tick-box fields by character: field[i] is the field covering character i (code points, as renderInline
 * walks the text), or undefined. */
function checkFieldsOf(block: DraftBlock, entityMap: Record<string, DraftEntity>, text: string): (CheckField | undefined)[] | null {
  let fields: (CheckField | undefined)[] | null = null;
  for (const r of block.entityRanges ?? []) {
    const entity = entityMap[String(r.key)];
    // Offsets are UTF-16 units; the walk is by code point - convert.
    const start = Array.from(text.slice(0, r.offset)).length;
    const covered = text.slice(r.offset, r.offset + r.length);
    let field: CheckField;
    if (/^image$/i.test(entity?.type ?? '')) {
      const image = consentImageOf({ type: 'atomic', text: '', entityRanges: [r], data: block.data }, entityMap);
      if (!image) continue;
      field = { type: 'image', image };
    } else {
      if (entity?.type !== 'Checkbox' && entity?.type !== 'RadioButton') continue;
      const isCheckbox = entity.type === 'Checkbox';
      const data = (entity.data?.[isCheckbox ? 'checkbox' : 'radioButton'] ?? {}) as Record<string, unknown>;
      field = { type: isCheckbox ? 'checkbox' : 'radio', label: String(data.name ?? covered).trim(), group: String(data.groupName ?? '') };
    }
    fields ??= [];
    for (let i = start; i < start + Array.from(covered).length; i++) fields[i] = field;
  }
  return fields;
}

const BLANK_INPUT_STYLE: CSSProperties = {
  display: 'inline-block',
  maxWidth: '100%',
  margin: '0 2px',
  padding: '0 4px',
  border: 0,
  borderBottom: '2px solid currentColor',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  outline: 'none'
};

/** A tick box the patient ticks (checkbox) or picks (radio). Its state is read when the form is signed - the signed copy
 * keeps it ticked or empty (ConsentStep signedFormHtml), as a typed blank keeps its text. */
function TickBox({ type, label, group, checked }: { type: 'checkbox' | 'radio'; label?: string; group?: string; checked?: boolean }) {
  return (
    <label style={{ margin: '0 2px', display: 'inline-flex', alignItems: 'baseline', gap: 6, cursor: 'pointer' }}>
      <input
        type={type}
        name={type === 'radio' ? `consent-radio-${group || label}` : undefined}
        aria-label={label || 'Tick Box'}
        defaultChecked={checked}
        style={{ width: '1.1em', height: '1.1em', flexShrink: 0, alignSelf: 'center', cursor: 'pointer' }}
      />
      {label && <span>{label}</span>}
    </label>
  );
}

const STYLE_CSS: Record<string, CSSProperties> = {
  BOLD: { fontWeight: 700 },
  ITALIC: { fontStyle: 'italic' },
  UNDERLINE: { textDecoration: 'underline' },
  STRIKETHROUGH: { textDecoration: 'line-through' }
};

const COLOR_STYLE = /^color-(rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*[\d.]+\s*)?\)|#[0-9a-f]{3}(?:[0-9a-f]{3})?)$/i;

/** An inline style's CSS: the ones above, or "fontsize-<points>" (a letterhead's large name, its small print) as that many
 * points - the signed copy's PDF (consentPdf.ts) reads the same size off the span. */
function styleCss(style: string): CSSProperties | undefined {
  const size = /^fontsize-(\d{1,2}(?:\.\d)?)$/i.exec(style);
  if (size) return { fontSize: `${size[1]}pt` };
  // "color-rgb(127,127,127)" / "color-#7f7f7f" (the EHR editor's colour picker): a letterhead in grey, as on the paper form.
  const color = COLOR_STYLE.exec(style);
  return color ? { color: color[1] } : STYLE_CSS[style];
}

/** A text set wholly in one size of its own ("fontsize-6": a letterhead's columns of names): that size, for the paragraph or
 * column around it, so its lines are spaced for it. Small print inside a normal-size paragraph keeps each line as tall as the
 * form's own text, which spread a letterhead's names out far more than on the paper form. (Summit Connect's consent-body.tsx.) */
function ownSize(block: DraftBlock): CSSProperties | undefined {
  const sizes = (block.inlineStyleRanges ?? []).filter((r) => /^fontsize-/i.test(r.style));
  if (!sizes.length) return undefined;
  let size: string | undefined;
  for (let i = 0; i < block.text.length; i++) {
    if (!block.text[i].trim()) continue;
    const at = new Set(sizes.filter((r) => i >= r.offset && i < r.offset + r.length).map((r) => r.style.toLowerCase()));
    const only = at.size === 1 ? [...at][0] : undefined;
    if (!only || (size && only !== size)) return undefined;
    size = only;
  }
  const css = size ? styleCss(size) : undefined;
  return css?.fontSize ? { fontSize: css.fontSize, lineHeight: 1.3 } : undefined;
}

/** A block's text with its soft line breaks ("\n" - one Draft.js block on several lines: an address) as <br>s. */
function lineBreaks(text: string, keyPrefix: string): ReactNode {
  if (!text.includes('\n')) return text;
  return text.split('\n').flatMap((line, i) => (i ? [<br key={`${keyPrefix}-br${i}`} />, line] : [line]));
}

/** A fill-in blank: the EMR's consent editor's literal word "InputTextField" (empty) or an Input<Tag> word ("InputPatientName" -
 * pre-filled with the tag's value, consentRules.ts planConsentBlanks), a line typed as underscores ("1. ______"), or a tick box
 * typed as a character - ☐ (☑ / ☒ already ticked) - which the patient ticks. */
const BLANK_RE = /(\bInput[A-Z][A-Za-z0-9]*\b|_{3,}|[☐☑☒])/;
const TICK_CHAR = /^[☐☑☒]$/;

/** The form filled in for the patient (consentRules.ts planConsentBlanks) - blanks pre-filled, and the signature (with who
 * signed) on the form's signature line. */
export type ConsentFill = {
  plan: ConsentBlankPlan;
  /** The signature made for this visit (data URL), once signed. */
  signature: string | null;
  signedBy?: string | null;
  /** The witness's signature and name, on a form with a witness's signature line (plan.hasWitnessLine), once signed here. */
  witness?: { signature: string; name: string } | null;
  /** Merge tag -> the patient's value (consentRules.ts mergeTagValues): PatientFullName, PatientDOB, CurrentDate... */
  tags?: Record<string, string>;
  /** Tapping the signature on the line opens the signature dialog again, to sign anew (it replaces this one). */
  onResign?: () => void;
};

/** Where a run of text sits: its block and offset in that block's text, so a blank finds its entry in the fill plan. */
type At = { block: number; offset: number; fill: ConsentFill };

/** The signature on the form's signature line, below its label, with who signed under it - the patient's, or (`witness`)
 * the witness's on the witness's line. */
function SignatureMark({ fill, witness }: { fill: ConsentFill; witness?: boolean }) {
  const signature = witness ? fill.witness?.signature : fill.signature;
  // data-signature-line / data-witness-line: where the signed copy puts each signature (ConsentStep signedFormHtml).
  const lineAttr = witness ? { 'data-witness-line': '' } : { 'data-signature-line': '' };
  if (!signature)
    return (
      <span
        {...lineAttr}
        aria-label={witness ? 'Witness Signature Line' : 'Signature Line'}
        style={{ display: 'inline-block', width: 240, maxWidth: '100%', borderBottom: '2px solid currentColor' }}
      >
        &nbsp;
      </span>
    );
  // The signature sits on its line of text, in place of the blank (the line's "DATE: …" stays beside it); "Signed By" /
  // "Witness" goes on the line under it (ConsentBody), as in the signed copy's PDF.
  const mark = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, not an optimizable asset */}
      <img src={signature} alt={witness ? 'Witness Signature' : 'Signature'} style={{ display: 'block', height: 48, width: 'auto', maxWidth: 'min(240px, 100%)' }} />
    </>
  );
  if (!fill.onResign)
    return (
      <span {...lineAttr} style={{ display: 'inline-block', minWidth: 240, verticalAlign: 'bottom' }}>
        {mark}
      </span>
    );
  return (
    <button
      type="button"
      {...lineAttr}
      onClick={fill.onResign}
      aria-label="Signature - Tap To Sign Again"
      title="Tap To Sign Again"
      style={{ display: 'inline-block', minWidth: 240, verticalAlign: 'bottom', margin: 0, padding: '0 4px', border: 0, borderRadius: 6, background: 'transparent', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
    >
      {mark}
    </button>
  );
}

/** Each fill-in blank is an inline underlined text box - an underscore line keeps roughly its typed length. With a fill plan a
 * blank comes pre-filled, and the signature line shows the signature. Blanks stay editable after signing (the signed copy
 * takes what's typed when it is filed). */
function withBlanks(text: string, keyPrefix: string, at?: At): ReactNode {
  // Merge tags are filled in the text shown only: blank offsets are positions in the stored text.
  const tags = at?.fill.tags;
  const shown = (part: string, i = 0) => lineBreaks(tags ? fillMergeTags(part, tags) : part, `${keyPrefix}-${i}`);
  if (!BLANK_RE.test(text)) return shown(text);
  let offset = at?.offset ?? 0;
  // split with a capture group: even indexes are text, odd ones the blank markers.
  return text.split(BLANK_RE).map((part, i) => {
    const start = offset;
    offset += part.length;
    if (i % 2 === 0) return <Fragment key={`${keyPrefix}-t${i}`}>{shown(part, i)}</Fragment>;
    if (TICK_CHAR.test(part)) return <TickBox key={`${keyPrefix}-f${i}`} type="checkbox" checked={part !== '☐'} />;
    const planned = at?.fill.plan.blanks.get(blankKey(at.block, start));
    if (at && planned?.kind === 'signature') return <SignatureMark key={`${keyPrefix}-f${i}`} fill={at.fill} />;
    if (at && planned?.kind === 'witness') return <SignatureMark key={`${keyPrefix}-f${i}`} fill={at.fill} witness />;
    const value = planned?.kind === 'input' ? planned.value : '';
    const width = part.startsWith('Input')
      ? value
        ? `${Math.min(Math.max(value.length + 2, 12), 60)}ch`
        : '8rem'
      : `${Math.min(Math.max(part.length, value.length + 2, 8), 60)}ch`;
    return <input key={`${keyPrefix}-f${i}`} type="text" aria-label="Fill In" defaultValue={value || undefined} style={{ ...BLANK_INPUT_STYLE, width }} />;
  });
}

/** Splits a block's text into runs that share the same inline styles. */
function renderInline(
  block: DraftBlock,
  at?: { block: number; fill: ConsentFill; base?: number },
  fields?: (CheckField | undefined)[] | null
): ReactNode {
  const ranges = (block.inlineStyleRanges ?? []).filter((r) => styleCss(r.style));
  // `base`: where this text starts in its block's stored text (a column of a row), so a blank finds its entry in the fill plan.
  const base = at?.base ?? 0;
  if (!ranges.length && !fields) return withBlanks(block.text, 't', at && { block: at.block, fill: at.fill, offset: base });
  const chars = Array.from(block.text);
  const styleAt = (i: number) =>
    ranges
      .filter((r) => i >= r.offset && i < r.offset + r.length)
      .map((r) => r.style)
      .sort()
      .join(' ');

  // A tick-box field is one run (its label replaces the text it covers), styled as its first character.
  const runs: { text: string; styles: string; field?: CheckField }[] = [];
  chars.forEach((ch, i) => {
    const field = fields?.[i];
    const last = runs[runs.length - 1];
    if (field) {
      if (last?.field === field) last.text += ch;
      else runs.push({ text: ch, styles: styleAt(i), field });
      return;
    }
    const styles = styleAt(i);
    if (last && !last.field && last.styles === styles) last.text += ch;
    else runs.push({ text: ch, styles });
  });
  const styleOf = (styles: string): CSSProperties => Object.assign({}, ...styles.split(' ').map(styleCss));
  let offset = base;
  return runs.map((run, i) => {
    const runAt = at && { block: at.block, fill: at.fill, offset };
    offset += run.text.length;
    if (run.field?.type === 'image') {
      const { src, alt, width } = run.field.image;
      return (
        // eslint-disable-next-line @next/next/no-img-element -- the form's own inline picture (data: / https), not an app asset
        <img
          key={i}
          src={src}
          alt={alt}
          data-consent-image=""
          style={{ width, maxWidth: '100%', height: 'auto', display: 'inline-block', verticalAlign: 'middle' }}
        />
      );
    }
    if (run.field) {
      const box = <TickBox type={run.field.type} label={run.field.label} group={run.field.group} />;
      return run.styles ? (
        <span key={i} style={styleOf(run.styles)}>
          {box}
        </span>
      ) : (
        <span key={i}>{box}</span>
      );
    }
    // With a fill: a run of underlined spaces is a line to write on ("Person accompanying patient: ⎵⎵⎵⎵"), so it's a text box
    // to type in, as long as the line.
    if (at && run.styles.split(' ').includes('UNDERLINE') && run.text.length >= 3 && !run.text.trim()) {
      return (
        <input key={i} type="text" aria-label="Fill In" style={{ ...BLANK_INPUT_STYLE, width: `${Math.min(Math.max(run.text.length, 8), 60)}ch` }} />
      );
    }
    return run.styles ? (
      <span key={i} style={styleOf(run.styles)}>
        {withBlanks(run.text, `r${i}`, runAt)}
      </span>
    ) : (
      <span key={i}>{withBlanks(run.text, `r${i}`, runAt)}</span>
    );
  });
}

/**
 * A block laid out as a row of columns: its text split at each tab ("PATIENT SIGNATURE: ____<tab>DATE: CurrentDate", a
 * letterhead's three columns of names, a footer's two addresses), so what follows a tab starts at the same place on every row -
 * as the paper form's tab stops / table do. `data.columns`: each column's share of the width ([60, 40]), else equal shares;
 * `data.verticalAlign`: top / center / bottom (the default - a label next to a signature stays on its line). Each column is a
 * block of its own text: its slice of the block's styles and entities, `base` its start in the block's text. Same as Summit
 * Connect (components/patient-wizard/consent-body.tsx columnsOf).
 */
type ColumnCell = { block: DraftBlock; base: number };
function columnsOf(block: DraftBlock): { cells: ColumnCell[]; widths: number[]; valign: 'start' | 'center' | 'end' } | null {
  if (!block.text.includes('\t') || block.type === 'atomic' || block.type === 'code-block') return null;
  const cells: ColumnCell[] = [];
  let start = 0;
  for (const part of block.text.split('\t')) {
    const end = start + part.length;
    const clip = <R extends { offset: number; length: number }>(ranges: R[] | undefined, whole: boolean) =>
      (ranges ?? []).flatMap((r) => {
        const from = Math.max(r.offset, start);
        const to = Math.min(r.offset + r.length, end);
        if (to <= from || (whole && (r.offset < start || r.offset + r.length > end))) return [];
        return [{ ...r, offset: from - start, length: to - from }];
      });
    cells.push({
      base: start,
      // An entity (a tick box, a picture) belongs to the column that holds all of it; a style is cut at the column's edges.
      block: { ...block, text: part, inlineStyleRanges: clip(block.inlineStyleRanges, false), entityRanges: clip(block.entityRanges, true) }
    });
    start = end + 1;
  }
  const raw = Array.isArray(block.data?.columns) ? (block.data.columns as unknown[]).map(Number) : [];
  const widths = raw.length === cells.length && raw.every((w) => Number.isFinite(w) && w > 0) ? raw : cells.map(() => 1);
  const v = String(block.data?.verticalAlign ?? '').toLowerCase();
  return { cells, widths, valign: v === 'top' ? 'start' : v === 'center' || v === 'middle' ? 'center' : 'end' };
}

/** The form's texts as the fill plan reads them: each Draft.js block's text, or the whole text as one. */
export function consentTexts(body: string): string[] {
  return parseDraftContent(body)?.blocks.map((b) => b.text) ?? [body];
}

const HEADING_STYLE: Record<string, CSSProperties> = {
  'header-one': { fontSize: '1.125rem' },
  'header-two': { fontSize: '1rem' },
  'header-three': { fontSize: '0.875rem' },
  'header-four': { fontSize: '0.875rem' },
  'header-five': { fontSize: '0.875rem' },
  'header-six': { fontSize: '0.875rem' }
};

/** The captions under a block's signature lines once signed — "Signed By: …" for the patient's, "Witness: …" for the
 * witness's. data-signature-caption: the signed copy writes its own (signedFormHtml), so it drops these. */
function signatureCaptions(fill: ConsentFill | undefined, blockIndex: number): string[] {
  if (!fill) return [];
  const captions: string[] = [];
  fill.plan.blanks.forEach((blank, key) => {
    if (!key.startsWith(`${blockIndex}:`)) return;
    if (blank.kind === 'signature' && fill.signature && fill.signedBy) captions.push(`Signed By: ${fill.signedBy}`);
    if (blank.kind === 'witness' && fill.witness?.signature && fill.witness.name) captions.push(`Witness: ${fill.witness.name}`);
  });
  return captions;
}

export function ConsentBody({ body, fill }: { body: string; fill?: ConsentFill }) {
  const draft = parseDraftContent(body);
  const blocks = draft?.blocks;
  if (!draft || !blocks) return <div style={{ whiteSpace: 'pre-wrap' }}>{withBlanks(body, 'p', fill && { block: 0, offset: 0, fill })}</div>;

  // Consecutive list items render inside one <ul>/<ol>.
  const out: ReactNode[] = [];
  let list: { type: 'ul' | 'ol'; items: ReactNode[] } | null = null;
  const flush = () => {
    if (!list) return;
    const style: CSSProperties = { margin: '0 0 8px', paddingLeft: 20, listStyleType: list.type === 'ul' ? 'disc' : 'decimal' };
    out.push(
      list.type === 'ul' ? (
        <ul key={`l${out.length}`} style={style}>
          {list.items}
        </ul>
      ) : (
        <ol key={`l${out.length}`} style={style}>
          {list.items}
        </ol>
      )
    );
    list = null;
  };

  blocks.forEach((block, i) => {
    const align = (block.data?.textAlign ?? block.data?.['text-align']) as CSSProperties['textAlign'] | undefined;
    const style: CSSProperties | undefined = align ? { textAlign: align } : undefined;
    const content = renderInline(block, fill && { block: i, fill }, checkFieldsOf(block, draft.entityMap, block.text));
    // Block keys aren't reliably unique in stored forms (several "space1" blocks), so add the index.
    const key = `${block.key ?? 'b'}-${i}`;

    if (block.type === 'unordered-list-item' || block.type === 'ordered-list-item') {
      const type = block.type === 'unordered-list-item' ? 'ul' : 'ol';
      if (list?.type !== type) flush();
      list ??= { type, items: [] };
      list.items.push(
        <li key={key} style={style}>
          {content}
        </li>
      );
      return;
    }
    flush();

    // A row of columns. data-columns / data-cell: the signed copy's PDF (consentPdf.ts) draws each column in its own share of
    // the page's width, and puts "Signed By" in the column of its signature (ConsentStep signedFormHtml).
    const row = columnsOf(block);
    if (row) {
      out.push(
        <div
          key={key}
          data-columns={row.widths.join(',')}
          data-valign={row.valign}
          style={{
            marginBottom: 8,
            display: 'grid',
            gridTemplateColumns: row.widths.map((w) => `minmax(0, ${w}fr)`).join(' '),
            columnGap: 16,
            alignItems: row.valign
          }}
        >
          {row.cells.map((cell, c) => (
            <div key={c} data-cell="" style={{ textAlign: align ?? 'left', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', ...ownSize(cell.block) }}>
              {renderInline(cell.block, fill && { block: i, fill, base: cell.base }, checkFieldsOf(cell.block, draft.entityMap, cell.block.text))}
            </div>
          ))}
        </div>
      );
      signatureCaptions(fill, i).forEach((caption, c) =>
        out.push(
          <p key={`${key}-sig${c}`} data-signature-caption="" style={{ margin: '0 0 8px', fontSize: '0.8125rem', fontWeight: 700 }}>
            {caption}
          </p>
        )
      );
      return;
    }

    // An image the EMR's editor placed in its own block (a letterhead header, an address footer), as the EMR shows it. The
    // signed copy's PDF (consentPdf.ts) draws an <img> as an image of its own.
    const image = consentImageOf(block, draft.entityMap);
    if (image) {
      out.push(
        <div key={key} style={{ marginBottom: 8, textAlign: image.align, backgroundColor: '#fff', borderRadius: 2 }}>
          {/* At most about a printed page wide (never stretched), on a white band across the form so a letterhead spans it as on paper;
              data-consent-image: the signed copy's
              PDF draws it across the page, not as a small picture. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- the form's own inline picture (data: / https), not an app asset */}
          <img
            src={image.src}
            alt={image.alt}
            data-consent-image=""
            style={{ width: image.width, maxWidth: 'min(100%, 640px)', height: 'auto', display: 'inline-block' }}
          />
        </div>
      );
      return;
    }

    // data-spacer / data-block: what the block is, for the signed copy's PDF (consentPdf.ts) - a blank line keeps its gap, a
    // heading its size. The "font-semibold" class marks a heading for the signed copy, which makes it bold (signedFormHtml).
    if (!block.text.trim()) {
      out.push(<div key={key} style={{ height: 8 }} data-spacer="" />);
    } else if (HEADING_STYLE[block.type]) {
      out.push(
        <div key={key} className="font-semibold" style={{ marginBottom: 6, fontWeight: 600, ...HEADING_STYLE[block.type], ...style }} data-block={block.type}>
          {content}
        </div>
      );
    } else if (block.type === 'blockquote') {
      out.push(
        <blockquote key={key} style={{ margin: '0 0 8px', borderLeft: '2px solid #ccc', paddingLeft: 12, fontStyle: 'italic', ...style }}>
          {content}
        </blockquote>
      );
    } else {
      out.push(
        <p key={key} style={{ margin: '0 0 8px', whiteSpace: 'pre-wrap', ...style, ...ownSize(block) }}>
          {content}
        </p>
      );
    }
    signatureCaptions(fill, i).forEach((caption, c) =>
      out.push(
        <p key={`${key}-sig${c}`} data-signature-caption="" style={{ margin: '0 0 8px', fontSize: '0.8125rem', fontWeight: 700 }}>
          {caption}
        </p>
      )
    );
  });
  flush();

  return <div>{out}</div>;
}
