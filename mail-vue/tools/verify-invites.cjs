const {chromium} = require(process.env.MAIL_BROWSER_MODULE || 'playwright')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '../../mail-worker/dist')
const output = process.env.MAIL_CHECK_OUTPUT || fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mail-check-'))
fs.mkdirSync(output, {recursive:true})
const server = http.createServer((req,res)=>{
  const name = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  const file = path.join(root, name === '/' || !path.extname(name) ? 'index.html' : name)
  const type = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'}[path.extname(file)] || 'application/octet-stream'
  fs.readFile(file,(error,data)=>{res.writeHead(error?404:200,{'Content-Type':type});res.end(error?'missing':data)})
})
;(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  const browser = await chromium.launch({headless:true})
  try {
    for (const [width,lang,dark] of [[1440,'zh',false],[375,'zh',false],[768,'de',true],[320,'ar',true],[390,'en',false],[375,'hi',false],[375,'ru',true],[375,'vi',false]]) {
      const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'})
      await ctx.addInitScript(({lang,dark})=>{
        localStorage.setItem('setting',JSON.stringify({lang,publicMailboxLanguage:lang}))
        localStorage.setItem('ui',JSON.stringify({dark}))
        localStorage.setItem('token','fixture')
      },{lang,dark})
      const page=await ctx.newPage(), errors=[]
      page.setDefaultTimeout(6000)
      page.on('pageerror',e=>errors.push(e.message))
      let mode='invite',allowed=false,accessDown=false,reads=0,approved=false
      const state=()=>({mode,allowed,authorized:allowed,bot:'example_bot',graceUntil:0})
      await page.route('**/api/**',async route=>{
        const req=route.request(), url=new URL(req.url()).pathname
        let data={}
        if(url==='/api/open/access') {
          if(accessDown)return route.fulfill({status:503})
          data=state()
        } else if(url==='/api/open/redeem'){
          if(req.postDataJSON().code!=='fixture')return route.fulfill({json:{code:403}})
          allowed=true;data=state()
        } else if(url.startsWith('/api/open/')){
          reads++
          if(!allowed)return route.fulfill({status:403,json:{code:403,message:'mail-access-required'}})
          if(url.endsWith('/domains'))data=['example.test']
          if(url.endsWith('/inbox'))data={address:'a@example.test'}
          if(url.endsWith('/recentMails'))data=[]
        } else if(url==='/api/my/loginUserInfo')data={userId:1,email:'admin@example.test',name:'Admin',permKeys:['*'],account:{accountId:1,email:'admin@example.test',allReceive:1},role:{sendType:'all'}}
        else if(url.startsWith('/api/setting/'))data={title:'Mail',resendTokens:{},domainList:['example.test'],autoRefresh:0,manyEmail:1,notice:1,loginOpacity:1,register:0}
        else if(url==='/api/access/manage'){
          if(req.method()==='POST')approved=req.postDataJSON().action==='approve'
          data={...state(),ready:true,requests: ['Lin','Mia','Chen'].map((name,i)=>({id:String(12457890+i),name,status:i===0&&approved?'approved':'pending',created:Date.now(),limit_count:3,uses:0})),devices:[]}
        } else if(url.endsWith('/list')) data={list:[],total:0}
        return route.fulfill({json:{code:200,data}})
      })
      try{
        await page.goto(origin+'/find#address=a%40example.test')
        const input=page.locator('#invite-code')
        await input.waitFor()
        assert.equal(reads,0)
        assert.equal(await page.locator('.apply').getAttribute('href'),'https://t.me/example_bot?start=invite')
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        await page.locator('.mark svg').waitFor()
        await page.evaluate(()=>document.fonts.ready)
        await page.screenshot({path:path.join(output,'invite-'+width+'-'+lang+'.png'),fullPage:true})
        if(lang==='zh'||lang==='en'){
          await input.fill('wrong');await input.press('Enter')
          await page.locator('[role=alert]').waitFor()
          assert.equal(reads,0)
          await input.fill('fixture');await input.press('Enter')
          await page.locator('.tm-address-copy').waitFor()
          allowed=false
          await page.locator('.tm-new-username').click()
          await input.waitFor()
          assert.equal(await page.locator('.tm-address-copy').count(),0)
          accessDown=true;await page.reload()
          await page.locator('[role=alert]').waitFor()
          accessDown=false
          await page.locator('main button').click()
          await input.waitFor()
        }
        if(['zh','ar','de'].includes(lang)){
          await page.goto(origin+'/system-settings')
          await page.locator('.access-heading').click()
          await page.locator('.entry .primary').first().waitFor()
          await page.screenshot({path:path.join(output,'admin-'+width+'-'+lang+'.png')})
          await page.locator('.entry .primary').first().click()
          await page.locator('.el-message-box__btns .el-button--primary').click()
          await page.getByText('Lin',{exact:true}).waitFor({state:'hidden'})
          assert.ok(approved)
        }
        assert.deepEqual(errors,[])
        console.log('OK',width,lang,dark)
      }catch(e){
        await page.screenshot({path:path.join(output,'invite-failed.png')})
        console.error(errors, (await page.locator('body').innerText()).slice(0,350)); throw e
      }finally{await ctx.close()}
    }
  } finally {await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
