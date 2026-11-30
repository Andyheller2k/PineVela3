import {installSystemWipeReviews} from './systemWipeReviews.js';
import express, { type ErrorRequestHandler } from 'express';
import { ApiError, SessionExpiredError, SupabaseDatabase } from './db.js';
import { SupabaseAuth, csrfBoundary, installSupabaseAuth, type AuthRequest } from './auth.js';
import { installCatalog } from './catalog.js';
import { installNotifications } from './notifications.js';
import {installDevicePush} from './devicePush.js';
import { installManagerWelcome } from './managerWelcome.js';
import { installRealtime } from './realtime.js';
import { installEnrollment } from './enrollment.js';
import { installResidentPin } from './residentPin.js';
import { SignupError } from '../supabaseSignup.js';
import { installAccountStatus } from './accountStatus.js';
import { installResidentProfiles } from './residentProfiles.js';
import { installResidentClosure } from './residentClosure.js';
import {installManagerReactivation} from './managerReactivation.js';
import { installResidenceChanges } from './residenceChanges.js';
import { installManagerKeys } from './managerKeys.js';
import { installMedia } from './media.js';
import { installProfiles } from './profiles.js';
import { installAppearance } from './appearance.js';
import { installPortalSecurity } from './portalSecurity.js';
import { installPasswordSecurity } from './passwordSecurity.js';
import { installManagerClosureRequests } from './managerClosureRequests.js';
import { ImageUploadError } from '../imageUploadSecurity.js';
import {installAcademicRoomKeys} from './academicRoomKeys.js';
import { installHousing } from './housing.js';
import { installResidenceRegistration } from './residenceRegistration.js';
import { installResidenceStructure } from './residenceStructure.js';
import { installStaff } from './staff.js';
import { installStaffReviews } from './staffReviews.js';
import { installMeetings } from './meetings.js';
import { installSellerRegistration } from './sellerRegistration.js';
import { installStoreSetup } from './storeSetup.js';
import { installLocationSuggestions } from './locationSuggestions.js';
import { installInventory } from './inventory.js';
import { installOrders } from './orders.js';
import { installMarketConversation } from './marketConversation.js';
import { installMarketWishlist } from './marketWishlist.js';
import { installMarketInsights } from './marketInsights.js';
import {installPayments,installPaymentWebhook} from './payments.js';
import {PaymentError} from '../paystackProvider.js';
import { installAdministratorSettings } from './adminSettings.js';
import { installAdminGovernance } from './adminGovernance.js';
import { installAdminInvitations } from './adminInvitations.js';
import { installAdminMessages } from './adminMessages.js';
import { installAccountReviews } from './accountReviews.js';
import { DeletionScheduledError, installAccountErasure } from './accountErasure.js';
import { installResidenceReviews } from './residenceReviews.js';
import { installPricing } from './pricing.js';
import { installPublicSettings } from './publicSettings.js';
import { installLandingPartners } from './landingPartners.js';
import { maintenanceBoundary, installRecoveryNotice } from './platformMaintenance.js';
import { installMaintenance } from './maintenance.js';
import { installDashboardReads } from './dashboardReads.js';
import { installInspections } from './inspections.js';
import { installOfficerInvitations } from './officerInvitations.js';
import { installRoomKeyDelivery } from './roomKeyDelivery.js';
import { installAdminStoreOverview } from './adminStoreOverview.js';
import {installAdministratorDashboardDirectories} from './adminDashboardDirectories.js';
import { installManagerRegistration } from './managerRegistration.js';
import { installRegistrationRestrictions } from './registrationRestrictions.js';
import { installManagerOnboarding } from './managerOnboarding.js';
import { publicPlatformSettings } from '../platformSettings.js';
import { installSupport } from './support.js';
import { installModeration } from './moderation.js';
import { installContentSafety } from './contentSafety.js';
import { installCompanion } from './companion.js';
import { AttemptBudgets, canonicalOperationPath, ResourceLimitError, trustedProxyAddresses } from '../resourceSecurity.js';
import {authProtectionContext,publicCaptchaConfig} from './authProtection.js';
import { installLegal } from './legal.js';
import { createMobileAuth } from './mobileAuth.js';
import { createNativeGoogleAuth } from './nativeGoogleAuth.js';
import { installNativeCaptcha } from './nativeCaptcha.js';
import { installMarketOfferReviews, installPublicMarketOffers } from './marketOffers.js';

/** Replacement backend is tested independently until all active routes are ported.
 * It never imports localDb, persistentDb, JSON credentials, or legacy bootstrap. */
export function createSupabaseApp(db: SupabaseDatabase) {
  const app = express(), auth = new SupabaseAuth(db);
  const mobileAuth = createMobileAuth(auth);
  const budgets = new AttemptBudgets();
  app.disable('x-powered-by');
  app.set('trust proxy', trustedProxyAddresses());
  app.use('/api', (_req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); next(); });
  app.use('/api', mobileAuth.observe);
  app.use('/api', (req, _res, next) => {
    try {
      const path = canonicalOperationPath(req.path);
      const limits = [
        { scope: 'supabase-api-ip', identity: req.ip || req.socket.remoteAddress || '', maximum: 900, windowMs: 60000 },
        { scope: 'supabase-api-global', identity: 'all', maximum: 3000, windowMs: 60000 },
      ];
      if(req.method==='POST'&&path==='/auth/enrollments/google/start')limits.push({scope:'supabase-auth-ip',identity:req.ip||req.socket.remoteAddress||'',maximum:20,windowMs:60000});
      if (req.method === 'POST' && ((path.startsWith('/auth/staff-invitations/') || path.startsWith('/auth/officer-invitation/')) || /^\/auth\/(login|resident-login|resident-activate|resident-pin\/reset|register-unified|verify-unified|resend-unified|primary-reentry(?:\/verify)?|recover(?:\/complete)?|change-password|portal-pin|enrollments(?:\/[^/]+\/(?:verify|resend|reactivate(?:\/send-code)?))?|google\/start|mobile\/(?:start|finish|exchange))$/.test(path) || /\/(login|verification-team-login)$/.test(path))) limits.push({ scope: 'supabase-auth-ip', identity: req.ip || req.socket.remoteAddress || '', maximum: 20, windowMs: 60000 });
      if (req.method === 'POST' && ['/room-keys/claim','/room-keys/verify','/residents/onboard'].includes(path)) limits.push({ scope:'supabase-room-key-ip',identity:req.ip || req.socket.remoteAddress || '',maximum:10,windowMs:60000 });
      if (req.method === 'POST' && path==='/auth/account-erasure') limits.push({scope:'supabase-erasure-ip',identity:req.ip || req.socket.remoteAddress || '',maximum:10,windowMs:60000});
      if(req.method==='POST' && (['/users/delete-registered-account','/student/delete-room'].includes(path) || /^\/(?:manager\/closure-request\/[^/]+\/withdraw|admin\/manager-closure-requests\/[^/]+\/(?:reject|review))$/.test(path)))
        limits.push({scope:'supabase-closure-ip',identity:req.ip || req.socket.remoteAddress || '',maximum:20,windowMs:60000});
      budgets.reserve(limits); next();
    } catch (error) { next(error); }
  });
  installPaymentWebhook(app,auth);
  app.use('/api', csrfBoundary);
  // This public widget document uses only the public site key, without a
  // session/maintenance read or cookie issuance. Native API auth stays separate.
  installNativeCaptcha(app);
  // This private bootstrap read enforces maintenance inside authorizedRead's
  // live actor transaction. Avoid a second remote maintenance transaction first.
  installManagerOnboarding(app,auth);
  // Every catalog read takes the maintenance lock and checks availability in
  // publicRows before entering its restricted catalog role.
  installCatalog(app,db);
  installPublicMarketOffers(app,db);
  app.use('/api', maintenanceBoundary(auth));
  installMedia(app,auth);
  installLandingPartners(app,auth);
  app.use(express.json({ limit: '1mb',inflate:false }));
  app.use('/api',authProtectionContext(db));
  app.get('/api/auth/captcha',(_req,res,next)=>{try{res.json(publicCaptchaConfig());}catch(error){next(error);}});
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', persistence: 'supabase' }));
  app.get('/api/settings', (_req, res, next) => {
    db.statement("select value from private.platform_settings where key = 'platform'")
      .then(({ rows }) => res.json(publicPlatformSettings({ platformSettings: rows[0]?.value }))).catch(next);
  });
  mobileAuth.install(app);
  createNativeGoogleAuth(auth).install(app);
  installSupabaseAuth(app, auth); installLegal(app, auth); installNotifications(app, auth);
  installDevicePush(app,auth);
  installManagerWelcome(app, auth);
  installSupport(app, auth);
  installModeration(app, auth);
  installContentSafety(app, auth);
  installCompanion(app, auth);
  installProfiles(app,auth);
  installAppearance(app,auth);
  installPortalSecurity(app,auth);
  installPasswordSecurity(app,auth);
  installManagerClosureRequests(app,auth);
  installEnrollment(app,auth);
  installResidentPin(app,auth);
  installManagerReactivation(app,auth);
  installAccountStatus(app,auth);
  installResidentProfiles(app,auth);
  installResidentClosure(app,auth);
  installResidenceChanges(app,auth);
  installManagerRegistration(app,auth);
  installRegistrationRestrictions(app,auth);
  installOfficerInvitations(app,auth);
  installInspections(app,auth);
  installHousing(app,auth);
  installRoomKeyDelivery(app,auth);
  installAcademicRoomKeys(app,auth);
  installResidenceStructure(app,auth);
  installResidenceRegistration(app,auth);
  installDashboardReads(app,auth);
  installMaintenance(app,auth);
  installStaff(app,auth);
  installStaffReviews(app,auth);
  installMeetings(app,auth);
  installSellerRegistration(app,auth);
  installStoreSetup(app,auth);
  installLocationSuggestions(app,auth);
  installInventory(app,auth);
  installMarketOfferReviews(app,auth);
  installOrders(app,auth);
  installMarketConversation(app,auth);
  installMarketWishlist(app,auth);
  installMarketInsights(app,auth);
  installPayments(app,auth);
  installAdministratorSettings(app,auth);
  installAdminGovernance(app,auth);
  installAdminStoreOverview(app,auth);
  installAdministratorDashboardDirectories(app,auth);
  installSystemWipeReviews(app,auth);
  installAdminInvitations(app,auth);
  installAdminMessages(app,auth);
  installAccountReviews(app,auth);
  installAccountErasure(app,auth);
  installResidenceReviews(app,auth);
  installPricing(app,auth);
  installPublicSettings(app,auth);
  installRecoveryNotice(app,auth);
  installManagerKeys(app,auth);
  app.locals.closeRealtime = installRealtime(app, auth);
  app.get('/api/database/status', auth.require(['admin'], 'platform'), (req, res, next) => {
    db.actor((req as AuthRequest).actor, async client => (await client.query('select now() as checked_at')).rows[0])
      .then(result => res.json({ persistence: 'supabase', connected: true, ...result })).catch(next);
  });
  // Retired and unknown operations have no persistence fallback.
  app.all('/api/*', (_req, res) => res.status(404).json({ error: 'API operation not found.' }));
  const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
    const known = error instanceof ApiError || error instanceof ResourceLimitError || error instanceof SignupError || error instanceof ImageUploadError || error instanceof PaymentError;
    const status = known ? error.status : error?.type === 'entity.too.large' ? 413 : error?.type === 'entity.parse.failed' ? 400 :
      ['encoding.unsupported','charset.unsupported'].includes(error?.type) ? 415 : 500;
    if (status === 500) console.error('[Supabase API] Request failed.', {
      // Log only the registered route and SQLSTATE, never request bodies,
      // provider errors, SQL parameters, credentials or profile contents.
      route: typeof req.route?.path === 'string' ? req.route.path : undefined,
      sqlstate: /^[0-9A-Z]{5}$/.test(error?.code || '') ? error.code : undefined,
    });
    if (error instanceof ApiError && error.code==='platform_maintenance') res.set('Retry-After','30');
    if (error instanceof ResourceLimitError) res.set('Retry-After', String(error.retryAfter));
    res.status(status).json({ ...(error instanceof ApiError && error.code==='platform_maintenance' ? {maintenanceMode:true} : {}),error: known ? error.message : status === 400 ? 'Invalid JSON request.' : status === 413 ? 'Request body is too large.' :
      status === 415 ? 'Use uncompressed UTF-8 JSON.' : 'The request could not complete.',
      ...(error instanceof ApiError && error.code ? { code:error.code } : {}),
      ...(error instanceof SessionExpiredError ? {sessionExpired:true} : {}),
      ...(error instanceof DeletionScheduledError ? {reactivationDeadline:error.reactivationDeadline,canReactivate:error.canReactivate} : {}),
      ...(error instanceof ApiError && ['account_banned','account_restricted'].includes(error.code||'') ?
        {accountBanned:error.code==='account_banned',accountRestricted:error.code==='account_restricted',accountAccess:(error as any).accountAccess} : {}),
      ...(error instanceof ApiError && error.code === 'manager_key_required' ? {managerKeyRequired:true} : {}) });
  };
  app.use(errorHandler);
  return { app, auth };
}
