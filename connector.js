const crypto = require('node:crypto')
const digest = value => crypto.createHash('sha256').update(value).digest('hex')
const str = value => typeof value==='string' && value.trim().length>0 && value.length<=256
const positive = value => Number.isSafeInteger(value) && value>0
const only = (obj,keys) => obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).every(key=>keys.includes(key))
const optional = value => value===undefined || str(value)

function validImage(value){
  if(value===undefined) return true
  if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value)) return false
  try{
    const url=new URL(value)
    return url.protocol==='https:' && !url.username && !url.password
  }catch{return false}
}

function valid(event){
  if(!only(event,['type','id','version','data']) || !str(event.id) || !positive(event.version)) return false
  const d=event.data
  switch(event.type){
    case 'stock':
      return only(d,['sku','name','quantity','location','imageUrl']) && str(d.sku) &&
        optional(d.name) && optional(d.location) && validImage(d.imageUrl) && Number.isSafeInteger(d.quantity)
    case 'order':
      return only(d,['status','totalMinor','currency','customerId','createdAt','items']) &&
        str(d.status) && Number.isSafeInteger(d.totalMinor) && d.totalMinor>=0 &&
        str(d.currency) && /^[A-Z]{3}$/.test(d.currency) && optional(d.customerId) &&
        timestamp(d.createdAt) && Array.isArray(d.items) && d.items.every(item=>
          only(item,['sku','quantity','unitMinor']) && str(item.sku) && positive(item.quantity) &&
          Number.isSafeInteger(item.unitMinor) && item.unitMinor>=0)
    case 'customer':
      return only(d,['createdAt','name','email']) && timestamp(d.createdAt) && optional(d.name) && optional(d.email)
    default:return false
  }
}
function timestamp(value){
  return str(value) && /^\d{4}-\d\d-\d\dT.*Z$/.test(value) && Number.isFinite(Date.parse(value))
}
module.exports = db=>{
  db.exec(`
    CREATE TABLE IF NOT EXISTS stores(
      id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL COLLATE NOCASE, token_hash TEXT UNIQUE, last_seen INTEGER,
      UNIQUE(owner,name)
    );
    CREATE TABLE IF NOT EXISTS records(
      store INTEGER NOT NULL REFERENCES stores(id), type TEXT NOT NULL,
      external_id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY(store,type,external_id)
    );
  `)
  const upsert=db.prepare(`INSERT INTO records VALUES(?,?,?,?,?)
    ON CONFLICT(store,type,external_id) DO UPDATE SET
    version=excluded.version,payload=excluded.payload WHERE excluded.version>records.version`)
  return (path,req,session,input,send)=>{
    if(path==='/api/v1/sync'){
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
      const store=token && db.prepare('SELECT id FROM stores WHERE token_hash=?').get(digest(token))
      if(!store) return send(401,{error:'Invalid store key'})
      if(!valid(input)) return send(422,{error:'Invalid snapshot. Check field names, types and version.'})
      const {type,id,version,data}=input
      const result=upsert.run(store.id,type,id,version,JSON.stringify(data))
      db.prepare('UPDATE stores SET last_seen=? WHERE id=?').run(Date.now(),store.id)
      return send(200,{applied:!!result.changes})
    }
    if(!session) return send(401,{error:'Please sign in again.'})
    const owner=session.user_id
    if(path==="/api/stores/report" && req.method==="POST"){
      const result=require("./reports")(db,owner,input||{})
      return result?send(200,result):send(404,{error:"Store not found"})
    }
    if(path==='/api/stores' && req.method==='GET'){
      return send(200,db.prepare(`SELECT s.id,name,token_hash IS NOT NULL AS active,last_seen,
        count(*) FILTER(WHERE type='stock') AS stock,
        count(*) FILTER(WHERE type='order') AS orders,
        count(*) FILTER(WHERE type='customer') AS customers
        FROM stores s LEFT JOIN records r ON r.store=s.id WHERE owner=? GROUP BY s.id`).all(owner))
    }
    if(req.method!=='POST') return send(405,{error:'POST required'})
    const key=crypto.randomBytes(32).toString('hex')
    if(path==='/api/stores'){
      if(!str(input?.name) || input.name.length>80) return send(400,{error:'Enter a store name.'})
      const result=db.prepare('INSERT OR IGNORE INTO stores(owner,name,token_hash) VALUES(?,?,?)')
        .run(owner,input.name.trim(),digest(key))
      if(!result.changes) return send(409,{error:'This store name is already in use.'})
      return send(201,{key,id:result.lastInsertRowid})
    }
    if(!positive(input?.id)) return send(400,{error:'Invalid store ID'})
    if(path==='/api/stores/records'){
      const rows=db.prepare(`SELECT records.rowid AS cursor,type,external_id AS id,version,payload FROM records
        JOIN stores ON stores.id=records.store WHERE owner=? AND store=? AND records.rowid>?
        ORDER BY records.rowid LIMIT 100`)
        .all(owner,input.id,positive(input.after)?input.after:0)
      return send(200,rows.map(({payload,...row})=>({...row,data:JSON.parse(payload)})))
    }
    if(!['/api/stores/rotate','/api/stores/revoke'].includes(path))return send(404,{error:'Unknown route'})
    const revoke=path.endsWith('/revoke')
    const result=db.prepare('UPDATE stores SET token_hash=? WHERE id=? AND owner=?')
      .run(revoke?null:digest(key),input.id,owner)
    if(!result.changes) return send(404,{error:'Store not found'})
    send(200,revoke?{revoked:true}:{key})
  }
}
