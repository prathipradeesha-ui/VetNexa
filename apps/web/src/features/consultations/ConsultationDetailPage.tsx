import { zodResolver } from '@hookform/resolvers/zod';
import {
  CONSULTATION_TYPE_LABELS,
  MAX_DAYS_AHEAD,
  WHATSAPP_KIND_LABELS,
  WHATSAPP_STATUS_LABELS,
  consultationOutcomeSchema,
  consultationRescheduleSchema,
  meetingUrlSchema,
  formatAppointment,
  formatPetAge,
  isoToColombo,
  type ConsultationOutcomeData,
  type ConsultationOutcomeInput,
  type ConsultationRescheduleData,
  type ConsultationRescheduleInput,
} from '@vetnexa/shared';
import {
  ArrowLeft,
  CalendarClock,
  ClipboardCheck,
  FileHeart,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Video,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useParams } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextField } from '../../components/ui/FormField';
import { PageLoader } from '../../components/ui/PageLoader';
import { applyServerErrors, hasFieldErrors } from '../../lib/form-errors';
import { formatDate } from '../pets/format';
import { PetAvatar } from '../pets/PetAvatar';
import { StatusBadge } from './ConsultationBits';
import { slotLabel, timeSlots } from './timeSlots';
import { useConsultation, useConsultationActions, type Consultation } from './useConsultations';
import '../pets/pets.css';
import './consultations.css';

export function ConsultationDetailPage() {
  const { id = '' } = useParams();
  const consultation = useConsultation(id);

  return (
    <>
      <Link to="/dashboard/consultations" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> Back to consultations
      </Link>
      {consultation.isPending && <PageLoader label="Loading consultation…" />}
      {consultation.isError && <Alert tone="error">{consultation.error.message}</Alert>}
      {consultation.isSuccess && <ConsultationDetail consultation={consultation.data} />}
    </>
  );
}

function ConsultationDetail({ consultation }: { consultation: Consultation }) {
  const location = useLocation();
  const booked = (location.state as { booked?: boolean } | null)?.booked;
  const { setStatus } = useConsultationActions(consultation.id);
  const [cancelling, setCancelling] = useState(false);
  const [cancelNote, setCancelNote] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [meetingError, setMeetingError] = useState<string | null>(null);
  const { pet, actions } = consultation;
  const isVideo = consultation.type === 'VIDEO';

  function confirm() {
    if (!isVideo) {
      setStatus.mutate({ status: 'CONFIRMED' });
      return;
    }
    const link = meetingUrlSchema.safeParse(meetingUrl);
    if (!link.success) {
      setMeetingError(link.error.issues[0]?.message ?? 'Enter the meeting link');
      return;
    }
    setMeetingError(null);
    setStatus.mutate({ status: 'CONFIRMED', meetingUrl: link.data });
  }
  const age = formatPetAge(pet.dateOfBirth);

  return (
    <>
      {booked && (
        <Alert tone="success" title="Request sent">
          {consultation.vet?.name} will confirm your appointment. You can follow its status here.
        </Alert>
      )}

      <div className="page-header">
        <div>
          <h1>Consultation for {pet.name}</h1>
          <p>{formatAppointment(consultation.scheduledAt)}</p>
        </div>
        <StatusBadge status={consultation.status} />
      </div>

      <div className="consultation-layout">
        <div className="consultation-layout__main">
          <section className="card" aria-labelledby="visit-heading">
            <h2 id="visit-heading" className="card-title">
              Visit details
            </h2>
            <dl className="detail-list">
              <div>
                <dt>Patient</dt>
                <dd className="patient-cell">
                  <PetAvatar
                    name={pet.name}
                    species={pet.species}
                    photoUrl={pet.photoUrl}
                    size={36}
                  />
                  <span>
                    {pet.name}
                    <span className="muted"> {[pet.breed, age].filter(Boolean).join(' · ')}</span>
                  </span>
                </dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>
                  {consultation.type === 'VIDEO' ? (
                    <Video size={16} aria-hidden="true" />
                  ) : (
                    <MapPin size={16} aria-hidden="true" />
                  )}{' '}
                  {CONSULTATION_TYPE_LABELS[consultation.type]}
                </dd>
              </div>
              {isVideo && (
                <div>
                  <dt>Video call</dt>
                  <dd>
                    {consultation.meetingUrl ? (
                      <a href={consultation.meetingUrl} target="_blank" rel="noopener noreferrer">
                        Join video call (opens in a new tab)
                      </a>
                    ) : (
                      <span className="muted">
                        The veterinarian adds the meeting link when confirming.
                      </span>
                    )}
                  </dd>
                </div>
              )}
              <div>
                <dt>Veterinarian</dt>
                <dd>{consultation.vet?.name ?? 'Not assigned'}</dd>
              </div>
              {consultation.clinic && (
                <div>
                  <dt>Clinic</dt>
                  <dd>
                    <Link to={`/clinics/${consultation.clinic.slug}`}>
                      {consultation.clinic.name}
                    </Link>
                    , {consultation.clinic.city}
                  </dd>
                </div>
              )}
              <div>
                <dt>Reason</dt>
                <dd className="pre-line">{consultation.reason}</dd>
              </div>
            </dl>
          </section>

          {consultation.status === 'COMPLETED' && (
            <section className="card outcome-card" aria-labelledby="outcome-heading">
              <h2 id="outcome-heading" className="card-title">
                <ClipboardCheck size={20} aria-hidden="true" /> Outcome
              </h2>
              <dl className="detail-list">
                <div>
                  <dt>Findings</dt>
                  <dd className="pre-line">{consultation.diagnosis}</dd>
                </div>
                <div>
                  <dt>Treatment and advice</dt>
                  <dd className="pre-line">{consultation.treatment}</dd>
                </div>
                {consultation.followUpAt && (
                  <div>
                    <dt>Follow-up</dt>
                    <dd>{formatDate(isoToColombo(consultation.followUpAt).date)}</dd>
                  </div>
                )}
              </dl>
              <p className="field__hint">
                This outcome has been added to {pet.name}’s health records.
              </p>
            </section>
          )}

          {consultation.vetNotes && (
            <section className="card" aria-labelledby="notes-heading">
              <h2 id="notes-heading" className="card-title">
                Notes
              </h2>
              <p className="pre-line">{consultation.vetNotes}</p>
            </section>
          )}

          {actions.canComplete && <CompleteForm consultation={consultation} />}

          {consultation.whatsapp && consultation.whatsapp.length > 0 && (
            <WhatsAppStatus messages={consultation.whatsapp} />
          )}
        </div>

        <aside className="consultation-layout__side">
          {consultation.owner && (
            <section className="card" aria-labelledby="owner-heading">
              <h2 id="owner-heading" className="card-title">
                Owner
              </h2>
              <ul className="contact-list">
                <li>
                  <Phone size={18} aria-hidden="true" />
                  <div>
                    <strong>{consultation.owner.name}</strong>
                    {consultation.owner.phone ? (
                      <a href={`tel:${consultation.owner.phone}`}>{consultation.owner.phone}</a>
                    ) : (
                      <span>No phone number</span>
                    )}
                  </div>
                </li>
                <li>
                  <Mail size={18} aria-hidden="true" />
                  <div>
                    <a href={`mailto:${consultation.owner.email}`}>{consultation.owner.email}</a>
                  </div>
                </li>
              </ul>
            </section>
          )}

          {actions.canReschedule && <RescheduleForm consultation={consultation} />}

          {(actions.canConfirm || actions.canCancel || actions.canViewPatient) && (
            <section className="card consultation-actions" aria-labelledby="actions-heading">
              <h2 id="actions-heading" className="card-title">
                Actions
              </h2>
              {setStatus.isError && <Alert tone="error">{setStatus.error.message}</Alert>}
              {actions.canViewPatient && (
                <Link
                  to={`/dashboard/patients/${pet.id}`}
                  className="btn btn--secondary btn--block"
                >
                  <FileHeart size={18} aria-hidden="true" /> View {pet.name}’s health history
                </Link>
              )}
              {actions.canConfirm && isVideo && (
                <TextField
                  label="Video meeting link"
                  hint="Create the meeting in your own service (Google Meet, Zoom, Jitsi…) and paste its link. Only you and the owner see it."
                  placeholder="https://"
                  value={meetingUrl}
                  onChange={(event) => setMeetingUrl(event.target.value)}
                  error={meetingError ?? undefined}
                />
              )}
              {actions.canConfirm && (
                <Button
                  block
                  onClick={confirm}
                  loading={setStatus.isPending && setStatus.variables?.status === 'CONFIRMED'}
                >
                  Confirm appointment
                </Button>
              )}
              {actions.canCancel && !cancelling && (
                <Button variant="ghost" block onClick={() => setCancelling(true)}>
                  {actions.canConfirm ? 'Decline request' : 'Cancel appointment'}
                </Button>
              )}
              {cancelling && (
                <div className="cancel-box">
                  <label htmlFor="cancel-note" className="field__label">
                    Reason{' '}
                    <span className="field__optional">(optional, shared with the other party)</span>
                  </label>
                  <textarea
                    id="cancel-note"
                    className="textarea"
                    rows={2}
                    value={cancelNote}
                    onChange={(event) => setCancelNote(event.target.value)}
                  />
                  <div className="form-actions">
                    <Button variant="secondary" size="sm" onClick={() => setCancelling(false)}>
                      Keep it
                    </Button>
                    <Button
                      size="sm"
                      className="btn--danger"
                      loading={setStatus.isPending}
                      onClick={() =>
                        setStatus.mutate(
                          { status: 'CANCELLED', note: cancelNote.trim() || undefined },
                          { onSuccess: () => setCancelling(false) },
                        )
                      }
                    >
                      Confirm cancellation
                    </Button>
                  </div>
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

/**
 * WhatsApp messages to the owner and what WhatsApp reported. "Sent" means WhatsApp accepted the
 * message; it only shows as delivered or read once WhatsApp confirms it.
 */
function WhatsAppStatus({ messages }: { messages: NonNullable<Consultation['whatsapp']> }) {
  return (
    <section className="card" aria-labelledby="whatsapp-status-heading">
      <h2 id="whatsapp-status-heading" className="card-title">
        <MessageCircle size={20} aria-hidden="true" /> WhatsApp messages to the owner
      </h2>
      <ul className="whatsapp-status">
        {messages.map((message) => (
          <li key={message.id}>
            <strong>{WHATSAPP_KIND_LABELS[message.kind]}:</strong>{' '}
            <span
              className={`whatsapp-status__state whatsapp-status__state--${message.status.toLowerCase()}`}
            >
              {WHATSAPP_STATUS_LABELS[message.status]}
            </span>
            {message.detail && <span className="muted"> – {message.detail}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The vet moves the appointment. The owner is told by email and, if they chose it, WhatsApp. */
function RescheduleForm({ consultation }: { consultation: Consultation }) {
  const { reschedule } = useConsultationActions(consultation.id);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  // Date limits for the picker, worked out once when the form opens (Sri Lanka dates).
  const [{ today, lastDay }] = useState(() => ({
    today: isoToColombo(new Date().toISOString()).date,
    lastDay: isoToColombo(new Date(Date.now() + MAX_DAYS_AHEAD * 86_400_000).toISOString()).date,
  }));
  const current = isoToColombo(consultation.scheduledAt);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ConsultationRescheduleInput, unknown, ConsultationRescheduleData>({
    resolver: zodResolver(consultationRescheduleSchema),
    defaultValues: { date: current.date, time: current.time },
  });

  if (!open) {
    return (
      <section className="card consultation-actions" aria-labelledby="reschedule-heading">
        <h2 id="reschedule-heading" className="card-title">
          <CalendarClock size={20} aria-hidden="true" /> Date and time
        </h2>
        {done && (
          <p className="field__hint" role="status">
            Moved. The owner has been told about the new time.
          </p>
        )}
        <Button variant="secondary" block onClick={() => setOpen(true)}>
          Change date or time
        </Button>
      </section>
    );
  }

  return (
    <form
      className="card consultation-actions"
      aria-labelledby="reschedule-heading"
      noValidate
      onSubmit={handleSubmit((data) =>
        reschedule.mutate(data, {
          onSuccess: () => {
            setOpen(false);
            setDone(true);
          },
          onError: (error) => applyServerErrors(error, setError),
        }),
      )}
    >
      <h2 id="reschedule-heading" className="card-title">
        <CalendarClock size={20} aria-hidden="true" /> Change date or time
      </h2>
      {reschedule.isError && !hasFieldErrors(reschedule.error) && (
        <Alert tone="error">{reschedule.error.message}</Alert>
      )}
      <TextField
        label="New date"
        type="date"
        min={today}
        max={lastDay}
        error={errors.date?.message}
        {...register('date')}
      />
      <FieldWrapper id="reschedule-time" label="New time" error={errors.time?.message}>
        <select
          id="reschedule-time"
          className="select"
          aria-invalid={errors.time ? true : undefined}
          {...register('time')}
        >
          {timeSlots().map((time) => (
            <option key={time} value={time}>
              {slotLabel(time)}
            </option>
          ))}
        </select>
      </FieldWrapper>
      <p className="field__hint">Sri Lanka time. The owner is told by email and WhatsApp.</p>
      <div className="form-actions">
        <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
          Keep current time
        </Button>
        <Button type="submit" size="sm" loading={reschedule.isPending} loadingText="Saving…">
          Save new time
        </Button>
      </div>
    </form>
  );
}

/** The vet's form for recording the outcome. Saving also adds a health record for the pet. */
function CompleteForm({ consultation }: { consultation: Consultation }) {
  const { complete } = useConsultationActions(consultation.id);
  const today = isoToColombo(new Date().toISOString()).date;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ConsultationOutcomeInput, unknown, ConsultationOutcomeData>({
    resolver: zodResolver(consultationOutcomeSchema),
    defaultValues: { diagnosis: '', treatment: '', vetNotes: '', followUpDate: '' },
  });

  return (
    <form
      className="card"
      aria-labelledby="complete-heading"
      onSubmit={handleSubmit((data) =>
        complete.mutate(data, { onError: (error) => applyServerErrors(error, setError) }),
      )}
      noValidate
    >
      <h2 id="complete-heading" className="card-title">
        <ClipboardCheck size={20} aria-hidden="true" /> Record the outcome
      </h2>
      <p className="muted">
        Saving completes the consultation and adds a record to {consultation.pet.name}’s health
        history that the owner can read but not change.
      </p>
      {complete.isError && !hasFieldErrors(complete.error) && (
        <Alert tone="error">{complete.error.message}</Alert>
      )}
      <FieldWrapper
        id="outcome-diagnosis"
        label="Findings / diagnosis"
        error={errors.diagnosis?.message}
      >
        <textarea
          id="outcome-diagnosis"
          className="textarea"
          rows={3}
          aria-invalid={errors.diagnosis ? true : undefined}
          {...register('diagnosis')}
        />
      </FieldWrapper>
      <FieldWrapper
        id="outcome-treatment"
        label="Treatment and advice"
        error={errors.treatment?.message}
      >
        <textarea
          id="outcome-treatment"
          className="textarea"
          rows={3}
          aria-invalid={errors.treatment ? true : undefined}
          {...register('treatment')}
        />
      </FieldWrapper>
      <div className="field-row">
        <TextField
          label="Follow-up date"
          type="date"
          optional
          min={today}
          hint="Creates a reminder for the owner"
          error={errors.followUpDate?.message}
          {...register('followUpDate')}
        />
      </div>
      <FieldWrapper
        id="outcome-notes"
        label="Additional notes for the owner"
        optional
        error={errors.vetNotes?.message}
      >
        <textarea id="outcome-notes" className="textarea" rows={2} {...register('vetNotes')} />
      </FieldWrapper>
      <div className="form-actions">
        <Button type="submit" loading={complete.isPending} loadingText="Saving…">
          Complete consultation
        </Button>
      </div>
    </form>
  );
}
