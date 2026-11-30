import express, { type Express, type RequestHandler } from 'express';
import { decodeImageUpload } from '../imageUploadSecurity.js';
import { MAX_LANDING_PARTNERS, PARTNER_LOGO_UPLOAD_LIMIT, PARTNER_NAME_LIMIT, type LandingPartner } from '../landingPartners.js';
import { AttemptBudgets } from '../resourceSecurity.js';
import { bodyFields, checkAdministratorSettingsKey, deniedKey, requireSettingsGrant, settingsEvent } from './adminSettings.js';
import type { AuthRequest, SupabaseAuth } from './auth.js';
import { ApiError, uuid } from './db.js';

const seedLogo = '/partners/alphatradehub.webp';
const storedLogoLimit = 128 * 1024;

function partnerName(value: unknown) {
  const name = typeof value === 'string' ? value.trim().normalize('NFC') : '';
  if (!name || name.length > PARTNER_NAME_LIMIT || /[\u0000-\u001f\u007f-\u009f]/.test(name))
    throw new ApiError(400, 'Enter a partner name of 1–80 characters.');
  return name;
}

async function partnerLogo(body: Record<string, unknown>) {
  if (typeof body.fileData !== 'string')
    throw new ApiError(400, 'Choose a JPEG, PNG or WebP logo.');
  if (body.fileData.length > Math.ceil(PARTNER_LOGO_UPLOAD_LIMIT / 3) * 4)
    throw new ApiError(413, 'Choose a logo up to 5 MB.');
  const bytes = await decodeImageUpload(body, 384, 'webp');
  if (bytes.length > storedLogoLimit)
    throw new ApiError(413, 'This logo is too detailed. Choose a smaller image.');
  return bytes;
}

export function installLandingPartners(app: Express, auth: SupabaseAuth) {
  const { db } = auth;
  const attempts = new AttemptBudgets();
  const json = express.json({ limit: '7mb', inflate: false });
  const admin = auth.require(['admin'], 'marketplace');

  app.get('/api/public/partners', (_req, res, next) => {
    db.publicRows<{ id: string; name: string; version: string; uploaded: boolean }>(
      `select id, name, logo_version as version, logo_bytes is not null as uploaded
       from private.landing_partners order by created_at, id`,
    ).then(rows => {
      const partners: LandingPartner[] = rows.map(row => ({
        id: row.id, name: row.name,
        logoUrl: row.uploaded ? `/api/public/partners/${row.id}/logo/${row.version}` : seedLogo,
      }));
      res.json({ partners });
    }).catch(next);
  });

  app.get('/api/public/partners/:id/logo/:version', async (req, res, next) => {
    try {
      const id = uuid(req.params.id), version = uuid(req.params.version);
      const [row] = await db.publicRows<{ logo_bytes: Buffer }>(
        'select logo_bytes from private.landing_partners where id=$1 and logo_version=$2 and logo_bytes is not null', [id, version],
      );
      if (!row) throw new ApiError(404, 'Partner logo not found.');
      res.set('Cache-Control', 'public, max-age=86400, immutable').type('image/webp').send(row.logo_bytes);
    } catch (error) {
      next(error);
    }
  });

  const write: RequestHandler = async (request, res, next) => {
    const req = request as AuthRequest;
    try {
      const actor = req.actor;
      const id = request.params.id ? uuid(request.params.id) : null;
      const remove = request.method === 'DELETE';
      const body = req.body;
      bodyFields(body, remove ? ['settingsKey'] : ['settingsKey', 'name', 'fileData', 'fileType']);
      if (!remove && Object.hasOwn(body,'fileData') !== Object.hasOwn(body,'fileType'))
        throw new ApiError(400, 'Choose a logo with a supported image type.');
      const name = remove ? '' : partnerName(body.name);
      attempts.reserve([{ scope: 'administrator-landing-partners', identity: actor.contextId, maximum: 20, windowMs: 60_000 }]);
      const grant = await db.authorizedSystem(actor, ['admin'], c => checkAdministratorSettingsKey(c, actor, body.settingsKey));
      deniedKey(grant);
      const logo = !remove && (!id || Object.hasOwn(body, 'fileData')) ? await partnerLogo(body) : null;

      await db.authorizedSystem(actor, ['admin'], async c => {
        await c.query("select pg_advisory_xact_lock(hashtextextended('platform-settings',0))");
        await requireSettingsGrant(c, actor, grant);
        if (remove) {
          const deleted = await c.query('delete from private.landing_partners where id=$1', [id]);
          if (!deleted.rowCount) throw new ApiError(404, 'This partner has already been removed.');
        } else {
          const duplicate = await c.query(
            'select 1 from private.landing_partners where lower(name)=lower($1) and id is distinct from $2::uuid', [name, id],
          );
          if (duplicate.rowCount) throw new ApiError(409, 'A partner with this name already exists.');
          if (id) {
            const updated = await c.query(`update private.landing_partners
              set name=$2, logo_bytes=coalesce($3::bytea,logo_bytes),
                  logo_version=case when $3::bytea is null then logo_version else gen_random_uuid() end
              where id=$1`, [id, name, logo]);
            if (!updated.rowCount) throw new ApiError(404, 'This partner has already been removed.');
          } else {
            const { rows: [limit] } = await c.query('select count(*) >= $1 as reached from private.landing_partners', [MAX_LANDING_PARTNERS]);
            if (limit.reached) throw new ApiError(409, 'Remove a partner to make room for a new one.');
            await c.query('insert into private.landing_partners(name,logo_bytes) values($1,$2)', [name, logo]);
          }
        }
        await settingsEvent(c, actor, 'landing_partners_updated', 'Landing page partners updated', 'An administrator updated the partners displayed on the landing page.');
      });
      res.status(id ? 200 : 201).json({ success: true });
    } catch (error) {
      next(error);
    }
  };
  app.post('/api/admin/settings/partners', admin, json, write);
  app.patch('/api/admin/settings/partners/:id', admin, json, write);
  app.delete('/api/admin/settings/partners/:id', admin, json, write);
}
