import type { UserRole } from '@vetnexa/shared';

/** The user object returned by the API (matches toPublicUser on the server). */
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED';
  city: string | null;
  avatarUrl: string | null;
  /** True after an administrator set a temporary password, until the user picks their own. */
  mustChangePassword?: boolean;
  /** Emails about consultations and care reminders (on unless turned off). */
  emailNotifications?: boolean;
  /** WhatsApp messages about consultations (off unless switched on). */
  whatsappNotifications?: boolean;
  /** Rescuers: whether an administrator has approved the account. Null (or missing) otherwise. */
  rescuerApproved?: boolean | null;
  createdAt: string;
  vetProfile: {
    licenseNumber: string;
    specialization: string | null;
    yearsExperience: number | null;
    bio?: string | null;
    clinicId: string | null;
    isVerified: boolean;
  } | null;
}
