// The connector has one current snapshot per external ID. Never combine currencies.
const scope = ' FROM records r JOIN stores s ON s.id=r.store WHERE s.owner=? AND (?=0 OR s.id=?)'
const paid = "lower(trim(payload->>'status')) IN ('paid','completed','complete','delivered','fulfilled','success','successful','captured')"
const day = "date(payload->>'createdAt','+330 minutes')"

module.exports = function report(db,owner,input){
  const stores=db.prepare('SELECT id,name,last_seen FROM stores WHERE owner=? ORDER BY name').all(owner)
  const id=input.store??0
  if(id!==0 && !stores.some(s=>s.id===id)) return null
  const args=[owner,id,id]
  const list=(type,limit)=>{
    const stock=type==='stock'
    const query=String(input.search||'').trim().slice(0,256)
    const fields=stock?"(payload->>'name'), (payload->>'sku'), (payload->>'location')":"(payload->>'status'), (payload->>'customerId'), (payload->>'items')"
    const filter=scope+' AND type=?'+(query?" AND instr(lower(concat_ws(' ',external_id,s.name,"+fields+")),lower(?))>0":"")
    const params=[...args,type]
    if(query) params.push(query)
    const total=db.prepare('SELECT count(*) AS n'+filter).get(...params).n
    const pages=Math.max(1,Math.ceil(total/limit))
    const page=Number.isSafeInteger(input.page)?Math.min(pages,Math.max(input.page,1)):1
    const sort=stock?"coalesce(payload->>'name',payload->>'sku') COLLATE NOCASE":"julianday(payload->>'createdAt') DESC"
    const rows=db.prepare('SELECT s.id AS storeId,s.name AS store,s.token_hash IS NOT NULL AS active,external_id AS id,version,payload'+filter+
      ' ORDER BY '+sort+',r.rowid DESC LIMIT ? OFFSET ?').all(...params,limit,(page-1)*limit)
    const change=db.prepare('SELECT state,target FROM order_changes WHERE store=? AND order_id=?')
    return {total,page,pages,rows:rows.map(({payload,...row})=>({
      ...row,...JSON.parse(payload),change:stock?undefined:change.get(row.storeId,row.id)
    }))}

  }
  if(input.view==='Inventory'||input.view==='Orders'){
    return {stores,...list(input.view==='Inventory'?'stock':'order',25)}
  }
  const stock=db.prepare(`SELECT count(*) AS products,coalesce(sum(units),0) AS units,
    count(*) FILTER(WHERE units<=0) AS out,count(*) FILTER(WHERE units BETWEEN 1 AND 5) AS low
    FROM (SELECT sum(payload->>'quantity') AS units ${scope} AND type='stock' GROUP BY store,payload->>'sku')`).get(...args)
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
  return {stores,stock,customers,revenue,currency,recent:list('order',5),
    series:dates.map(date=>byDate.get(date)||{date,accounts:0,orders:0,amount:0})}
}
