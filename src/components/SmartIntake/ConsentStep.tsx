import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import { useDispatch } from '@/store/index';
import { GetConsentFormContent } from '@/slices/patientprofileslice';
import { ConsentBody, consentTexts } from './ConsentBody';
import { consentTagNames, mergeTagValues, planConsentBlanks, type ConsentPrefill } from './consentRules';
import { SignaturePad } from './SignaturePad';
import { preloadConsentPdf } from './consentPdf';
import type { IntakeConsent } from './types';

type Row = Record<string, unknown>;

/** How the patient or the witness signs: draw on the pad, or upload a photo of the signature (Summit Connect's
 * patient-link dialog; the Tablet View draws only). */
type SignMode = 'signature' | 'photograph';

// The formats the portal's Consent Forms signature dialog accepts; a photo is kept as a data URL, so cap it.
const PHOTO_TYPES = ['image/png', 'image/jpeg'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the photo"));
    reader.readAsDataURL(file);
  });
}

/**
 * One signer's signature: Signature (draw on the pad) or Upload eSignature (a PNG / JPEG photo of it). `onChange` gets the
 * chosen one as a data URL (null while there's none); `onError` a problem with the picked photo (null once it's fixed).
 * Remount it (a new `key`) to start empty. A drawn signature survives switching to the upload and back.
 */
function SignatureInput({
  padLabel,
  onChange,
  onError
}: {
  padLabel?: string;
  onChange: (value: string | null) => void;
  onError: (message: string | null) => void;
}) {
  const [mode, setMode] = useState<SignMode>('signature');
  const [drawn, setDrawn] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const chosen = mode === 'signature' ? drawn : photo;

  useEffect(() => {
    onChange(chosen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- report the chosen value only when it changes
  }, [chosen]);

  async function pickPhoto(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      onError('Choose a PNG or JPEG photo of the signature.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      onError('That photo is too large — choose one under 5 MB.');
      return;
    }
    try {
      setPhoto(await readAsDataUrl(file));
      onError(null);
    } catch {
      onError("Couldn't read that photo. Please try another.");
    }
  }

  return (
    <Stack spacing={2}>
      <RadioGroup
        row
        aria-label="How To Sign"
        value={mode}
        onChange={(e) => {
          setMode(e.target.value as SignMode);
          onError(null);
        }}
      >
        <FormControlLabel value="signature" control={<Radio size="small" />} label="Signature" />
        <FormControlLabel value="photograph" control={<Radio size="small" />} label="Upload eSignature" />
      </RadioGroup>
      <Box sx={{ display: mode === 'signature' ? undefined : 'none' }}>
        <SignaturePad label={padLabel} onSignature={setDrawn} />
      </Box>
      {mode === 'photograph' && (
        <Box>
          <input
            ref={fileRef}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            hidden
            aria-label="Photo Of The Signature"
            onChange={(e) => pickPhoto(e.target.files?.[0])}
          />
          <Button variant="outlined" startIcon={<AddPhotoAlternateOutlinedIcon />} onClick={() => fileRef.current?.click()} sx={{ textTransform: 'none' }}>
            Choose Photo
          </Button>
          {photo && (
            <>
              <Box
                sx={{
                  mt: 1.5,
                  height: 160,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  borderRadius: 1,
                  border: '1px dashed',
                  borderColor: 'grey.400',
                  bgcolor: 'grey.50'
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, not an optimizable asset */}
                <img src={photo} alt="Uploaded Signature" style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }} />
              </Box>
              <Box sx={{ mt: 0.5, display: 'flex', justifyContent: 'flex-end' }}>
                <Button size="small" onClick={() => setPhoto(null)} sx={{ textTransform: 'none' }}>
                  Clear Photo
                </Button>
              </Box>
            </>
          )}
        </Box>
      )}
    </Stack>
  );
}

/** HTML a form may still be stored as (older forms): its text, a line per block, for ConsentBody's plain-text view. */
function htmlToText(html: string): string {
  if (typeof window === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '$&\n'), 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/** The form's text as the EMR stores it (Draft.js raw content), for ConsentBody - which reads Draft.js itself, as Summit
 * Connect's Tablet View does. HTML is shown as its text. */
function toBody(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  return raw.trim().startsWith('<') ? htmlToText(raw) : raw;
}

/**
 * The form as signed, as HTML for its PDF (consentPdf.ts): a copy of the shown text with each blank's typed value as text,
 * each tick box ticked or empty, and the signature (with "Signed By") on the form's signature line - or after the text when it
 * has none - and a witnessed form's witness signature on the witness's line. Built from the page as it is, so it has every
 * field as the patient left it. Headings are made bold. (Summit Connect's consent-step.tsx signedFormHtml.)
 */
function signedFormHtml(content: HTMLElement | null, signature: string, signedBy?: string, witness?: Witness | null): string {
  if (!content) return '';
  const copy = content.cloneNode(true) as HTMLElement;
  // The form's own "Signed By" / "Witness" lines: the copy writes its own with each signature (below).
  copy.querySelectorAll('[data-signature-caption]').forEach((el) => el.remove());
  const live = content.querySelectorAll('input');
  copy.querySelectorAll('input').forEach((input, i) => {
    // A tick box stays a tick box: the PDF draws it as a box, ticked or empty (a radio button as a circle, filled or not). A
    // copy doesn't carry whether it's ticked, so that's set as its attribute.
    const tick = live[i];
    if (tick?.type === 'checkbox' || tick?.type === 'radio') {
      const box = document.createElement('input');
      box.type = tick.type;
      if (tick.checked) box.setAttribute('checked', '');
      input.replaceWith(box);
      return;
    }
    // A fill-in blank, typed in or left empty: the PDF draws it as a fixed-width underlined field with the value on the line,
    // so the fields of one row ("Name: ... Relationship: ... Phone #: ...") line up from row to row.
    const field = document.createElement('ins');
    field.setAttribute('data-blank', '');
    field.textContent = live[i]?.value.trim() ?? '';
    input.replaceWith(field);
  });
  copy.querySelectorAll('[class*="font-semibold"]').forEach((el) => {
    const strong = document.createElement('strong');
    strong.append(...Array.from(el.childNodes));
    el.append(strong);
  });
  /** The signature as a small picture in the line of text - the PDF draws it right after its label, not on lines of its own. */
  const signatureImg = (src: string, alt: string) => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt;
    img.setAttribute('data-inline-signature', '');
    return img;
  };
  const captionLine = (caption: string) => {
    const line = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = caption;
    line.append(strong);
    return line;
  };
  /** The line's paragraph (or other block of the form), so "Signed By: ..." goes on the line after it - in a row of columns
   * (ConsentBody data-columns: "SIGNATURE: <sig> <tab> DATE: ...") the line after the row, so the date stays level with the
   * signature, as on screen. */
  const blockOf = (el: Element): Element | null => {
    for (let b = el.parentElement; b && b !== copy; b = b.parentElement)
      if (/^(P|LI|BLOCKQUOTE|H[1-6])$/.test(b.tagName) || b.hasAttribute('data-block') || b.hasAttribute('data-columns')) return b;
    return null;
  };
  const place = (line: Element, src: string, alt: string, caption: string | null) => {
    const block = blockOf(line);
    const img = signatureImg(src, alt);
    line.replaceWith(img);
    if (caption) (block ?? img).after(captionLine(caption));
  };
  // The signature line, empty or holding the signature this one replaces.
  const lines = copy.querySelectorAll('[data-signature-line]');
  if (lines.length) lines.forEach((line) => place(line, signature, 'Signature', signedBy ? `Signed By: ${signedBy}` : null));
  else {
    // A form without a signature line: "Signature: ✍" after its text.
    const line = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = 'Signature: ';
    line.append(label, signatureImg(signature, 'Signature'));
    copy.append(line);
    if (signedBy) copy.append(captionLine(`Signed By: ${signedBy}`));
  }
  // A form signed by a witness too: the witness's signature on the witness's line.
  if (witness) copy.querySelectorAll('[data-witness-line]').forEach((line) => place(line, witness.signature, 'Witness Signature', `Witness: ${witness.name}`));
  return copy.innerHTML;
}

/** The signed form as it stands, to file - its HTML (consentPdf.ts), the signature, who signed, and whether the form changed
 * (a field typed in, a box ticked, signed again) since it was last filed. */
export type SignedCopy = { html: string; signature: string; signedBy?: string; changed: boolean };

/** How the wizard's Save & Next files a consent (WizardBody) - the signed copy is filed then, not on signing, so it has every
 * field as the form shows it, whether filled in before or after signing. */
export type ConsentControls = {
  /** The signed copy as the form shows it now; null when it isn't signed (or a witnessed form's witness signature isn't here). */
  signedCopy(): SignedCopy | null;
  /** Opens the signature dialog, asking to sign before continuing: the signed copy once signed, null when it was closed. */
  requestSignature(): Promise<SignedCopy | null>;
  /** The copy was filed: the form counts as unchanged from here. */
  markFiled(): void;
};

/** A witness's signature (data URL) and name, on a form with a witness's signature line. */
export type Witness = { signature: string; name: string };

/** What the patient filled in on a consent form - each field in order, a blank's text or whether a tick box is ticked - and
 * whether that changed since its signed copy was last filed. Kept by the wizard: the step is built afresh each time it's
 * opened, so without it a form left for another step and come back to would show (and file) its fields empty again. */
export type ConsentAnswers = { values: (string | boolean)[]; changed: boolean };

function formFields(content: HTMLElement | null): HTMLInputElement[] {
  return content ? Array.from(content.querySelectorAll('input')) : [];
}

/**
 * One consent form the visit type requires, filled in and signed as on Summit Connect's Tablet View (DQ_Patient_Access_Console
 * components/patient-wizard/consent-step.tsx): the form's blanks come pre-filled (InputTextField empty, Input<Tag> from the
 * practice's consent-form tags, the patient's name / date of birth / today's date for the merge tags); tick boxes can be
 * ticked; the signature goes on the form's own signature line with "Signed By"; a form with a "Witness Signature" line is
 * signed by the patient, then the witness, and saved once both are in; a signed form can be signed again (the new signature
 * replaces it). `onSign` records the signature for this visit; the signed copy is filed by the wizard's Save & Next
 * (`controls`). Consent is signed per appointment: a signature from an earlier visit never carries over.
 */
export function ConsentStep({
  consent,
  patientId,
  prefill: patient,
  loadContent,
  loadTags,
  signature,
  signedBy,
  witness = null,
  onSign,
  controls,
  answers,
  onAnswers
}: {
  consent: IntakeConsent;
  patientId: string;
  /** The visit's patient: the form's name / date-of-birth blanks and merge tags, and "Signed By". */
  prefill: { name: string; firstName: string; lastName: string; dateOfBirth: string };
  /** Intake session: loads the text through the link (the portal's own consent API needs a portal sign-in). */
  loadContent?: () => Promise<Row[]>;
  /** The practice's consent-form tag values for this visit, by tag name. */
  loadTags: (tagNames: string[]) => Promise<Record<string, string>>;
  /** The signature made for this visit (a PNG data URL), once signed. */
  signature: string | null;
  /** The name entered as "Signed By" when it was signed. */
  signedBy: string | null;
  /** A witnessed form's witness signature for this visit, once signed (kept by the wizard, so it outlives this step). */
  witness?: Witness | null;
  /** Records the signature for this visit; `witness`: a witnessed form's witness signature and name, signed with it. */
  onSign: (signature: string, signedBy: string, witness: Witness | null) => Promise<void>;
  /** The wizard files the signed copy on Save & Next through these. */
  controls: React.Ref<ConsentControls>;
  /** The form as last filled in on this step (kept by the wizard), put back when the step is opened again. */
  answers?: ConsentAnswers;
  /** Told what's filled in whenever a field changes (and when the signed copy is filed), for `answers`. */
  onAnswers?: (answers: ConsentAnswers) => void;
}) {
  const dispatch = useDispatch();
  const [body, setBody] = useState<string | null>(null);
  const [tagValues, setTagValues] = useState<Record<string, string> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  // The patient's signature as chosen in SignatureInput: drawn on the pad, or an uploaded photo.
  const [chosen, setChosen] = useState<string | null>(null);
  const [signerName, setSignerName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A form with a witness's signature line is signed in two steps - the patient, then the witness - and saved only after both.
  const [step, setStep] = useState<'patient' | 'witness'>('patient');
  const [witnessDrawn, setWitnessDrawn] = useState<string | null>(null);
  const [witnessName, setWitnessName] = useState('');
  // The signature pads mount with the dialog's step; a new key clears them each time the dialog opens.
  const [padKey, setPadKey] = useState(0);
  // Save & Next with the form not signed: the dialog asks to sign first, and Save & Next goes on once it's signed.
  const [askToContinue, setAskToContinue] = useState(false);
  const signedFor = useRef<((copy: SignedCopy | null) => void) | null>(null);
  // Changed since last filed (a field typed in, a box ticked, a new signature). A step opened again starts unchanged: its fields
  // come back as the form has them, so Save & Next doesn't file over the copy already filed unless something is changed.
  const changed = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);

  // The form's text (the blank template - consent is signed per visit), then the practice's tag values it uses.
  useEffect(() => {
    let cancelled = false;
    setBody(null);
    setTagValues(null);
    setLoadError(null);
    (async () => {
      try {
        const detail = loadContent
          ? (await loadContent())[0]
          : (((await dispatch(GetConsentFormContent({ PatientId: patientId, FormID: consent.consentFormId })).unwrap())?.result as Row[] | undefined) ?? [])[0];
        if (cancelled) return;
        const text = toBody(detail?.templateContent ?? detail?.content);
        if (!text) {
          setLoadError("This form's text isn't available. Please contact your practice before signing.");
          return;
        }
        const tags = await loadTags(consentTagNames(text));
        if (cancelled) return;
        setTagValues(tags);
        setBody(text);
      } catch {
        if (!cancelled) setLoadError("We couldn't load this form. Please try again in a few minutes.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // loadTags / loadContent are fresh closures each render; reloading only matters when the form changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, consent.consentFormId, patientId]);

  const prefill = useMemo<ConsentPrefill>(
    () => ({ name: patient.name, firstName: patient.firstName, lastName: patient.lastName, dateOfBirth: patient.dateOfBirth, tags: tagValues ?? {} }),
    [patient.name, patient.firstName, patient.lastName, patient.dateOfBirth, tagValues]
  );
  // Each blank worked out once - pre-filled, or the signature line - and the merge tags shown as the patient's details.
  const plan = useMemo(() => (body ? planConsentBlanks(consentTexts(body), prefill) : undefined), [body, prefill]);
  const tags = useMemo(() => mergeTagValues(prefill), [prefill]);
  const hasText = !!body;

  // "Sign Again" on the form's signature line: a stable handler, so the form below isn't rebuilt on every render.
  const openDialogRef = useRef<() => void>(() => undefined);
  const resign = useCallback(() => openDialogRef.current(), []);
  // The form, built once per text / tag values / signature - not again on every keystroke in the signature dialog or
  // every stroke on its pad (a long form is hundreds of elements; rebuilding it made typing and signing lag).
  const formBody = useMemo(
    () => (body && plan ? <ConsentBody body={body} fill={{ plan, signature, signedBy, witness, tags, onResign: resign }} /> : null),
    [body, plan, signature, signedBy, witness, tags, resign]
  );

  // The fields as the patient left them on this step, put back once the form is on screen (it opens with its blanks
  // pre-filled otherwise).
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !answers || !formBody) return;
    const fields = formFields(contentRef.current);
    if (!fields.length) return;
    restored.current = true;
    if (fields.length !== answers.values.length) return;
    fields.forEach((field, i) => {
      const v = answers.values[i];
      if (typeof v === 'boolean') field.checked = v;
      else field.value = v;
    });
    changed.current = answers.changed;
  }, [answers, formBody]);
  /** A field typed in or a box ticked (or the copy filed): what's filled in, for the wizard to keep. */
  function remember() {
    onAnswers?.({
      values: formFields(contentRef.current).map((f) => (f.type === 'checkbox' || f.type === 'radio' ? f.checked : f.value)),
      changed: changed.current
    });
  }

  // jsPDF and the logo, loaded while the patient reads - the first Save & Next doesn't wait for them.
  useEffect(() => {
    preloadConsentPdf();
  }, []);
  const onSignatureLine = !!plan?.hasSignatureLine;
  const needsName = !signerName.trim();
  // The form has a witness's signature line ("Witness Signature:"): the witness signs after the patient.
  const needsWitness = !!plan?.hasWitnessLine;
  const witnessStep = needsWitness && step === 'witness';
  const witnessReady = !!witnessDrawn && !!witnessName.trim();

  /** Closes the dialog; a Save & Next waiting on it gets the signed copy, or null (closed without signing). */
  function closeDialog(copy: SignedCopy | null) {
    setOpen(false);
    setAskToContinue(false);
    const done = signedFor.current;
    signedFor.current = null;
    done?.(copy);
  }

  function openDialog() {
    setChosen(null);
    setSignerName(signedBy || patient.name.trim() || '');
    setStep('patient');
    setWitnessDrawn(null);
    setWitnessName(witness?.name ?? '');
    setAskToContinue(false);
    setError(null);
    setPadKey((k) => k + 1);
    setOpen(true);
  }
  openDialogRef.current = openDialog;

  useImperativeHandle(controls, () => ({
    signedCopy() {
      if (!signature || (needsWitness && !witness)) return null;
      const html = signedFormHtml(contentRef.current, signature, signedBy ?? undefined, witness);
      return html ? { html, signature, signedBy: signedBy ?? undefined, changed: changed.current } : null;
    },
    requestSignature() {
      signedFor.current?.(null);
      return new Promise<SignedCopy | null>((resolve) => {
        if (!hasText) {
          resolve(null);
          return;
        }
        signedFor.current = resolve;
        openDialog();
        setAskToContinue(true);
      });
    },
    markFiled() {
      changed.current = false;
      remember();
    }
  }));

  async function save() {
    if (!chosen || needsName) return;
    // A witnessed form: the patient's signature first, then on to the witness's - nothing is saved until both are in.
    if (needsWitness && step === 'patient') {
      setError(null);
      setStep('witness');
      return;
    }
    if (needsWitness && !witnessReady) return;
    setSaving(true);
    setError(null);
    try {
      const name = signerName.trim();
      const signedWitness = needsWitness && witnessDrawn ? { signature: witnessDrawn, name: witnessName.trim() } : null;
      await onSign(chosen, name, signedWitness);
      changed.current = true;
      remember();
      // Read before the form re-renders signed: the typed values and the still-empty signature lines. Not filed now - Save &
      // Next files it, with the form as it is then; a Save & Next waiting on this signature goes on with it.
      const html = signedFormHtml(contentRef.current, chosen, name, signedWitness);
      closeDialog(html ? { html, signature: chosen, signedBy: name, changed: true } : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your signature couldn't be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loadError) return <Alert severity="warning">{loadError}</Alert>;
  if (body === null) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: 'wrap' }}>
        {consent.version && <Chip size="small" label={`Version ${consent.version}`} />}
        {/* Signed per visit: a signature never carries over to the next appointment. */}
        <Chip size="small" label="Signed for this visit" />
        {signature && <Chip size="small" color="success" icon={<CheckCircleOutlineIcon />} label="Signed" />}
      </Stack>

      <Box
        sx={{
          height: { xs: '60vh', md: '62vh' },
          minHeight: 320,
          display: 'flex',
          flexDirection: 'column',
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden'
        }}
      >
        <Box sx={{ px: { xs: 2, sm: 2.5 }, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="subtitle1" component="h3" noWrap title={consent.name} sx={{ fontWeight: 600 }}>
            {consent.name}
          </Typography>
        </Box>
        <Box sx={{ flex: 1, overflowY: 'auto', px: 2.5, py: 2, bgcolor: 'grey.50', fontSize: '0.9375rem', lineHeight: 1.7 }}>
          <div
            ref={contentRef}
            // A field typed in or a box ticked - Save & Next files the signed copy again with it.
            onInput={() => {
              changed.current = true;
              remember();
            }}
            onChange={() => {
              changed.current = true;
              remember();
            }}
          >
            {formBody}
          </div>
          {signature && !onSignatureLine && (
            <Box sx={{ mt: 3, pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, not an optimizable asset */}
              <img src={signature} alt="Your Signature" style={{ height: 64, width: 'auto' }} />
              <Typography variant="caption" component="p" sx={{ mt: 0.5, fontWeight: 600 }}>
                {signedBy ? `Signed By: ${signedBy}` : 'Signed for this visit'}
              </Typography>
            </Box>
          )}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', px: 2, py: 1.5, borderTop: 1, borderColor: 'divider' }}>
          {signature ? (
            <Stack direction="row" spacing={2} alignItems="center">
              <Typography variant="body2" color="success.main" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontWeight: 600 }}>
                <CheckCircleOutlineIcon fontSize="small" /> Signed
              </Typography>
              <Button variant="outlined" disabled={!hasText} onClick={openDialog}>
                Sign Again
              </Button>
            </Stack>
          ) : (
            <Button variant="contained" disabled={!hasText} onClick={openDialog}>
              Sign
            </Button>
          )}
        </Box>
      </Box>

      <Dialog open={open} onClose={() => !saving && closeDialog(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{witnessStep ? 'Witness Signature' : needsWitness ? 'Patient Signature' : signature ? 'Sign Again' : 'Signature'}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            {witnessStep
              ? 'Step 2 of 2: the witness signs in the box below or uploads a photo of their signature. The form is signed once both signatures are in.'
              : needsWitness
              ? `Step 1 of 2: sign in the box below or upload a photo of your signature; a witness signs next.${signature ? ' The new signatures replace the ones on the form.' : ''}`
              : `Sign in the box below with your finger, a stylus or the mouse, or upload a photo of your signature.${signature ? ' The new signature replaces the one on the form.' : ''}`}
          </DialogContentText>

          {askToContinue && !witnessStep && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              Please sign this form before continuing.
            </Alert>
          )}

          {/* The witness's step: their name and signature. The patient's step below stays mounted (hidden), so Back keeps it. */}
          {witnessStep && (
            <Stack spacing={2}>
              <TextField
                label="Witness Name"
                value={witnessName}
                onChange={(e) => setWitnessName(e.target.value)}
                inputProps={{ maxLength: 100 }}
                autoComplete="off"
                placeholder="Name of the witness"
                error={!witnessName.trim()}
                fullWidth
              />
              {error && <Alert severity="error">{error}</Alert>}
              <SignatureInput key={`w${padKey}`} padLabel="Witness Signature Pad" onChange={setWitnessDrawn} onError={setError} />
            </Stack>
          )}

          <Stack spacing={2} sx={{ display: witnessStep ? 'none' : undefined }}>
            <TextField
              label="Signed By"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              inputProps={{ maxLength: 100 }}
              autoComplete="off"
              placeholder="Name of the person signing"
              error={needsName}
              fullWidth
            />
            {error && !witnessStep && <Alert severity="error">{error}</Alert>}
            <SignatureInput key={`p${padKey}`} onChange={setChosen} onError={setError} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {witnessStep ? (
            <Button
              disabled={saving}
              onClick={() => {
                setError(null);
                setStep('patient');
              }}
            >
              Back
            </Button>
          ) : (
            <Button disabled={saving} onClick={() => closeDialog(null)}>
              Cancel
            </Button>
          )}
          <Button variant="contained" disabled={!chosen || needsName || saving || (witnessStep && !witnessReady)} onClick={save}>
            {saving ? 'Saving…' : needsWitness && !witnessStep ? 'Next: Witness' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
