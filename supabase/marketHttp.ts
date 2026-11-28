import type { RequestHandler, Response } from 'express';
import type { AccountFeature } from '../accountFeatures.js';
import type { AuthRequest } from './auth.js';
import { ApiError } from './db.js';
import { checkProfileContext } from './profiles.js';

export const marketRoute = (work: (req: AuthRequest, res: Response) => Promise<unknown>, features: AccountFeature[] = []): RequestHandler => (req, res, next) => {
  const request = req as AuthRequest;
  Promise.resolve().then(() => {
    checkProfileContext(request.actor, request.headers['x-pinevela-profile-context']);
    if (features.length) request.actor.requiredFeatures = [...new Set([...(request.actor.requiredFeatures ?? []), ...features])];
    return work(request, res);
  }).catch(next);
};

export function marketBodyFields(body: unknown, allowed: string[]) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key)))
    throw new ApiError(400, 'Unsupported marketplace fields.');
}
