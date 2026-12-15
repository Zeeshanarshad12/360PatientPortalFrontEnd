import type { CSSProperties, ReactNode } from 'react';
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
  data?: { textAlign?: string; 'text-align'?: string };
};
type DraftEntity = { type?: string; data?: Record<string, unknown> };

/** A tick box the EMR's consent editor places (a Checkbox / RadioButton entity): its label is the field's name, else the
 * text it covers. Radio buttons of one group are one choice. */
type CheckField = { type: 'checkbox' | 'radio'; label: string; group: string };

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
    if (entity?.type !== 'Checkbox' && entity?.type !== 'RadioButton') continue;
    const isCheckbox = entity.type === 'Checkbox';
    const data = (entity.data?.[isCheckbox ? 'checkbox' : 'radioButton'] ?? {}) as Record<string, unknown>;
    // Offsets are UTF-16 units; the walk is by code point - convert.
    const start = Array.from(text.slice(0, r.offset)).length;
    const covered = text.slice(r.offset, r.offset + r.length);
    const field: CheckField = {
      type: isCheckbox ? 'checkbox' : 'radio',
      label: String(data.name ?? covered).trim(),
      group: String(data.groupName ?? '')
    };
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
  const caption = witness ? (fill.witness?.name ? `Witness: ${fill.witness.name}` : null) : fill.signedBy ? `Signed By: ${fill.signedBy}` : null;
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
  const mark = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, not an optimizable asset */}
      <img src={signature} alt={witness ? 'Witness Signature' : 'Signature'} style={{ display: 'block', height: 64, width: 'auto', maxWidth: 'min(250px, 100%)' }} />
      {caption && <span style={{ display: 'block', marginTop: 4, fontSize: '0.8125rem', fontWeight: 700 }}>{caption}</span>}
    </>
  );
  if (!fill.onResign)
    return (
      <span {...lineAttr} style={{ display: 'block', margin: '4px 0' }}>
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
      style={{ display: 'block', margin: '4px 0', padding: 4, border: 0, borderRadius: 6, background: 'transparent', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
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
  const shown = (part: string) => (tags ? fillMergeTags(part, tags) : part);
  if (!BLANK_RE.test(text)) return shown(text);
  let offset = at?.offset ?? 0;
  // split with a capture group: even indexes are text, odd ones the blank markers.
  return text.split(BLANK_RE).map((part, i) => {
    const start = offset;
    offset += part.length;
    if (i % 2 === 0) return shown(part);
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
function renderInline(block: DraftBlock, at?: { block: number; fill: ConsentFill }, fields?: (CheckField | undefined)[] | null): ReactNode {
  const ranges = (block.inlineStyleRanges ?? []).filter((r) => STYLE_CSS[r.style]);
  if (!ranges.length && !fields) return withBlanks(block.text, 't', at && { ...at, offset: 0 });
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
  const styleOf = (styles: string): CSSProperties => Object.assign({}, ...styles.split(' ').map((s) => STYLE_CSS[s]));
  let offset = 0;
  return runs.map((run, i) => {
    const runAt = at && { ...at, offset };
    offset += run.text.length;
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
        <p key={key} style={{ margin: '0 0 8px', whiteSpace: 'pre-wrap', ...style }}>
          {content}
        </p>
      );
    }
  });
  flush();

  return <div>{out}</div>;
}
