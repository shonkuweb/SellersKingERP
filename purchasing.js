const text = value => typeof value==='string' && value.trim() && value.length<=256
const positive = n => Number.isSafeInteger(n) && n>0

module.exports = db=>{
  db.exec(`
    CREATE TABLE IF NOT EXISTS purchases(
      id INTEGER PRIMARY KEY, store INTEGER NOT NULL REFERENCES stores(id),
      stock_id TEXT NOT NULL, sku TEXT NOT NULL, location TEXT NOT NULL,
      supplier TEXT NOT NULL, quantity INTEGER NOT NULL, cost INTEGER NOT NULL,
      currency TEXT NOT NULL, due TEXT NOT NULL, created INTEGER NOT NULL,
      ordered INTEGER, received INTEGER, cancelled INTEGER
    );
    CREATE INDEX IF NOT EXISTS purchase_stock ON purchases(store,stock_id);
    CREATE UNIQUE INDEX IF NOT EXISTS purchase_open ON purchases(store,stock_id)
      WHERE received IS NULL AND cancelled IS NULL;
  `)
  return (owner,input,send)=>{
    const {action,id,store,stockId,supplier,quantity,cost,currency,due}=input||{}
    if(action==='create'){
      if(!positive(store)||!text(stockId)||!text(supplier)||!positive(quantity)||
        !Number.isSafeInteger(cost)||cost<0||!Number.isSafeInteger(cost*quantity)||
        !text(currency)||!/^[A-Z]{3}$/.test(currency)||!text(due)||!/^\d{4}-\d\d-\d\d$/.test(due)||
        !Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due)
        return send(422,{error:'Check the supplier, quantity, unit price, currency and expected date.'})
      const stock=db.prepare(`SELECT payload FROM records JOIN stores ON stores.id=records.store
        WHERE owner=? AND store=? AND type='stock' AND external_id=?`).get(owner,store,stockId)
      if(!stock) return send(404,{error:'Stock record not found.'})
      const item=JSON.parse(stock.payload)
      if(item.sku!==input.sku || (item.location||'')!==input.location)
        return send(409,{error:'This stock record changed. Refresh inventory and try again.'})
      const result=db.prepare(`INSERT OR IGNORE INTO purchases
        (store,stock_id,sku,location,supplier,quantity,cost,currency,due,created)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).run(store,stockId,item.sku,item.location||'',supplier.trim(),quantity,cost,currency,due,Date.now())
      if(!result.changes)return send(409,{error:'A purchase is already open for this item and location.'})
      return send(201,{id:result.lastInsertRowid})
    }
    if(!positive(id)||!['ordered','received','cancelled'].includes(action))
      return send(422,{error:'Invalid purchase action.'})
    const condition=action==='ordered'?' AND ordered IS NULL':action==='received'?' AND ordered IS NOT NULL':''
    const result=db.prepare(`UPDATE purchases SET ${action}=? WHERE id=? AND store IN
      (SELECT id FROM stores WHERE owner=?) AND received IS NULL AND cancelled IS NULL${condition}`)
      .run(Date.now(),id,owner)
    return result.changes?send(200,{id}):send(409,{error:'Purchase unavailable or already updated.'})
  }
}
