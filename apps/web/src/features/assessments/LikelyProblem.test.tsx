import { render, screen, within } from '@testing-library/react';
import type { GuestAssessmentResult, OpenWoundCheck, SymptomAnswers } from '@vetnexa/shared';
import { describe, expect, it } from 'vitest';
import { woundCheckForReport } from '../emergency/woundCheckSummary';
import { LikelyProblem } from './LikelyProblem';

const woundSeen: OpenWoundCheck = {
  status: 'OPEN_WOUND',
  probability: 0.73,
  threshold: 0.5,
  advice: 'The photo looks like it shows an open wound.',
  modelVersion: 'open-wound-efficientnetb0-test',
  validated: false,
};

describe('LikelyProblem', () => {
  it('names an open wound from the photo when the result sends the pet to a vet', () => {
    render(
      <LikelyProblem answers={null} skinCheck={null} woundCheck={woundSeen} triage="CONSULT" />,
    );
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Open wound')).toBeInTheDocument();
    expect(box).not.toHaveTextContent('Possible open wound');
  });

  it('shows a wound as only possible when the answers outweighed an unsure photo', () => {
    render(
      <LikelyProblem answers={null} skinCheck={null} woundCheck={woundSeen} triage="ROUTINE" />,
    );
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Possible open wound')).toBeInTheDocument();
    expect(within(box).queryByText('Open wound')).not.toBeInTheDocument();
    expect(box).toHaveTextContent(/The check was not sure/);
    expect(box).toHaveTextContent(/If you can see an open wound, contact a vet/);
  });

  it('shows a wound as only possible when the result could not be assessed safely', () => {
    render(
      <LikelyProblem answers={null} skinCheck={null} woundCheck={woundSeen} triage="UNABLE" />,
    );
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Possible open wound')).toBeInTheDocument();
    expect(within(box).queryByText('Open wound')).not.toBeInTheDocument();
    expect(box).toHaveTextContent(
      /not sure enough to rely on, so this could not be assessed safely/,
    );
    expect(box).not.toHaveTextContent(/your answers decided the result/);
    expect(box).toHaveTextContent(/If you can see an open wound, contact a vet/);
  });

  it('names an open wound from the photo with an urgent result', () => {
    render(
      <LikelyProblem answers={null} skinCheck={null} woundCheck={woundSeen} triage="URGENT" />,
    );
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Open wound')).toBeInTheDocument();
  });
});

describe('LikelyProblem with nothing found', () => {
  it('says no symptoms were described when the owner gave no answers', () => {
    render(<LikelyProblem answers={null} skinCheck={null} woundCheck={null} triage="UNABLE" />);
    expect(screen.getByRole('note', { name: 'Possible problem' })).toHaveTextContent(
      /from this photo, and no symptoms were described/,
    );
  });

  it('says no symptoms were described for a photo-only check with an empty answers record', () => {
    const empty = {
      redFlags: [],
      bodyLocation: null,
      duration: null,
      cause: null,
      signs: [],
      appetite: null,
      energy: null,
      pain: null,
      notSure: [],
    } as unknown as SymptomAnswers;
    render(<LikelyProblem answers={empty} skinCheck={null} woundCheck={null} triage="UNABLE" />);
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(box).toHaveTextContent(/from this photo, and no symptoms were described/);
    expect(box).not.toHaveTextContent(/or your answers/);
  });

  it('does not say no symptoms were described when answers were given', () => {
    const answers = {
      redFlags: [],
      bodyLocation: 'back',
      duration: '1_3_days',
      cause: 'none_noticed',
      signs: [],
      appetite: null,
      energy: null,
      pain: 'none',
    } as unknown as SymptomAnswers;
    render(<LikelyProblem answers={answers} skinCheck={null} woundCheck={null} triage="ROUTINE" />);
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(box).toHaveTextContent(/from this photo or your answers/);
    expect(box).not.toHaveTextContent(/no symptoms were described/);
  });
});

describe('LikelyProblem with an emergency sign', () => {
  it('names the emergency sign instead of saying the problem is unknown', () => {
    const answers = {
      redFlags: ['collapse'],
      bodyLocation: null,
      duration: null,
      cause: null,
      signs: [],
      appetite: null,
      energy: null,
      pain: null,
      notSure: [],
    } as unknown as SymptomAnswers;
    const noWound = { ...woundSeen, status: 'NOT_SEEN' } as OpenWoundCheck;
    render(
      <LikelyProblem answers={answers} skinCheck={null} woundCheck={noWound} triage="URGENT" />,
    );
    const box = screen.getByRole('note', { name: 'Possible problem' });
    expect(within(box).getByText('Collapse')).toBeInTheDocument();
    expect(box).toHaveTextContent(/collapsed or is not responding normally/);
    expect(box).not.toHaveTextContent(/cannot tell what the problem is/);
  });
});

describe('woundCheckForReport', () => {
  const result = (triage: GuestAssessmentResult['triage']) =>
    ({ triage, woundCheck: woundSeen, skinCheck: null, answers: null }) as GuestAssessmentResult;

  it('reports an open wound with a vet result', () => {
    expect(woundCheckForReport(result('CONSULT')).summary).toMatch(
      /Possible problem: open wound\./,
    );
  });

  it('does not report a found wound next to routine care', () => {
    const { summary } = woundCheckForReport(result('ROUTINE'));
    expect(summary).toMatch(/Possible problem: open wound not ruled out \(photo check not sure\)/);
  });

  it('reports a close call as an open wound not ruled out', () => {
    const closeCall = { ...woundSeen, status: 'NOT_SEEN', probability: 0.36 } as OpenWoundCheck;
    const { summary } = woundCheckForReport({
      triage: 'ROUTINE',
      woundCheck: closeCall,
      skinCheck: null,
      answers: null,
    } as GuestAssessmentResult);
    expect(summary).toMatch(/Possible problem: open wound not ruled out \(photo check not sure\)/);
  });

  it('does not report a found wound when the result could not be assessed safely', () => {
    const { summary } = woundCheckForReport(result('UNABLE'));
    expect(summary).toMatch(/Possible problem: open wound not ruled out \(photo check not sure\)/);
  });
});
