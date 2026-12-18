import { TRIAGE_OUTCOME_LABELS, type GuestAssessmentResult } from '@vetnexa/shared';
import { Camera, ImageUp, MapPin, Megaphone, ScanSearch, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { DemoModelNotice, matchStrength, photoWasUsed } from '../assessments/AssessmentBits';
import { FirstAidNow } from '../assessments/FirstAidNow';
import { FollowUpQuestions, followUpPlan } from '../assessments/FollowUpQuestions';
import { LikelyProblem } from '../assessments/LikelyProblem';
import { OpenWoundCheckPanel } from '../assessments/OpenWoundCheckPanel';
import { SkinCheckPanel } from '../assessments/SkinCheckPanel';
import { UrgentClinicFinder } from '../clinics/UrgentClinicFinder';
import { SymptomEvidencePanel } from '../assessments/SymptomEvidencePanel';
import { OUTCOME_MEANING, TriageBadge, TriageExplanation } from '../assessments/TriageExplanation';
import {
  emptyAnswers,
  RedFlagQuestions,
  SymptomQuestionList,
  toPayload,
  type DraftAnswers,
} from '../assessments/SymptomQuestions';
import { photoQualityProblems } from '../assessments/useAssessments';
import { useCurrentUser } from '../auth/useAuth';
import { useEmergencyStatus, useGuestAssessment } from './useEmergency';
import '../assessments/assessments.css';
import { MAX_UPLOAD_BYTES, shrinkPhoto, TOO_LARGE_MESSAGE } from '../../lib/shrinkPhoto';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * A wound check result that was not stored: every guest check, and a signed-in check that
 * emergency signs made urgent although the photo could not be assessed.
 */
export function GuestResult({
  result,
  onAgain,
  refine,
  reportLink = false,
}: {
  result: GuestAssessmentResult;
  onAgain: () => void;
  /** Offer to report the animal to rescuers with this result (emergency page). */
  reportLink?: boolean;
  /** Follow-up questions that run the same check again with the extra answers. */
  refine?: {
    draft: DraftAnswers;
    pending: boolean;
    refined: boolean;
    onRefine: (next: DraftAnswers) => void;
  };
}) {
  const { data: user } = useCurrentUser();
  const plan = refine ? followUpPlan(result, refine.draft) : null;
  return (
    <div className="guest-result" aria-live="polite">
      {result.demoModel && <DemoModelNotice />}
      <div
        className={`card assessment-verdict assessment-verdict--${result.severity.toLowerCase()}`}
      >
        <p className="triage-outcome">{TRIAGE_OUTCOME_LABELS[result.triage]}</p>
        <div className="assessment-verdict__head">
          <h3>{result.summary}</h3>
          <TriageBadge outcome={result.triage} />
        </div>
        <p className="assessment-verdict__meaning">{OUTCOME_MEANING[result.triage]}</p>
        <LikelyProblem
          answers={result.answers}
          skinCheck={result.skinCheck}
          woundCheck={result.woundCheck}
          triage={result.triage}
        />
        {result.status === 'ASSESSED' &&
          result.confidence !== null &&
          photoWasUsed(result.triageDetails) && (
            <p className="field__hint">
              Photo model match: {matchStrength(result.confidence)} (a model score, not a chance or
              a diagnosis)
            </p>
          )}
        <h4 className="assessment-verdict__subtitle">What to do now</h4>
        <p>{result.guidance}</p>
        <FirstAidNow
          answers={result.answers}
          skinCheck={result.skinCheck}
          woundCheck={result.woundCheck}
          urgent={result.triage === 'URGENT'}
        />
        {result.referToVet && result.triage !== 'URGENT' && result.triage !== 'CONSULT' && (
          <div className="refer-box">
            <MapPin size={20} aria-hidden="true" />
            <div>
              <strong>We recommend a veterinarian sees this.</strong>
              <div className="refer-box__actions">
                <a href="#emergency-clinics-title" className="btn btn--primary btn--sm">
                  Nearest emergency clinics
                </a>
                <Link to="/clinics" className="btn btn--secondary btn--sm">
                  All clinics
                </Link>
              </div>
            </div>
          </div>
        )}
        <p className="chat-disclaimer">{result.disclaimer}</p>
      </div>
      {refine?.refined && (
        <p className="follow-up__done" role="status">
          Updated with your extra answers.
        </p>
      )}
      {refine && plan && (
        <FollowUpQuestions
          // A new plan starts with the answers given so far.
          key={plan.questions.join()}
          plan={plan}
          draft={refine.draft}
          pending={refine.pending}
          onRefine={refine.onRefine}
        />
      )}
      {(result.triage === 'URGENT' || result.triage === 'CONSULT') && (
        <UrgentClinicFinder headingLevel="h3" urgent={result.triage === 'URGENT'} />
      )}
      <TriageExplanation details={result.triageDetails} />
      <SymptomEvidencePanel
        answers={result.answers}
        symptoms={result.symptoms}
        unable={result.triage === 'UNABLE'}
      />
      <OpenWoundCheckPanel woundCheck={result.woundCheck} />
      <SkinCheckPanel skinCheck={result.skinCheck} answers={result.answers} />
      <div className="guest-result__after">
        <p>
          This result was <strong>not saved</strong>, and your photo was not stored.
        </p>
        <div className="guest-result__buttons">
          {reportLink && (
            <a href="#report-title" className="btn btn--secondary">
              <Megaphone size={18} aria-hidden="true" /> Not your pet? Report it to rescuers
            </a>
          )}
          <Button variant="secondary" onClick={onAgain}>
            <ScanSearch size={18} aria-hidden="true" /> Check another photo
          </Button>
          {!user && (
            <Link to="/register" className="btn btn--primary">
              <UserPlus size={18} aria-hidden="true" /> Create a free account to save checks
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Wound check for emergencies, without an account. The photo comes first (one tap opens the
 * camera), then dog or cat and the urgent signs as quick taps; the symptom questions are optional.
 */
export function GuestWoundCheck({
  onResult,
}: {
  /** Called with each new result, so the rescue report on the page can attach it. */
  onResult?: (result: GuestAssessmentResult | null) => void;
} = {}) {
  const status = useEmergencyStatus();
  const check = useGuestAssessment();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [species, setSpecies] = useState<'DOG' | 'CAT' | ''>('');
  const [answers, setAnswers] = useState<DraftAnswers>(emptyAnswers);
  const [photo, setPhoto] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // The result on screen. It stays while follow-up answers are being checked again.
  const [result, setResult] = useState<GuestAssessmentResult | null>(null);
  const [refined, setRefined] = useState(false);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const onPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    if (!TYPES.includes(chosen.type))
      return setErrors({ photo: 'Please choose a JPG, PNG or WebP image.' });
    const file = await shrinkPhoto(chosen);
    if (file.size > MAX_UPLOAD_BYTES) return setErrors({ photo: TOO_LARGE_MESSAGE });
    check.reset();
    setErrors({});
    setPhoto(file);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!species) next.species = 'Please choose dog or cat';
    if (!photo) next.photo = 'Please take or choose a photo';
    setErrors(next);
    if (Object.keys(next).length > 0 || !photo || !species) return;
    check.mutate(
      { species, photo, answers: toPayload(answers) },
      {
        onSuccess: (data) => {
          setResult(data);
          onResult?.(data);
        },
      },
    );
  };

  const reset = () => {
    check.reset();
    setResult(null);
    onResult?.(null);
    setRefined(false);
    setPhoto(null);
    setAnswers(emptyAnswers());
  };

  const onRefine = (next: DraftAnswers) => {
    if (!photo || !species) return;
    setAnswers(next);
    setRefined(true);
    check.mutate(
      { species, photo, answers: toPayload(next) },
      {
        onSuccess: (data) => {
          setResult(data);
          onResult?.(data);
        },
      },
    );
  };
  if (result)
    return (
      <>
        <GuestResult
          result={result}
          onAgain={reset}
          reportLink={Boolean(onResult)}
          refine={{
            draft: answers,
            pending: check.isPending,
            refined: refined && check.isSuccess,
            onRefine,
          }}
        />
        {refined && check.isError && <Alert tone="error">{check.error.message}</Alert>}
      </>
    );

  const qualityProblems = photoQualityProblems(check.error);
  const unavailable = status.isSuccess && !status.data.available;

  return (
    <form className="guest-check" noValidate onSubmit={onSubmit}>
      {status.data?.available && status.data.demoModel && <DemoModelNotice />}
      {unavailable && (
        <Alert tone="info" title="The wound check is not available right now">
          If you are worried, call an emergency clinic below.
        </Alert>
      )}

      <div className="field guest-check__photo">
        <span className="field__label" id="guest-photo-label">
          1. Photo of the wound or skin
        </span>
        {/* On phones the first opens the camera straight away; the second opens the gallery. */}
        <input
          ref={cameraInput}
          id="guest-photo"
          type="file"
          accept={TYPES.join(',')}
          capture="environment"
          className="sr-only"
          aria-labelledby="guest-photo-label"
          onChange={(event) => void onPhoto(event)}
        />
        <input
          ref={galleryInput}
          id="guest-photo-gallery"
          type="file"
          accept={TYPES.join(',')}
          className="sr-only"
          aria-label="Choose a photo from the gallery"
          onChange={(event) => void onPhoto(event)}
        />
        {preview ? (
          <button
            type="button"
            className="photo-drop photo-drop--filled"
            onClick={() => cameraInput.current?.click()}
          >
            <img src={preview} alt="Chosen photo" />
          </button>
        ) : (
          <div className="guest-check__photo-buttons">
            <button
              type="button"
              className="btn btn--primary guest-check__camera"
              onClick={() => cameraInput.current?.click()}
            >
              <Camera size={22} aria-hidden="true" /> Take a photo
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => galleryInput.current?.click()}
            >
              <ImageUp size={18} aria-hidden="true" /> Upload from gallery
            </button>
          </div>
        )}
        {preview && (
          <div className="guest-check__photo-buttons">
            <Button variant="secondary" size="sm" onClick={() => cameraInput.current?.click()}>
              <Camera size={16} aria-hidden="true" /> Retake
            </Button>
            <Button variant="secondary" size="sm" onClick={() => galleryInput.current?.click()}>
              <ImageUp size={16} aria-hidden="true" /> Choose another
            </Button>
          </div>
        )}
        {errors.photo && <span className="field__error">{errors.photo}</span>}
      </div>
      <fieldset className="question">
        <legend className="question__legend">2. Is it a dog or a cat?</legend>
        <div className="option-grid option-grid--two">
          {(['DOG', 'CAT'] as const).map((value) => (
            <label key={value} className="option">
              <input
                type="radio"
                name="guest-species"
                checked={species === value}
                onChange={() => setSpecies(value)}
              />
              <span>{value === 'DOG' ? 'Dog' : 'Cat'}</span>
            </label>
          ))}
        </div>
        {errors.species && <span className="field__error">{errors.species}</span>}
      </fieldset>

      <RedFlagQuestions value={answers} onChange={setAnswers} />

      <details className="guest-check__symptoms">
        <summary>Add more detail (optional, makes the check more accurate)</summary>
        <SymptomQuestionList value={answers} onChange={setAnswers} />
      </details>

      {qualityProblems && (
        <Alert tone="warning" title="This photo cannot be assessed reliably">
          <ul className="quality-problems">
            {qualityProblems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Alert>
      )}
      {check.isError && !qualityProblems && <Alert tone="error">{check.error.message}</Alert>}

      <p className="field__hint guest-check__notice">
        This is a quick AI check, not a diagnosis, and it does not replace a veterinarian.
      </p>
      <Button
        type="submit"
        loading={check.isPending}
        loadingText="Checking…"
        disabled={unavailable}
      >
        Check wound now
      </Button>
      <p className="field__hint">No account needed. The photo and result are not stored.</p>
    </form>
  );
}
