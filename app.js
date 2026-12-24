/* CORELEDGER ProjectTrack — Phase 1 Foundation */
const DB_NAME = 'coreledger-projecttrack';
const DB_VERSION = 1;
const APP_VERSION = '0.1.1';
let db;
let editing = null;
let currentView = 'dashboard';

const $ = (id) => document.getElementById(id);
const money = (sen) => new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' }).format((Number(sen) || 0) / 100);
const escapeHtml = (value='') => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateDisplay = (value) => { if (!value) return '—'; const [y,m,d] = value.split('-'); return `${d}/${m}/${y}`; };
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('customers')) {
        const s = database.createObjectStore('customers', { keyPath: 'id' });
        s.createIndex('code', 'code', { unique: true }); s.createIndex('name', 'name');
      }
      if (!database.objectStoreNames.contains('projects')) {
        const s = database.createObjectStore('projects', { keyPath: 'id' });
        s.createIndex('code', 'code', { unique: true }); s.createIndex('customerId', 'customerId'); s.createIndex('status', 'status');
      }
      if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('activityLogs')) database.createObjectStore('activityLogs', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function store(name, mode='readonly') { return db.transaction(name, mode).objectStore(name); }
function getAll(name) { return new Promise((resolve,reject)=>{const r=store(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}); }
function getOne(name,id) { return new Promise((resolve,reject)=>{const r=store(name).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}); }
function put(name,value) { return new Promise((resolve,reject)=>{const tx=db.transaction(name,'readwrite');tx.objectStore(name).put(value);tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);}); }
function remove(name,id) { return new Promise((resolve,reject)=>{const tx=db.transaction(name,'readwrite');tx.objectStore(name).delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);}); }
function uid() { return crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
async function logActivity(action, entity, entityId, description) { await put('activityLogs',{id:uid(),action,entity,entityId,description,createdAt:new Date().toISOString()}); }

function showToast(message, error=false) { const el=document.createElement('div');el.className=`toast${error?' error':''}`;el.textContent=message;$('toastRegion').append(el);setTimeout(()=>el.remove(),3200); }
function setView(view) {
  currentView=view;
  document.querySelectorAll('.view').forEach(el=>el.classList.toggle('active',el.id===`view-${view}`));
  document.querySelectorAll('.nav-item[data-view]').forEach(el=>el.classList.toggle('active',el.dataset.view===view));
  $('pageName').textContent={dashboard:'Dashboard',customers:'Customers',projects:'Projects',settings:'Settings & Backup'}[view]||'Dashboard';
  $('sidebar').classList.remove('open');
  if(view==='dashboard') renderDashboard(); if(view==='customers') renderCustomers(); if(view==='projects') renderProjects();
}
function statusClass(status){return String(status||'').toLowerCase().replace(/\s+/g,'-');}
function emptyState(title,detail){return `<div class="empty-state"><div class="empty-icon">▤</div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(detail)}</p></div>`;}

async function renderDashboard(){
  const [customers,projects]=await Promise.all([getAll('customers'),getAll('projects')]);
  $('statCustomers').textContent=customers.length;$('statProjects').textContent=projects.length;
  $('statActive').textContent=projects.filter(p=>['Awarded','In Progress'].includes(p.status)).length;
  $('statValue').textContent=money(projects.reduce((sum,p)=>sum+(Number(p.contractValueSen)||0),0));
  const sorted=projects.sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt)).slice(0,5);
  if(!sorted.length){$('recentProjects').innerHTML=emptyState('No projects yet','Add your first project to get started.');}
  else {$('recentProjects').innerHTML=`<table class="data-table"><thead><tr><th>Project</th><th>Customer</th><th>Status</th><th>Contract value</th></tr></thead><tbody>${sorted.map(p=>{const c=customers.find(x=>x.id===p.customerId);return `<tr><td class="primary-cell">${escapeHtml(p.name)}<span class="secondary-cell">${escapeHtml(p.code)}</span></td><td>${escapeHtml(c?.name||'Unknown customer')}</td><td><span class="status ${statusClass(p.status)}">${escapeHtml(p.status)}</span></td><td>${money(p.contractValueSen)}</td></tr>`}).join('')}</tbody></table>`;}
  $('setupList').innerHTML=[['Add a customer',customers.length>0],['Create a project',projects.length>0],['Back up your data',false]].map(([label,done],i)=>`<div class="setup-item"><span class="check-circle">${done?'✓':i+1}</span><div><strong>${label}</strong><small>${['Create your customer records.','Link a project to a customer.','Keep a copy of your workspace.'][i]}</small></div><span class="setup-state">${done?'Complete':i===2?'Recommended':'Pending'}</span></div>`).join('');
}
async function renderCustomers(){
  const [customers,projects]=await Promise.all([getAll('customers'),getAll('projects')]);const q=$('customerSearch').value.trim().toLowerCase();
  const rows=customers.filter(c=>`${c.name} ${c.code} ${c.contact||''} ${c.email||''}`.toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name));
  $('customerCount').textContent=`${rows.length} customer${rows.length===1?'':'s'}`;
  $('customersTable').innerHTML=rows.length?`<table class="data-table"><thead><tr><th>Customer</th><th>Contact person</th><th>Email / Phone</th><th>Projects</th><th>Actions</th></tr></thead><tbody>${rows.map(c=>`<tr><td class="primary-cell">${escapeHtml(c.name)}<span class="secondary-cell">${escapeHtml(c.code)}</span></td><td>${escapeHtml(c.contact||'—')}</td><td>${escapeHtml(c.email||c.phone||'—')}<span class="secondary-cell">${c.email&&c.phone?escapeHtml(c.phone):''}</span></td><td>${projects.filter(p=>p.customerId===c.id).length}</td><td><div class="row-actions"><button class="mini-btn" data-edit-customer="${c.id}">Edit</button><button class="mini-btn" data-delete-customer="${c.id}">Delete</button></div></td></tr>`).join('')}</tbody></table>`:emptyState(q?'No matching customers':'No customers yet',q?'Try a different search term.':'Add a customer to begin building your project register.');
}
async function renderProjects(){
  const [projects,customers]=await Promise.all([getAll('projects'),getAll('customers')]);const q=$('projectSearch').value.trim().toLowerCase(),status=$('projectStatusFilter').value;
  const rows=projects.filter(p=>{const c=customers.find(x=>x.id===p.customerId);return (!status||p.status===status)&&`${p.name} ${p.code} ${c?.name||''}`.toLowerCase().includes(q)}).sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt));
  $('projectCount').textContent=`${rows.length} project${rows.length===1?'':'s'}`;
  $('projectsTable').innerHTML=rows.length?`<table class="data-table"><thead><tr><th>Project</th><th>Customer</th><th>Status</th><th>Contract value</th><th>Completion date</th><th>Actions</th></tr></thead><tbody>${rows.map(p=>{const c=customers.find(x=>x.id===p.customerId);return `<tr><td class="primary-cell">${escapeHtml(p.name)}<span class="secondary-cell">${escapeHtml(p.code)}</span></td><td>${escapeHtml(c?.name||'Unknown customer')}</td><td><span class="status ${statusClass(p.status)}">${escapeHtml(p.status)}</span></td><td>${money(p.contractValueSen)}</td><td>${dateDisplay(p.completionDate)}</td><td><div class="row-actions"><button class="mini-btn" data-edit-project="${p.id}">Edit</button><button class="mini-btn" data-delete-project="${p.id}">Delete</button></div></td></tr>`}).join('')}</tbody></table>`:emptyState(q||status?'No matching projects':'No projects yet',q||status?'Try changing your search or filter.':'Create your first project and link it to a customer.');
}

function openModal(type,record=null){
  editing={type,id:record?.id||null};$('formError').textContent='';$('recordForm').dataset.type=type;
  const isCustomer=type==='customer';$('modalEyebrow').textContent=isCustomer?'CUSTOMER RECORD':'PROJECT RECORD';$('modalTitle').textContent=`${record?'Edit':'Add'} ${isCustomer?'customer':'project'}`;
  const fields=isCustomer?[
    ['code','Customer code','text',record?.code||'','e.g. CUST-001',true],['name','Customer name','text',record?.name||'','Registered company name',true],['contact','Contact person','text',record?.contact||'','',false],['phone','Phone number','tel',record?.phone||'','',false],['email','Email address','email',record?.email||'','',false],['registrationNo','Company registration no.','text',record?.registrationNo||'','',false],['address','Address','textarea',record?.address||'','',false],['remarks','Remarks','textarea',record?.remarks||'','Internal notes',false]
  ]:[
    ['code','Project code','text',record?.code||'','e.g. PRJ-001',true],['name','Project name','text',record?.name||'','Project / contract name',true],['customerId','Customer','select',record?.customerId||'','',true],['status','Project status','select',record?.status||'In Progress','',true],['contractValue','Contract value (RM)','number',record?((record.contractValueSen||0)/100).toFixed(2):'0.00','0.00',false],['commencementDate','Commencement date','date',record?.commencementDate||'','',false],['completionDate','Completion date','date',record?.completionDate||'','',false],['dlpMonths','DLP period (months)','number',record?.dlpMonths??24,'e.g. 24',false],['remarks','Remarks','textarea',record?.remarks||'','Internal notes',false]
  ];
  const customerOptions=type==='project'?null:null;
  $('modalFields').innerHTML=fields.map(([name,label,inputType,value,placeholder,required])=>{
    let control='';if(inputType==='select'&&name==='customerId'){control=`<select id="field-${name}" ${required?'required':''}><option value="">Select customer</option>${window.customerCache.map(c=>`<option value="${c.id}" ${value===c.id?'selected':''}>${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`).join('')}</select>`;}
    else if(inputType==='select'&&name==='status'){control=`<select id="field-${name}" required>${['Quotation','Awarded','In Progress','Completed','DLP Period','Closed'].map(s=>`<option ${value===s?'selected':''}>${s}</option>`).join('')}</select>`;}
    else if(inputType==='textarea'){control=`<textarea id="field-${name}" placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>`;}
    else {control=`<input id="field-${name}" type="${inputType}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" ${required?'required':''} ${inputType==='number'?'min="0" step="0.01"':''}>`;}
    const full=['address','remarks'].includes(name);return `<div class="field ${full?'full':''}"><label for="field-${name}">${label}${required?' *':''}</label>${control}</div>`;
  }).join('');
  $('modalBackdrop').classList.add('open');$('modalBackdrop').setAttribute('aria-hidden','false');setTimeout(()=>$('modalFields').querySelector('input,select,textarea')?.focus(),30);
}
function closeModal(){$('modalBackdrop').classList.remove('open');$('modalBackdrop').setAttribute('aria-hidden','true');editing=null;}
async function saveForm(event){
  event.preventDefault();const type=editing.type;const names=type==='customer'?['code','name','contact','phone','email','registrationNo','address','remarks']:['code','name','customerId','status','contractValue','commencementDate','completionDate','dlpMonths','remarks'];
  const data={};names.forEach(n=>{const el=$(`field-${n}`);data[n]=el?el.value.trim():'';});
  if(!data.code||!data.name){$('formError').textContent='Please complete all required fields.';return;}
  if(type==='project'&&!data.customerId){$('formError').textContent='Please select a customer for this project.';return;}
  if(type==='project'&&data.completionDate&&data.commencementDate&&data.completionDate<data.commencementDate){$('formError').textContent='Completion date cannot be earlier than commencement date.';return;}
  const all=await getAll(type==='customer'?'customers':'projects');if(all.some(x=>x.code.toLowerCase()===data.code.toLowerCase()&&x.id!==editing.id)){$('formError').textContent='This code is already in use. Please enter a unique code.';return;}
  if(type==='project'){data.contractValueSen=Math.round((Number(data.contractValue)||0)*100);delete data.contractValue;data.dlpMonths=data.dlpMonths===''?null:Number(data.dlpMonths);}
  const isUpdate=Boolean(editing.id);const recordId=editing.id||uid();
  const existing=isUpdate?await getOne(type==='customer'?'customers':'projects',recordId):null;
  const now=new Date().toISOString();const record={...data,id:recordId,createdAt:existing?.createdAt||now,updatedAt:now};
  try{
    await put(type==='customer'?'customers':'projects',record);
    await logActivity(isUpdate?'UPDATE':'CREATE',type,record.id,`${isUpdate?'Updated':'Created'} ${type}: ${record.name}`);
    if(type==='customer') window.customerCache=await getAll('customers');
    closeModal();
    showToast(`${type==='customer'?'Customer':'Project'} ${isUpdate?'updated':'created'} successfully.`);
    if(currentView==='customers') await renderCustomers();
    if(currentView==='projects') await renderProjects();
    await renderDashboard();
  }catch(err){console.error(err);$('formError').textContent='Unable to save this record. Please try again.';}
}
async function deleteCustomer(id){const projects=await getAll('projects');if(projects.some(p=>p.customerId===id)){showToast('This customer has linked projects. Reassign or delete those projects first.',true);return;}const c=await getOne('customers',id);if(!c||!confirm(`Delete customer “${c.name}”? This cannot be undone.`))return;await remove('customers',id);await logActivity('DELETE','customer',id,`Deleted customer: ${c.name}`);renderCustomers();renderDashboard();showToast('Customer deleted.');}
async function deleteProject(id){const p=await getOne('projects',id);if(!p||!confirm(`Delete project “${p.name}”? This cannot be undone.`))return;await remove('projects',id);await logActivity('DELETE','project',id,`Deleted project: ${p.name}`);renderProjects();renderDashboard();showToast('Project deleted.');}

async function exportBackup(){
  const [customers,projects,settings,activityLogs]=await Promise.all([getAll('customers'),getAll('projects'),getAll('settings'),getAll('activityLogs')]);
  const backup={application:'CORELEDGER ProjectTrack',version:APP_VERSION,backupFormat:1,exportedAt:new Date().toISOString(),data:{customers,projects,settings,activityLogs}};
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`CORELEDGER_ProjectTrack_Backup_${todayISO()}.json`;a.click();URL.revokeObjectURL(url);
  await put('settings',{key:'lastBackupAt',value:new Date().toISOString()});$('lastBackup').textContent=`Last backup: ${new Date().toLocaleString()}`;showToast('Backup exported successfully.');
}
async function restoreBackup(file){
  try{const parsed=JSON.parse(await file.text());if(parsed.application!=='CORELEDGER ProjectTrack'||parsed.backupFormat!==1||!parsed.data||!Array.isArray(parsed.data.customers)||!Array.isArray(parsed.data.projects))throw new Error('Invalid backup format');
    if(!confirm(`Restore backup exported ${parsed.exportedAt?new Date(parsed.exportedAt).toLocaleString():'at an unknown time'}?\n\nThis will replace all existing local customers, projects, settings and activity logs.`))return;
    const tx=db.transaction(['customers','projects','settings','activityLogs'],'readwrite');for(const name of ['customers','projects','settings','activityLogs']){const s=tx.objectStore(name);s.clear();(parsed.data[name]||[]).forEach(item=>s.put(item));}
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});showToast('Backup restored successfully.');await refreshAll();
  }catch(err){console.error(err);showToast('Could not restore this file. Check that it is a valid ProjectTrack backup.',true);}finally{$('restoreFile').value='';}
}
async function refreshAll(){renderDashboard();if(currentView==='customers')renderCustomers();if(currentView==='projects')renderProjects();}
async function init(){
  window.customerCache=await getAll('customers');
  document.querySelectorAll('.nav-item[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.goto)));
  $('mobileMenu').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
  $('addCustomer').addEventListener('click',()=>openModal('customer'));$('addProject').addEventListener('click',async()=>{window.customerCache=await getAll('customers');if(!window.customerCache.length){showToast('Add a customer before creating a project.',true);setView('customers');return;}openModal('project');});
  $('quickAddProject').addEventListener('click',async()=>{window.customerCache=await getAll('customers');if(!window.customerCache.length){showToast('Add a customer before creating a project.',true);setView('customers');return;}openModal('project');});
  $('closeModal').addEventListener('click',closeModal);$('cancelModal').addEventListener('click',closeModal);$('modalBackdrop').addEventListener('click',e=>{if(e.target===$('modalBackdrop'))closeModal();});$('recordForm').addEventListener('submit',saveForm);
  $('customerSearch').addEventListener('input',renderCustomers);$('projectSearch').addEventListener('input',renderProjects);$('projectStatusFilter').addEventListener('change',renderProjects);
  $('customersTable').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-customer]'),del=e.target.closest('[data-delete-customer]');if(edit){const r=await getOne('customers',edit.dataset.editCustomer);openModal('customer',r);}if(del)deleteCustomer(del.dataset.deleteCustomer);});
  $('projectsTable').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-project]'),del=e.target.closest('[data-delete-project]');if(edit){const r=await getOne('projects',edit.dataset.editProject);window.customerCache=await getAll('customers');openModal('project',r);}if(del)deleteProject(del.dataset.deleteProject);});
  $('exportBackup').addEventListener('click',exportBackup);$('restoreFile').addEventListener('change',e=>{if(e.target.files?.[0])restoreBackup(e.target.files[0]);});
  const last=await getOne('settings','lastBackupAt');$('lastBackup').textContent=`Last backup: ${last?.value?new Date(last.value).toLocaleString():'Not recorded'}`;
  renderDashboard();
  if('serviceWorker' in navigator && location.protocol!=='file:'){navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service worker registration failed',err));}
}
openDatabase().then(database=>{db=database;init();}).catch(err=>{console.error(err);document.body.innerHTML='<div style="padding:40px;font-family:Arial"><h2>ProjectTrack could not start</h2><p>Your browser may not support local database storage. Please use a current version of Chrome or Edge.</p></div>';});
