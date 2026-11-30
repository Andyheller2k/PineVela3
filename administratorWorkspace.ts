const workspaces = ['founder', 'housing', 'marketplace', 'platform', 'finance'] as const;

export type AdministratorWorkspace = typeof workspaces[number];
export type AdministratorScope = AdministratorWorkspace | 'shared' | 'support';

export const administratorOverviewCounts = [
  'totalAccounts', 'usersAndResidents', 'managers', 'staff', 'officers', 'merchants', 'residents',
  'totalResidences', 'hostels', 'hotels', 'lounges', 'pendingManagerRequests', 'activeStores',
] as const;

export type AdministratorOverview = Record<typeof administratorOverviewCounts[number], number> & {
  residenceFees: number;
  marketplaceFees: number;
  activities: { text: string; time: string }[];
};

export function administratorWorkspace(slot: unknown): AdministratorWorkspace | undefined {
  return typeof slot === 'number' ? workspaces[slot - 1] : undefined;
}

export function canAdminister(slot: unknown, scope: AdministratorScope): boolean {
  const workspace = administratorWorkspace(slot);
  return workspace !== undefined && (scope === 'shared' || workspace === 'founder' || scope === workspace
    || (scope === 'support' && workspace === 'platform'));
}
