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
    INVITE_BOT_NAME:'example_bot',INVITE_BOT_TOKEN:'fixture',INVITE_WEBHOOK_SECRET:'x'.repeat(40)}
  await migrateInvites(env.db)
  c={env,req:{url:'https://box.example.test/api/access/manage',header:()=>''}}
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({ok:true,result:{username:"example_bot",url:"https://box.example.test/api/telegram/invite"}})))
})
afterEach(()=>{db.close();vi.unstubAllGlobals();vi.useRealTimers()})
const request=(path,body,headers={})=>app.request('https://example.test'+path,{
  method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'Content-Type':'application/json',...headers}
},env)
const status=async cookie=>(await (await request('/open/access',null,{cookie})).json()).data
const redeem=code=>request('/open/redeem',{code,remember:true})
const mode=(mode,grace=false)=>manage(c,{action:'mode',mode,grace})
const manual=async()=> (await manage(c,{action:'create',limit:1,count:1,note:'test',expires:0})).codes[0]
const message={update_id:1,message:{chat:{type:'private',id:123},from:{id:123,first_name:'Example',language_code:'zh'},text:'/start invite'}}
const send=(data=message)=>request('/telegram/invite',data,{'X-Telegram-Bot-Api-Secret-Token':env.INVITE_WEBHOOK_SECRET})
it('keeps public as migration default, enforces grace once and pauses all public paths',async()=>{
  vi.useFakeTimers()
  expect((await status('')).allowed).toBe(true)
  await mode('invite',true)
  await migrateInvites(env.db)
  expect((await status('')).allowed).toBe(true)
  vi.advanceTimersByTime(7*86400000+1)
  await mode('public');await mode('invite',true)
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
it('only accepts private bot requests and issues one-use codes after approval',async()=>{
  expect((await request('/telegram/invite',message)).status).toBe(404)
  await send({...message,message:{...message.message,chat:{type:'group',id:123}}})
  expect(fetch).not.toHaveBeenCalled()
  await send();await send()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect((await management(c)).requests[0].status).toBe('pending')
  await manage(c,{action:'approve',id:'123'})
  const sent=JSON.parse(fetch.mock.calls[1][1].body)
  expect(sent.chat_id).toBe('123')
  const code=sent.text.split('\n')[1]
  const responses=await Promise.all([redeem(code),redeem(code)])
  expect(responses.filter(r=>r.headers.has('set-cookie'))).toHaveLength(1)
  expect((await management(c)).devices).toHaveLength(1)
})
it('expires issued codes, rejects expired members and blocks rate-limited redemption',async()=>{
  vi.useFakeTimers()
  await send();await manage(c,{action:'approve',id:'123'})
  const code=JSON.parse(fetch.mock.calls[1][1].body).text.split('\n')[1]
  vi.advanceTimersByTime(900001)
  expect((await (await redeem(code)).json()).code).toBe(403)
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

it('keeps the public mode when the bot callback is not ready',async()=>{
  fetch.mockResolvedValueOnce(Response.json({ok:true,result:{username:'example_bot'}}))
  fetch.mockResolvedValueOnce(Response.json({ok:true,result:{url:''}}))
  await expect(mode('invite')).rejects.toThrow()
  expect((await status('')).mode).toBe('public')
})
it('allows approval to be retried after a delivery failure',async()=>{
  await send()
  fetch.mockResolvedValueOnce(Response.json({ok:false}))
  await expect(manage(c,{action:'approve',id:'123'})).rejects.toThrow()
  expect((await management(c)).requests[0].status).toBe('pending')
  await manage(c,{action:'approve',id:'123'})
  expect((await management(c)).requests[0].status).toBe('approved')
})
