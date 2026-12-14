import {getCookie, setCookie} from 'hono/cookie'
import BizError from '../error/biz-error'
import {t} from '../i18n/i18n'

const cookie = '__Host-mail-device'
const day = 86400000
const random = () => crypto.randomUUID().replaceAll('-', '')
const code = () => random().slice(0, 16).toUpperCase().match(/.{4}/g).join('-')
const hash = async value => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
function botName(env) {
  return /^[a-zA-Z0-9_-]{32,256}$/.test(env.INVITE_RELAY_SECRET || '') ? 'rulai6882_bot' : ''
}
function reject(c, status=400) {
  throw new BizError(t(c, status===400?'incompleteParameters':'unauthorized'),status)
}
const query = (c,sql,...values) => c.env.db.prepare(sql).bind(...values)
export async function access(c, token = getCookie(c,cookie)) {
  const digest = token && /^[0-9a-f]{32}$/.test(token) ? await hash(token) : ''
  const policy = await query(c,`SELECT p.mode,p.grace,
    m.status='approved' AND (m.expires=0 OR m.expires>?) AS valid
    FROM invite_policy p LEFT JOIN invite_device d ON d.digest=?
    LEFT JOIN invite_member m ON m.id=d.owner WHERE p.id=1`,Date.now(),digest).first()
  if (!policy) throw new BizError(t(c,'serverError'),503)
  const {mode,grace} = policy
  const graceUntil = mode==='invite' && grace>Date.now() ? grace : 0
  const authorized = policy.valid===1
  return {mode,graceUntil,authorized,
    allowed:mode==='public'||(mode==='invite' && (authorized||graceUntil>0))}
}

export async function redeem(c, input) {
  const raw = String(input?.code || '').replace(/[\s-]/g,'').toUpperCase()
  if (!/^[A-F0-9]{16}$/.test(raw)) reject(c,403)
  const limit = c.env.INVITE_LIMIT
  if (limit && !(await limit.limit({key:c.req.header('cf-connecting-ip')||'unknown'})).success) reject(c,429)
  const now=Date.now(), token=random()
  const label=(c.req.header('user-agent')||'').slice(0,160)
  // The insert, device count and one-time consumption trigger share one SQLite write.
  const row=await query(c,`INSERT INTO invite_device(id,owner,digest,label,created)
    SELECT ?,m.id,?,?,? FROM invite_member m
    WHERE code_hash=? AND status='approved' AND (valid_until=0 OR valid_until>?)
    AND (expires=0 OR expires>?) AND (SELECT mode FROM invite_policy WHERE id=1)<>'paused'
    AND (SELECT count(*) FROM invite_device WHERE owner=m.id)<limit_count RETURNING id`,
    random(), await hash(token),label,now,await hash(raw),now,now).first()
  if (!row) reject(c,403)
  const state=await access(c, token)
  setCookie(c,cookie,token,{secure:true,httpOnly:true,sameSite:'Lax',path:'/',
    ...(input.remember===true?{maxAge:365*86400}:{})})
  return state
}

// The existing receiver verifies the sender against its private operator list.
export async function receive(c) {
  c.header('Cache-Control','private, no-store')
  if (!botName(c.env)||c.req.header('X-Mail-Invite-Relay')!==c.env.INVITE_RELAY_SECRET)
    return c.text('Not found',404)
  const {action,id,update,count,minutes}=await c.req.json() || {}
  const ok=data=>c.json({code:200,data})
  const now=Date.now()
  if(action==='heartbeat') {
    await query(c,'UPDATE invite_policy SET heartbeat=? WHERE id=1',now).run()
    return ok(null)
  }
  if(action!=='issue'||!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(update)||update<0||
    !Number.isInteger(count)||count<1||count>20||!Number.isInteger(minutes)||minutes<1||minutes>525600) reject(c)

  // Stable keys prevent a repeated Telegram update from creating another batch.
  const prefix='tg_'+id+'_'+update+'_'
  if(await query(c,'SELECT 1 FROM invite_member WHERE id=?',prefix+'0').first()) reject(c,409)
  const codes=Array.from({length:count},code)
  const statements=await Promise.all(codes.map(async (value,i)=>{
    const owner=prefix+i
    return [
      query(c,`INSERT INTO invite_member(id,name,status,created,limit_count,note,code_hash)
        VALUES(?,'','approved',?,1,?,?)`,owner,now,'Telegram · '+minutes+' min',await hash(value.replaceAll('-',''))),
      query(c,'INSERT INTO invite_duration(owner,minutes) VALUES(?,?)',owner,minutes)
    ]
  }))
  await c.env.db.batch(statements.flat())
  return ok({minutes,codes})
}

export async function management(c) {
  const [policy,members,devices]=await c.env.db.batch([
    c.env.db.prepare('SELECT mode,grace AS graceUntil,heartbeat FROM invite_policy WHERE id=1'),
    c.env.db.prepare(`SELECT id,name,status,created,expires,limit_count,note,
      (SELECT count(*) FROM invite_device d WHERE d.owner=m.id) AS uses,uses AS total
      FROM invite_member m WHERE status='approved' ORDER BY created DESC`),
    c.env.db.prepare('SELECT id,owner,label,created FROM invite_device ORDER BY created DESC')
  ])
  const bot=botName(c.env)
  return {...policy.results[0],bot,ready:Boolean(bot) && policy.results[0].heartbeat>Date.now()-240000,requests:members.results,devices:devices.results}
}

export async function manage(c,input) {
  const {action,id,mode,count,limit,note,expires}=input||{}
  const now=Date.now(), db=c.env.db
  if(action==='mode') {
    if(!['public','invite','paused'].includes(mode)) reject(c)
    if(mode==='invite' && botName(c.env)) {
      const policy=await db.prepare('SELECT heartbeat FROM invite_policy WHERE id=1').first()
      if(!policy || policy.heartbeat<=now-240000) reject(c)
    }
    if(mode==='invite' && !botName(c.env)) {
      const manual=await query(c,`SELECT 1 FROM invite_member WHERE status='approved' AND substr(id,1,2)='m_'
        AND (expires=0 OR expires>?) LIMIT 1`,now).first()
      if(!manual) reject(c)
    }
    await query(c,`UPDATE invite_policy SET mode=?,grace=CASE
      WHEN mode='public' AND ?='invite' AND ?=1 AND grace=0 THEN ?
      WHEN grace>0 AND ?<>'invite' THEN -1 ELSE grace END WHERE id=1`,
      mode,mode,Number(input.grace===true),now+7*day,mode).run()
    return
  }
  if(action!=='create' && (typeof id!=='string'||!id)) reject(c)
  if(action==='create'||action==='update') {
    if(!Number.isInteger(limit)||limit<1||limit>20||typeof note!=='string'||note.length>120||
      !Number.isSafeInteger(expires)||(expires!==0&&(expires<=now||expires>8640000000000000))) reject(c)
    if(action==='create') {
      if(!Number.isInteger(count)||count<1||count>20) reject(c)
      const codes=Array.from({length:count},code)
      await db.batch(await Promise.all(codes.map(async value=>query(c,`INSERT INTO invite_member
        (id,name,status,created,expires,limit_count,note,code_hash) VALUES(?,'','approved',?,?,?,?,?)`,
        'm_'+random(),now,expires,limit,note,await hash(value.replaceAll('-',''))))))
      return {codes}
    }
    if(id.startsWith('tg_')) reject(c)
    const changed=await query(c,`UPDATE invite_member SET expires=?,limit_count=?,note=?
      WHERE id=? AND status='approved' AND (SELECT count(*) FROM invite_device WHERE owner=?)<=? RETURNING id`,
      expires,limit,note,id,id,limit).first()
    if(!changed) reject(c)
  } else if(action==='deny') {
    await db.batch([query(c,"UPDATE invite_member SET status='denied',queued=0,code_hash=NULL WHERE id=?",id),
      query(c,'DELETE FROM invite_device WHERE owner=?',id)])
  } else if(action==='revoke') {
    await query(c,'DELETE FROM invite_device WHERE id=?',id).run()

  } else reject(c)
}
