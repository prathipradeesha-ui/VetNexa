import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, HeartHandshake } from 'lucide-react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { api } from '../../lib/api';

interface PendingRescuer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  city: string | null;
  rescuerProfile: { orgName: string; about: string | null; website: string | null } | null;
}

const PENDING_RESCUERS_KEY = ['admin', 'rescuers', 'pending'] as const;

/**
 * Admin-only card: rescuers waiting for approval. Until approved, a rescuer cannot see other
 * people's rescue reports or contact details, take on reports or publish adoption ads.
 */
export function PendingRescuersCard() {
  const queryClient = useQueryClient();
  const pending = useQuery({
    queryKey: PENDING_RESCUERS_KEY,
    queryFn: () =>
      api<{ rescuers: PendingRescuer[] }>('/admin/rescuers/pending').then((res) => res.rescuers),
  });

  const approve = useMutation({
    mutationFn: (userId: string) =>
      api(`/admin/rescuers/${userId}/verification`, { method: 'PATCH', body: { approved: true } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PENDING_RESCUERS_KEY }),
  });

  return (
    <section className="card pending-vets" aria-labelledby="pending-rescuers-heading">
      <h2 id="pending-rescuers-heading" className="card-title">
        <HeartHandshake size={20} aria-hidden="true" /> Rescuers awaiting approval
      </h2>

      {pending.isPending && <p className="muted">Loading approval requests…</p>}
      {pending.isError && <Alert tone="error">{pending.error.message}</Alert>}
      {approve.isError && <Alert tone="error">{approve.error.message}</Alert>}

      {pending.isSuccess && pending.data.length === 0 && (
        <div className="empty-state">
          <CheckCircle2 size={28} aria-hidden="true" />
          <p>All caught up. No rescuers are waiting for approval.</p>
        </div>
      )}

      {pending.isSuccess && pending.data.length > 0 && (
        <ul className="pending-list">
          {pending.data.map((rescuer) => (
            <li key={rescuer.id} className="pending-list__item">
              <div>
                <strong>
                  {rescuer.firstName} {rescuer.lastName}
                </strong>
                <span>
                  {rescuer.rescuerProfile?.orgName ?? 'No rescue profile yet'}
                  {rescuer.city && ` · ${rescuer.city}`}
                </span>
                <span>
                  {rescuer.email}
                  {rescuer.phone && ` · ${rescuer.phone}`}
                </span>
              </div>
              <Button
                size="sm"
                onClick={() => approve.mutate(rescuer.id)}
                loading={approve.isPending && approve.variables === rescuer.id}
                disabled={approve.isPending}
              >
                Approve
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
