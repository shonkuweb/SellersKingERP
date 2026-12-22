const $ = selector => document.querySelector(selector)
const form = $('form')
const {name:fullName,password} = form.elements
let register=false
async function api(path,data){
  const response=await fetch('/api/'+path,data?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  }:{})
  const result=await response.json()
  if(!response.ok) throw Error(result.error)
  return result
}
function reveal(show){
  password.type=show?'text':'password'
  $('#slash').toggleAttribute('hidden',!show)
  $('#eye').ariaLabel=show?'Hide password':'Show password'
}
$('#eye').onclick=()=>reveal(password.type==='password')
$('#switch').onclick=()=>{
  register=!register
  reveal(false)
  password.value=''
  fullName.closest('label').hidden=fullName.disabled=!register
  fullName.required=register
  password.autocomplete=register?'new-password':'current-password'
  password.placeholder=register?'At least 8 characters':'Enter your password'
  $('h1').textContent=register?'Create account':'Welcome back'
  $('#intro').textContent=register?'Set up your Sellers King ERP profile.':'Sign in to your Sellers King ERP account.'
  $('#submit span').textContent=register?'Create account':'Sign in'
  $('footer span').textContent=register?'Already have an account?':"Don't have an account?"
  $('#switch').textContent=register?'Sign in':'Create account'
  $('[role=alert]').textContent=''
}
function showProfile(user){
  $('main').hidden=!!user
  for(const selector of ['nav','details','section']) $(selector).hidden=!user
  document.body.classList.toggle('signed',!!user)
  if(!user) return
  form.reset()
  $('strong').textContent=user.name
  $('small').textContent=user.email
  $('summary').textContent=user.name.split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase()
  $('summary').ariaLabel='Profile for '+user.name
  $('nav button').click()
}
for(const title of ['Dashboard','Inventory','Orders','Customers','Purchases','Reports','Invoices']){
  const button=document.createElement('button')
  button.textContent=title
  button.onclick=()=>{
    $('nav [aria-current]')?.removeAttribute('aria-current')
    button.setAttribute('aria-current','page')
    $('section').ariaLabel=title
    $('details').open=false
    document.title=title+' | Sellers King ERP'
    openView(title)
  }
  $('nav').append(button)
}
form.onsubmit=async event=>{
  event.preventDefault()
  $('#submit').disabled=$('#switch').disabled=true
  $('[role=alert]').textContent=''
  try{showProfile(await api(register?'register':'login',Object.fromEntries(new FormData(form))))}
  catch(error){$('[role=alert]').textContent=error.message}
  finally{$('#submit').disabled=$('#switch').disabled=false}
}
$('#logout').onclick=async()=>{
  try{await api('logout',{});location.reload()}
  catch{alert('Sign out failed. Please try again.')}
}
api('me').then(showProfile).catch(()=>showProfile(null))

const dialog=$('dialog')
function displayKey(key,name){
  $('#secret').hidden=!key
  $('#secret b').textContent=name
  $('#secret input').value=key||''
  $('#copy').textContent='Copy key'
}
async function refreshStores(){
  try{
    const stores=await api('stores')
    $('#connections').replaceChildren()
    for(const store of stores){
      const card=document.createElement('article')
      const heading=document.createElement('b')
      heading.textContent=store.name
      const status=document.createElement('p')
      const last=store.last_seen?'Last received '+new Date(store.last_seen).toLocaleString():'Waiting for first sync'
      status.textContent=(store.active?last:'Key revoked')+'\n'+store.stock+' stock records · '+store.orders+' orders · '+store.customers+' customers'
      card.append(heading,status)
      for(const action of store.active?['rotate','revoke']:['rotate']){
        const button=document.createElement('button')
        button.textContent=action==='rotate'?'Generate new key':'Revoke key'
        button.onclick=async()=>{
          if(!confirm(button.textContent+' for '+store.name+'? The previous key will stop working immediately.'))return
          try{
            const result=await api('stores/'+action,{id:store.id})
            displayKey(result.key,store.name)
            await refreshStores()
          }catch(error){alert(error.message)}
        }
        card.append(button)
      }
      $('#connections').append(card)
    }
  }catch(error){alert(error.message)}
}
$('#stores').onclick=()=>{
  $('details').open=false
  dialog.showModal()
  refreshStores()
}
$('#refresh').onclick=refreshStores
$('#close').onclick=()=>dialog.close()
dialog.onclose=()=>displayKey('','')
$('#copy').onclick=async()=>{
  const field=$('#secret input')
  try{await navigator.clipboard.writeText(field.value);$('#copy').textContent='Copied'}
  catch{field.select()}
}
$('#addStore').onsubmit=async event=>{
  event.preventDefault()
  const field=$('#addStore input')
  const name=field.value.trim()
  try{
    const {key}=await api('stores',{name})
    displayKey(key,name)
    field.value=''
    await refreshStores()
  }catch(error){alert(error.message)}
}
