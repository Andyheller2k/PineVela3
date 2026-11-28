export interface LandingPartner {
  id: string;
  name: string;
  logoUrl: string;
}

export const MAX_LANDING_PARTNERS = 40;
export const PARTNER_NAME_LIMIT = 80;
export const PARTNER_LOGO_UPLOAD_LIMIT = 5 * 1024 * 1024;
