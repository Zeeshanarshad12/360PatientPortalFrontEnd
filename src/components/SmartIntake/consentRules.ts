/** Copied from Summit Connect (DQ_Patient_Access_Console lib/rules/tablet-intake.ts) so the portal's Visit Intake fills,
 * plans and files consent forms by the same rules as the Tablet View. Keep the two in step. */
/**
 * Tablet View's Fill Intake & Consent (components/tablet/tablet-intake.tsx) — the rules it adds on top of the shared staff
 * intake, all taken from the patient portal (DQ_EHR_MYHEALTH_FRONTEND ehr.patientportal.next13): Demographics identity
 * fields shown but locked (SmartIntake/fieldRules.ts LOCKED_CODES), and consent forms signed on the form's own signature line
 * (ConsentForms/components/ConsentFormViewer.tsx labelBefore / the signature-line replacement), whose fill-in blanks are set
 * in the form itself: InputTextField empty, Input<Tag> pre-filled from the practice's consent-form tags (planConsentBlanks).
 * No imports, so it is unit-testable alone. Only the Tablet View uses it — the Fill Intake dialog is unchanged.
 */

/** Identity fields the patient sees but can't change on the Demographics step (they come from the chart). */
export const TABLET_LOCKED_CODES: ReadonlySet<string> = new Set(["FullLegalName", "Phone", "Email", "DateOfBirth"]);

/** The visit's patient — what a consent form's merge tags are filled with — and `tags`: the practice's consent-form tag values
 * (dbo.ConsentFormTags, each tag's query run for this visit — SmartIntakeController GetAppointmentConsentTagValues), by tag
 * name. A tag's database value wins over the patient values here. */
export type ConsentPrefill = { name?: string; firstName?: string; lastName?: string; dateOfBirth?: string; tags?: Record<string, string> };

/**
 * The EMR consent editor's merge tags ("Patient Name: PatientFullName", "Date of Birth: PatientDOB", "Date: CurrentDate")
 * → the patient's values. Only the editor's CamelCase tag names, matched as whole words — never ordinary words such as "Date"
 * or "DOB" in a label. A tag with no value for this patient (no DOB on the chart) stays as it is.
 */
const MERGE_TAG = /\b(PatientFullName|PatientName|PatientFirstName|PatientLastName|PatientDOB|PatientDob|PatientDateOfBirth|CurrentDate|TodayDate|TodaysDate)\b/g;

export function mergeTagValues(prefill: ConsentPrefill, today: Date = new Date()): Record<string, string> {
  const full = prefill.name?.trim() || [prefill.firstName, prefill.lastName].filter((n) => n?.trim()).join(" ");
  const dob = prefill.dateOfBirth ? formatLongDate(prefill.dateOfBirth) : "";
  const date = formatLongDate(today);
  const values: Record<string, string> = {
    PatientFullName: full,
    PatientName: full,
    PatientFirstName: prefill.firstName?.trim() ?? "",
    PatientLastName: prefill.lastName?.trim() ?? "",
    PatientDOB: dob,
    PatientDob: dob,
    PatientDateOfBirth: dob,
    CurrentDate: date,
    TodayDate: date,
    TodaysDate: date,
  };
  // The database's values (ConsentFormTags) win, and add any other tag the practice defined (PracticePhone…).
  for (const [name, value] of Object.entries(prefill.tags ?? {})) if (value) values[name] = value;
  return values;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with every merge tag that has a value replaced by it — the tags above and any tag in `values`, as whole words. */
export function fillMergeTags(text: string, values: Record<string, string>): string {
  const names = Object.keys(values).filter((n) => values[n] && /^\w+$/.test(n));
  if (!names.length) return text;
  const re = new RegExp(`\\b(${names.sort((x, y) => y.length - x.length).map(escapeRegExp).join("|")})\\b`, "g");
  return text.replace(re, (tag) => values[tag] || tag);
}

/** "Nov 27, 2026" — the portal's consent date format. A bare yyyy-MM-dd (or one with a time) is read as that calendar day,
 * not UTC midnight, which is the day before in US time zones. "" when it isn't a date. */
export function formatLongDate(value: string | Date): string {
  let d: Date;
  if (value instanceof Date) d = value;
  else {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    d = iso ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) : new Date(value);
  }
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

/**
 * A fill-in blank, and what it starts with — set in the form itself (dbo.ConsentForms.Content), not guessed from its label:
 *   InputTextField, or a line typed as underscores — an empty field the patient types in (or the signature line, below);
 *   Input<Tag> — InputPatientName, InputPatientDOB, InputCurrentDate… — a field pre-filled with that consent-form tag's value
 *   (dbo.ConsentFormTags, its query run for the visit); the patient can still change it. A tag with no row or no value: empty.
 */
const BLANK_GLOBAL = /\bInput[A-Z][A-Za-z0-9]*\b|_{3,}/g;
/** The plain blank — empty, for the patient to type in. */
export const TEXT_FIELD = "InputTextField";
/** An Input<Tag> blank: pre-filled with the tag's value. */
export const isTagField = (word: string) => word !== TEXT_FIELD && /^Input[A-Z][A-Za-z0-9]*$/.test(word);
/** An Input<Tag> blank's value: the tag's row named as the blank ("InputPatientName"), else as the tag ("PatientName"). */
export const tagFieldValue = (word: string, tags: Record<string, string> | undefined) =>
  tags?.[word] || tags?.[word.slice("Input".length)] || "";
/** A long underscore line — the portal treats one as the signature line. */
const SIGNATURE_LINE = /^_{10,}$/;
/** Someone else's signature, not the patient's. */
const SOMEONE_ELSE = /witness|provider|doctor|physician|practitioner|clinician|clinic|hospital|facility|pharmacy|employer|spouse|emergency|contact|staff|interpreter|translator/;

/** The label just before a blank ("Signature of Patient:"…): the text after the previous blank or sentence. A sentence ends
 * at ". " (not every dot), so "D.O.B." stays whole. */
function lastSegment(text: string): string {
  return (text.split(/\bInput[A-Z][A-Za-z0-9]*\b|_{3,}|[;\n\t]|\.\s/).pop() ?? "").trim();
}

/** "Signature of Patient, Parent, or Legal Guardian:", "Patient Signature:" — but not "Date Signed:" or a witness's. */
export function isPatientSignatureLabel(label: string): boolean {
  const l = label.toLowerCase();
  return /signature|\bsign here\b/.test(l) && !/\bdate\b/.test(l) && !SOMEONE_ELSE.test(l);
}

/** "Witness Signature:", "Signature of Witness:" — a witness's own signature line (but not "Witness Name:" or "Date:"). A form
 * with one is signed twice: by the patient, then by the witness; it counts as signed only once both have. */
export function isWitnessSignatureLabel(label: string): boolean {
  const l = label.toLowerCase();
  return /\bwitness/.test(l) && /signature|\bsign here\b/.test(l) && !/\bdate\b/.test(l);
}

export type ConsentBlank = { kind: "input"; value: string } | { kind: "signature" } | { kind: "witness" };

/** Every blank of a form by `${textIndex}:${offset}` (offset into that text), whether the form has a signature line, and
 * whether it has a witness's signature line (then the witness signs it too). */
export type ConsentBlankPlan = { blanks: Map<string, ConsentBlank>; hasSignatureLine: boolean; hasWitnessLine: boolean };

export const blankKey = (textIndex: number, offset: number) => `${textIndex}:${offset}`;

/**
 * Works out each blank of a consent form (its texts: Draft.js blocks, or the whole text as one) up front, so the form can be
 * rendered with them filled in. An Input<Tag> blank starts with the tag's value; every other blank starts empty. A blank whose
 * label is the patient's signature becomes the signature line — the signature shows there, under its label; one labelled as a
 * witness's signature becomes the witness's signature line (the form is then signed by both). Failing that, the
 * first long underscore line nobody else's label claims is the signature line, as in the portal. A label on its own line
 * counts for the blank on the next.
 */
export function planConsentBlanks(texts: string[], prefill: ConsentPrefill): ConsentBlankPlan {
  const blanks = new Map<string, ConsentBlank>();
  const lines: string[] = [];
  let previous = "";
  texts.forEach((text, t) => {
    for (const m of text.matchAll(BLANK_GLOBAL)) {
      const at = m.index ?? 0;
      const key = blankKey(t, at);
      if (isTagField(m[0])) {
        blanks.set(key, { kind: "input", value: tagFieldValue(m[0], prefill.tags) });
        continue;
      }
      const label = lastSegment(text.slice(0, at)) || lastSegment(previous);
      if (isPatientSignatureLabel(label)) {
        blanks.set(key, { kind: "signature" });
        continue;
      }
      if (isWitnessSignatureLabel(label)) {
        blanks.set(key, { kind: "witness" });
        continue;
      }
      blanks.set(key, { kind: "input", value: "" });
      if (SIGNATURE_LINE.test(m[0]) && !SOMEONE_ELSE.test(label.toLowerCase())) lines.push(key);
    }
    if (text.trim()) previous = text;
  });
  let hasSignatureLine = [...blanks.values()].some((b) => b.kind === "signature");
  if (!hasSignatureLine && lines.length) {
    blanks.set(lines[0], { kind: "signature" });
    hasSignatureLine = true;
  }
  const hasWitnessLine = [...blanks.values()].some((b) => b.kind === "witness");
  return { blanks, hasSignatureLine, hasWitnessLine };
}

/**
 * The consent-form tags a form uses, whose values to read from the database (ConsentFormTags): every Input<Tag> blank (by its
 * own name and by the tag's, "InputPatientName" and "PatientName" — whichever the practice named its row) and every merge
 * tag — the EMR editor's tag entities (entityMap "::mention") and the CamelCase tag names above.
 */
export function consentTagNames(body: string): string[] {
  const names = new Set<string>();
  let texts = [body];
  try {
    const parsed = JSON.parse(body.trim()) as {
      blocks?: { text?: string }[];
      entityMap?: Record<string, { type?: string; data?: { mention?: { name?: string } } }>;
    };
    if (Array.isArray(parsed.blocks)) texts = parsed.blocks.map((b) => b.text ?? "");
    for (const e of Object.values(parsed.entityMap ?? {})) {
      const name = e?.type === "::mention" ? e.data?.mention?.name?.trim().replace(/^:+|:+$/g, "") : undefined;
      if (name) names.add(name);
    }
  } catch {
    // Plain text: only the words below.
  }
  for (const text of texts) {
    for (const m of text.matchAll(BLANK_GLOBAL)) {
      if (!isTagField(m[0])) continue;
      names.add(m[0]);
      names.add(m[0].slice("Input".length));
    }
    for (const m of text.matchAll(MERGE_TAG)) names.add(m[0]);
  }
  return [...names];
}

/** The practice's document sub-type a signed consent PDF is filed under: the sub-type that is most plainly the consent type,
 * in any category — named just "Consent" / "Consents" / "Consent Form(s)", else a name starting with "Consent", else any name
 * with "consent" in it; the first in list order wins within a rank. So "Consent Forms" wins over "Credit Card Consent Form"
 * even when that one's category ("Account Receivables") comes first. Else the first sub-type of a category named like
 * "consent". Always a sub-type: the console's SavePatientDocument accepts only a sub-type ("Choose a document type." for a
 * category's own id). null when the practice has none. */
export function consentDocumentTypeId(
  categories: { id: string; name: string; inactive?: boolean; subTypes: { id: string; name: string }[] }[]
): string | null {
  const isConsent = (name: string) => /consent/i.test(name);
  /** 0 = exactly the consent type, 1 = starts with "Consent", 2 = mentions consent, null = not a consent type. */
  const rank = (name: string): number | null => {
    const n = name.trim();
    if (/^consents?(\s+forms?)?$/i.test(n)) return 0;
    if (/^consent/i.test(n)) return 1;
    return isConsent(n) ? 2 : null;
  };
  const active = categories.filter((c) => !c.inactive);
  let best: { id: string; rank: number } | null = null;
  for (const category of active) {
    for (const sub of category.subTypes) {
      const r = rank(sub.name);
      if (r !== null && (!best || r < best.rank)) best = { id: sub.id, rank: r };
    }
  }
  if (best) return best.id;
  for (const category of active) {
    if (isConsent(category.name) && category.subTypes.length) return category.subTypes[0].id;
  }
  return null;
}

/** The sub-type a signed consent is filed under: the form's own document type (dbo.ConsentForms.DocumentTypeId) when it is
 * set and is one of the practice's active sub-types, else the practice's Consent type (consentDocumentTypeId). */
export function consentFilingTypeId(
  categories: { id: string; name: string; inactive?: boolean; subTypes: { id: string; name: string }[] }[],
  formDocumentTypeId?: string | null
): string | null {
  const wanted = formDocumentTypeId?.trim();
  if (wanted && categories.some((c) => !c.inactive && c.subTypes.some((s) => s.id === wanted))) return wanted;
  return consentDocumentTypeId(categories);
}

/** The title a signed consent is filed under, as the portal files it: "<form name> - visit <visit date>" (the visit's day,
 * en-US), or just the form name without a visit date. Summit Connect's Consent tab finds the PDF by the form-name prefix. */
export function consentDocumentTitle(formName: string, visitStart?: string | null): string {
  const visit = visitStart ? new Date(visitStart) : null;
  return visit && !Number.isNaN(visit.getTime()) ? `${formName} - visit ${visit.toLocaleDateString("en-US")}` : formName;
}
