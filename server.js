const http = require('node:http')
const fs = require('node:fs')
const crypto = require('node:crypto')
const derive = require('node:util').promisify(crypto.scrypt)
const {DatabaseSync} = require('node:sqlite')

const pathUtil = require('node:path')
const host = process.env.BIND_HOST || '127.0.0.1'
const origin = process.env.PUBLIC_ORIGIN
const production = process.env.NODE_ENV === 'production'
if(production && (!origin || new URL(origin).origin!==origin || !origin.startsWith('https://'))){
  throw Error('Set PUBLIC_ORIGIN to the HTTPS origin without a trailing slash')
}
process.umask(0o077)
const dataDir = process.env.DATA_DIR || 'data'
fs.mkdirSync(dataDir, {recursive:true, mode:0o700})
const db = new DatabaseSync(pathUtil.join(dataDir,'erp.sqlite'))
db.exec(`
 CREATE TABLE IF NOT EXISTS users (
   id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
   salt TEXT NOT NULL, hash BLOB NOT NULL
 );
 CREATE TABLE IF NOT EXISTS sessions (
   digest TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), expires INTEGER NOT NULL
 );
`)
const connector = require('./connector')(db)
const files = {'/views.js':['views.js','text/javascript'],'/':['index.html','text/html'], '/app.js':['app.js','text/javascript'], '/style.css':['style.css','text/css'], '/alpine.svg':['alpine.svg','image/svg+xml']}
const digest = token => crypto.createHash('sha256').update(token).digest('hex')
const profile = db.prepare('SELECT name,email FROM users WHERE id=?')
const port = Number(process.env.PORT || 3000)
const server = http.createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  const send = (status,body)=> {
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(body))
  }
  try {
    const path = req.url
    if(path==='/healthz' && req.method==='GET'){
      db.prepare('SELECT id FROM users LIMIT 1').get()
      return send(200,{ok:true})
    }
    if(req.method==='GET' && Object.hasOwn(files,path)){
      const [file,type]=files[path]
      res.setHeader('Content-Type',type+'; charset=utf-8')
      return res.end(fs.readFileSync(pathUtil.join(__dirname,'public',file)))
    }
    const key=digest(req.headers.cookie?.match(/(?:^|; *)sellersking=([a-f0-9]{64})/)?.[1] || '')
    const session=db.prepare('SELECT user_id FROM sessions WHERE digest=? AND expires>?').get(key,Date.now())
    if(path==='/api/me' && req.method==='GET') return send(200,session?profile.get(session.user_id):null)
    if(path==='/api/stores' && req.method==='GET') return connector(path,req,session,null,send)
    const sync=['/api/v1/sync','/api/v1/order-changes'].includes(path)
    if(req.method!=='POST' || req.headers['content-type']?.split(';')[0]!=='application/json' ||
       (req.headers.origin && req.headers.origin!==(origin || 'http://'+req.headers.host))) return send(403,{error:'Request denied'})
    const cookie=(token,age)=>res.setHeader('Set-Cookie','sellersking='+token+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age+(production?'; Secure':''))
    if(path==='/api/logout'){
      db.prepare('DELETE FROM sessions WHERE digest=?').run(key)
      cookie('',0)
      return send(200,null)
    }
    if(!sync && !path.startsWith('/api/stores') && !['/api/register','/api/login'].includes(path)) return send(404,{error:'Unknown route'})
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){
      body+=chunk
      if(body.length>((sync||path==='/api/stores/inventory')?262144:4096)) return send(413,{error:'Input too long.'})
    }
    const input=JSON.parse(body)
    if(sync || path.startsWith('/api/stores')) return connector(path,req,session,input,send)
    const name=String(input?.name||'').trim()
    const email=String(input?.email||'').trim().toLowerCase()
    const password=input?.password
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof password!=='string'||password.length<8||password.length>256)
      return send(400,{error:'Enter a valid email and a password of 8–256 characters.'})
    let id
    const hash=(salt)=>derive(password,salt,64,{N:32768,maxmem:64*1024*1024})
    if(path==='/api/register'){
      if(!name||name.length>80) return send(400,{error:'Enter your full name.'})
      const salt=crypto.randomBytes(16).toString('hex')
      const result=db.prepare('INSERT OR IGNORE INTO users(name,email,salt,hash) VALUES(?,?,?,?)').run(name,email,salt,await hash(salt))
      if(!result.changes) return send(409,{error:'This email is already registered. Please sign in.'})
      id=result.lastInsertRowid
    }else{
      const user=db.prepare('SELECT * FROM users WHERE email=?').get(email)
      const candidate=await hash(user?.salt||'unknown')
      if(!user||!crypto.timingSafeEqual(candidate,user.hash)) return send(401,{error:'Incorrect email or password.'})
      id=user.id
    }
    const token=crypto.randomBytes(32).toString('hex')
    db.prepare('DELETE FROM sessions WHERE expires<=? OR digest=?').run(Date.now(),key)
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),id,Date.now()+86400000)
    cookie(token,86400)
    send(200,profile.get(id))
  }catch(err){
    if(err instanceof SyntaxError) return send(400,{error:'Invalid request.'})
    console.error(err)
    send(500,{error:'Please try again.'})
  }
})
server.listen(port,host,()=>console.log('http://'+host+':'+server.address().port))
process.on('SIGTERM',()=>server.close(()=>db.close()))
