import app from '../hono/hono'
import result from '../model/result'
import {access, redeem, receive, management, manage} from '../service/invite-service'

app.use('/open/*', async (c,next)=>{
  c.header('Cache-Control','private, no-store')
  if(!['/open/access','/open/redeem'].includes(c.req.path) && !(await access(c)).allowed)
    return c.json(result.fail('mail-access-required', 403),403)
  return next()
})
app.get('/open/access',async c=>c.json(result.ok(await access(c))))
app.post('/open/redeem',async c=>{
  const origin=c.req.header('Origin')
  if ((origin && origin!==new URL(c.req.url).origin)||!c.req.header('content-type')?.startsWith('application/json'))
    return c.json(result.fail('mail-access-required',403),403)
  return c.json(result.ok(await redeem(c,await c.req.json())))
})
app.post('/telegram/invite',receive)
app.use('/access/manage',async (c,next)=>{
  c.header('Cache-Control','private, no-store')
  if (!c.env.admin || c.get('user')?.email!==c.env.admin) return c.text('Forbidden',403)
  return next()
})
app.get('/access/manage',async c=>c.json(result.ok(await management(c))))
app.post('/access/manage',async c=>c.json(result.ok(await manage(c,await c.req.json()))))
