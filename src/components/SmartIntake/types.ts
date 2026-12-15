/**
 * Smart Intake — the practice's pre-visit intake form, opened from a link the practice sends
 * (/patientportal/intake/[token]) and filled in while signed in to the portal. Shapes mirror
 * DQ_EHR_Backend's SmartIntakePortalController (EHR.Models.Appointments.SmartIntakePortal*)
 * and the console's own copy of this wizard (DQ_Patient_Access_Console
 * components/patient-wizard), so both submit exactly the same value formats.
 */

/** The backend's intake section codes. */
export type SectionCode =
  | 'Demographics'
  | 'Insurance'
  | 'MedicalHistory'
  | 'FamilyHistory'
  | 'SocialHistory'
  | 'SurgicalHistory'
  | 'CurrentMedications';

export type Routing = 'auto' | 'review';

export type FieldType = 'text' | 'date' | 'phone' | 'email' | 'select' | 'payer';

/** A Demographics/Insurance field as the practice configured it. */
export type IntakeField = { code: string; label: string; type: FieldType; options: string[] };

export type CatalogOption = { name: string; code?: string; sourceId?: string; group?: string };

export type IntakeSection = {
  code: SectionCode;
  /** The practice's name for the section — the step title. */
  label: string;
  routing: Routing;
  fields: IntakeField[];
  /** What's on the chart already, in the wizard's value format. */
  previous: string[];
  /** Insurance: the payer of the policy already on the chart, when there is one. */
  chartPayer?: IntakePayer;
  catalog: CatalogOption[];
  submittedStatus: string | null;
};

/** A consent form the visit type requires, signed through the portal's own consent signing.
 * `signed` = already signed for THIS appointment (consent is signed per appointment). */
export type IntakeConsent = { consentFormId: string; name: string; version?: number; expiryMonths: number; signed: boolean };

export type IntakeForm = {
  /** The link's patient — the signed-in user, or one they have access to. */
  patientId: string;
  patient: { firstName: string; middleName?: string; lastName: string; preferredName?: string; dateOfBirth: string; phone?: string };
  appointment: { visitType?: string; start?: string; providerName?: string };
  expiresAt: string;
  sections: IntakeSection[];
  consents: IntakeConsent[];
  familyRelations: string[];
};

/** A drug from the EMR's drug database (DrFirst or NewCrop, per the practice's eRx setup). */
export type IntakeDrug = {
  drugId: string;
  description: string;
  drugName?: string;
  genericName?: string;
  dosage?: string;
  dosageForm?: string;
  route?: string;
  rxNorm?: string;
};

/** An insurance plan from the practice's payer list. */
export type IntakePayer = { insurancePlanId: string; payerId: string; name: string; planName?: string };

/** One submitted answer: wizard-format text, plus the drug/payer record when one was picked
 * from a search (the backend re-verifies the pick). */
export type IntakeValue = { text: string; medication?: IntakeDrug; sourceId?: string; payerId?: string };

/** A search the wizard runs; returns display labels. Cancelled results are ignored. */
export type IntakeSearch = (query: string) => Promise<string[]>;

export type FormField = { key: string; code: string; label: string; type: FieldType; options: string[]; value: string };

export type SocialGroup = { name: string; options: string[] };

export type WizardStep =
  | { kind: 'form'; code: SectionCode; label: string; fields: FormField[]; searchPayers?: IntakeSearch }
  | { kind: 'checklist'; code: SectionCode; label: string; catalog: string[]; baseline: string[] }
  | { kind: 'family-history'; code: SectionCode; label: string; relatives: string[]; conditions: string[]; baseline: string[] }
  | { kind: 'social-history'; code: SectionCode; label: string; groups: SocialGroup[]; baseline: string[] }
  | { kind: 'medications'; code: SectionCode; label: string; baseline: string[]; search: IntakeSearch }
  | {
      kind: 'consent';
      label: string;
      consent: IntakeConsent;
      patientId: string;
      /** The visit's patient: fills the form's name / date-of-birth blanks and merge tags, and "Signed By". */
      prefill: { name: string; firstName: string; lastName: string; dateOfBirth: string };
      /** "<form name> - visit <date>": the signed PDF's title (Summit Connect matches it to the visit by the form name). */
      documentTitle: string;
      /** Records the signature for this visit (PatientPortal/SignConsent). */
      /** Records the signature for this visit; `signedByName` = who signed ("Signed By"). */
      sign: (signature: string, signedByName?: string) => Promise<void>;
      /** Intake session only: loads the form's text through the link instead of the portal's consent API. */
      loadContent?: () => Promise<Record<string, unknown>[]>;
      /** The practice's consent-form tag values for this visit, by tag name (Input<Tag> blanks). */
      loadTags: (tagNames: string[]) => Promise<Record<string, string>>;
      /** Files the signed PDF to the patient's documents (Save & Next), replacing an earlier copy of it for this visit. */
      fileDocument: (file: File, signedAt: string) => Promise<void>;
      /** Portal sign-in only: saves the signed form as the patient's signed copy (dbo.SignedConsentForms), as the Consent Forms
       * page does - so that page shows it signed. An intake session can't (no portal sign-in). */
      saveSignedCopy?: (html: string, signature: string, signedBy?: string) => Promise<void>;
    };

/** The steps that save answers through SubmitSection (every kind but consent). */
export type SectionStep = Exclude<WizardStep, { kind: 'consent' }>;

export type SectionSubmission = { type: 'attest' } | { type: 'submit'; values: string[] };
