import { useQuery } from '@tanstack/react-query';
import type { LandingPartner } from '../../landingPartners';

export const landingPartnersQuery = ['landing-partners'] as const;

export function useLandingPartners() {
  return useQuery({
    queryKey: landingPartnersQuery,
    queryFn: async ({ signal }): Promise<LandingPartner[]> => {
      const response = await fetch('/api/public/partners', { signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Partners could not be loaded.');
      const body = await response.json();
      if (!Array.isArray(body?.partners)) throw new Error('Partners could not be loaded.');
      return body.partners;
    },
    staleTime: 30_000,
    retry: 1,
  });
}
