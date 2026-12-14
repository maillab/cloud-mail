import {getCookie, setCookie} from 'hono/cookie'
import BizError from '../error/biz-error'
import {t} from '../i18n/i18n'
import {normalizeLanguage} from '../../../mail-vue/src/i18n/languages.js'

const cookie = '__Host-mail-device'
const day = 86400000
const random = () => crypto.randomUUID().replaceAll('-', '')
const code = () => random().slice(0, 16).toUpperCase().match(/.{4}/g).join('-')
const hash = async value => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
function botName(env) {
  return env.INVITE_BOT_TOKEN && /^[A-Za-z0-9_-]{32,256}$/.test(env.INVITE_WEBHOOK_SECRET || '') &&
    /^[a-z0-9_]{2,29}bot$/i.test(env.INVITE_BOT_NAME || '') ? env.INVITE_BOT_NAME : ''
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
  return {mode,graceUntil,authorized,bot:botName(c.env),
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

async function telegram(c, method, body) {
  try {
    const response=await fetch(`https://api.telegram.org/bot${c.env.INVITE_BOT_TOKEN}/${method}`,{
      method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(8000)
    })
    const answer=await response.json()
    if (response.ok && answer.ok) return answer.result
  } catch { /* Never log a request URL containing a bot token. */ }
  throw new BizError(t(c,'serverError'),502)
}

const messages={
  zh:['申请已提交，请等待管理员审核。','临时邮箱邀请码（15 分钟内有效，仅限一次）'],
  'zh-Hant':['申請已提交，請等待管理員審核。','臨時信箱邀請碼（15 分鐘內有效，限用一次）'],
  en:['Request submitted for review.','Temporary mailbox invite (one use, 15 minutes)'],
  es:['Solicitud enviada para revisión.','Invitación al correo temporal (un uso, 15 minutos)'],
  de:['Antrag zur Prüfung eingereicht.','Einladung zum temporären Postfach (einmalig, 15 Minuten)'],
  fr:['Demande envoyée pour examen.','Invitation à la boîte temporaire (usage unique, 15 minutes)'],
  ja:['申請しました。承認をお待ちください。','一時メール招待コード（15分間、1回のみ有効）'],
  ko:['신청이 접수되었습니다. 승인을 기다려 주세요.','임시 메일 초대 코드 (15분 이내 1회 사용)'],
  pt:['Solicitação enviada para análise.','Convite para o e-mail temporário (uso único, 15 minutos)'],
  ru:['Заявка отправлена на рассмотрение.','Код для временной почты (однократный, 15 минут)'],
  it:['Richiesta inviata per la verifica.','Invito alla posta temporanea (monouso, 15 minuti)'],
  id:['Permintaan dikirim untuk ditinjau.','Undangan email sementara (sekali pakai, 15 menit)'],
  vi:['Đã gửi yêu cầu xét duyệt.','Mã mời hộp thư tạm thời (một lần, 15 phút)'],
  tr:['Talep incelemeye gönderildi.','Geçici posta daveti (tek kullanımlık, 15 dakika)'],
  ar:['تم إرسال الطلب للمراجعة.','دعوة البريد المؤقت (مرة واحدة، 15 دقيقة)'],
  hi:['अनुरोध समीक्षा के लिए भेज दिया गया है।','अस्थायी मेल का आमंत्रण कोड (एक बार, 15 मिनट)']
}
async function issue(c,id) {
  if (!botName(c.env)||!/^\d+$/.test(id)) reject(c)
  const now=Date.now(), value=code(), digest=await hash(value.replaceAll('-',''))
  const row=await query(c,`UPDATE invite_member SET code_hash=?,valid_until=?,last_issue=?
    WHERE id=? AND status='approved' AND (expires=0 OR expires>?) AND last_issue<=?
    AND (SELECT count(*) FROM invite_device WHERE owner=?)<limit_count RETURNING lang`,
    digest,now+900000,now,id,now,now-30000,id).first()
  if (!row) reject(c,429)
  try {
    await telegram(c,'sendMessage',{chat_id:id,text:messages[row.lang][1]+'\n'+value,protect_content:true})
  } catch(error) {
    await query(c,'UPDATE invite_member SET code_hash=NULL,last_issue=0 WHERE id=? AND code_hash=?',id,digest).run()
    throw error
  }
}

export async function receive(c) {
  if (!botName(c.env)||c.req.header('X-Telegram-Bot-Api-Secret-Token')!==c.env.INVITE_WEBHOOK_SECRET)
    return c.text('Not found',404)
  const {message:m,update_id:update}=await c.req.json()
  if (m?.chat?.type!=='private'||!Number.isSafeInteger(m.from?.id)||m.from.id<=0||m.from.id!==m.chat.id||
      m.from.is_bot||!Number.isSafeInteger(update)||!/^\/(start( invite)?|invite)$/.test(m.text)) return c.text('OK')
  const id=String(m.from.id), lang=normalizeLanguage(m.from.language_code)||'en'
  const name=String(m.from.username?'@'+m.from.username:m.from.first_name||id).slice(0,80)
  const row=await query(c,`INSERT INTO invite_member(id,name,lang,created,last_update) VALUES(?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET last_update=excluded.last_update,name=excluded.name,lang=excluded.lang
    WHERE last_update<>excluded.last_update RETURNING status`,id,name,lang,Date.now(),update).first()
  if(row?.status==='pending') {
    await telegram(c,'sendMessage',{chat_id:id,text:messages[lang][0]})
  } else if(row?.status==='approved') {
    try { await issue(c,id) } catch(error) {
      if(error.code!==429) throw error
      await telegram(c,'sendMessage',{chat_id:id,text:t({req:{header:()=>lang}},'noRegKeyTotal')})
    }
  }
  return c.text('OK')
}

export async function management(c) {
  const [policy,members,devices]=await c.env.db.batch([
    c.env.db.prepare('SELECT mode,grace AS graceUntil FROM invite_policy WHERE id=1'),
    c.env.db.prepare(`SELECT id,name,status,created,expires,limit_count,note,
      (SELECT count(*) FROM invite_device d WHERE d.owner=m.id) AS uses,uses AS total
      FROM invite_member m WHERE status!='denied' ORDER BY created DESC`),
    c.env.db.prepare('SELECT id,owner,label,created FROM invite_device ORDER BY created DESC')
  ])
  const bot=botName(c.env)
  return {...policy.results[0],bot,ready:Boolean(bot),requests:members.results,devices:devices.results}
}

export async function manage(c,input) {
  const {action,id,mode,count,limit,note,expires}=input||{}
  const now=Date.now(), db=c.env.db
  if(action==='mode') {
    if(!['public','invite','paused'].includes(mode)) reject(c)
    if(mode==='invite' && botName(c.env)) {
      const bot=await telegram(c,'getMe',{})
      const webhook=await telegram(c,'getWebhookInfo',{})
      if(bot.username?.toLowerCase()!==botName(c.env).toLowerCase() ||
        webhook.url!==new URL('/api/telegram/invite',c.req.url).href) reject(c)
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
    const changed=await query(c,`UPDATE invite_member SET expires=?,limit_count=?,note=?
      WHERE id=? AND status='approved' AND (SELECT count(*) FROM invite_device WHERE owner=?)<=? RETURNING id`,
      expires,limit,note,id,id,limit).first()
    if(!changed) reject(c)
  } else if(action==='deny') {
    await db.batch([query(c,"UPDATE invite_member SET status='denied',code_hash=NULL WHERE id=?",id),
      query(c,'DELETE FROM invite_device WHERE owner=?',id)])
  } else if(action==='revoke') {
    await query(c,'DELETE FROM invite_device WHERE id=?',id).run()
  } else if(action==='approve'||action==='resend') {
    if(!botName(c.env)) reject(c)
    if(action==='approve' && !await query(c,`UPDATE invite_member SET status='approved'
        WHERE id=? AND status='pending' RETURNING id`,id).first()) reject(c)
    try {
      await issue(c,id)
    } catch(error) {
      if (action==='approve') await query(c,`UPDATE invite_member SET status='pending'
        WHERE id=? AND status='approved' AND last_issue=0 AND uses=0`,id).run()
      throw error
    }
  } else reject(c)
}
