import { zodResolver } from '@hookform/resolvers/zod';
import {
  IDENTITY_CHECK_LABELS,
  IDENTITY_CHECKS,
  ROLE_LABELS,
  temporaryPasswordSchema,
  USER_ROLES,
  type TemporaryPasswordData,
  type TemporaryPasswordInput,
} from '@vetnexa/shared';
import { KeyRound, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FieldWrapper } from '../../components/ui/FormField';
import { PageLoader } from '../../components/ui/PageLoader';
import { applyServerErrors, hasFieldErrors } from '../../lib/form-errors';
import { useCurrentUser } from '../auth/useAuth';
import { AdminHeader, formatDay, Pagination } from './AdminBits';
import {
  useAdminUsers,
  useSetTemporaryPassword,
  useSetUserStatus,
  type AdminUser,
} from './useAdmin';
import './admin.css';

/**
 * "Forgot password" help. The admin first records how they checked the person owns the account
 * (calling back the mobile number on the account, or photo ID in person); only then does the
 * API issue a random temporary password. It is shown here once; the user must change it.
 */
function TemporaryPassword({ user }: { user: AdminUser }) {
  const reset = useSetTemporaryPassword();
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const name = `${user.firstName} ${user.lastName}`;

  if (reset.isSuccess) {
    return (
      <div className="admin-temp-password" role="status">
        <span>
          Temporary password for {name}: <code>{reset.data}</code>
        </span>
        <span className="admin-sub">
          Give it to them privately. It is shown only once, and they will be asked to choose their
          own password when they sign in.
        </span>
        <span className="admin-confirm">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              navigator.clipboard?.writeText(reset.data).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              reset.reset();
              setCopied(false);
            }}
          >
            Done
          </Button>
        </span>
      </div>
    );
  }

  if (confirming) {
    return (
      <IdentityCheckForm
        user={user}
        reset={reset}
        onCancel={() => {
          reset.reset();
          setConfirming(false);
        }}
        onDone={() => setConfirming(false)}
      />
    );
  }

  return (
    <Button size="sm" variant="secondary" onClick={() => setConfirming(true)}>
      <KeyRound size={14} aria-hidden="true" /> Temporary password
    </Button>
  );
}

/** The identity check an admin must record before a temporary password is issued. */
function IdentityCheckForm({
  user,
  reset,
  onCancel,
  onDone,
}: {
  user: AdminUser;
  reset: ReturnType<typeof useSetTemporaryPassword>;
  onCancel: () => void;
  onDone: () => void;
}) {
  const name = `${user.firstName} ${user.lastName}`;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TemporaryPasswordInput, unknown, TemporaryPasswordData>({
    resolver: zodResolver(temporaryPasswordSchema),
    defaultValues: { note: '' },
  });
  const ids = `temp-${user.id}`;

  return (
    <form
      className="admin-identity-check"
      aria-label={`Identity check for ${name}`}
      noValidate
      onSubmit={handleSubmit((check) =>
        reset.mutate(
          { id: user.id, check },
          { onSuccess: onDone, onError: (error) => applyServerErrors(error, setError) },
        ),
      )}
    >
      <p className="admin-identity-check__intro">
        Before giving {name} a temporary password, check it is really them. Never use a phone number
        or email they give you now: call back the number already on the account, or see photo ID in
        person. Their current password will stop working.
      </p>
      <p className="admin-sub">Mobile on the account: {user.phone ?? 'none saved'}</p>
      <fieldset
        className="admin-identity-check__methods"
        aria-describedby={errors.identityCheck ? `${ids}-method-error` : undefined}
      >
        <legend>How did you check?</legend>
        {IDENTITY_CHECKS.map((method) => {
          const unavailable = method === 'PHONE_CALLBACK' && !user.phone;
          return (
            <label key={method}>
              <input
                type="radio"
                value={method}
                disabled={unavailable}
                {...register('identityCheck')}
              />
              {IDENTITY_CHECK_LABELS[method]}
              {unavailable && ' (no mobile number saved)'}
            </label>
          );
        })}
        {errors.identityCheck && (
          <span className="field__error" id={`${ids}-method-error`}>
            {errors.identityCheck.message}
          </span>
        )}
      </fieldset>
      <FieldWrapper id={`${ids}-note`} label="What did you check?" error={errors.note?.message}>
        <textarea
          id={`${ids}-note`}
          className="textarea"
          rows={2}
          placeholder="e.g. Called the number on file; they confirmed their pet's name and city."
          aria-invalid={errors.note ? true : undefined}
          {...register('note')}
        />
      </FieldWrapper>
      <label className="admin-identity-check__confirm">
        <input type="checkbox" {...register('identityConfirmed')} />I have confirmed this person
        owns the account.
      </label>
      {errors.identityConfirmed && (
        <span className="field__error">{errors.identityConfirmed.message}</span>
      )}
      {reset.isError && !hasFieldErrors(reset.error) && (
        <Alert tone="error">{reset.error.message}</Alert>
      )}
      <span className="admin-confirm">
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" type="submit" loading={reset.isPending} loadingText="Creating…">
          Issue temporary password
        </Button>
      </span>
    </form>
  );
}

function UserRow({ user, isMe }: { user: AdminUser; isMe: boolean }) {
  const setStatus = useSetUserStatus();
  const [confirming, setConfirming] = useState(false);
  const suspended = user.status === 'SUSPENDED';
  const canChange = !isMe && user.role !== 'ADMIN';

  return (
    <tr className={suspended ? 'admin-row--muted' : undefined}>
      <td>
        <strong>
          {user.firstName} {user.lastName}
        </strong>
        <span className="admin-sub">{user.email}</span>
      </td>
      <td>
        {ROLE_LABELS[user.role]}
        {user.vetProfile && (
          <span className="admin-sub">
            Licence {user.vetProfile.licenseNumber} ·{' '}
            {user.vetProfile.isVerified ? 'verified' : 'not verified'}
          </span>
        )}
        {user.role === 'OWNER' && (
          <span className="admin-sub">
            {user.petCount} {user.petCount === 1 ? 'pet' : 'pets'}
          </span>
        )}
      </td>
      <td>
        {formatDay(user.createdAt)}
        <span className="admin-sub">
          {user.lastLoginAt ? `Last sign-in ${formatDay(user.lastLoginAt)}` : 'Never signed in'}
        </span>
      </td>
      <td>
        <span className={suspended ? 'badge badge--danger' : 'badge'}>
          {suspended ? 'Suspended' : 'Active'}
        </span>
      </td>
      <td className="admin-actions">
        {!canChange ? (
          <span className="admin-sub">{isMe ? 'You' : 'Administrator'}</span>
        ) : confirming ? (
          <span className="admin-confirm">
            {suspended ? 'Reactivate?' : 'Suspend this account?'}
            <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className={suspended ? undefined : 'btn--danger'}
              loading={setStatus.isPending}
              loadingText="Saving…"
              onClick={() =>
                setStatus.mutate(
                  { id: user.id, status: suspended ? 'ACTIVE' : 'SUSPENDED' },
                  { onSuccess: () => setConfirming(false) },
                )
              }
            >
              Confirm
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setConfirming(true)}>
            {suspended ? 'Reactivate' : 'Suspend'}
          </Button>
        )}
        {setStatus.isError && <Alert tone="error">{setStatus.error.message}</Alert>}
        {canChange && !suspended && <TemporaryPassword user={user} />}
      </td>
    </tr>
  );
}

export function AdminUsersPage() {
  const { data: me } = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const role = params.get('role') ?? '';
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? 1) || 1;
  const [search, setSearch] = useState(q);
  const users = useAdminUsers({ q, role, status, page });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    update({ q: search.trim() });
  };

  return (
    <>
      <AdminHeader
        title="Users"
        intro="Find accounts, suspend or reactivate them, and help people who have forgotten their password."
      />

      <form className="admin-filters" onSubmit={onSearch} role="search">
        <label className="sr-only" htmlFor="user-search">
          Search users
        </label>
        <input
          id="user-search"
          className="input"
          placeholder="Name or email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit" variant="secondary">
          <Search size={16} aria-hidden="true" /> Search
        </Button>
        <label className="sr-only" htmlFor="user-role">
          Role
        </label>
        <select
          id="user-role"
          className="select"
          value={role}
          onChange={(event) => update({ role: event.target.value })}
        >
          <option value="">All roles</option>
          {USER_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="user-status">
          Status
        </label>
        <select
          id="user-status"
          className="select"
          value={status}
          onChange={(event) => update({ status: event.target.value })}
        >
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </form>

      <div className="card admin-table-card">
        {users.isPending && <PageLoader label="Loading users…" />}
        {users.isError && <Alert tone="error">{users.error.message}</Alert>}
        {users.isSuccess && users.data.users.length === 0 && (
          <div className="empty-state">
            <p>No users match these filters.</p>
          </div>
        )}
        {users.isSuccess && users.data.users.length > 0 && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Role</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.data.users.map((user) => (
                  <UserRow key={user.id} user={user} isMe={user.id === me?.id} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {users.isSuccess && (
        <Pagination info={users.data} onPage={(n) => update({ page: String(n) })} />
      )}
    </>
  );
}
