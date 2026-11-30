import type { Express,RequestHandler } from 'express';
import type { PoolClient } from 'pg';
import { ApiError,uuid,type VerifiedActor } from './db.js';
import type { SupabaseAuth,AuthRequest } from './auth.js';
import { residentRoom,maintenanceResidence } from './maintenance.js';
import { notify } from './notifications.js';

const route=(work:(req:AuthRequest,res:any)=>Promise<unknown>):RequestHandler=>(req,res,next)=>{work(req as AuthRequest,res).catch(next);};
function fields(body:any,allowed:string[]) {
  if (!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).some(k=>!allowed.includes(k))) throw new ApiError(400,'Unsupported staff review fields.');
}
function text(value:unknown,max:number) {
  if (value===undefined) return '';
  if (typeof value!=='string' || value.length>max) throw new ApiError(400,'Provide a valid staff review comment.');
  return value.trim();
}
export async function createStaffReview(c:PoolClient,a:VerifiedActor,body:any) {
  fields(body,['staffId','rating','comment']);
  if(!Number.isInteger(body.rating) || body.rating<1 || body.rating>5)throw new ApiError(400,'Choose a rating from 1 to 5.');
  const comment=text(body.comment,3000),staffId=uuid(body.staffId),room=await residentRoom(c,a);
  await maintenanceResidence(c,a,room.residence_id);
  const current=await residentRoom(c,a,true);
  if(current.allocation_id!==room.allocation_id)throw new ApiError(409,'Your room allocation changed.');
  const s=(await c.query(`select s.id,s.staff_context_id from public.staff_assignments s join public.account_contexts x on x.id=s.staff_context_id
    where s.id=$1 and s.residence_id=$2 and s.status='active' and s.ended_at is null and x.status='active' for share of s,x`,[staffId,room.residence_id])).rows[0];
  if(!s)throw new ApiError(403,'Review only active staff of your activated residence.');
  const r=(await c.query(`insert into public.staff_reviews(allocation_id,staff_assignment_id,resident_context_id,rating,comment) values ($1,$2,$3,$4,$5) returning *`,[room.allocation_id,s.id,a.contextId,body.rating,comment])).rows[0];
  await c.query("insert into private.audit_events(actor_context_id,event_type,resource_type,resource_id) values ($1,'staff_review_submitted','staff_review',$2)",[a.contextId,r.id]);
  await notify(c,[s.staff_context_id],{category:'staff_review',title:'Resident Staff Review',message:`A resident in your residence submitted a ${r.rating}/5 staff review.`,sender:a.contextId});
  return {id:r.id,staffId:s.id,hostelId:room.residence_id,reviewerId:a.contextId,rating:r.rating,comment:r.comment,createdAt:r.created_at};
}
export async function staffReviews(c:PoolClient,filter?:unknown) {
  const id=filter===undefined?null:uuid(filter);
  return (await c.query('select * from private.housing_staff_reviews where ($1::uuid is null or staff_assignment_id=$1) order by created_at desc limit 1000',[id])).rows.map(r=>({
    id:r.id,staffId:r.staff_assignment_id,hostelId:r.residence_id,reviewerId:r.resident_context_id,reviewerName:r.reviewer_name,rating:r.rating,comment:r.comment,createdAt:r.created_at
  }));
}
export function installStaffReviews(app:Express,auth:SupabaseAuth) {
  app.get('/api/staff-reviews',auth.require(['manager','staff','resident']),route(async(req,res)=>res.json(await auth.db.actor(req.actor,c=>staffReviews(c,req.query.staffId)))));
  app.post('/api/staff-reviews',auth.require(['resident']),route(async(req,res)=>res.status(201).json(await auth.db.authorizedSystem(req.actor,['resident'],c=>createStaffReview(c,req.actor,req.body)))));
}
