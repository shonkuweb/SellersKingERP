// The connector has one current snapshot per external ID. Never combine currencies.
const scope = ' FROM records r JOIN stores s ON s.id=r.store WHERE s.owner=? AND (?=0 OR s.id=?)'
const inventoryScope=scope.replace('FROM records','FROM inventory_view')
const paid = "lower(trim(payload->>'status')) IN ('paid','completed','complete','delivered','fulfilled','success','successful','captured')"
const day = "date(payload->>'createdAt','+330 minutes')"

module.exports = function report(db,owner,input){
  const stores=db.prepare('SELECT id,name,last_seen FROM stores WHERE owner=? ORDER BY name').all(owner)
  const id=input.store??0
  if(id!==0 && !stores.some(s=>s.id===id)) return null
  const args=[owner,id,id]
  const query=String(input.search||'').trim().slice(0,256)
  const filter=input.filter
  const pageRows=(sql,params,sort)=>{
    const total=db.prepare('SELECT count(*) AS n FROM ('+sql+')').get(...params).n
    const pages=Math.max(1,Math.ceil(total/25))
    const page=Number.isSafeInteger(input.page)?Math.min(pages,Math.max(input.page,1)):1
    const rows=db.prepare(sql+' ORDER BY '+sort+' LIMIT 25 OFFSET ?').all(...params,(page-1)*25)
    return {stores,total,pages,page,rows}
  }
  const purchaseScope=' FROM purchases p JOIN stores s ON p.store=s.id WHERE s.owner=? AND (?=0 OR s.id=?)'
  const open=' AND p.cancelled IS NULL AND p.received IS NULL'
  const overdue=" AND p.ordered IS NOT NULL AND p.due<date('now','+330 minutes')"
  if(input.view==='Purchases'){
    const filters=new Map([['open',open],['late',open+overdue],['draft',open+' AND ordered IS NULL'],
      ['ordered',open+' AND ordered IS NOT NULL'],['received',' AND received IS NOT NULL'],['cancelled',' AND cancelled IS NOT NULL']])
    return pageRows(`SELECT p.*,s.name AS storeName ${purchaseScope} ${filters.get(filter)||''}
      AND instr(lower(concat_ws(' ', 'PO-'||p.id,p.sku,p.supplier,p.location,s.name)),lower(?))>0`,
      [...args,query],'p.id DESC')
  }
  if(input.view==='Customers'){
    const data=pageRows(`SELECT s.id AS storeId,s.name AS store,r.external_id AS id,
      payload->>'name' AS name,payload->>'email' AS email,payload->>'createdAt' AS joined
      ${scope} AND type='customer' AND instr(lower(concat_ws(' ',external_id,s.name,
      payload->>'name',payload->>'email')),lower(?))>0`,[...args,query],'julianday(joined) DESC,r.rowid DESC')
    const history=db.prepare(`SELECT payload->>'currency' AS currency,count(*) AS orders,
      max(datetime(payload->>'createdAt')) AS latest,
      sum(CASE WHEN ${paid} THEN payload->>'totalMinor' ELSE 0 END) AS amount
      FROM records WHERE store=? AND type='order' AND payload->>'customerId'=? GROUP BY currency`)
    for(const row of data.rows) row.history=history.all(row.storeId,row.id)
    return data
  }
  const list=(type,limit)=>{
    const stock=type==='stock'
    const fields=stock?"(payload->>'name'), (payload->>'sku'), (payload->>'location')":"(payload->>'status'), (payload->>'customerId'), (payload->>'items')"
    let where=(stock?inventoryScope:scope)+' AND type=?'+(query?" AND instr(lower(concat_ws(' ',external_id,s.name,"+fields+")),lower(?))>0":"")
    const params=[...args,type]
    if(query) params.push(query)
    if(stock){
      const options=new Map([['out','<=0'],['low','BETWEEN 1 AND 5'],['restock','<=5'],['healthy','>5']])
      if(filter==='manual')where+=' AND manual=1'
      if(filter==='adjusted')where+=' AND delta!=0'
      if(filter==='untaxed')where+=' AND gst IS NULL'
      if(options.has(filter)) where+=" AND (payload->>'quantity') "+options.get(filter)
    }else if(input.view==='Orders'){
      if(filter){where+=" AND payload->>'status'=?";params.push(String(filter))}
      if(input.customer){where+=" AND payload->>'customerId'=?";params.push(String(input.customer))}
    }
    const total=db.prepare('SELECT count(*) AS n'+where).get(...params).n
    const pages=Math.max(1,Math.ceil(total/limit))
    const page=Number.isSafeInteger(input.page)?Math.min(pages,Math.max(input.page,1)):1
    const sort=stock?"coalesce(payload->>'name',payload->>'sku') COLLATE NOCASE":"julianday(payload->>'createdAt') DESC"
    const rows=db.prepare('SELECT s.id AS storeId,s.name AS store,s.token_hash IS NOT NULL AS active,external_id AS id,version,payload'+(stock?',manual,delta,gst,revision,baseline':'')+where+
      ' ORDER BY '+sort+',r.rowid DESC LIMIT ? OFFSET ?').all(...params,limit,(page-1)*limit)
    const change=db.prepare('SELECT state,target FROM order_changes WHERE store=? AND order_id=?')
    const pending=db.prepare('SELECT id,quantity FROM purchases p WHERE store=? AND stock_id=?'+open)
    return {total,page,pages,rows:rows.map(({payload,...row})=>({
      ...row,...JSON.parse(payload),purchase:stock?pending.get(row.storeId,row.id):undefined,change:stock?undefined:change.get(row.storeId,row.id)
    }))}

  }
  if(input.view==='Inventory'||input.view==='Orders'){
    const inventory=input.view==='Inventory'
    const extra=inventory?{suppliers:db.prepare('SELECT DISTINCT supplier'+purchaseScope+' ORDER BY supplier LIMIT 200').all(...args)}:
      {statuses:db.prepare("SELECT DISTINCT payload->>'status' AS status"+scope+" AND type='order' ORDER BY status").all(...args)}
    return {stores,...extra,...list(inventory?'stock':'order',25)}
  }
  const stock=db.prepare(`SELECT count(*) AS products,coalesce(sum(units),0) AS units,
    count(*) FILTER(WHERE units<=0) AS out,count(*) FILTER(WHERE units BETWEEN 1 AND 5) AS low
    FROM (SELECT sum(payload->>'quantity') AS units ${inventoryScope} AND type='stock' GROUP BY store,payload->>'sku')`).get(...args)
  const customers=db.prepare("SELECT count(*) AS n"+scope+" AND type='customer'").get(...args).n
  const revenue=db.prepare(`SELECT payload->>'currency' AS currency,
    sum(CASE WHEN ${paid} THEN payload->>'totalMinor' ELSE 0 END) AS amount
    ${scope} AND type='order' GROUP BY currency ORDER BY currency`).all(...args)
  const currency=revenue.find(r=>r.currency===input.currency)?.currency || revenue[0]?.currency || 'INR'
  const days=[7,30,90].includes(input.days)?input.days:30
  const now=Date.now()
  const dates=Array.from({length:days},(_,i)=>new Date(now+19800000-(days-1-i)*86400000).toISOString().slice(0,10))
  const series=db.prepare(`SELECT ${day} AS date,
    count(*) FILTER(WHERE type='customer') AS accounts,
    count(*) FILTER(WHERE type='order') AS orders,
    sum(CASE WHEN type='order' AND payload->>'currency'=? AND ${paid} THEN payload->>'totalMinor' ELSE 0 END) AS amount
    ${scope} AND type IN ('customer','order') AND ${day} BETWEEN ? AND ? GROUP BY 1`)
    .all(currency,...args,dates[0],dates.at(-1))
  const byDate=new Map(series.map(row=>[row.date,row]))
  const seriesRows=dates.map(date=>byDate.get(date)||{date,accounts:0,orders:0,amount:0})
  if(input.view==='Reports'){
    const sales=scope+" AND type='order' AND payload->>'currency'=? AND "+day+" BETWEEN ? AND ?"
    const params=[...args,currency,dates[0],dates.at(-1)]
    const statuses=db.prepare(`SELECT payload->>'status' AS status,count(*) AS orders,
      sum(payload->>'totalMinor') AS amount ${sales} GROUP BY status ORDER BY orders DESC`).all(...params)
    const best=db.prepare(`WITH sales AS (SELECT s.name AS store,payload ${sales} AND ${paid})
      SELECT store,j.value->>'sku' AS sku,sum(j.value->>'quantity') AS units,
      sum((j.value->>'quantity')*(j.value->>'unitMinor')) AS amount
      FROM sales,json_each(payload,'$.items') j GROUP BY store,sku ORDER BY units DESC,amount DESC LIMIT 20`).all(...params)
    const totals=db.prepare(`SELECT count(*) AS orders,coalesce(sum(payload->>'totalMinor'),0) AS amount
      ${sales} AND ${paid}`).get(...params)
    return {stores,currency,revenue,statuses,best,totals,from:dates[0],to:dates.at(-1)}
  }
  const alerts=db.prepare(`SELECT count(*) AS outstanding,count(*) FILTER(WHERE 1 ${overdue}) AS late
    ${purchaseScope} ${open}`).get(...args)
  alerts.restock=db.prepare("SELECT count(*) AS n"+inventoryScope+" AND type='stock' AND (payload->>'quantity')<=5").get(...args).n
  return {stores,stock,customers,revenue,currency,recent:list('order',5),series:seriesRows,alerts}
}
