const {randomUUID}=require('node:crypto')
const text=v=>typeof v==='string' && v.trim().length>0 && v.length<=256
const integer=Number.isSafeInteger
const rate=v=>v===null||(integer(v)&&v>=0&&v<=10000)
const fail=(error,status=422)=>{throw Object.assign(new Error(error),{status})}

module.exports=(db,validImage)=>{
  db.exec(`
    CREATE TABLE IF NOT EXISTS stock_settings(
      store INTEGER NOT NULL REFERENCES stores(id), stock_id TEXT NOT NULL,
      manual INTEGER NOT NULL, delta INTEGER NOT NULL, gst INTEGER, revision INTEGER NOT NULL,
      PRIMARY KEY(store,stock_id)
    );
    CREATE TABLE IF NOT EXISTS stock_log(
      id INTEGER PRIMARY KEY,store INTEGER NOT NULL REFERENCES stores(id),stock_id TEXT NOT NULL,
      actor INTEGER NOT NULL, changed INTEGER NOT NULL, previous INTEGER, quantity INTEGER,
      old_gst INTEGER, gst INTEGER, note TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS stock_history ON stock_log(store,stock_id,id);
    CREATE VIEW IF NOT EXISTS inventory_view AS
      SELECT r.rowid AS rowid,r.store,r.type,r.external_id,r.version,
        coalesce(m.manual,0) AS manual,coalesce(m.delta,0) AS delta,m.gst,
        coalesce(m.revision,0) AS revision,r.payload->>'quantity' AS baseline,
        CASE WHEN coalesce(m.delta,0)=0 THEN r.payload ELSE
          json_set(r.payload,'$.quantity',(r.payload->>'quantity')+m.delta) END AS payload
      FROM records r LEFT JOIN stock_settings m ON m.store=r.store AND m.stock_id=r.external_id
      WHERE r.type='stock';
  `)
  const find=db.prepare(`SELECT r.* FROM inventory_view r JOIN stores s ON r.store=s.id
    WHERE owner=? AND store=? AND external_id=?`)
  const save=db.prepare(`INSERT INTO stock_settings VALUES(?,?,?,?,?,1)
    ON CONFLICT(store,stock_id) DO UPDATE SET delta=excluded.delta,gst=excluded.gst,revision=revision+1`)
  const log=db.prepare('INSERT INTO stock_log(store,stock_id,actor,changed,previous,quantity,old_gst,gst,note) VALUES(?,?,?,?,?,?,?,?,?)')
  function checkUnique(store,id,sku,location){
    if(db.prepare(`SELECT 1 FROM records WHERE store=? AND type='stock' AND external_id!=?
      AND lower(trim(payload->>'sku'))=lower(?) AND lower(trim(coalesce(payload->>'location','')))=lower(?)`)
      .get(store,id,sku,location))fail('This SKU already exists at that location. Edit the existing row.',409)
  }
  function details(input){
    const {name,sku,location,imageUrl}=input
    if(!text(name)||!text(sku)||!(location===''||text(location))||!validImage(imageUrl))
      fail('Enter a name, SKU and optional public HTTPS image URL.')
    return {name:name.trim(),sku:sku.trim(),location:location.trim(),imageUrl}
  }
  function create(owner,input){
    const {store,quantity,gst}=input
    if(!integer(store)||!db.prepare('SELECT id FROM stores WHERE id=? AND owner=?').get(store,owner))
      fail('Select your store.',404)
    if(!integer(quantity)||quantity<0||!rate(gst))fail('Invalid quantity or GST rate.')
    const item=details(input),id='erp-'+randomUUID()
    checkUnique(store,id,item.sku,item.location)
    db.prepare("INSERT INTO records VALUES(?,'stock',?,1,?)").run(store,id,JSON.stringify({...item,quantity}))
    save.run(store,id,1,0,gst)
    log.run(store,id,owner,Date.now(),null,quantity,null,gst,'Created in ERP')
    return {id}
  }
  function edit(owner,input){
    const {items,mode,quantity,gst,note}=input
    if(!Array.isArray(items)||!items.length||items.length>250)fail('Select 1–250 stock records.')
    if(!['keep','set','adjust','reset'].includes(mode)||!text(note)||
      (gst!==undefined&&!rate(gst))||(['set','adjust'].includes(mode)&&!integer(quantity))||
      (mode==='keep'&&gst===undefined&&!input.details))fail('Check the changes and enter a reason.')
    for(const entry of items){
      if(!integer(entry?.store)||!text(entry.id))fail('Invalid stock record.')
      const {store,id}=entry
      const row=find.get(owner,store,id)
      if(!row)fail('Stock record not found.',404)
      if(row.version!==entry.version||row.revision!==entry.revision)
        fail('Stock changed during editing. Refresh and select the records again.',409)
      const old=JSON.parse(row.payload)
      if(mode==='reset'&&row.manual)fail('Only synced items can return to website quantities.')
      const next=mode==='set'?quantity:mode==='adjust'?old.quantity+quantity:mode==='reset'?row.baseline:old.quantity
      if(!integer(next)||!integer(next-row.baseline)||(['set','adjust'].includes(mode)&&next<0))
        fail('Resulting quantity is invalid for '+old.sku+'. No items changed.')
      const newRate=gst===undefined?row.gst:gst
      if(row.manual){
        if(input.details&&items.length!==1)fail('Edit item details individually.')
        const item=input.details?details(input.details):old
        if(input.details){
          checkUnique(store,id,item.sku,item.location)
          if((item.sku!==old.sku||item.location!==old.location)&&db.prepare(
            'SELECT 1 FROM purchases WHERE store=? AND stock_id=? AND received IS NULL AND cancelled IS NULL').get(store,id))
            fail('Finish the open purchase before changing the SKU or location.')
        }
        db.prepare("UPDATE records SET payload=?,version=version+1 WHERE store=? AND external_id=? AND type='stock'")
          .run(JSON.stringify({...item,quantity:next}),store,id)
      }else if(input.details)fail('Edit synced product details on the website.')
      save.run(store,id,row.manual,row.manual?0:next-row.baseline,newRate)
      log.run(store,id,owner,Date.now(),old.quantity,next,row.gst,newRate,note.trim())
    }
    return {updated:items.length}
  }
  return (owner,input,send)=>{
    if(input?.action==='history'&&integer(input.store)&&text(input.id)){
      return send(200,db.prepare(`SELECT l.* FROM stock_log l JOIN stores s ON s.id=l.store
        WHERE owner=? AND l.store=? AND stock_id=? ORDER BY l.id DESC LIMIT 50`).all(owner,input.store,input.id))
    }
    if(!['create','edit'].includes(input?.action))return send(400,{error:'Invalid action.'})
    db.exec('BEGIN IMMEDIATE')
    try{
      const result=input.action==='create'?create(owner,input):edit(owner,input)
      db.exec('COMMIT')
      return send(200,result)
    }catch(err){
      db.exec('ROLLBACK')
      if(err.status)return send(err.status,{error:err.message})
      throw err
    }
  }
}
