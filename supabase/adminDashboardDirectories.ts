import type {Express, RequestHandler} from 'express';
import {administratorWorkspace, type AdministratorOverview} from '../administratorWorkspace.js';
import {ApiError, type SupabaseDatabase, type VerifiedActor} from './db.js';
import type {AuthRequest, SupabaseAuth} from './auth.js';
import {accountDirectory, checkAccountReviewContext} from './accountReviews.js';
import {administratorManagerRestrictions, administratorStores} from './adminStoreOverview.js';
import {accountActivityRows, housingDashboardRows} from './dashboardReads.js';
import {paymentLedger, recentAdministratorFees} from './payments.js';
import {checkProfileContext} from './profiles.js';
import {adminResidenceRows} from './residenceRegistration.js';
import {administratorSellerApplications} from './sellerRegistration.js';

export function checkAdministratorDashboardRequest(actor:VerifiedActor,query:object,profileContext:unknown,accountContext:unknown) {
  checkProfileContext(actor,profileContext);
  checkAccountReviewContext(actor,accountContext);
  if(Object.keys(query).length)throw new ApiError(400,'Account selectors are not accepted.');
}

/** One authenticated dashboard read replaces eight independently authenticated
 * HTTP requests. Each group rechecks the live session, policy and maintenance
 * state. Housing and seller views retain their non-BYPASSRLS backend role. */
export async function administratorDashboardDirectories(db:SupabaseDatabase,actor:VerifiedActor) {
  if(actor.kind!=='admin')throw new ApiError(403,'Administrator access required.');
  actor = {...actor, administratorScope:'founder'};
  const [administrator,scoped]=await Promise.allSettled([
    db.authorizedRead(actor,['admin'],async client=>({
      residences:await adminResidenceRows(client,actor),
      managerRestrictions:await administratorManagerRestrictions(client,actor),
      digitalMarketStores:await administratorStores(client,actor),
      paymentRecords:await paymentLedger(client,actor),
      allUsersData:await accountDirectory(client,actor),
    })),
    db.readActor(actor,async client=>({
      boardRequests:await housingDashboardRows(client,'board'),
      activities:await housingDashboardRows(client,'activities'),
      digitalMarketApps:await administratorSellerApplications(client),
    })),
  ]);
  // Finish both read transactions before reporting a failed group; do not leave
  // a sibling transaction using the actor after the HTTP request has ended.
  if(administrator.status==='rejected')throw administrator.reason;
  if(scoped.status==='rejected')throw scoped.reason;
  return {...administrator.value,...scoped.value};
}

async function readWorkspace(db: SupabaseDatabase, actor: VerifiedActor) {
  const workspace = administratorWorkspace(actor.administratorSlot);
  if (!workspace) throw new ApiError(403, 'An assigned administrator workspace is required.');
  if (workspace === 'founder') return { workspace, ...await administratorDashboardDirectories(db, actor) };
  const scoped = { ...actor, administratorScope: workspace };
  if (workspace === 'housing') return db.authorizedRead(scoped, ['admin'], async client => ({
    workspace,
    residences: await adminResidenceRows(client, scoped),
    managerRestrictions: await administratorManagerRestrictions(client, scoped),
    boardRequests: await housingDashboardRows(client, 'board'),
  }));
  if (workspace === 'marketplace') {
    const digitalMarketStores = await db.authorizedRead(scoped, ['admin'], client => administratorStores(client, scoped));
    const digitalMarketApps = await db.readActor(scoped, administratorSellerApplications);
    return { workspace, digitalMarketStores, digitalMarketApps };
  }
  if (workspace === 'finance') return db.authorizedRead(scoped, ['admin'], async client => ({
    workspace, paymentRecords: await paymentLedger(client, scoped),
  }));
  return { workspace };
}

async function readOverview(db: SupabaseDatabase, actor: VerifiedActor): Promise<AdministratorOverview> {
  if (actor.kind !== 'admin') throw new ApiError(403, 'Administrator access required.');
  const [overview, fees] = await Promise.allSettled([
    db.readActor(actor, async client => {
      const { rows: [counts] } = await client.query<Omit<AdministratorOverview, 'residenceFees' | 'marketplaceFees' | 'activities'>>(`
        select accounts.*, residences.*,
          (select count(*)::int from public.verification_cases
           where kind = 'manager_registration' and withdrawn_by_wipe_id is null
             and status in ('submitted', 'inspection_pending', 'under_review', 'more_info_required')) as "pendingManagerRequests",
          (select count(*)::int from private.store_catalog) as "activeStores"
        from (
          select count(*)::int as "totalAccounts",
                 count(*) filter (where kind in ('primary', 'resident'))::int as "usersAndResidents",
                 count(*) filter (where kind = 'resident')::int as residents,
                 count(*) filter (where kind = 'manager')::int as managers,
                 count(*) filter (where kind = 'staff')::int as staff,
                 count(*) filter (where kind = 'officer')::int as officers,
                 count(*) filter (where kind = 'seller')::int as merchants
          from public.account_contexts where status <> 'closed'
        ) accounts cross join (
          select count(*)::int as "totalResidences",
                 count(*) filter (where property_category ilike '%hostel%')::int as hostels,
                 count(*) filter (where property_category ilike '%hotel%')::int as hotels,
                 count(*) filter (where property_type ilike '%lounge%')::int as lounges
          from public.residences
        ) residences`);
      const activities = (await accountActivityRows(client, 5)).map(({ text, time }) => ({ text, time: time.toISOString() }));
      return { ...counts, activities };
    }),
    // The existing receipt reconciliation tables have no scoped-reader grant.
    // This server-owned query returns only two sums and rechecks the live actor.
    db.authorizedRead(actor, ['admin'], recentAdministratorFees),
  ]);
  if (overview.status === 'rejected') throw overview.reason;
  if (fees.status === 'rejected') throw fees.reason;
  return { ...overview.value, ...fees.value };
}

export function installAdministratorDashboardDirectories(app:Express,auth:SupabaseAuth) {
  const read = (load: (db: SupabaseDatabase, actor: VerifiedActor) => Promise<unknown>): RequestHandler => (req,res,next)=>{
    const request=req as AuthRequest;
    try {
      checkAdministratorDashboardRequest(request.actor,request.query,
        request.headers['x-pinevela-profile-context'],request.headers['x-pinevela-account-context']);
    } catch(error) {next(error);return;}
    load(auth.db,request.actor).then(data=>res.json(data)).catch(next);
  };
  app.get('/api/admin/dashboard-directories',auth.require(['admin']),read(administratorDashboardDirectories));
  app.get('/api/admin/overview',auth.require(['admin'],'shared'),read(readOverview));
  app.get('/api/admin/workspace',auth.require(['admin'],'shared'),read(readWorkspace));
}
