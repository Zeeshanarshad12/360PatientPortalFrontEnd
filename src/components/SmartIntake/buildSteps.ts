import { format } from 'date-fns';
import type { IntakeForm, IntakeSearch, IntakeSection, WizardStep } from './types';
import { fieldKind, formatValue, HIDDEN_INSURANCE_CODES } from './fieldRules';

/** Token-bound calls the steps make. `signConsent` records a consent signed for the link's visit. */
export type IntakeSearches = {
  drugs: IntakeSearch;
  payers: IntakeSearch;
  /** `signedByName`: the name entered as "Signed By" - recorded as the signer. */
  signConsent: (consentFormId: string, signature: string, signedByName?: string) => Promise<void>;
  /** Set for an intake session: reads a required consent form's text through the link. */
  consentContent?: (consentFormId: string) => Promise<Record<string, unknown>[]>;
  /** The visit's consent-form tag values (Input<Tag> blanks), by tag name. */
  consentTags: (tagNames: string[]) => Promise<Record<string, string>>;
  /** Files a signed consent's PDF to the patient's documents (a portal sign-in or an intake session). */
  fileConsent: (consentFormId: string, title: string, signedAt: string, file: File) => Promise<void>;
  /** Portal sign-in only: saves a signed consent as the patient's signed copy (dbo.SignedConsentForms). */
  saveSignedCopy?: (consentFormId: string, title: string, html: string, signature: string, signedBy?: string) => Promise<void>;
};

/** The legal name as the patient record has it: first, middle and last (blank parts left out). */
function legalName(patient: IntakeForm['patient']): string {
  return [patient.firstName, patient.middleName, patient.lastName]
    .map((n) => n?.trim())
    .filter(Boolean)
    .join(' ');
}

/** Of two names, the one with more parts (e.g. "First Middle Last" over "First Last"); the chart's on a tie. */
function fullerName(chart: string | undefined, record: string | undefined): string {
  const parts = (name?: string) => (name?.trim() ? name.trim().split(/\s+/).length : 0);
  return parts(record) > parts(chart) ? record!.trim() : chart?.trim() || record?.trim() || '';
}

/** Demographics fields the chart can pre-fill, keyed by field code (labels are the practice's). */
function demographicsDefaults(form: IntakeForm): Record<string, string> {
  const dob = form.patient.dateOfBirth ? new Date(form.patient.dateOfBirth) : null;
  return {
    FullLegalName: legalName(form.patient),
    DateOfBirth: dob && !Number.isNaN(dob.getTime()) ? format(dob, 'MM/dd/yyyy') : '',
    PreferredName: form.patient.preferredName ?? '',
    Phone: form.patient.phone ?? ''
  };
}

/** "Label: answer" texts the backend sends as what's on the chart -> answer by lower-cased label. */
function chartAnswers(previous: string[]): Map<string, string> {
  const answers = new Map<string, string>();
  for (const text of previous) {
    const at = text.indexOf(': ');
    if (at > 0) answers.set(text.slice(0, at).trim().toLowerCase(), text.slice(at + 2).trim());
  }
  return answers;
}

function buildStep(section: IntakeSection, form: IntakeForm, searches: IntakeSearches): WizardStep {
  const { code, label } = section;
  const names = section.catalog.map((o) => o.name);
  switch (code) {
    case 'MedicalHistory':
    case 'SurgicalHistory':
      return { kind: 'checklist', code, label, catalog: names, baseline: section.previous };
    case 'FamilyHistory':
      return { kind: 'family-history', code, label, relatives: form.familyRelations, conditions: names, baseline: section.previous };
    case 'SocialHistory': {
      // One group per EMR category (Marital Status, Working Status, Diet, Alcohol) plus
      // Smoking Status — "Group: Option" is the value format the backend resolves.
      const groups = new Map<string, string[]>();
      for (const option of section.catalog) {
        const group = option.group ?? 'Social History';
        groups.set(group, [...(groups.get(group) ?? []), option.name]);
      }
      return { kind: 'social-history', code, label, groups: [...groups.entries()].map(([name, options]) => ({ name, options })), baseline: section.previous };
    }
    case 'CurrentMedications':
      // The EMR's drug database: only a drug picked from it can go on the chart. The baseline
      // is the patient's active medication list, so keeping it as-is attests.
      return { kind: 'medications', code, label, baseline: section.previous, search: searches.drugs };
    default: {
      // Demographics / Insurance: the practice's own fields, labels and order, pre-filled with
      // what the chart has (contact details, pharmacy, emergency contact; the primary policy) to
      // confirm or correct. Demographics falls back to the link's patient record.
      const defaults = code === 'Demographics' ? demographicsDefaults(form) : {};
      const onChart = chartAnswers(section.previous);
      return {
        kind: 'form',
        code,
        label,
        // Policy holder name / date of birth aren't asked any more (Effective From / To replace them).
        fields: section.fields.filter((f) => !(code === 'Insurance' && HIDDEN_INSURANCE_CODES.has(f.code))).map((f) => {
          const answered = onChart.get(f.label.trim().toLowerCase());
          const fromRecord = defaults[f.code];
          // Full legal name (locked): first, middle and last - whichever source has the fuller name.
          const value =
            f.code === 'FullLegalName'
              ? fullerName(answered, fromRecord)
              : answered || fromRecord || '';
          return { key: `${code}-${f.code}`, code: f.code, label: f.label, type: f.type, options: f.options, value: formatValue(fieldKind(f), value) };
        }),
        searchPayers: searches.payers
      };
    }
  }
}

/** The wizard's steps: the practice's sections in its order, then the consent forms the visit
 * type requires — filled in and signed as on Summit Connect's Tablet View (ConsentStep), recorded for
 * the visit (dbo.AppointmentConsentForms) and, for a portal sign-in, also as the patient's signed copy
 * (dbo.SignedConsentForms) like the Consent Forms page. A form already signed for THIS visit isn't shown again (nothing
 * left to do); a signature from another visit doesn't count, so that form is still asked for. */
export function buildSteps(form: IntakeForm, searches: IntakeSearches): WizardStep[] {
  const visitDate = form.appointment.start ? new Date(form.appointment.start) : null;
  const consentSteps: WizardStep[] = form.consents.filter((consent) => !consent.signed).map((consent) => {
    const documentTitle = visitDate && !Number.isNaN(visitDate.getTime()) ? `${consent.name} - visit ${visitDate.toLocaleDateString('en-US')}` : consent.name;
    return {
      kind: 'consent',
      label: consent.name,
      consent,
      patientId: form.patientId,
      prefill: {
        name: `${form.patient.firstName} ${form.patient.lastName}`.trim(),
        firstName: form.patient.firstName,
        lastName: form.patient.lastName,
        dateOfBirth: form.patient.dateOfBirth
      },
      // The signed PDF is filed under this title - one per visit (an intake session files it
      // under the same title), and the console matches it back to the visit's consent by the form-name prefix.
      documentTitle,
      sign: (signature: string, signedByName?: string) => searches.signConsent(consent.consentFormId, signature, signedByName),
      loadContent: searches.consentContent ? () => searches.consentContent!(consent.consentFormId) : undefined,
      loadTags: searches.consentTags,
      fileDocument: (file: File, signedAt: string) => searches.fileConsent(consent.consentFormId, documentTitle, signedAt, file),
      saveSignedCopy: searches.saveSignedCopy
        ? (html: string, signature: string, signedBy?: string) => searches.saveSignedCopy!(consent.consentFormId, documentTitle, html, signature, signedBy)
        : undefined
    };
  });
  return [...form.sections.map((section) => buildStep(section, form, searches)), ...consentSteps];
}
