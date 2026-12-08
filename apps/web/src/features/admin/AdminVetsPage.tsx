import { PendingRescuersCard } from '../dashboard/PendingRescuersCard';
import { PendingVetsCard } from '../dashboard/PendingVetsCard';
import { AdminHeader } from './AdminBits';
import '../dashboard/dashboard.css';
import './admin.css';

export function AdminVetsPage() {
  return (
    <>
      <AdminHeader
        title="Vet and rescuer approval"
        intro="Check each vet's licence number with the Sri Lanka Veterinary Council, and each rescuer's group or references, before approving."
      />
      <PendingVetsCard />
      <PendingRescuersCard />
    </>
  );
}
