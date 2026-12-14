import { DatabaseSync } from 'node:sqlite'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
import app from '../src/hono/hono'
import '../src/api/invite-api'
import '../src/api/open-api'
import {migrateInvites} from '../src/init/invite'
import {manage,management} from '../src/service/invite-service'

let db,env,c
beforeEach(async()=>{
  db=new DatabaseSync(':memory:')
  const prepare=(sql,args=[])=>{
    const stmt=()=>db.prepare(sql)
    return {bind:(...args)=>prepare(sql,args),first:async()=>stmt().get(...args),
      run:async()=>stmt().run(...args),all:async()=>({results:stmt().all(...args)})}
  }
  env={db:{prepare,batch:async list=>Promise.all(list.map(s=>s.all()))},domain:['example.test'],
    INVITE_RELAY_SECRET:'x'.repeat(40)}
  await migrateInvites(env.db)
  c={env,req:{url:'https://box.example.test/api/access/manage',header:()=>''}}
  await heartbeat()
})
afterEach(()=>{db.close();vi.unstubAllGlobals();vi.useRealTimers()})
const request=(path,body,headers={})=>app.request('https://example.test'+path,{
  method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'Content-Type':'application/json',...headers}
},env)
const status=async cookie=>(await (await request('/open/access',null,{cookie})).json()).data
const redeem=code=>request('/open/redeem',{code,remember:true})
const mode=(mode,grace=false)=>manage(c,{action:'mode',mode,grace})
const manual=async()=> (await manage(c,{action:'create',limit:1,count:1,note:'test',expires:0})).codes[0]
const message={action:'issue',id:123,update:1,count:2,minutes:60}
const send=(data=message)=>request('/telegram/invite',data,{'X-Mail-Invite-Relay':env.INVITE_RELAY_SECRET})
const heartbeat=async()=> (await (await send({action:'heartbeat'})).json()).data
it('keeps public as migration default, enforces grace once and pauses all public paths',async()=>{
  vi.useFakeTimers()
  expect((await status('')).allowed).toBe(true)
  await mode('invite',true)
  await migrateInvites(env.db)
  expect((await status('')).allowed).toBe(true)
  vi.advanceTimersByTime(7*86400000+1)
  await mode('public');await heartbeat();await mode('invite',true)
  expect((await status('')).allowed).toBe(false)
  for(const path of ['domains','recentMails','mailContent','attachment','inbox'])
    expect((await request('/open/'+path,path==='inbox'?{}:null)).status).toBe(403)
  expect((await request('/access/manage')).status).toBe(403)
})
it('enforces device limit, cookie, revocation and expiry without returning stored secrets',async()=>{
  const code=await manual()
  await mode('invite')
  const response=await redeem(code)
  const header=response.headers.get('set-cookie')
  expect(header).toMatch(/HttpOnly/i)
  expect(header).toMatch(/Secure/i)
  const cookie=header.split(';')[0]
  expect((await status(cookie)).authorized).toBe(true)
  expect((await (await redeem(code)).json()).code).toBe(403)
  const {requests,devices}=await management(c)
  expect(devices[0].digest).toBeUndefined()
  expect(requests[0].code_hash).toBeUndefined()
  await mode('paused')
  expect((await status(cookie)).allowed).toBe(false)
  await mode('invite')
  await manage(c,{action:'revoke',id:devices[0].id})
  expect((await status(cookie)).allowed).toBe(false)
  const again=await redeem(code)
  expect(again.headers.get('set-cookie')).toBeTruthy()
  await manage(c,{action:'deny',id:requests[0].id})
  expect((await status(again.headers.get('set-cookie').split(';')[0])).allowed).toBe(false)
})
it('rejects old requests, invalid batches and unauthenticated callers',async()=>{
  expect((await request('/telegram/invite',message)).status).toBe(404)
  for(const bad of [{action:'request'},{action:'claim'},{id:-1},{minutes:0},{minutes:525601},{count:21},{count:1.5}])
    expect((await (await send({...message,...bad})).json()).code).toBe(400)
  expect((await management(c)).requests).toHaveLength(0)
  expect((await status('')).bot).toBeFalsy()
})
it('starts independent access windows at redemption, never at issuance',async()=>{
  vi.useFakeTimers()
  await mode('invite')
  const {codes}= (await (await send()).json()).data
  expect(new Set(codes).size).toBe(2)
  expect((await (await send()).json()).code).not.toBe(200)
  expect((await management(c)).requests).toHaveLength(2)
  vi.advanceTimersByTime(400*86400000)
  const responses=await Promise.all([redeem(codes[0]),redeem(codes[0])])
  const cookies=responses.map(r=>r.headers.get('set-cookie')).filter(Boolean)
  expect(cookies).toHaveLength(1)
  const first=cookies[0].split(';')[0]
  vi.advanceTimersByTime(3599999)
  expect((await status(first)).allowed).toBe(true)
  const second=(await redeem(codes[1])).headers.get('set-cookie').split(';')[0]
  vi.advanceTimersByTime(1)
  expect((await status(first)).allowed).toBe(false)
  expect((await status(second)).allowed).toBe(true)
  const device=(await management(c)).devices.find(d=>d.owner.endsWith('_1'))
  await manage(c,{action:'revoke',id:device.id})
  expect((await status(second)).allowed).toBe(false)
  expect((await (await redeem(codes[1])).json()).code).toBe(403)
})
it('rejects expired members and blocks rate-limited redemption',async()=>{
  vi.useFakeTimers()
  const value=await manual()
  env.INVITE_LIMIT={limit:async()=>({success:false})}
  expect((await (await redeem(value)).json()).code).toBe(429)
  delete env.INVITE_LIMIT
  const cookie=(await redeem(value)).headers.get('set-cookie').split(';')[0]
  const owner=(await management(c)).devices[0].owner
  await manage(c,{action:'update',id:owner,limit:1,expires:Date.now()+1000,note:'x'})
  vi.advanceTimersByTime(1001)
  expect((await status(cookie)).authorized).toBe(false)
})

it('keeps public mode when the notification receiver is offline',async()=>{
  vi.useFakeTimers()
  vi.advanceTimersByTime(241000)
  expect((await management(c)).ready).toBe(false)
  await expect(mode('invite')).rejects.toThrow()
  expect((await status('')).mode).toBe('public')
})
