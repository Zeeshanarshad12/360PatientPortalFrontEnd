import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Chip, CircularProgress, Stack } from '@mui/material';
import ConsentFormViewer, { buildSignedConsentPdf } from '@/components/ConsentForms/components/ConsentFormViewer';
import { IntakeApiError } from './api';
import type { ConsentForm } from '@/types/ConsentForm';
import { useDispatch } from '@/store/index';
import { GetConsentFormContent } from '@/slices/patientprofileslice';
import { convertDraftToHtml } from '@/utils/draftToHtmlWithAlignment';
import type { IntakeConsent } from './types';

type Row = Record<string, unknown>;

/** The form's text: the EMR stores HTML or Draft.js JSON — the same handling as the Consent
 * Forms page (ConsentFormsLayout). */
function toHtml(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  if (raw.trim().startsWith('<')) return raw;
  try {
    return convertDraftToHtml(JSON.parse(raw));
  } catch {
    return raw;
  }
}

/**
 * One consent form the visit type requires. Shown and signed with the portal's own consent
 * viewer and signature dialog, so it saves exactly like the Consent Forms page does
 * (PatientPortal/SubmitConsentForm → dbo.SignedConsentForms, plus the signed PDF filed to the
 * patient's documents), then `sign` records it for THIS appointment (PatientPortal/SignConsent).
 * Consent is signed per appointment: a form shows as signed only when it was signed for this
 * visit (`consent.signed`) — a signature from an earlier visit doesn't carry over.
 */
export function ConsentStep({
  consent,
  patientId,
  prefill,
  documentTitle,
  sign,
  loadContent,
  fileDocument,
  onSignedChange
}: {
  consent: IntakeConsent;
  patientId: string;
  /** The visit's patient - pre-fills the form's name / date-of-birth blanks. */
  prefill: { name: string; dateOfBirth: string };
  /** Title the signed PDF is filed under (per visit). */
  documentTitle: string;
  sign: (signature: string) => Promise<void>;
  /** Intake session: loads the text through the link (the portal's own consent API needs a portal sign-in). */
  loadContent?: () => Promise<Row[]>;
  /** Intake session: files the signed PDF to the patient's documents through the link. */
  fileDocument?: (file: File) => Promise<void>;
  onSignedChange: (signed: boolean) => void;
}) {
  const dispatch = useDispatch();
  const [form, setForm] = useState<ConsentForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // The form's blank text, so "Sign again" can show it to be filled in and signed anew.
  const template = useRef('');

  useEffect(() => {
    let cancelled = false;
    setForm(null);
    setError(null);
    (async () => {
      try {
        const detail = loadContent
          ? (await loadContent())[0]
          : (((await dispatch(GetConsentFormContent({ PatientId: patientId, FormID: consent.consentFormId })).unwrap())?.result as Row[] | undefined) ?? [])[0];
        if (cancelled) return;
        // `content` is the patient's last signed copy (signature baked in) from any visit; a form
        // not yet signed for THIS visit gets the blank template instead.
        const content = toHtml(consent.signed ? detail?.content : detail?.templateContent ?? detail?.content);
        template.current = toHtml(detail?.templateContent ?? detail?.content);
        if (!content) {
          setError("This form's text isn't available. Please contact your practice before signing.");
          return;
        }
        // Only a signature made for this visit counts; otherwise the patient signs again here.
        const prior = typeof detail?.signature === 'string' && detail.signature ? detail.signature : undefined;
        const signature = consent.signed ? prior : undefined;
        setForm({
          PatientID: Number(patientId),
          FormID: consent.consentFormId,
          Title: documentTitle,
          Content: content,
          Status: consent.signed ? 'Signed' : 'Pending',
          Signature: signature,
          SignedByName: (detail?.signedByName as string | null | undefined) ?? null
        });
        onSignedChange(consent.signed);
      } catch {
        if (!cancelled) setError("We couldn't load this form. Please try again in a few minutes.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // onSignedChange is a fresh closure each render; reloading only matters when the form changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, consent.consentFormId, consent.signed, documentTitle, patientId]);

  if (error) return <Alert severity="warning">{error}</Alert>;
  if (!form) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      {saveError && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {saveError}
        </Alert>
      )}
      <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
        {consent.version && <Chip size="small" label={`Version ${consent.version}`} />}
        {/* Signed per visit: a signature never carries over to the next appointment. */}
        <Chip size="small" label="Signed for this visit" />
        {form.Status === 'Signed' && <Chip size="small" color="success" label="Signed" />}
      </Stack>
      {/* The viewer fills its parent's height and scrolls its own body. */}
      <Box sx={{ height: { xs: '60vh', md: '62vh' }, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
        <ConsentFormViewer
          form={form}
          prefill={prefill}
          pendingForms={[]}
          onSelectForm={() => undefined}
          intakeSession={!!loadContent}
          triggerRefresh={() => undefined}
          // Sign again: the form goes back to its blank text to be signed anew. The signature already
          // saved for this visit still counts (Next stays open) until a new one replaces it.
          onResign={
            template.current
              ? () => {
                  setSaveError(null);
                  setForm((f) => (f ? { ...f, Status: 'Pending', Signature: undefined, Content: template.current } : f));
                }
              : undefined
          }
          onFormSigned={(_formId, signature, renderedHTML) => {
            setForm((f) => (f ? { ...f, Status: 'Signed', Signature: signature, SignedDate: new Date().toISOString(), Content: renderedHTML } : f));
            setSaveError(null);
            // Saved by the portal's consent signing; now record it for this visit before Next allows on.
            sign(signature).then(
              () => {
                onSignedChange(true);
                // Intake session: the viewer skipped the portal's upload (it needs a portal sign-in), so the
                // signed PDF is filed through the link. The signature is already saved for the visit, so a
                // failure here doesn't un-sign the form - it only tells the patient the copy wasn't filed.
                if (!fileDocument || !form) return;
                buildSignedConsentPdf(form, signature, renderedHTML, form.SignedByName ?? prefill.name)
                  .then(fileDocument)
                  .catch((err: unknown) => {
                    console.error('Signed consent PDF was not filed:', err);
                    setSaveError(
                      err instanceof IntakeApiError
                        ? err.message
                        : "Your signature was saved, but the signed copy couldn't be filed. Please let your practice know."
                    );
                  });
              },
              (err: unknown) => {
                setSaveError(err instanceof Error ? err.message : "Your signature couldn't be saved for this visit. Please try again.");
                setForm((f) => (f ? { ...f, Status: 'Pending', Signature: undefined } : f));
                onSignedChange(false);
              }
            );
          }}
        />
      </Box>
    </Box>
  );
}
