import { render, screen } from '@testing-library/react';
import type { SymptomEvidence } from '@vetnexa/shared';
import { describe, expect, it } from 'vitest';
import { SymptomEvidencePanel } from './SymptomEvidencePanel';

const evidence = (extra: Partial<SymptomEvidence> = {}): SymptomEvidence => ({
  species: 'cat',
  redFlags: [],
  risk: 0.4,
  level: 'consult',
  rules: [
    { id: 'pain_mild', weight: 0.25, reason: 'Pain shows the problem is bothering your pet.' },
    { id: 'swelling', weight: 0.2, reason: 'Swelling can mean infection.' },
  ],
  completeness: 1,
  missing: [],
  questionnaireVersion: 'test',
  ...extra,
});

describe('SymptomEvidencePanel', () => {
  it('explains that the percentages are not simply added up', () => {
    render(<SymptomEvidencePanel answers={null} symptoms={evidence()} />);
    expect(screen.getByText(/not simply added up/)).toHaveTextContent(
      /symptom risk score of 40%.*never go over 100 %/,
    );
  });

  it('says emergency signs make the answers urgent by a safety rule, whatever the score', () => {
    render(
      <SymptomEvidencePanel
        answers={null}
        symptoms={evidence({
          redFlags: [{ id: 'seizure', label: 'Seizure (fit)' }],
          level: 'urgent',
          risk: 0.1,
        })}
      />,
    );
    expect(screen.getByText(/Because you reported emergency signs/)).toHaveTextContent(
      /Urgent.*by a safety rule, whatever the score below/,
    );
    expect(screen.queryByText(/On their own, your answers suggest/)).not.toBeInTheDocument();
    expect(screen.getByText(/emergency signs are not part of this score/)).toBeInTheDocument();
  });
});
