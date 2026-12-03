import type { RescueProfileData, ReviewData } from '@vetnexa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Listing } from './useAdoption';

/** Rescue name and rating shown on adoption cards (absent for ads posted by admins). */
export interface RescueSummary {
  id: string;
  name: string;
  averageRating: number;
  reviewCount: number;
}

export interface RescueReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  createdAt: string;
  author: string;
  isMine: boolean;
  reportedByMe: boolean;
}

export interface RescueDetail {
  id: string;
  name: string;
  about: string | null;
  phone: string | null;
  website: string | null;
  city: string | null;
  memberSince: string;
  rehomedCount: number;
  averageRating: number;
  reviewCount: number;
  ratingDistribution: { stars: number; count: number }[];
  listings: Listing[];
  reviews: RescueReview[];
  myReview: {
    rating: number;
    title: string | null;
    comment: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
  } | null;
  isMe: boolean;
  canReview: boolean;
}

export interface RescueProfile {
  orgName: string;
  about: string | null;
  phone: string | null;
  website: string | null;
  city: string | null;
}

export interface ReportedRescueReview {
  id: string;
  rating: number;
  title: string | null;
  comment: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  author: { name: string; email: string };
  rescue: { id: string; name: string };
  reportCount: number;
  reasons: string[];
}

export const rescueKeys = {
  all: ['rescues'] as const,
  detail: (id: string) => ['rescues', 'detail', id] as const,
  myProfile: ['rescues', 'my-profile'] as const,
  reported: ['rescues', 'reported'] as const,
};

export function useRescue(id: string) {
  return useQuery({
    queryKey: rescueKeys.detail(id),
    queryFn: () =>
      api<{ rescue: RescueDetail }>(`/adoption/rescues/${id}`).then((res) => res.rescue),
  });
}

export function useMyRescueProfile() {
  return useQuery({
    queryKey: rescueKeys.myProfile,
    queryFn: () =>
      api<{ profile: RescueProfile | null }>('/adoption/rescue-profile').then((res) => res.profile),
  });
}

/** Rescue changes can affect names and ratings on adoption cards too, so refresh both. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: rescueKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['adoption'] }),
    ]);
}

export function useSaveRescueProfile() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (data: RescueProfileData) =>
      api<{ profile: RescueProfile }>('/adoption/rescue-profile', { method: 'PUT', body: data }),
    onSuccess: refresh,
  });
}

export function useSaveRescueReview(rescueId: string) {
  const refresh = useRefresh();
  const url = `/adoption/rescues/${rescueId}/reviews/mine`;
  const save = useMutation({
    mutationFn: (data: ReviewData) => api(url, { method: 'PUT', body: data }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api<void>(url, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  return { save, remove };
}

export function useReportRescueReview() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ reviewId, reason }: { reviewId: string; reason?: string }) =>
      api<void>(`/adoption/rescue-reviews/${reviewId}/report`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: refresh,
  });
}

export function useReportedRescueReviews() {
  return useQuery({
    queryKey: rescueKeys.reported,
    queryFn: () =>
      api<{ reviews: ReportedRescueReview[] }>('/adoption/rescue-reviews/reported').then(
        (res) => res.reviews,
      ),
  });
}

export function useModerateRescueReview() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      api(`/adoption/rescue-reviews/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: refresh,
  });
}
