import {
  SUS_QUESTIONS,
  TESTED_FEATURE_LABELS,
  TESTER_DEVICE_LABELS,
  TESTER_ROLE_LABELS,
  type UsabilitySummary,
} from '@vetnexa/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { PageLoader } from '../../components/ui/PageLoader';
import { api } from '../../lib/api';
import { AdminHeader } from './AdminBits';
import '../../pages/pages.css';
import './admin.css';

const label = (labels: Record<string, string>, key: string) => labels[key] ?? key;

/** Results of the usability survey: the SUS score, its grade, and where people struggled. */
export function AdminUsabilityPage() {
  const summary = useQuery({
    queryKey: ['admin', 'usability'],
    queryFn: () => api<{ summary: UsabilitySummary }>('/usability/summary').then((r) => r.summary),
  });

  return (
    <>
      <AdminHeader
        title="Usability results"
        intro="Answers to the usability survey (System Usability Scale). Share the survey link with testers."
      />
      {summary.isPending && <PageLoader label="Loading the survey results…" />}
      {summary.isError && <Alert tone="error">{summary.error.message}</Alert>}
      {summary.isSuccess && summary.data.responses === 0 && (
        <section className="card">
          <p>
            No answers yet. Ask testers to try VetNexa and then fill in the survey at{' '}
            <Link to="/feedback">/feedback</Link>.
          </p>
        </section>
      )}
      {summary.isSuccess && summary.data.responses > 0 && (
        <>
          <div className="stat-grid">
            <div className="card stat-tile">
              <span className="stat-tile__label">Responses</span>
              <strong className="stat-tile__value">{summary.data.responses}</strong>
            </div>
            <div className="card stat-tile">
              <span className="stat-tile__label">Average SUS score</span>
              <strong className="stat-tile__value">{summary.data.meanScore}</strong>
              <span className="field__hint">
                {summary.data.grade} · the published average is about 68
              </span>
            </div>
            <div className="card stat-tile">
              <span className="stat-tile__label">Median score</span>
              <strong className="stat-tile__value">{summary.data.medianScore}</strong>
            </div>
          </div>

          <section className="card" aria-labelledby="statements-heading">
            <h2 id="statements-heading" className="admin-subtitle">
              Average answer per statement (1 = strongly disagree, 5 = strongly agree)
            </h2>
            <table className="credits-table">
              <thead>
                <tr>
                  <th scope="col">Statement</th>
                  <th scope="col">Average</th>
                </tr>
              </thead>
              <tbody>
                {SUS_QUESTIONS.map((question, index) => (
                  <tr key={question}>
                    <td data-label="Statement">
                      {index + 1}. {question}
                    </td>
                    <td data-label="Average">{summary.data.questionMeans[index]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="card" aria-labelledby="groups-heading">
            <h2 id="groups-heading" className="admin-subtitle">
              By tester and device
            </h2>
            <ul className="usability-groups">
              {Object.entries(summary.data.byRole).map(([role, group]) => (
                <li key={role}>
                  {label(TESTER_ROLE_LABELS, role)}: {group.meanScore} ({group.responses})
                </li>
              ))}
              {Object.entries(summary.data.byDevice).map(([device, group]) => (
                <li key={device}>
                  {label(TESTER_DEVICE_LABELS, device)}: {group.meanScore} ({group.responses})
                </li>
              ))}
            </ul>
            <p className="field__hint">
              Features tried:{' '}
              {Object.entries(summary.data.features)
                .map(([feature, count]) => `${label(TESTED_FEATURE_LABELS, feature)} (${count})`)
                .join(', ') || 'none recorded'}
            </p>
          </section>

          <section className="card" aria-labelledby="comments-heading">
            <h2 id="comments-heading" className="admin-subtitle">
              Comments
            </h2>
            {summary.data.comments.length === 0 ? (
              <p>No comments yet.</p>
            ) : (
              <ul className="usability-comments">
                {summary.data.comments.map((item) => (
                  <li key={item.createdAt + item.comment}>
                    <p>{item.comment}</p>
                    <span className="field__hint">
                      {label(TESTER_ROLE_LABELS, item.role)} · score {item.score}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
