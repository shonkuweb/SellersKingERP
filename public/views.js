const openView=(()=>{
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag)
    if(text!=null) node.textContent=text
    if(cls) node.className=cls
    return node
  }
  const block=(cls,...children)=>{
    const node=el('div',null,cls)
    node.append(...children)
    return node
  }
  const action=(label,fn)=>{
    const b=el('button',label)
    b.onclick=fn
    return b
  }
  const count=n=>n.toLocaleString('en-IN')
  const money=(n,currency,short=false)=>{
    const fmt=new Intl.NumberFormat('en-IN',{style:'currency',currency})
    const value=n/10**fmt.resolvedOptions().maximumFractionDigits
    if(short) return new Intl.NumberFormat('en-IN',{style:'currency',currency,notation:'compact',maximumFractionDigits:1}).format(value)
    return fmt.format(value)
  }
  const date=(s,full=false)=>new Date(s).toLocaleDateString('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:full?'numeric':undefined})
  const icons=[
    'M3 6h17v14H3V6l14-3v3M21 11h-6v5h6Z',
    'M4 7h16l1 14H3L4 7ZM8 10V6a4 4 0 0 1 8 0v4',
    'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M8 4.5l9 5',
    'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 21v-2a8 5 0 0 1 16 0v2M20 6v6M17 9h6',
    'M6 2h12v20l-3-2-3 2-3-2-3 2ZM9 7h6M9 11h6M9 15h3'
  ]
  function svg(tag,attrs){
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v)
    return node
  }
  function icon(i){
    const node=svg('svg',{viewBox:'0 0 24 24',width:21,height:21,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})
    node.append(svg('path',{d:icons[i]}))
    return block('symbol tone'+i,node)
  }
  function chart(series,key,title,color,format){
    const values=series.map(row=>row[key])
    const peak=Math.max(...values)
    const max=Math.max(4,Math.ceil(peak/4)*4)
    const panel=block('panel graph',el('h3',title),el('b',format(values.reduce((a,b)=>a+b,0))))
    const canvas=svg('svg',{viewBox:'0 0 500 184',preserveAspectRatio:'none','aria-hidden':true})
    const plot=block('plot',canvas)
    const labels=block('ticks')
    for(let i=4;i>=0;i--){
      const y=8+(4-i)*42
      canvas.append(svg('path',{d:'M0 '+y+'h500',stroke:'#e2e8f3','stroke-dasharray':i?'4 4':'0'}))
      labels.append(el('span',format(max*i/4,max>=1000)))
    }
    const step=500/series.length
    const y=v=>176-168*v/max
    if(key==='amount'){
      const gradient=svg('linearGradient',{id:'fade',x1:0,y1:0,x2:0,y2:1})
      for(const [offset,opacity] of [[0,.24],[1,.01]]) gradient.append(svg('stop',{offset,'stop-color':color,'stop-opacity':opacity}))
      const line=values.map((v,i)=>(i?'L':'M')+(i+.5)*step+' '+y(v)).join(' ')
      canvas.append(gradient,svg('path',{d:line+' L'+(500-step/2)+' 176 L'+step/2+' 176 Z',fill:'url(#fade)'}),
        svg('path',{d:line,fill:'none',stroke:color,'stroke-width':3,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'}))
    }else{
      values.forEach((v,i)=>canvas.append(svg('rect',{x:(i+.18)*step,y:y(v),width:step*.64,height:176-y(v),rx:2,fill:color})))
    }
    const tip=el('output','Hover or focus a day for details')
    const targets=block('targets')
    series.forEach((row,i)=>{
      const label=date(row.date)+' · '+format(values[i])
      const b=action('',()=>tip.textContent=label)
      b.ariaLabel=label
      b.onfocus=b.onmouseenter=b.onclick
      targets.append(b)
    })
    plot.append(targets)
    const dates=block('dates')
    for(let i=0;i<5;i++) dates.append(el('span',date(series[Math.round(i*(series.length-1)/4)].date)))
    panel.append(block('chartbox',labels,plot,dates),peak?tip:el('output','No activity in this period'))
    return panel
  }
  const state={view:'Dashboard',store:0,days:30,currency:'',page:1,search:''}
  let requestId=0,timer,searchTimer
  function select(label,options,value,onchange){
    const node=el('select')
    node.ariaLabel=label
    for(const [v,name] of options) node.add(new Option(name,v))
    node.value=value
    node.onchange=()=>{onchange(node.value);state.page=1;load()}
    return node
  }
  function productCell(product){
    const name=product.name||product.sku
    const fallback=icon(2)
    fallback.title='No product image available'
    const cell=block('line product',fallback,el('span',name))
    if(!product.imageUrl) return cell
    const image=el('img')
    image.alt=name
    image.loading='lazy'
    image.referrerPolicy='no-referrer'
    const thumb=action('',()=>{
      const modal=el('dialog',null,'photo')
      modal.ariaLabel=name
      const full=image.cloneNode()
      full.loading='eager'
      full.onerror=()=>full.replaceWith(el('p','Image unavailable'))
      modal.append(block('line between',el('b',name),action('Close',()=>modal.close())),full)
      modal.onclose=()=>modal.remove()
      document.body.append(modal)
      modal.showModal()
    })
    thumb.ariaLabel='Enlarge image of '+name
    thumb.append(image)
    image.onerror=()=>thumb.replaceWith(fallback)
    fallback.replaceWith(thumb)
    image.src=product.imageUrl
    return cell
  }
  function orderStatus(order,badge){
    if(state.view!=='Orders') return badge
    const cell=block('orderStatus',badge)
    const change=order.change
    if(!order.active){
      cell.append(el('small','Store disconnected'))
      return cell
    }
    if(change?.state==='pending'){
      cell.append(el('small','Awaiting website → '+change.target,'pending'))
      return cell
    }
    if(change?.state==='conflict') cell.append(el('small','Website updated this order. Check the status.'))
    if(change?.state==='rejected') cell.append(el('small','Website declined the change to '+change.target+'.'))
    const options=order.allowedStatuses?.filter(s=>s!==order.status)
    if(!options?.length){
      cell.append(el('small',options?'No further changes':'Website sync is read-only'))
      return cell
    }
    const picker=el('select')
    picker.ariaLabel='Change status for order '+order.id
    picker.add(new Option('Change status…',''))
    for(const status of new Set(options)) picker.add(new Option(status,status))
    picker.onchange=async()=>{
      const status=picker.value
      picker.value=''
      if(!status||!confirm('Change order '+order.id+' at '+order.store+' from '+order.status+' to '+status+' in the website admin panel?'))return
      picker.disabled=true
      try{
        await api('stores/order-status',{store:order.storeId,orderId:order.id,version:order.version,status})
      }catch(error){alert(error.message)}
      if(state.view==='Orders') load()
    }
    cell.append(picker)
    return cell
  }
  function table(rows,inventory=false){
    const grid=el('table')
    const head=grid.createTHead().insertRow()
    const columns=inventory?['Product','SKU','Store','Location','Quantity','Availability']:['Order ID','Date','Store','Items','Customer ID','Status','Total']
    columns.forEach(c=>head.append(el('th',c)))
    const body=grid.createTBody()
    for(const r of rows){
      const row=body.insertRow()
      const status=inventory?(r.quantity<=0?'Out of stock':r.quantity<=5?'Low stock':'In stock'):r.status
      const tone=/^(paid|delivered|completed|fulfilled|in stock|success|captured)$/i.test(status)?'good':/cancel|fail|refund|out of stock/i.test(status)?'bad':'neutral'
      const badge=el('span',status,'badge '+tone)
      const items=el('div',null,'lines')
      if(!inventory) for(const item of r.items) items.append(el('div',item.quantity+' × '+item.sku))
      const values=inventory?[productCell(r),r.sku,r.store,r.location||'—',count(r.quantity),badge]:
        [r.id,date(r.createdAt,true),r.store,r.items.length?items:'—',r.customerId||'—',orderStatus(r,badge),money(r.totalMinor,r.currency)]
      values.forEach(value=>row.insertCell().append(value))
    }
    return block('scroll',grid)
  }
  function dashboard(data){
    const {currency,stock,series,recent}=data
    const amount=data.revenue.find(r=>r.currency===currency)?.amount||0
    const cards=block('metrics')
    const entries=[
      ['Estimated revenue',money(amount,currency),currency+' · All time'],
      ['Total orders',count(recent.total),'All statuses'],
      ['Total products',count(stock.products),count(stock.units)+' units · Unique SKUs per store'],
      ['Accounts created',count(data.customers),'Customer registrations']
    ]
    entries.forEach(([label,val,hint],i)=>cards.append(block('panel metric',block('line',icon(i),el('span',label)),el('b',val),el('p',hint))))
    const range=select('Chart period',[7,30,90].map(n=>[n,'Last '+n+' days']),state.days,v=>state.days=Number(v))
    const graphs=block('graphs',
      chart(series,'amount','Estimated revenue','#285ffa',(n,short)=>money(n,currency,short)),
      chart(series,'accounts','Accounts created','#8162ed',n=>count(n)))
    const breakdown=block('panel breakdown',el('h3','Stock availability'))
    const ring=svg('svg',{viewBox:'0 0 120 120',width:146,height:146,'aria-hidden':true})
    let offset=0
    const legend=block('legend')
    const segments=[['In stock',stock.products-stock.low-stock.out,'#255ef5'],['Low stock (1–5)',stock.low,'#efa32a'],['Out of stock',stock.out,'#eb6477']]
    for(const [name,n,color] of segments){
      const share=stock.products?n/stock.products*100:0
      ring.append(svg('circle',{cx:60,cy:60,r:50,fill:'none',stroke:stock.products?color:'#e9edf5','stroke-width':13,pathLength:100,'stroke-dasharray':stock.products?share+' '+(100-share):'100 0','stroke-dashoffset':-offset,transform:'rotate(-90 60 60)'}))
      offset+=share
      const dot=svg('svg',{width:10,height:10})
      dot.append(svg('circle',{cx:5,cy:5,r:5,fill:color}))
      legend.append(block('line',dot,el('span',name),el('b',count(n))))
    }
    breakdown.append(block('line stock',ring,legend))
    const latest=block('panel latest',block('line between',el('h3','Recent orders'),action('View orders →',()=>$('nav button:nth-child(3)').click())),
      recent.total?table(recent.rows):el('p','Orders will appear here when your website sends them.','empty'))
    return block('overview',cards,block('line between period',el('h2','Activity · IST'),range),graphs,
      el('p','Revenue uses order creation dates and current totals for paid, captured, successful, completed, fulfilled or delivered orders. Payment and partial refunds aren’t tracked separately.','note'),
      block('lower',breakdown,latest))
  }
  function render(data){
    const controls=$('#filters')
    const picker=select('Store',[[0,'All stores'],...data.stores.map(s=>[s.id,s.name])],state.store,v=>state.store=Number(v))
    controls.replaceChildren(picker)
    if(data.revenue?.length>1) controls.append(select('Revenue currency',data.revenue.map(r=>[r.currency,r.currency]),data.currency,v=>state.currency=v))
    controls.append(action('Refresh',()=>load()))
    const last=Math.max(0,...data.stores.filter(s=>!state.store||state.store===s.id).map(s=>s.last_seen))
    $('#sync').textContent=last?'Last sync · '+new Date(last).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':data.stores.length?'Waiting for the first sync':'No stores connected'
    if(!data.stores.length) controls.append(action('Connect store',()=>$('#stores').click()))
    if(state.view==='Dashboard') return $('#results').replaceChildren(dashboard(data))
    state.page=data.page
    const panel=block('panel listing',el('h3',count(data.total)+(state.view==='Orders'?' orders':' inventory records')))
    if(data.total) panel.append(table(data.rows,state.view==='Inventory'))
    else panel.append(el('p',state.search?'No matches. Try another search.':'No '+state.view.toLowerCase()+' synced yet.','empty'))
    if(data.pages>1){
      const move=n=>{state.page+=n;load();window.scrollTo(0,0)}
      const prev=action('← Previous',()=>move(-1)),next=action('Next →',()=>move(1))
      prev.disabled=data.page===1
      next.disabled=data.page===data.pages
      panel.append(block('line between pager',prev,el('span','Page '+data.page+' of '+data.pages),next))
    }
    $('#results').replaceChildren(panel)
  }
  async function load(){
    const id=++requestId
    clearTimeout(timer)
    try{
      const data=await api('stores/report',state)
      if(id!==requestId) return
      $('#error').textContent=''
      render(data)
    }catch(error){
      if(id!==requestId)return
      if(error.message==='Please sign in again.')return location.reload()
      $('#error').textContent='Unable to refresh. '+error.message
      $('#results').replaceChildren(action('Try again',()=>load()))
    }finally{
      if(id===requestId)timer=setTimeout(()=>{
        if(document.hidden||$('dialog[open]')||$('#results :focus')||$('section select:focus')){timer=setTimeout(()=>load(),15000);return}
        load()
      },state.view==='Orders' && document.querySelector('.orderStatus small.pending')?5000:30000)
    }
  }
  return title=>{
    clearTimeout(timer)
    clearTimeout(searchTimer)
    requestId++
    Object.assign(state,{view:title,page:1,search:''})
    const root=$('section')
    const sync=el('p',null);sync.id='sync'
    const filters=block('line');filters.id='filters'
    const results=el('div','Loading…');results.id='results'
    const error=el('p');error.id='error';error.setAttribute('role','alert')
    root.replaceChildren(block('line between heading',block('',el('h1',title),sync),filters))
    if(title==='Invoices'){
      root.append(block('panel invoice',icon(4),el('h2','No invoices yet'),el('p','When a real product is sold, its invoice will be generated here.')))
      return
    }
    if(title!=='Dashboard'){
      const search=el('input',null,'search')
      search.type='search'
      search.placeholder=title==='Orders'?'Search order ID, SKU, customer ID or status':'Search product, SKU, location or store'
      search.ariaLabel=search.placeholder
      search.maxLength=256
      search.oninput=()=>{
        clearTimeout(searchTimer)
        state.search=search.value
        state.page=1
        searchTimer=setTimeout(()=>load(),250)
      }
      root.append(search)
    }
    root.append(error,results)
    load()
  }
})()
