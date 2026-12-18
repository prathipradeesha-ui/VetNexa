import { render, screen, within } from '@testing-library/react';
import type { OpenWoundCheck, SymptomAnswers, TriageInput } from '@vetnexa/shared';
import { describe, expect, it } from 'vitest';
import { setAsideReason } from './AssessmentBits';
import { FirstAidNow } from './FirstAidNow';
import { LikelyProblem } from './LikelyProblem';
import { OpenWoundCheckPanel } from './OpenWoundCheckPanel';

const notConfirmed = (probability: number): OpenWoundCheck => ({
  status: 'NOT_SEEN',
  probability,
  threshold: 0.5,
  advice: 'This does not rule one out.',
  modelVersion: 'open-wound-efficientnetb0-test',
  validated: false,
});
// Scores of the two real photos that were missed (img 1.webp and a paw sore).
const closeCall = notConfirmed(0.3562);
const farBelow = notConfirmed(0.07);

const photo = (note: string): TriageInput =>
  ({
    source: 'image',
    risk: 0.1,
    level: 'ROUTINE',
    reliability: 0,
    weight: 0,
    notes: [note],
  }) as TriageInput;

describe('a photo whose open wound was not confirmed', () => {
  it('is recognised from the new notes and from older saved results', () => {
    for (const note of [
      'The photo check could not confirm an open wound. It can miss wounds, so this was not used to lower the urgency; it does not rule a wound out.',
      'The photo check could not tell whether this is an open wound: its score was close to the cut-off. It was not used to lower the urgency; if you can see a wound, treat it as one.',
      'The photo was assessed and no open wound was clearly seen. The check can miss wounds, so this was not used to lower the urgency; it does not rule a wound out.',
    ]) {
      expect(setAsideReason(photo(note))).toBe('no_wound_seen');
    }
    expect(
      setAsideReason(
        photo('The photo does not look like the wound photos the model knows, so it was not used.'),
      ),
    ).toBe('set_aside');
  });

  it('says "not confirmed" in the panel, never "no open wound"', () => {
    render(<OpenWoundCheckPanel woundCheck={farBelow} />);
    const panel = screen.getByRole('heading', { name: /Open-wound check/ }).closest('section')!;
    expect(within(panel).getByText('Open wound not confirmed')).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/no open wound/i);
  });

  it('says the check could not tell when the score was close to the cut-off', () => {
    render(<OpenWoundCheckPanel woundCheck={closeCall} />);
    const panel = screen.getByRole('heading', { name: /Open-wound check/ }).closest('section')!;
    expect(within(panel).getByText('Could not tell (close to the cut-off)')).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/36%/);
  });

  it('lists a possible open wound for a close call, whatever the result', () => {
    for (const triage of ['ROUTINE', 'CONSULT', 'UNABLE'] as const) {
      const { unmount } = render(
        <LikelyProblem answers={null} skinCheck={null} woundCheck={closeCall} triage={triage} />,
      );
      const box = screen.getByRole('note', { name: 'Possible problem' });
      expect(within(box).getByText('Possible open wound')).toBeInTheDocument();
      expect(box).toHaveTextContent(/could not tell either way/);
      expect(box).toHaveTextContent(/If you can see an open wound, contact a vet/);
      unmount();
    }
  });

  it('does not list a wound when the score was far below the cut-off', () => {
    render(<LikelyProblem answers={null} skinCheck={null} woundCheck={farBelow} triage="UNABLE" />);
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).queryByText(/open wound/i)).not.toBeInTheDocument();
  });

  it('keeps wound-care first aid for a close call, and general steps far below the cut-off', () => {
    const { unmount } = render(
      <FirstAidNow answers={null} skinCheck={null} woundCheck={closeCall} />,
    );
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(/Caring for the wound/);
    unmount();
    render(
      <FirstAidNow
        answers={null as SymptomAnswers | null}
        skinCheck={null}
        woundCheck={farBelow}
      />,
    );
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent(/Until a vet can check/);
  });
});
