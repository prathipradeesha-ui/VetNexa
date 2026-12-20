import { zodResolver } from '@hookform/resolvers/zod';
import {
  accountDetailsSchema,
  changeEmailSchema,
  changePasswordSchema,
  ROLE_LABELS,
  toWhatsAppNumber,
  vetDetailsSchema,
  type AccountDetailsData,
  type AccountDetailsInput,
  type ChangeEmailData,
  type ChangeEmailInput,
  type ChangePasswordInput,
  type VetDetailsData,
  type VetDetailsInput,
} from '@vetnexa/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextField } from '../../components/ui/FormField';
import { applyServerErrors, hasFieldErrors } from '../../lib/form-errors';
import type { User } from '../auth/types';
import { useCurrentUser } from '../auth/useAuth';
import {
  useChangeEmail,
  useChangePassword,
  useNotificationSettings,
  useUpdateDetails,
  useUpdateVetDetails,
} from './useAccount';
import '../pets/pets.css';
import './account.css';

/** "My account": every signed-in user can change their details, sign-in email and password. */
export function AccountPage() {
  const { data: user } = useCurrentUser();
  // Decided once when the page opens, so the password form does not jump to the bottom (and
  // lose its "changed" message) as soon as the new password is saved.
  const [passwordFirst] = useState(() => user?.mustChangePassword === true);
  if (!user) return null; // ProtectedRoute guarantees a user.

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My account</h1>
          <p>
            Signed in as {user.email} · {ROLE_LABELS[user.role]}
          </p>
        </div>
      </div>
      {user.mustChangePassword && (
        <Alert tone="warning">
          You signed in with a temporary password from our team. Choose your own password below. The
          rest of VetNexa opens as soon as you have.
        </Alert>
      )}
      <div className="account-sections">
        {/* The temporary password comes first when it needs changing. */}
        {passwordFirst && <PasswordForm user={user} />}
        {/* The API refuses these until the temporary password is replaced, so hide them. */}
        {!user.mustChangePassword && (
          <>
            <DetailsForm user={user} />
            {user.role === 'VET' && user.vetProfile && <VetDetailsForm user={user} />}
            <EmailForm user={user} />
            <NotificationSettings user={user} />
            {user.role === 'OWNER' && <WhatsAppSettings user={user} />}
          </>
        )}
        {!passwordFirst && <PasswordForm user={user} />}
      </div>
    </>
  );
}

function DetailsForm({ user }: { user: User }) {
  const save = useUpdateDetails();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AccountDetailsInput, unknown, AccountDetailsData>({
    resolver: zodResolver(accountDetailsSchema),
    defaultValues: {
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone ?? '',
      city: user.city ?? '',
    },
  });

  return (
    <form
      className="card pet-form"
      aria-labelledby="details-heading"
      noValidate
      onSubmit={handleSubmit((data) =>
        save.mutate(data, { onError: (error) => applyServerErrors(error, setError) }),
      )}
    >
      <h2 id="details-heading" className="form-section-title">
        Your details
      </h2>
      {save.isSuccess && <Alert tone="success">Your details have been saved.</Alert>}
      {save.isError && !hasFieldErrors(save.error) && (
        <Alert tone="error">{save.error.message}</Alert>
      )}
      <div className="field-row">
        <TextField
          label="First name"
          autoComplete="given-name"
          error={errors.firstName?.message}
          {...register('firstName')}
        />
        <TextField
          label="Last name"
          autoComplete="family-name"
          error={errors.lastName?.message}
          {...register('lastName')}
        />
      </div>
      <div className="field-row">
        <TextField
          label="Mobile number"
          optional
          type="tel"
          autoComplete="tel"
          placeholder="0771234567"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <TextField
          label="Town or city"
          optional
          autoComplete="address-level2"
          error={errors.city?.message}
          {...register('city')}
        />
      </div>
      <div className="form-actions">
        <Button type="submit" loading={save.isPending} loadingText="Saving…">
          Save details
        </Button>
      </div>
    </form>
  );
}

function VetDetailsForm({ user }: { user: User }) {
  const save = useUpdateVetDetails();
  const vet = user.vetProfile!;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<VetDetailsInput, unknown, VetDetailsData>({
    resolver: zodResolver(vetDetailsSchema),
    defaultValues: {
      specialization: vet.specialization ?? '',
      yearsExperience: vet.yearsExperience === null ? '' : String(vet.yearsExperience),
      bio: vet.bio ?? '',
    },
  });

  return (
    <form
      className="card pet-form"
      aria-labelledby="vet-heading"
      noValidate
      onSubmit={handleSubmit((data) =>
        save.mutate(data, { onError: (error) => applyServerErrors(error, setError) }),
      )}
    >
      <h2 id="vet-heading" className="form-section-title">
        Professional profile
      </h2>
      <p className="account-note">
        Pet owners see this on your clinic’s page, and your specialisation when they book a
        consultation. Licence <strong>{vet.licenseNumber}</strong>{' '}
        {vet.isVerified ? '(verified)' : '(waiting for verification)'}. Contact us if your licence
        number needs correcting.
      </p>
      {save.isSuccess && <Alert tone="success">Your professional profile has been saved.</Alert>}
      {save.isError && !hasFieldErrors(save.error) && (
        <Alert tone="error">{save.error.message}</Alert>
      )}
      <div className="field-row">
        <TextField
          label="Specialisation"
          optional
          placeholder="e.g. Small animal surgery"
          error={errors.specialization?.message}
          {...register('specialization')}
        />
        <TextField
          label="Years of experience"
          optional
          type="number"
          inputMode="numeric"
          min={0}
          max={60}
          error={errors.yearsExperience?.message}
          {...register('yearsExperience')}
        />
      </div>
      <FieldWrapper id="vet-bio" label="About you" optional error={errors.bio?.message}>
        <textarea
          id="vet-bio"
          className="textarea"
          rows={5}
          placeholder="Your experience, the animals you enjoy working with and how you like to help owners."
          aria-invalid={errors.bio ? true : undefined}
          {...register('bio')}
        />
      </FieldWrapper>
      <div className="form-actions">
        <Button type="submit" loading={save.isPending} loadingText="Saving…">
          Save professional profile
        </Button>
      </div>
    </form>
  );
}

function EmailForm({ user }: { user: User }) {
  const save = useChangeEmail();
  const {
    register,
    handleSubmit,
    setError,
    resetField,
    formState: { errors },
  } = useForm<ChangeEmailInput, unknown, ChangeEmailData>({
    resolver: zodResolver(changeEmailSchema),
    defaultValues: { email: user.email, currentPassword: '' },
  });

  return (
    <form
      className="card pet-form"
      aria-labelledby="email-heading"
      noValidate
      onSubmit={handleSubmit((data) =>
        save.mutate(data, {
          onSuccess: () => resetField('currentPassword'),
          onError: (error) => applyServerErrors(error, setError),
        }),
      )}
    >
      <h2 id="email-heading" className="form-section-title">
        Sign-in email
      </h2>
      {save.isSuccess && (
        <Alert tone="success">Saved. Use {save.data.user.email} the next time you sign in.</Alert>
      )}
      {save.isError && !hasFieldErrors(save.error) && (
        <Alert tone="error">{save.error.message}</Alert>
      )}
      <div className="field-row">
        <TextField
          label="Email address"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          hint="To make sure it is really you."
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
      </div>
      <div className="form-actions">
        <Button type="submit" variant="secondary" loading={save.isPending} loadingText="Saving…">
          Change email
        </Button>
      </div>
    </form>
  );
}

function PasswordForm({ user }: { user: User }) {
  const save = useChangePassword();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  return (
    <form
      className="card pet-form"
      aria-labelledby="password-heading"
      noValidate
      onSubmit={handleSubmit((data) =>
        save.mutate(data, {
          onSuccess: () => reset(),
          onError: (error) => applyServerErrors(error, setError),
        }),
      )}
    >
      <h2 id="password-heading" className="form-section-title">
        {user.mustChangePassword ? 'Choose your own password' : 'Change password'}
      </h2>
      {save.isSuccess && (
        <Alert tone="success">
          Your password has been changed. Any other devices signed in to your account have been
          signed out.
        </Alert>
      )}
      {save.isError && !hasFieldErrors(save.error) && (
        <Alert tone="error">{save.error.message}</Alert>
      )}
      {/* Lets password managers save the new password against the right account. */}
      <input type="hidden" autoComplete="username" value={user.email} readOnly />
      <TextField
        label={user.mustChangePassword ? 'Temporary password' : 'Current password'}
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <div className="field-row">
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters, with an upper-case letter, a lower-case letter and a number."
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <TextField
          label="Type the new password again"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
      </div>
      <div className="form-actions">
        <Button type="submit" loading={save.isPending} loadingText="Saving…">
          Change password
        </Button>
      </div>
    </form>
  );
}

/** One switch: emails about consultations and care reminders. Saves as soon as it changes. */
function NotificationSettings({ user }: { user: User }) {
  const save = useNotificationSettings();
  const on = user.emailNotifications !== false;
  return (
    <section className="card pet-form" aria-labelledby="notifications-heading">
      <h2 id="notifications-heading" className="form-section-title">
        Email notifications
      </h2>
      <label className="pet-form__checkbox">
        <input
          type="checkbox"
          checked={on}
          disabled={save.isPending}
          onChange={(event) => save.mutate({ emailNotifications: event.target.checked })}
        />
        <span>
          Email me about consultations (new requests, confirmations, cancellations and the vet’s
          notes) and before vaccinations or other care are due
        </span>
      </label>
      {save.isError && <Alert tone="error">{save.error.message}</Alert>}
      {save.isSuccess && (
        <p className="field__hint" role="status">
          {on ? 'Emails are on.' : 'Emails are off. You will still see everything in VetNexa.'}
        </p>
      )}
    </section>
  );
}

/**
 * Pet owners: WhatsApp messages about their consultations, to the mobile number on the account.
 * Off until the owner switches it on, because WhatsApp requires their agreement.
 */
function WhatsAppSettings({ user }: { user: User }) {
  const save = useNotificationSettings();
  const on = user.whatsappNotifications === true;
  const number = toWhatsAppNumber(user.phone);
  return (
    <section className="card pet-form" aria-labelledby="whatsapp-heading">
      <h2 id="whatsapp-heading" className="form-section-title">
        WhatsApp messages
      </h2>
      <label className="pet-form__checkbox">
        <input
          type="checkbox"
          checked={on}
          disabled={save.isPending}
          onChange={(event) => save.mutate({ whatsappNotifications: event.target.checked })}
        />
        <span>
          Send me WhatsApp messages about my consultations: when a vet confirms, moves or cancels an
          appointment, and a reminder the day before
        </span>
      </label>
      <p className="field__hint">
        {number
          ? `Messages go to ${user.phone}, the mobile number on your account. Standard WhatsApp use applies; you can switch this off at any time.`
          : 'Add a Sri Lankan mobile number (07X XXX XXXX) in your details above to receive WhatsApp messages.'}
      </p>
      {save.isError && <Alert tone="error">{save.error.message}</Alert>}
      {save.isSuccess && (
        <p className="field__hint" role="status">
          {on ? 'WhatsApp messages are on.' : 'WhatsApp messages are off.'}
        </p>
      )}
    </section>
  );
}
