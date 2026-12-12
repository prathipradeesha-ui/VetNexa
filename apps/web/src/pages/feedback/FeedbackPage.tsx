import {
  SUS_QUESTIONS,
  SUS_SCALE,
  TESTED_FEATURE_LABELS,
  TESTED_FEATURES,
  TESTER_DEVICE_LABELS,
  TESTER_DEVICES,
  TESTER_ROLE_LABELS,
  TESTER_ROLES,
  type UsabilityResponseInput,
} from '@vetnexa/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MessageSquareHeart } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { api } from '../../lib/api';
import '../pages.css';

type Role = (typeof TESTER_ROLES)[number];
type Device = (typeof TESTER_DEVICES)[number];
type Feature = (typeof TESTED_FEATURES)[number];

/**
 * Usability survey: the ten System Usability Scale statements plus who the tester is, the device
 * they used, what they tried and optional comments. Anonymous; nothing is required except the
 * answers and consent.
 */
export function FeedbackPage() {
  const [answers, setAnswers] = useState<(number | null)[]>(Array(10).fill(null));
  const [role, setRole] = useState<Role | ''>('');
  const [device, setDevice] = useState<Device | ''>('');
  const [features, setFeatures] = useState<Feature[]>([]);
  const [comments, setComments] = useState('');
  const [consent, setConsent] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (body: UsabilityResponseInput) =>
      api<{ message: string }>('/usability', { method: 'POST', body }),
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const unanswered = answers.findIndex((answer) => answer === null);
    if (unanswered >= 0) return setMissing(`Please answer statement ${unanswered + 1}.`);
    if (!role) return setMissing('Please choose who you are.');
    if (!device) return setMissing('Please choose the device you used.');
    if (!consent) return setMissing('Please agree to send your answers.');
    setMissing(null);
    send.mutate({
      answers: answers as number[],
      role,
      device,
      features,
      comments,
      consent: true,
    });
  };

  if (send.isSuccess) {
    return (
      <section className="section">
        <div className="container feedback">
          <div className="card feedback__done" role="status">
            <CheckCircle2 size={36} aria-hidden="true" />
            <h1>Thank you</h1>
            <p>Your answers help make VetNexa easier to use for rescuers, owners and vets.</p>
            <Link to="/" className="btn btn--primary">
              Back to the home page
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <span className="eyebrow">
            <MessageSquareHeart size={16} aria-hidden="true" /> Usability survey
          </span>
          <h1>How easy was VetNexa to use?</h1>
          <p className="lead">
            Ten quick statements, about two minutes. Your answers are anonymous and used only to
            improve VetNexa.
          </p>
        </div>
      </section>
      <section className="section">
        <form className="container feedback" onSubmit={onSubmit} noValidate>
          <div className="card feedback__card">
            <fieldset className="question">
              <legend className="question__legend">I am a…</legend>
              <div className="option-grid">
                {TESTER_ROLES.map((value) => (
                  <label key={value} className="option">
                    <input
                      type="radio"
                      name="role"
                      checked={role === value}
                      onChange={() => setRole(value)}
                    />
                    <span>{TESTER_ROLE_LABELS[value]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="question">
              <legend className="question__legend">I used VetNexa on a…</legend>
              <div className="option-grid option-grid--two">
                {TESTER_DEVICES.map((value) => (
                  <label key={value} className="option">
                    <input
                      type="radio"
                      name="device"
                      checked={device === value}
                      onChange={() => setDevice(value)}
                    />
                    <span>{TESTER_DEVICE_LABELS[value]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="question">
              <legend className="question__legend">What did you try? (optional)</legend>
              <div className="option-grid">
                {TESTED_FEATURES.map((value) => (
                  <label key={value} className="option">
                    <input
                      type="checkbox"
                      checked={features.includes(value)}
                      onChange={() =>
                        setFeatures((list) =>
                          list.includes(value) ? list.filter((f) => f !== value) : [...list, value],
                        )
                      }
                    />
                    <span>{TESTED_FEATURE_LABELS[value]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <ol className="card feedback__card sus-list">
            {SUS_QUESTIONS.map((question, index) => (
              <li key={question}>
                <fieldset className="sus-item">
                  <legend>
                    <span className="sus-item__number">{index + 1}.</span> {question}
                  </legend>
                  <div className="sus-scale">
                    {SUS_SCALE.map((label, value) => (
                      <label key={label} className="sus-scale__option">
                        <input
                          type="radio"
                          name={`sus-${index}`}
                          checked={answers[index] === value + 1}
                          onChange={() =>
                            setAnswers((list) => list.map((a, i) => (i === index ? value + 1 : a)))
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>

          <div className="card feedback__card">
            <label className="field">
              <span className="field__label">Anything else? (optional)</span>
              <textarea
                className="textarea"
                rows={4}
                maxLength={1000}
                value={comments}
                onChange={(event) => setComments(event.target.value)}
              />
            </label>
            <label className="pet-form__checkbox">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
              />
              <span>
                I agree that my anonymous answers may be stored and used to evaluate and improve
                VetNexa, including in the project report.
              </span>
            </label>
            {missing && <Alert tone="warning">{missing}</Alert>}
            {send.isError && <Alert tone="error">{send.error.message}</Alert>}
            <Button type="submit" loading={send.isPending} loadingText="Sending…">
              Send my answers
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}
