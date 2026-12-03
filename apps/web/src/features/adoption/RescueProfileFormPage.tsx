import { zodResolver } from '@hookform/resolvers/zod';
import {
  rescueProfileSchema,
  type RescueProfileData,
  type RescueProfileInput,
} from '@vetnexa/shared';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { FieldWrapper, TextField } from '../../components/ui/FormField';
import { PageLoader } from '../../components/ui/PageLoader';
import { applyServerErrors, hasFieldErrors } from '../../lib/form-errors';
import { useCurrentUser } from '../auth/useAuth';
import { useMyRescueProfile, useSaveRescueProfile, type RescueProfile } from './useRescues';
import '../pets/pets.css';

/** Rescuer: edit the public profile shown on their rescue page and on their ads. */
export function RescueProfileFormPage() {
  const profile = useMyRescueProfile();
  if (profile.isPending) return <PageLoader />;
  if (profile.isError) return <Alert tone="error">{profile.error.message}</Alert>;
  return <RescueProfileForm profile={profile.data} />;
}

function RescueProfileForm({ profile }: { profile: RescueProfile | null }) {
  const { data: user } = useCurrentUser();
  const save = useSaveRescueProfile();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RescueProfileInput, unknown, RescueProfileData>({
    resolver: zodResolver(rescueProfileSchema),
    defaultValues: {
      orgName: profile?.orgName ?? '',
      about: profile?.about ?? '',
      phone: profile?.phone ?? '',
      website: profile?.website ?? '',
      city: profile?.city ?? '',
    },
  });

  return (
    <>
      <Link to="/dashboard/listings" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> Adoption listings
      </Link>
      <div className="page-header">
        <div>
          <h1>Rescue profile</h1>
          <p>
            Families see this on your rescue page and next to your ads in the Adopt tab. Everything
            here is public.
          </p>
        </div>
        {user && (
          <Link to={`/adopt/rescues/${user.id}`} className="btn btn--secondary">
            <ExternalLink size={16} aria-hidden="true" /> View my rescue page
          </Link>
        )}
      </div>
      <form
        className="card pet-form"
        noValidate
        onSubmit={handleSubmit((data) =>
          save.mutate(data, { onError: (error) => applyServerErrors(error, setError) }),
        )}
      >
        {save.isSuccess && <Alert tone="success">Your rescue profile has been saved.</Alert>}
        {save.isError && !hasFieldErrors(save.error) && (
          <Alert tone="error">{save.error.message}</Alert>
        )}
        <TextField
          label="Rescue or organisation name"
          placeholder="e.g. Paws of Colombo"
          error={errors.orgName?.message}
          {...register('orgName')}
        />
        <FieldWrapper
          id="rescue-about"
          label="About your rescue"
          optional
          error={errors.about?.message}
        >
          <textarea
            id="rescue-about"
            className="textarea"
            rows={5}
            placeholder="Who you are, the animals you help and how adoption works with you."
            aria-invalid={errors.about ? true : undefined}
            {...register('about')}
          />
        </FieldWrapper>
        <TextField
          label="Public phone number"
          optional
          type="tel"
          placeholder="0771234567"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <TextField
          label="Website or social page"
          optional
          type="url"
          placeholder="https://"
          error={errors.website?.message}
          {...register('website')}
        />
        <TextField
          label="Town or city"
          optional
          error={errors.city?.message}
          {...register('city')}
        />
        <div className="form-actions">
          <Button type="submit" loading={save.isPending} loadingText="Saving…">
            Save profile
          </Button>
        </div>
      </form>
    </>
  );
}
