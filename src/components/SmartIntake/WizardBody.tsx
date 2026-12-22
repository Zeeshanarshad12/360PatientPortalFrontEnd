import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Typography
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import type { SectionStep, SectionSubmission, WizardStep } from './types';
import { WizardStepper } from './WizardStepper';
import { FormStep } from './FormStep';
import {
  ChecklistStep,
  FamilyHistoryStep,
  SocialHistoryStep
} from './ChecklistSteps';
import { MedicationStep } from './MedicationStep';
import {
  ConsentStep,
  type ConsentAnswers,
  type ConsentControls,
  type SignedCopy,
  type Witness
} from './ConsentStep';
import { validateFields } from './fieldRules';
import { generateFormattedPDF } from './consentPdf';

function sameValues(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

/** A form step (Demographics / Insurance) left as it opened: every answer is still the value it was pre-filled with (what
 * the chart has), spaces aside. Saved as "still accurate" (attest), like a checklist left as it was, so the section doesn't
 * wait for a staff review that would change nothing on the chart (Summit Connect's formLeftAsPrefilled). */
function formLeftAsPrefilled(prefilled: readonly string[], values: readonly string[]): boolean {
  return (
    prefilled.length === values.length &&
    prefilled.every((v, i) => (v ?? '').trim() === (values[i] ?? '').trim())
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Now in the browser's zone with its offset (yyyy-MM-ddTHH:mm:ss±HH:mm): the filed document's date is when the consent was
 * signed (not noon, as a picked date is). */
function signedAtNow(): string {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const zone = `${off >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${zone}`;
}

const initialValues = (steps: WizardStep[]): Record<number, string[]> =>
  Object.fromEntries(
    steps.map((s, i) => [
      i,
      s.kind === 'form'
        ? s.fields.map((f) => f.value)
        : s.kind === 'consent'
        ? []
        : [...s.baseline]
    ])
  );

/**
 * One step at a time; Save & Next saves the step. A checklist-type step left exactly as it was
 * on the chart - and a Demographics / Insurance form left as pre-filled - is sent as "still
 * accurate" (attest) instead of a new submission. A failed save keeps the patient on the step with
 * their answers intact — `onSubmitSection` tells them why. Consent forms work as on Summit
 * Connect's Tablet View: signing records the signature for the visit, and Save & Next files the
 * signed copy (every field as the form shows it then) - asking for the signature first when it's
 * missing - before moving on.
 */
export function WizardBody({
  steps,
  onSubmitSection
}: {
  steps: WizardStep[];
  onSubmitSection: (
    step: SectionStep,
    submission: SectionSubmission
  ) => Promise<void>;
}) {
  const [current, setCurrent] = useState(0);
  const [completed, setCompleted] = useState<boolean[]>(() =>
    steps.map(() => false)
  );
  const [values, setValues] = useState<Record<number, string[]>>(() =>
    initialValues(steps)
  );
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  // Each consent step's signature for this visit, who signed it ("Signed By") and a witnessed form's witness - kept here, so
  // they're still there when the step is opened again.
  const [signatures, setSignatures] = useState<Record<number, string>>({});
  const [signedBy, setSignedBy] = useState<Record<number, string>>({});
  const [witnesses, setWitnesses] = useState<Record<number, Witness | null>>(
    {}
  );
  // Each consent step's fields as the patient filled them in, so going back to the form doesn't
  // find it (or file it) empty.
  const [consentAnswers, setConsentAnswers] = useState<
    Record<number, ConsentAnswers>
  >({});
  // Why the consent on screen couldn't be filed (the patient stays on it; Save & Next tries again).
  const [consentError, setConsentError] = useState<string | null>(null);
  // The consent step on screen - Save & Next files its signed copy (asking for the signature first if needed).
  const consentControls = useRef<ConsentControls>(null);
  // Steps the patient tried to save with errors: every error on them shows, not just touched ones.
  const [triedSave, setTriedSave] = useState<Record<number, boolean>>({});
  // Sections the patient chose to skip for now (nothing saved for them) - listed on the finish screen.
  const [skipped, setSkipped] = useState<Record<number, boolean>>({});
  // Steps not yet saved, signed or skipped when Finish was pressed (the dialog lists them); null = no dialog.
  const [unreviewed, setUnreviewed] = useState<number[] | null>(null);

  // Each new page (step, or the finish screen) starts at its top with its heading focused,
  // instead of wherever the last one was left scrolled. Done again a moment later too: the new
  // step's content settles after it first shows (a consent's text and pictures loading) and a
  // closing dialog hands focus back to Save & Next, either of which would leave the page scrolled
  // part way down - unless the patient has started scrolling it themselves.
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setConsentError(null);
    const top = topRef.current;
    if (!top) return;
    const toTop = () => {
      for (let el = top.parentElement; el; el = el.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(el).overflowY))
          el.scrollTop = 0;
      }
      window.scrollTo(0, 0);
    };
    toTop();
    top
      .querySelector<HTMLElement>('[data-step-heading]')
      ?.focus({ preventScroll: true });
    let userScrolled = false;
    const onUser = () => {
      userScrolled = true;
    };
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    events.forEach((e) =>
      window.addEventListener(e, onUser, { capture: true, passive: true })
    );
    const again = () => {
      if (!userScrolled) toTop();
    };
    const frame = requestAnimationFrame(again);
    const timers = [200, 450].map((ms) => window.setTimeout(again, ms));
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach((t) => window.clearTimeout(t));
      events.forEach((e) =>
        window.removeEventListener(e, onUser, { capture: true })
      );
    };
  }, [current, finished]);

  /** On Finish: every other step must have been saved (a consent: signed and filed) or skipped. Lists the ones that weren't
   * and stops; true when all were. */
  function allReviewed(): boolean {
    const missing = steps
      .map((_, i) => i)
      .filter((i) => i !== current && !completed[i] && !skipped[i]);
    if (missing.length) setUnreviewed(missing);
    return missing.length === 0;
  }

  const skippedLabels = steps
    .filter((_, i) => skipped[i] && !completed[i])
    .map((s) => s.label);

  if (finished) {
    return (
      <Box ref={topRef} sx={{ py: 8, px: 3, textAlign: 'center' }}>
        <CheckCircleOutlineIcon color="success" sx={{ fontSize: 56, mb: 1 }} />
        <Typography
          variant="h4"
          component="h2"
          data-step-heading=""
          tabIndex={-1}
          sx={{ mb: 1, fontSize: '1.25rem', outline: 'none' }}
        >
          All done — thank you
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Your forms have been submitted. Anything that needs staff review will
          be added to your chart after they take a look.
        </Typography>
        {skippedLabels.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            You skipped: {skippedLabels.join(', ')}. Open this same link any
            time before your visit to finish{' '}
            {skippedLabels.length === 1 ? 'it' : 'them'}.
          </Typography>
        )}
      </Box>
    );
  }

  const step = steps[current];
  const isLast = current === steps.length - 1;
  const stepValues = values[current] ?? [];
  const setStepValues = (next: string[]) =>
    setValues((prev) => ({ ...prev, [current]: next }));
  const fieldErrors =
    step.kind === 'form'
      ? validateFields(step.code, step.fields, stepValues)
      : [];
  const hasErrors = fieldErrors.some(Boolean);

  function advance() {
    if (isLast) setFinished(true);
    else setCurrent((c) => c + 1);
  }

  /** The signed copy as a PDF, filed to the patient's documents (replacing an earlier copy of it for this visit), and - for a
   * portal sign-in - kept as the patient's signed copy, as the Consent Forms page keeps it. Throws why it wasn't. */
  async function fileConsent(
    consentStep: Extract<WizardStep, { kind: 'consent' }>,
    copy: SignedCopy
  ) {
    const blob = await generateFormattedPDF(
      {
        Title: consentStep.documentTitle,
        SignedDate: new Date().toISOString(),
        SignedByName: copy.signedBy
      },
      copy.html
    );
    // The title holds a date ("… - visit 11/28/2026"): keep the file name free of path characters.
    const fileName = `${consentStep.documentTitle
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, '_')}.pdf`;
    const file = new File([blob], fileName, { type: 'application/pdf' });
    // Independent calls: filed to the documents and (portal sign-in) kept as the signed copy, together.
    await Promise.all([
      consentStep.fileDocument(file, signedAtNow()),
      consentStep.saveSignedCopy?.(copy.html, copy.signature, copy.signedBy)
    ]);
  }

  /**
   * Save & Next on a consent: signed → its signed copy (the fields as the form shows them now, the signature) is filed to the
   * patient's documents, replacing an earlier copy, then on to the next step; not signed → the signature dialog asks for it
   * first, and once signed it's filed and on. A copy already filed and not changed since isn't filed again. A failed filing
   * keeps the patient on the form (with why).
   */
  async function saveConsentAndNext() {
    const controls = consentControls.current;
    if (!controls || step.kind !== 'consent') return;
    if (isLast && !allReviewed()) return;
    const at = current;
    const copy = controls.signedCopy() ?? (await controls.requestSignature());
    if (!copy) return;
    setBusy(true);
    setConsentError(null);
    try {
      if (copy.changed || !completed[at]) {
        await fileConsent(step, copy);
        controls.markFiled();
      }
      setCompleted((c) => c.map((v, i) => (i === at ? true : v)));
      setSkipped((prev) => ({ ...prev, [at]: false }));
      advance();
    } catch (err) {
      console.error(`Signed consent "${step.label}" was not filed:`, err);
      setConsentError(
        err instanceof Error && err.message
          ? err.message
          : "Your signature was saved, but the signed copy couldn't be filed. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  async function goNext() {
    if (busy) return;
    if (step.kind === 'consent') {
      await saveConsentAndNext();
      return;
    }
    if (hasErrors) {
      setTriedSave((prev) => ({ ...prev, [current]: true }));
      return;
    }
    if (isLast && !allReviewed()) return;
    setBusy(true);
    try {
      // A catalog-driven step whose selections exactly match what was already on file is the patient confirming their
      // history is unchanged — attest rather than resubmit. A form step (Demographics / Insurance) left as pre-filled from
      // the chart is the same: nothing to review.
      const unchanged =
        step.kind === 'form'
          ? formLeftAsPrefilled(
              step.fields.map((f) => f.value),
              stepValues
            )
          : sameValues(stepValues, step.baseline);
      const submission: SectionSubmission = unchanged
        ? { type: 'attest' }
        : { type: 'submit', values: stepValues };
      await onSubmitSection(step, submission);
      setCompleted((c) => c.map((v, i) => (i === current ? true : v)));
      setSkipped((prev) => ({ ...prev, [current]: false }));
      advance();
    } catch {
      // Stay on this step; the handler already showed the reason.
    } finally {
      setBusy(false);
    }
  }

  // Skip: move on without saving this section (the patient can come back via the same link).
  // Every intake section can be skipped; consent forms still need a signature to continue.
  const canSkip = step.kind !== 'consent';
  function skip() {
    if (busy) return;
    if (isLast && !allReviewed()) return;
    setSkipped((prev) => ({ ...prev, [current]: true }));
    advance();
  }

  return (
    <Box ref={topRef}>
      <WizardStepper
        labels={steps.map((s) => s.label)}
        current={current}
        completed={completed}
        onSelect={setCurrent}
      />
      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="overline" color="text.secondary">
          Step {current + 1} of {steps.length}
        </Typography>
        <Typography
          variant="h4"
          data-step-heading=""
          tabIndex={-1}
          sx={{ mb: 2, outline: 'none' }}
        >
          {step.label}
        </Typography>

        {step.kind === 'form' && (
          <FormStep
            key={current}
            fields={step.fields}
            values={stepValues}
            errors={fieldErrors}
            showAllErrors={!!triedSave[current]}
            onChange={(changes) => {
              const at = current;
              setValues((prev) => ({
                ...prev,
                [at]: (prev[at] ?? []).map((x, idx) =>
                  idx in changes ? changes[idx] : x
                )
              }));
            }}
            searchPayers={step.searchPayers}
          />
        )}
        {step.kind === 'checklist' && (
          <ChecklistStep
            key={current}
            catalog={step.catalog}
            values={stepValues}
            onChange={setStepValues}
          />
        )}
        {step.kind === 'family-history' && (
          <FamilyHistoryStep
            key={current}
            relatives={step.relatives}
            conditions={step.conditions}
            values={stepValues}
            onChange={setStepValues}
          />
        )}
        {step.kind === 'social-history' && (
          <SocialHistoryStep
            key={current}
            groups={step.groups}
            values={stepValues}
            onChange={setStepValues}
          />
        )}
        {step.kind === 'medications' && (
          <MedicationStep
            key={current}
            values={stepValues}
            onChange={setStepValues}
            search={step.search}
          />
        )}
        {step.kind === 'consent' && (
          <>
            {consentError && (
              <Alert severity="error" sx={{ mb: 1.5 }}>
                {consentError}
              </Alert>
            )}
            <ConsentStep
              key={current}
              consent={step.consent}
              patientId={step.patientId}
              prefill={step.prefill}
              loadContent={step.loadContent}
              loadTags={step.loadTags}
              signature={signatures[current] ?? null}
              signedBy={signedBy[current] ?? null}
              witness={witnesses[current] ?? null}
              controls={consentControls}
              answers={consentAnswers[current]}
              onAnswers={(answers) => {
                const at = current;
                setConsentAnswers((prev) => ({ ...prev, [at]: answers }));
              }}
              onSign={async (signature, name, witness) => {
                const at = current;
                // Recorded for this visit first; until it is, the form stays unsigned.
                await step.sign(signature, name);
                setSignatures((prev) => ({ ...prev, [at]: signature }));
                setSignedBy((prev) => ({ ...prev, [at]: name }));
                setWitnesses((prev) => ({ ...prev, [at]: witness }));
              }}
            />
          </>
        )}
      </Box>

      <Box
        sx={{
          position: 'sticky',
          bottom: 0,
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          px: { xs: 2, sm: 3 },
          py: 2,
          bgcolor: 'background.paper',
          borderTop: 1,
          borderColor: 'divider'
        }}
      >
        <Button
          variant="outlined"
          disabled={current === 0 || busy}
          onClick={() => setCurrent((c) => Math.max(0, c - 1))}
        >
          Previous
        </Button>
        <Box sx={{ flex: 1 }} />
        {canSkip && (
          <Button
            variant="outlined"
            color="secondary"
            disabled={busy}
            onClick={skip}
            sx={{ mr: 1 }}
          >
            Skip for now
          </Button>
        )}
        <Button variant="contained" disabled={busy} onClick={goNext}>
          {busy ? 'Saving…' : isLast ? 'Save & Finish' : 'Save & Next'}
        </Button>
      </Box>

      {/* Finish with steps not yet saved, signed or skipped: which ones, and a way straight to the first. */}
      <Dialog
        open={!!unreviewed}
        onClose={() => setUnreviewed(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Some steps need your review</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1 }}>
            Please save or skip each step before finishing. You haven&apos;t
            reviewed {unreviewed?.length === 1 ? 'this step' : 'these steps'}:
          </DialogContentText>
          <Box component="ul" role="alert" sx={{ m: 0, pl: 3 }}>
            {(unreviewed ?? []).map((i) => (
              <li key={i}>
                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                  {steps[i]?.label}
                </Typography>
              </li>
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUnreviewed(null)}>Close</Button>
          {unreviewed?.length ? (
            <Button
              variant="contained"
              onClick={() => {
                setCurrent(unreviewed[0]);
                setUnreviewed(null);
              }}
            >
              {/* The step is named in the list above: a long name (a consent's full title) ran the button out of the dialog. */}
              {unreviewed.length === 1 ? 'Go To Tab' : 'Go To First Tab'}
            </Button>
          ) : null}
        </DialogActions>
      </Dialog>
    </Box>
  );
}
