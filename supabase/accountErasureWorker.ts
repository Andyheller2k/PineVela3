import type { SupabaseDatabase } from './db.js';
import { SupabaseStorage } from './storage.js';
import { eraseDueAccount } from './accountErasure.js';

type Storage = Pick<SupabaseStorage, 'objectInfo' | 'remove'>;

export async function cleanErasedAccountMedia(db: SupabaseDatabase, storage: Storage) {
  // A persisted retry time also leases the object to one server process.
  const { rows: [job] } = await db.statement<{ erasure_id: string; path: string; object_id: string }>(`
    update private.account_erasure_media j set retry_at=clock_timestamp()+interval '10 minutes'
    where j.path=(select path from private.account_erasure_media where retry_at<=clock_timestamp()
      order by retry_at,path limit 1 for update skip locked)
    returning erasure_id,path,object_id`);
  if (!job) return false;
  let issue: string | null = null;
  try {
    const object = await storage.objectInfo(job.path);
    if (object && object.id !== job.object_id) throw new Error('Object changed');
    if (object) {
      await storage.remove(job.path);
      if (await storage.objectInfo(job.path)) throw new Error('Object still present');
    }
  } catch {
    issue = 'Photograph removal is awaiting Storage verification';
  }
  await db.system(async c => {
    await c.query('select id from private.account_erasures where id=$1 for update',[job.erasure_id]);
    if (issue) {
      await c.query('update private.account_erasures set last_issue=$2 where id=$1',[job.erasure_id,issue]);
      return;
    }
    await c.query('delete from private.account_erasure_media where erasure_id=$1 and path=$2 and object_id=$3',
      [job.erasure_id,job.path,job.object_id]);
    await c.query(`update private.account_erasures e set state='deleted',deleted_at=clock_timestamp(),last_issue=null
      where e.id=$1 and e.state='cleaning' and not exists(select 1 from private.account_erasure_media m where m.erasure_id=e.id)`,
      [job.erasure_id]);
  });
  return true;
}

export function startAccountErasureWorker(db: SupabaseDatabase) {
  const storage = new SupabaseStorage();
  let active: Promise<unknown> | undefined;
  const tick = () => {
    if (active) return;
    active = (async () => {
      for (let i = 0; i < 5 && await eraseDueAccount(db); i++) { /* bounded due-account batch */ }
      for (let i = 0; i < 5 && await cleanErasedAccountMedia(db,storage); i++) { /* bounded Storage batch */ }
    })()
      .catch(() => console.error('[Account deletion] Cleanup is temporarily unavailable.'))
      .finally(() => { active=undefined; });
  };
  const timer = setInterval(tick,60_000);
  timer.unref();
  return async () => { clearInterval(timer); await active; };
}
