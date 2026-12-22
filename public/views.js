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
    node.onchange=()=>{selected.clear();onchange(node.value);state.page=1;load()}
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
  let nextView={}
  function go(view,options={}){
    const button=Array.from(document.querySelectorAll('nav button')).find(b=>b.textContent===view)
    nextView=options
    button.click()
    window.scrollTo(0,0)
  }
  function purchaseForm(item,suppliers){
    const modal=el('dialog',null,'purchase')
    const form=el('form')
    const error=el('p')
    error.setAttribute('role','alert')
    function field(label,type,value){
      const wrap=el('label',label)
      const input=el('input')
      input.type=type
      input.required=true
      input.value=value
      wrap.append(input)
      form.append(wrap)
      return input
    }
    const supplier=field('Supplier','text','')
    supplier.maxLength=256
    supplier.setAttribute('list','vendors')
    const vendors=el('datalist')
    vendors.id='vendors'
    for(const row of suppliers) vendors.append(new Option(row.supplier,row.supplier))
    form.append(vendors)
    const units=field('Units to order','number',Math.max(1,6-item.quantity))
    units.min='1'
    const price=field('Cost per unit','number','')
    price.min='0'
    price.step='any'
    const currency=field('Currency code','text','INR')
    currency.pattern='[A-Za-z]{3}'
    const due=field('Expected delivery','date',new Date(Date.now()+7*86400000+19800000).toISOString().slice(0,10))
    const submit=el('button','Save draft','primary')
    const total=el('strong')
    function calculate(){
      const code=currency.value.toUpperCase()
      if(!/^[A-Z]{3}$/.test(code)||!price.value||!units.value){total.textContent='';return}
      const digits=new Intl.NumberFormat('en',{style:'currency',currency:code}).resolvedOptions().maximumFractionDigits
      const raw=Number(price.value)*10**digits
      const cost=Math.round(raw)
      if(Math.abs(raw-cost)>0.00001){total.textContent='Check decimal places';return}
      total.textContent=money(cost*Number(units.value),code)
      return {cost,currency:code}
    }
    form.oninput=calculate
    form.append(error,block('line between',total,submit))
    form.onsubmit=async event=>{
      event.preventDefault()
      const cost=calculate()
      if(!cost)return
      submit.disabled=true
      try{
        const result=await api('stores/purchase',{action:'create',store:item.storeId,stockId:item.id,sku:item.sku,
          location:item.location||'',supplier:supplier.value,quantity:Number(units.value),due:due.value,...cost})
        modal.close()
        go('Purchases',{store:item.storeId,search:'PO-'+result.id})
      }catch(err){error.textContent=err.message;submit.disabled=false}
    }
    modal.append(block('line between',el('h2','New purchase order'),action('Close',()=>modal.close())),
      el('b',item.name||item.sku),el('p',[item.store,item.location,item.sku,count(item.quantity)+' on hand'].filter(Boolean).join(' · ')),
      form,el('p','Drafts stay in the ERP. Contact the supplier separately.'))
    modal.onclose=()=>modal.remove()
    document.body.append(modal)
    modal.showModal()
  }
  function grid(headers,rows){
    const node=el('table')
    const head=node.createTHead().insertRow()
    for(const label of headers) head.append(el('th',label))
    const body=node.createTBody()
    for(const values of rows){
      const row=body.insertRow()
      for(const v of values) row.insertCell().append(v)
    }
    return block('scroll',node)
  }
  const todayIST=()=>new Date(Date.now()+19800000).toISOString().slice(0,10)
  function purchases(rows){
    return grid(['Purchase','Supplier','Store / location','SKU','Units','Total cost','Expected','Status','Actions'],rows.map(p=>{
      const status=p.cancelled?'Cancelled':p.received?'Received':!p.ordered?'Draft':p.due<todayIST()?'Overdue':'Ordered'
      const buttons=block('poActions')
      function transition(label,actionName,note){
        buttons.append(action(label,async()=>{
          if(!confirm(label+' for PO-'+p.id+'? '+note))return
          try{await api('stores/purchase',{id:p.id,action:actionName})}
          catch(err){alert(err.message)}
          load()
        }))
      }
      if(!p.received&&!p.cancelled){
        if(p.ordered)transition('Mark received','received','Record all '+p.quantity+' units as received. Update stock on the website separately.')
        else transition('Mark ordered','ordered','Confirm you have already placed this order with '+p.supplier+'.')
        transition('Cancel','cancelled','This only updates your ERP record.')
      }else buttons.append(date(p.received||p.cancelled,true))
      return ['PO-'+p.id,p.supplier,[p.storeName,p.location].filter(Boolean).join(' · '),p.sku,count(p.quantity),
        money(p.cost*p.quantity,p.currency),date(p.due,true),el('span',status,'badge '+(status==='Received'?'good':status==='Overdue'?'bad':'neutral')),buttons]
    }))
  }
  function customers(rows){
    return grid(['Customer','Email','Store','Joined','Orders','Latest order','Estimated spend'],rows.map(r=>{
      const total=r.history.reduce((sum,h)=>sum+h.orders,0)
      const latest=r.history.map(h=>h.latest).sort().at(-1)
      return [block('identity',el('b',r.name||r.id),el('p',r.name?r.id:'')),r.email||'—',r.store,date(r.joined,true),
        total?action(count(total)+' orders →',()=>go('Orders',{store:r.storeId,customer:r.id})):'0',
        latest?date(latest.replace(' ','T')+'Z',true):'—',r.history.map(h=>money(h.amount,h.currency)).join(' · ')||'—']
    }))
  }
  function download(headers,rows,name){
    const quote=v=>{
      let s=String(v??'')
      if(typeof v==='string'&&/^\s*[=+@-]/.test(s)) s="'"+s
      return '"'+s.replaceAll('"','""')+'"'
    }
    const csv=[headers,...rows].map(row=>row.map(quote).join(',')).join('\r\n')
    const link=el('a')
    link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}))
    link.download=name+'-'+todayIST()+'.csv'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),5000)
  }
  function sales(data){
    const {best,statuses,currency,totals}=data
    const range=select('Report period',[7,30,90].map(n=>[n,'Last '+n+' days']),state.days,v=>state.days=Number(v))
    const summary=block('metrics')
    const stats=[['Estimated revenue',money(totals.amount,currency)],['Qualifying orders',count(totals.orders)],
      ['Average order',money(totals.orders?Math.round(totals.amount/totals.orders):0,currency)],
      ['All orders',count(statuses.reduce((n,r)=>n+r.orders,0))]]
    stats.forEach(([label,value],i)=>summary.append(block('panel metric',block('line',icon(i),el('span',label)),el('b',value))))
    function report(title,headers,values,filename){
      const panel=block('panel',block('line between',el('h3',title)))
      if(!values.length){panel.append(el('p','No matching sales for this period.','empty'));return panel}
      const digits=new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits
      panel.firstChild.append(action('Export CSV',()=>download([...headers.slice(0,-1),headers.at(-1)+' ('+currency+')','From IST','To IST'],
        values.map(row=>[...row.slice(0,-1),(row.at(-1)/10**digits).toFixed(digits),data.from,data.to]),filename)))
      panel.append(grid(headers,values.map(row=>[...row.slice(0,-1),money(row.at(-1),currency)])))
      return panel
    }
    return block('sales',block('line between',el('h2',date(data.from)+' – '+date(data.to,true)+' · '+currency),range),summary,
      el('p','Estimated revenue uses the dashboard status rules. Item values use unit prices before order-level adjustments. Status totals include cancelled and unpaid orders.'),
      block('graphs',report('Top 20 products',['Store','SKU','Units','Item value'],best.map(r=>[r.store,r.sku,r.units,r.amount]),'top-products'),
        report('Order status breakdown',['Status','Orders','Order value'],statuses.map(r=>[r.status,r.orders,r.amount]),'order-status')))
  }
  const selected=new Map()
  const keyOf=r=>JSON.stringify([r.storeId,r.id])
  const gstLabel=n=>n==null?'Unset':n/100+'%'
  function stockDialog(title){
    const modal=el('dialog',null,'purchase stockEditor')
    modal.ariaLabel=title
    modal.append(block('line between',el('h2',title),action('Close',()=>modal.close())))
    modal.onclose=()=>modal.remove()
    document.body.append(modal)
    return modal
  }
  async function stockHistory(r){
    const modal=stockDialog('ERP changes · '+r.sku)
    modal.showModal()
    try{
      const rows=await api('stores/inventory',{action:'history',store:r.storeId,id:r.id})
      if(!rows.length)modal.append(el('p','No manual changes recorded.'))
      for(const entry of rows){
        modal.append(block('history',el('b',entry.note),el('p',new Date(entry.changed).toLocaleString('en-IN')+
          ' · Units '+(entry.previous??'—')+' → '+entry.quantity+' · GST '+gstLabel(entry.old_gst)+' → '+gstLabel(entry.gst))))
      }
    }catch(err){modal.append(el('p',err.message))}
  }
  function editStock(rows,stores=[]){
    const adding=rows.length===0
    const single=rows.length===1?rows[0]:null
    const modal=stockDialog(adding?'Add stock':single?'Edit stock · '+single.sku:'Edit '+rows.length+' stock records')
    const form=el('form')
    const fields={}
    function field(key,label,type,value,required=true){
      const wrap=el('label',label)
      const node=Array.isArray(type)?el('select'):el('input')
      if(Array.isArray(type))for(const [v,name] of type)node.add(new Option(name,v))
      else node.type=type
      node.required=required
      node.value=value??''
      node.maxLength=key==='imageUrl'?2048:256
      wrap.append(node)
      fields[key]=node
      form.append(wrap)
      return node
    }
    if(adding)field('store','Store',stores.map(s=>[s.id,s.name]),state.store||stores[0].id)
    else modal.append(el('p',single?[single.store,single.location,single.name,single.quantity+' units','GST '+gstLabel(single.gst)].filter(Boolean).join(' · '):
      'Applies to every selected record, including selections on other pages.'))
    if(adding||single?.manual){
      field('name','Product name','text',single?.name)
      field('sku','SKU','text',single?.sku)
      field('location','Location (optional)','text',single?.location,false)
      field('imageUrl','HTTPS image URL (optional)','url',single?.imageUrl,false)
    }
    const modes=[['keep','Keep quantities'],['set','Set quantity to'],['adjust','Add or subtract units']]
    if(!rows.some(r=>r.manual))modes.push(['reset','Use website quantity'])
    const mode=adding?null:field('mode','Quantity action',modes,'keep')
    const qty=field('quantity','Units per record','number',adding?0:'')
    const tax=field('tax','GST action',adding?[['clear','Leave unset'],['set','Set GST %']]:[['keep','Keep GST'],['set','Set GST %'],['clear','Clear GST'] ],adding?'clear':'keep')
    const gst=field('gst','GST %','number',single?.gst!=null?single.gst/100:'')
    gst.min=0;gst.max=100;gst.step='0.01'
    if(!adding)field('note','Reason for change','text','')
    const error=el('p')
    error.setAttribute('role','alert')
    const submit=el('button',adding?'Add stock':'Save changes','primary')
    const preview=el('p',null,'preview')
    function update(){
      const op=mode?.value||'set'
      qty.required=['set','adjust'].includes(op)
      qty.disabled=qty.parentNode.hidden=!qty.required
      qty.min=op==='set'?'0':''
      gst.required=tax.value==='set'
      gst.disabled=gst.parentNode.hidden=!gst.required
      preview.textContent=rows.slice(0,4).map(r=>{
        const value=op==='reset'?r.baseline:!qty.value?r.quantity:op==='set'?Number(qty.value):op==='adjust'?r.quantity+Number(qty.value):r.quantity
        const rate=tax.value==='clear'?null:tax.value==='keep'?r.gst:gst.value?Math.round(Number(gst.value)*100):null
        return r.sku+' · '+r.quantity+' → '+value+' units · GST '+gstLabel(r.gst)+' → '+gstLabel(rate)
      }).join('\n')+(rows.length>4?'\n+ '+(rows.length-4)+' more':'')
    }
    update()
    form.oninput=update
    form.append(preview,error,submit)
    modal.append(form,el('p','ERP only. Adjustments follow future website stock changes. GST settings do not alter website checkout or existing orders.'))
    form.onsubmit=async event=>{
      event.preventDefault()
      const gstValue=tax.value==='set'?Math.round(Number(gst.value)*100):tax.value==='clear'?null:undefined
      const details=fields.sku?{sku:fields.sku.value.trim(),name:fields.name.value.trim(),location:fields.location.value.trim(),
        imageUrl:fields.imageUrl.value.trim()||undefined}:undefined
      const params={quantity:Number(qty.value),gst:gstValue}
      const body=adding?{action:'create',store:Number(fields.store.value),...details,...params}:
        {action:'edit',items:rows.map(r=>({id:r.id,store:r.storeId,revision:r.revision,version:r.version})),
          mode:mode.value,note:fields.note.value,details,...params}
      if(!adding&&!details&&mode.value==='keep'&&tax.value==='keep'){
        error.textContent='Choose a quantity or GST action.'
        return
      }
      if(rows.length>1&&!confirm('Apply these changes to all '+rows.length+' selected records?'))return
      submit.disabled=true
      try{
        await api('stores/inventory',body)
        selected.clear()
        modal.close()
        if(adding)go('Inventory',{store:body.store,search:body.sku})
        else load()
      }catch(err){error.textContent=err.message;submit.disabled=false}
    }
    modal.showModal()
  }
  function inventoryTools(panel,data){
    const bulk=action('Bulk edit',()=>editStock([...selected.values()]))
    const clear=action('Clear selection',()=>{selected.clear();sync()})
    const all=el('input')
    all.type='checkbox'
    all.ariaLabel='Select all on this page'
    const boxes=[]
    function sync(){
      let n=0
      boxes.forEach(([box,row])=>{box.checked=selected.has(keyOf(row));if(box.checked)n++})
      all.checked=n>0&&n===boxes.length
      all.indeterminate=n>0&&!all.checked
      for(const [box] of boxes)box.disabled=selected.size>=250&&!box.checked
      all.disabled=selected.size>=250&&!n
      bulk.disabled=!selected.size
      bulk.textContent='Edit selected ('+selected.size+')'
      clear.hidden=!selected.size
    }
    function toggle(r,on){
      if(!on)selected.delete(keyOf(r))
      else if(selected.size<250)selected.set(keyOf(r),r)
    }
    const table=panel.querySelector('table')
    if(table){
      const header=el('th')
      header.append(all)
      table.tHead.rows[0].prepend(header)
      table.className='stockGrid'
      data.rows.forEach((r,i)=>{
        const box=el('input')
        box.type='checkbox'
        box.ariaLabel='Select '+r.sku+' '+(r.location||'')
        box.onchange=()=>{toggle(r,box.checked);sync()}
        boxes.push([box,r])
        table.tBodies[0].rows[i].insertCell(0).append(box)
      })
      all.onchange=()=>{data.rows.forEach(r=>toggle(r,all.checked));sync()}
    }
    sync()
    panel.insertBefore(block('line stockTools',action('Add stock',()=>editStock([],data.stores)),bulk,clear,
      el('p','Select up to 250 rows across pages. GST and adjustments apply in the ERP only.')),panel.children[1]||null)
  }
  function table(rows,inventory=false,suppliers=[]){
    const grid=el('table')
    const head=grid.createTHead().insertRow()
    const columns=inventory?['Product','SKU','Store','Location','Quantity','GST','Availability','Actions','Purchasing']:['Order ID','Date','Store','Items','Customer ID','Status','Total']
    columns.forEach(c=>head.append(el('th',c)))
    const body=grid.createTBody()
    for(const r of rows){
      const row=body.insertRow()
      const status=inventory?(r.quantity<=0?'Out of stock':r.quantity<=5?'Low stock':'In stock'):r.status
      const tone=/^(paid|delivered|completed|fulfilled|in stock|success|captured)$/i.test(status)?'good':/cancel|fail|refund|out of stock/i.test(status)?'bad':'neutral'
      const badge=el('span',status,'badge '+tone)
      const items=el('div',null,'lines')
      if(!inventory) for(const item of r.items) items.append(el('div',item.quantity+' × '+item.sku))
      const values=inventory?[productCell(r),r.sku,r.store,r.location||'—',block('qty',el('b',count(r.quantity)),
          el('p',r.manual?'Manual':r.delta?'Web '+r.baseline+' · '+(r.delta>0?'+':'')+r.delta:'Synced')),
          gstLabel(r.gst),badge,block('poActions',action('Edit',()=>editStock([r])),action('History',()=>stockHistory(r)))]:
        [r.id,date(r.createdAt,true),r.store,r.items.length?items:'—',r.customerId||'—',orderStatus(r,badge),money(r.totalMinor,r.currency)]
      if(inventory) values.push(r.purchase?action('PO-'+r.purchase.id+' →',()=>go('Purchases',{store:r.storeId,search:'PO-'+r.purchase.id})):
        action('Reorder',()=>purchaseForm(r,suppliers)))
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
    const {restock,outstanding,late}=data.alerts
    const alerts=block('attention',el('b','Needs attention'),
      action(restock+' low or empty stock records →',()=>go('Inventory',{filter:'restock'})),
      action(outstanding+' open purchases →',()=>go('Purchases',{filter:'open'})),
      action(late+' overdue →',()=>go('Purchases',{filter:'late'})))
    return block('overview',cards,...(restock||outstanding?[alerts]:[]),block('line between period',el('h2','Activity · IST'),range),graphs,
      el('p','Revenue uses order creation dates and current totals for paid, captured, successful, completed, fulfilled or delivered orders. Payment and partial refunds aren’t tracked separately.','note'),
      block('lower',breakdown,latest))
  }
  function render(data){
    const controls=$('#filters')
    const picker=select('Store',[[0,'All stores'],...data.stores.map(s=>[s.id,s.name])],state.store,v=>{state.store=Number(v);state.customer='';state.filter=''})
    controls.replaceChildren(picker)
    if(data.revenue?.length>1) controls.append(select('Revenue currency',data.revenue.map(r=>[r.currency,r.currency]),data.currency,v=>state.currency=v))
    controls.append(action('Refresh',()=>load()))
    const last=Math.max(0,...data.stores.filter(s=>!state.store||state.store===s.id).map(s=>s.last_seen))
    $('#sync').textContent=last?'Last sync · '+new Date(last).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':data.stores.length?'Waiting for the first sync':'No stores connected'
    if(!data.stores.length) controls.append(action('Connect store',()=>$('#stores').click()))
    if(state.view==='Dashboard') return $('#results').replaceChildren(dashboard(data))
    if(state.view==='Reports')return $('#results').replaceChildren(sales(data))
    const options=state.view==='Inventory'?[['','All stock'],['restock','Needs restock'],['out','Out of stock'],['low','Low stock'],['healthy','Above 5 units'],['manual','Manual items'],['adjusted','Adjusted stock'],['untaxed','GST unset']]:
      state.view==='Orders'?[['','All statuses'],...data.statuses.map(r=>[r.status,r.status])]:
      state.view==='Purchases'?[['','All purchases'],['open','Open'],['draft','Draft'],['ordered','Ordered'],['late','Overdue'],['received','Received'],['cancelled','Cancelled']]:null
    if(options)controls.prepend(select('Filter '+state.view,options,state.filter,v=>state.filter=v))
    if(state.customer)controls.append(action('Customer '+state.customer+' ×',()=>go('Orders')))
    state.page=data.page
    const noun=state.view==='Inventory'?'inventory records':state.view.toLowerCase()
    const panel=block('panel listing',el('h3',count(data.total)+' '+noun))
    if(state.view==='Purchases')panel.append(el('p','Use Reorder in Inventory to create a draft. Record receipts here and update stock on your website separately.'),
      action('Open inventory →',()=>go('Inventory')))
    if(data.total)panel.append(state.view==='Customers'?customers(data.rows):state.view==='Purchases'?purchases(data.rows):
      table(data.rows,state.view==='Inventory',data.suppliers))
    else panel.append(el('p',state.search||state.filter||state.customer?'No matching records.':state.view==='Purchases'?'No purchase orders yet.':'No '+noun+' synced yet.','empty'))
    if(state.view==='Inventory'&&data.stores.length)inventoryTools(panel,data)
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
      if(id===requestId)timer=setTimeout(function refreshWhenIdle(){
        if(document.hidden||selected.size||$('dialog[open]')||$('#results :focus')||$('section select:focus')){timer=setTimeout(refreshWhenIdle,15000);return}
        load()
      },state.view==='Orders' && document.querySelector('.orderStatus small.pending')?5000:30000)
    }
  }
  return title=>{
    clearTimeout(timer)
    clearTimeout(searchTimer)
    requestId++
    selected.clear()
    Object.assign(state,{view:title,page:1,search:'',filter:'',customer:''},nextView)
    nextView={}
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
    if(!['Dashboard','Reports'].includes(title)){
      const search=el('input',null,'search')
      search.type='search'
      search.value=state.search
      search.placeholder=title==='Customers'?'Search customer name, email, ID or store':title==='Purchases'?'Search PO number, supplier, SKU or store':title==='Orders'?'Search order ID, SKU, customer ID or status':'Search product, SKU, location or store'
      search.ariaLabel=search.placeholder
      search.maxLength=256
      search.oninput=()=>{
        selected.clear()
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
