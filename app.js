/* CORELEDGER ProjectTrack — Phase 1 Foundation */
const DB_NAME = 'coreledger-projecttrack';
const DB_VERSION = 3;
const APP_VERSION = '0.4.0';
const BACKUP_STORES = ['customers','projects','settings','activityLogs','importBatches','importRows','mappingProfiles'];
const IMPORT_FIELDS = {
  customers: [
    {key:'code',label:'Customer code',required:true,aliases:['customer code','debtor code','account code','code','customer id']},
    {key:'name',label:'Customer name',required:true,aliases:['customer name','debtor name','company name','name','customer']},
    {key:'contact',label:'Contact person',aliases:['contact person','contact','attention','attn']},
    {key:'phone',label:'Phone number',aliases:['phone','telephone','tel','mobile','contact number']},
    {key:'email',label:'Email address',aliases:['email','email address','e-mail']},
    {key:'registrationNo',label:'Company registration no.',aliases:['registration no','registration number','company no','company registration no']},
    {key:'address',label:'Address',aliases:['address','billing address']},
    {key:'remarks',label:'Remarks',aliases:['remarks','notes','description']}
  ],
  projects: [
    {key:'code',label:'Project code',required:true,aliases:['project code','job code','project id','job no','project no','code']},
    {key:'name',label:'Project name',required:true,aliases:['project name','job name','project description','description','name']},
    {key:'customerCode',label:'Customer code',required:true,aliases:['customer code','debtor code','account code','customer id']},
    {key:'status',label:'Project status',aliases:['project status','status'],defaultValue:'In Progress'},
    {key:'contractValue',label:'Contract value (RM)',aliases:['contract value','contract amount','project value','amount','total contract']},
    {key:'commencementDate',label:'Commencement date',aliases:['commencement date','start date','project start date']},
    {key:'completionDate',label:'Completion date',aliases:['completion date','completed date','end date','project completion date']},
    {key:'dlpMonths',label:'DLP period (months)',aliases:['dlp months','dlp period','defect liability period','defects liability period']},
    {key:'remarks',label:'Remarks',aliases:['remarks','notes','comment']}
  ]
};
let importState = {sheets:[],rows:[],headers:[],fileName:'',file:null,selected:new Set(),target:'customers',mapping:{},preview:[]};
let db;
let editing = null;
let currentView = 'dashboard';
let reminderSignature = '';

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
      if (!database.objectStoreNames.contains('importBatches')) database.createObjectStore('importBatches', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('importRows')) { const s=database.createObjectStore('importRows', { keyPath: 'id' }); s.createIndex('batchId','batchId'); }
      if (!database.objectStoreNames.contains('mappingProfiles')) database.createObjectStore('mappingProfiles', { keyPath: 'id' });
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
  $('pageName').textContent={dashboard:'Dashboard',customers:'Customers',projects:'Projects',imports:'Import Centre',settings:'Settings & Backup'}[view]||'Dashboard';
  $('sidebar').classList.remove('open');
  if(view==='dashboard') renderDashboard(); if(view==='customers') renderCustomers(); if(view==='projects') renderProjects();
}
function statusClass(status){return String(status||'').toLowerCase().replace(/\s+/g,'-');}
function emptyState(title,detail){return `<div class="empty-state"><div class="empty-icon">▤</div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(detail)}</p></div>`;}

function addYears(date, years){const d=new Date(`${date}T00:00:00`);d.setFullYear(d.getFullYear()+years);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function retentionStats(project){
  const claims=project.progressClaims||[];
  const approvedSen=claims.reduce((sum,c)=>sum+(Number(c.approvedSen)||0),0);
  const rate=Number(project.retentionRatePercent??10), cap=Number(project.retentionCapPercent??5);
  const retainedSen=Math.min(Math.round(approvedSen*rate/100),Math.round((Number(project.contractValueSen)||0)*cap/100));
  const retentionPaidSen=(project.retentionPayments||[]).reduce((sum,p)=>sum+(Number(p.amountSen)||0),0);
  const requestedOutstandingSen=(project.retentionRequests||[]).reduce((sum,r)=>sum+Math.max(0,(Number(r.requestedSen)||0)-(Number(r.receivedSen)||0)),0);
  const firstClaim=claims.filter(c=>c.claimDate).sort((a,b)=>a.claimDate.localeCompare(b.claimDate))[0];
  const twoYearDate=firstClaim?addYears(firstClaim.claimDate,2):'';
  const handedOver=Boolean(project.handoverDate&&project.handoverDate<=todayISO());
  const eligibleTotal=handedOver?retainedSen:(twoYearDate&&twoYearDate<=todayISO()?Math.floor(retainedSen/2):0);
  return {claims,approvedSen,retainedSen,retentionPaidSen,requestedOutstandingSen,balanceSen:Math.max(0,retainedSen-retentionPaidSen),eligibleTotalSen:eligibleTotal,eligibleSen:Math.max(0,eligibleTotal-retentionPaidSen-requestedOutstandingSen),firstClaim,twoYearDate,handedOver};
}
function projectState(project){const s=retentionStats(project);if(s.requestedOutstandingSen)return{label:'Retention requested · awaiting payment',className:'awarded'};if(s.handedOver)return s.balanceSen?{label:'Handed over · retention due',className:'in-progress'}:{label:'Handed over',className:'completed'};if(s.eligibleTotalSen>0)return{label:'2-year retention due',className:'dlp-period'};return{label:project.status,className:statusClass(project.status)};}

async function renderDashboard(){
  const [customers,projects]=await Promise.all([getAll('customers'),getAll('projects')]);
  $('statCustomers').textContent=customers.length;$('statProjects').textContent=projects.length;
  $('statActive').textContent=projects.filter(p=>['Awarded','In Progress'].includes(p.status)).length;
  $('statValue').textContent=money(projects.reduce((sum,p)=>sum+(Number(p.contractValueSen)||0),0));
  const sorted=projects.sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt)).slice(0,5);
  if(!sorted.length){$('recentProjects').innerHTML=emptyState('No projects yet','Add your first project to get started.');}
  else {$('recentProjects').innerHTML=`<table class="data-table"><thead><tr><th>Project</th><th>Customer</th><th>Status</th><th>Contract value</th></tr></thead><tbody>${sorted.map(p=>{const c=customers.find(x=>x.id===p.customerId),ps=projectState(p);return `<tr><td class="primary-cell">${escapeHtml(p.name)}<span class="secondary-cell">${escapeHtml(p.code)}</span></td><td>${escapeHtml(c?.name||'Unknown customer')}</td><td><span class="status ${ps.className}">${escapeHtml(ps.label)}</span></td><td>${money(p.contractValueSen)}</td></tr>`}).join('')}</tbody></table>`;}
  const due=projects.map(p=>({p,s:retentionStats(p)})).filter(x=>x.s.eligibleSen>0||x.s.requestedOutstandingSen>0).sort((a,b)=>b.s.eligibleSen-a.s.eligibleSen);
  $('retentionAlerts').innerHTML=due.length?`<div class="retention-alert-list">${due.map(({p,s})=>`<div class="retention-alert-row"><div><strong>${escapeHtml(p.name)}</strong><small>${s.requestedOutstandingSen?`Request sent · awaiting ${money(s.requestedOutstandingSen)}`:s.handedOver?'Project handed over':`First claim is 2 years old · ${dateDisplay(s.firstClaim.claimDate)}`}</small></div><b>${s.eligibleSen?money(s.eligibleSen):'Awaiting payment'}</b><button class="mini-btn" data-retention-detail="${p.id}">Open</button></div>`).join('')}</div>`:emptyState('No retention due yet','Eligible retention will appear here after project handover or when the first progress claim reaches two years.');
  const reminderKey=due.filter(x=>x.s.eligibleSen>0).map(x=>`${x.p.id}:${x.s.eligibleSen}`).join('|');if(!reminderKey)reminderSignature='';else if(reminderKey!==reminderSignature){reminderSignature=reminderKey;showToast(`${due.filter(x=>x.s.eligibleSen>0).length} project(s) have retention ready to request.`);}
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
  $('projectsTable').innerHTML=rows.length?`<table class="data-table"><thead><tr><th>Project</th><th>Customer</th><th>Status</th><th>Contract value</th><th>Approved claims</th><th>Retention due</th><th>Actions</th></tr></thead><tbody>${rows.map(p=>{const c=customers.find(x=>x.id===p.customerId),s=retentionStats(p),ps=projectState(p);return `<tr><td class="primary-cell">${escapeHtml(p.name)}<span class="secondary-cell">${escapeHtml(p.code)}</span></td><td>${escapeHtml(c?.name||'Unknown customer')}</td><td><span class="status ${ps.className}">${escapeHtml(ps.label)}</span></td><td>${money(p.contractValueSen)}</td><td>${money(s.approvedSen)}</td><td>${money(s.eligibleSen)}</td><td><div class="row-actions"><button class="mini-btn" data-retention-detail="${p.id}">Open</button><button class="mini-btn" data-edit-project="${p.id}">Edit</button><button class="mini-btn" data-delete-project="${p.id}">Delete</button></div></td></tr>`}).join('')}</tbody></table>`:emptyState(q||status?'No matching projects':'No projects yet',q||status?'Try changing your search or filter.':'Create your first project and link it to a customer.');
}

function openModal(type,record=null){
  editing={type,id:record?.id||null};$('formError').textContent='';$('recordForm').dataset.type=type;
  const isCustomer=type==='customer';$('modalEyebrow').textContent=isCustomer?'CUSTOMER RECORD':'PROJECT RECORD';$('modalTitle').textContent=`${record?'Edit':'Add'} ${isCustomer?'customer':'project'}`;
  const fields=isCustomer?[
    ['code','Customer code','text',record?.code||'','e.g. CUST-001',true],['name','Customer name','text',record?.name||'','Registered company name',true],['contact','Contact person','text',record?.contact||'','',false],['phone','Phone number','tel',record?.phone||'','',false],['email','Email address','email',record?.email||'','',false],['registrationNo','Company registration no.','text',record?.registrationNo||'','',false],['address','Address','textarea',record?.address||'','',false],['remarks','Remarks','textarea',record?.remarks||'','Internal notes',false]
  ]:[
    ['code','Project code','text',record?.code||'','e.g. PRJ-001',true],['name','Project name','text',record?.name||'','Project / contract name',true],['customerId','Customer','select',record?.customerId||'','',true],['status','Project status','select',record?.status||'In Progress','',true],['contractValue','Contract value (RM)','number',record?((record.contractValueSen||0)/100).toFixed(2):'0.00','0.00',false],['commencementDate','Commencement date','date',record?.commencementDate||'','',false],['completionDate','Completion date','date',record?.completionDate||'','',false],['handoverDate','Handover date (keys handed over)','date',record?.handoverDate||'','',false],['retentionRatePercent','Retention withheld per approved claim (%)','number',record?.retentionRatePercent??10,'10',false],['retentionCapPercent','Retention cap (% of contract value)','number',record?.retentionCapPercent??5,'5',false],['dlpMonths','Defect period (optional months)','number',record?.dlpMonths??24,'e.g. 24',false],['remarks','Remarks','textarea',record?.remarks||'','Internal notes',false]
  ];
  const customerOptions=type==='project'?null:null;
  $('modalFields').innerHTML=fields.map(([name,label,inputType,value,placeholder,required])=>{
    let control='';if(inputType==='select'&&name==='customerId'){control=`<select id="field-${name}" ${required?'required':''}><option value="">Select customer</option>${window.customerCache.map(c=>`<option value="${c.id}" ${value===c.id?'selected':''}>${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`).join('')}</select>`;}
    else if(inputType==='select'&&name==='status'){control=`<select id="field-${name}" required>${['Quotation','Awarded','In Progress','Completed','DLP Period','Closed'].map(s=>`<option ${value===s?'selected':''}>${s}</option>`).join('')}</select>`;}
    else if(inputType==='textarea'){control=`<textarea id="field-${name}" placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>`;}
    else {control=`<input id="field-${name}" type="${inputType}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" ${required?'required':''} ${inputType==='number'?'min="0" step="0.01"':''}>`;}
    const full=['address','remarks'].includes(name);return `<div class="field ${full?'full':''}"><label for="field-${name}">${label}${required?' *':''}</label>${control}${name==='retentionRatePercent'||name==='retentionCapPercent'?'<small class="field-hint">Default: 10% withheld; total cap: 5% of contract value.</small>':''}</div>`;
  }).join('');
  $('modalBackdrop').classList.add('open');$('modalBackdrop').setAttribute('aria-hidden','false');setTimeout(()=>$('modalFields').querySelector('input,select,textarea')?.focus(),30);
}
function closeModal(){$('modalBackdrop').classList.remove('open');$('modalBackdrop').setAttribute('aria-hidden','true');editing=null;}
async function saveForm(event){
  event.preventDefault();const type=editing.type;const names=type==='customer'?['code','name','contact','phone','email','registrationNo','address','remarks']:['code','name','customerId','status','contractValue','commencementDate','completionDate','dlpMonths','remarks'];
  const data={};names.forEach(n=>{const el=$(`field-${n}`);data[n]=el?el.value.trim():'';});if(type==='project'){data.handoverDate=$('field-handoverDate')?.value||'';data.retentionRatePercent=Number($('field-retentionRatePercent')?.value??10);data.retentionCapPercent=Number($('field-retentionCapPercent')?.value??5);}
  if(!data.code||!data.name){$('formError').textContent='Please complete all required fields.';return;}
  if(type==='project'&&!data.customerId){$('formError').textContent='Please select a customer for this project.';return;}
  if(type==='project'&&(data.retentionRatePercent<0||data.retentionRatePercent>100||data.retentionCapPercent<0||data.retentionCapPercent>100)){$('formError').textContent='Retention rate and cap must be between 0 and 100 percent.';return;}
  if(type==='project'&&data.completionDate&&data.commencementDate&&data.completionDate<data.commencementDate){$('formError').textContent='Completion date cannot be earlier than commencement date.';return;}
  const all=await getAll(type==='customer'?'customers':'projects');if(all.some(x=>x.code.toLowerCase()===data.code.toLowerCase()&&x.id!==editing.id)){$('formError').textContent='This code is already in use. Please enter a unique code.';return;}
  if(type==='project'){data.contractValueSen=Math.round((Number(data.contractValue)||0)*100);delete data.contractValue;data.dlpMonths=data.dlpMonths===''?null:Number(data.dlpMonths);}
  const isUpdate=Boolean(editing.id);const recordId=editing.id||uid();
  const existing=isUpdate?await getOne(type==='customer'?'customers':'projects',recordId):null;
  const now=new Date().toISOString();const record={...existing,...data,id:recordId,retentionRatePercent:type==='project'?(data.retentionRatePercent??existing?.retentionRatePercent??10):undefined,retentionCapPercent:type==='project'?(data.retentionCapPercent??existing?.retentionCapPercent??5):undefined,progressClaims:type==='project'?(existing?.progressClaims||[]):undefined,retentionPayments:type==='project'?(existing?.retentionPayments||[]):undefined,createdAt:existing?.createdAt||now,updatedAt:now};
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

function closeLedger(){ $('ledgerBackdrop').classList.remove('open'); $('ledgerBackdrop').setAttribute('aria-hidden','true'); }
async function showProjectLedger(id){
  const p=await getOne('projects',id);if(!p)return;
  const customer=await getOne('customers',p.customerId)||{};const s=retentionStats(p);const dueDate=dateDisplay(s.twoYearDate);
  $('ledgerTitle').textContent=p.name;$('ledgerBackdrop').classList.add('open');$('ledgerBackdrop').setAttribute('aria-hidden','false');
  $('ledgerBody').innerHTML=`<div class="ledger-summary"><div><small>Customer</small><strong>${escapeHtml(customer.name||'Unknown customer')}</strong></div><div><small>Contract value</small><strong>${money(p.contractValueSen)}</strong></div><div><small>Approved claims total</small><strong>${money(s.approvedSen)}</strong></div><div><small>Retention accrued</small><strong>${money(s.retainedSen)}</strong></div><div><small>Retention received</small><strong>${money(s.retentionPaidSen)}</strong></div><div><small>Outstanding retention</small><strong>${money(s.balanceSen)}</strong></div><div><small>Available to request</small><strong>${money(s.eligibleSen)}</strong></div><div><small>Request awaiting payment</small><strong>${money(s.requestedOutstandingSen)}</strong></div><div><small>Handover date</small><strong>${dateDisplay(p.handoverDate)}</strong></div></div><div class="ledger-actions"><button class="btn btn-secondary" data-letter="${p.id}" ${s.eligibleSen<=0?'disabled':''}>Generate retention letter</button><button class="btn btn-ghost" data-ledger-edit="${p.id}">Edit project</button></div><h3 class="ledger-section-title">Progress claims</h3>${s.claims.length?s.claims.slice().sort((a,b)=>(b.claimDate||'').localeCompare(a.claimDate||'')).map(c=>{const received=(c.payments||[]).reduce((n,x)=>n+(Number(x.amountSen)||0),0);return `<article class="claim-entry"><div class="claim-entry-head"><div><strong>${escapeHtml(c.reference||'Progress Claim')}</strong><small>Claim date ${dateDisplay(c.claimDate)} · Approved ${money(c.approvedSen)}</small></div><button class="mini-btn" data-pay-claim="${c.id}">Record receipt</button></div><div class="claim-entry-meta"><span>Claimed ${money(c.claimedSen)}</span><span>Received ${money(received)}</span>${c.notes?`<span>${escapeHtml(c.notes)}</span>`:''}</div>${(c.payments||[]).length?`<div class="claim-entry-meta">${c.payments.map(x=>`<span>Received ${dateDisplay(x.date)} · ${money(x.amountSen)}</span>`).join('')}</div>`:''}</article>`}).join(''):'<div class="ledger-empty">No progress claims recorded.</div>'}<details class="ledger-add"><summary>＋ Add progress claim</summary><form class="ledger-form" id="claimEntryForm"><label>Claim reference / description<input name="reference" placeholder="Claim 01 or Variation 01"></label><label>Claim date<input name="claimDate" type="date" value="${todayISO()}" required></label><label>Claimed amount (RM)<input name="claimed" type="number" min="0" step="0.01" value="0"></label><label>Approved amount (RM)<input name="approved" type="number" min="0" step="0.01" value="0" required></label><label class="full">Notes<input name="notes" placeholder="Optional work order / variation note"></label><button class="btn btn-primary" type="submit">Save progress claim</button></form></details>${s.eligibleSen>0||s.requestedOutstandingSen>0?`<details class="ledger-add"><summary>＋ Record retention payment</summary><form class="ledger-form" id="retentionPaymentForm"><label>Amount received (RM)<input name="amount" type="number" min="0.01" max="${(s.balanceSen/100).toFixed(2)}" step="0.01" value="${(Math.min(s.balanceSen,s.requestedOutstandingSen||s.eligibleSen)/100).toFixed(2)}" required></label><label>Received date<input name="date" type="date" value="${todayISO()}" required></label><button class="btn btn-primary" type="submit">Save retention receipt</button></form></details>`:''}${(p.retentionRequests||[]).length?`<h3 class="ledger-section-title">Retention requests</h3><div class="claim-stack">${p.retentionRequests.map(r=>`<article class="claim-entry"><div class="claim-entry-head"><div><strong>Request sent ${dateDisplay(r.requestDate)}</strong><small>Requested ${money(r.requestedSen)} · Received ${money(r.receivedSen||0)}</small></div><span class="status ${(r.receivedSen||0)>=r.requestedSen?'completed':'awarded'}">${(r.receivedSen||0)>=r.requestedSen?'Paid':'Awaiting payment'}</span></div></article>`).join('')}</div>`:''}${(p.retentionPayments||[]).length?`<h3 class="ledger-section-title">Retention receipts</h3><div class="claim-entry-meta">${p.retentionPayments.map(x=>`<span>${dateDisplay(x.date)} · ${money(x.amountSen)}</span>`).join('')}</div>`:''}`;
  $('claimEntryForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);p.progressClaims=p.progressClaims||[];p.progressClaims.push({id:uid(),reference:String(f.get('reference')).trim(),claimDate:f.get('claimDate'),claimedSen:Math.round(Number(f.get('claimed')||0)*100),approvedSen:Math.round(Number(f.get('approved')||0)*100),notes:String(f.get('notes')).trim(),payments:[]});p.updatedAt=new Date().toISOString();await put('projects',p);await logActivity('CREATE','progressClaim',p.id,`Added progress claim to ${p.name}`);showToast('Progress claim saved.');await showProjectLedger(id);await renderDashboard();if(currentView==='projects')await renderProjects();});
  $('retentionPaymentForm')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const amountSen=Math.round(Number(f.get('amount'))*100);if(amountSen>s.balanceSen){showToast('Receipt cannot be greater than outstanding retention.',true);return;}p.retentionPayments=p.retentionPayments||[];p.retentionPayments.push({id:uid(),amountSen,date:f.get('date')});let remaining=amountSen;for(const request of (p.retentionRequests||[]).sort((a,b)=>(a.requestDate||'').localeCompare(b.requestDate||''))){const pending=Math.max(0,request.requestedSen-(request.receivedSen||0));const allocated=Math.min(remaining,pending);request.receivedSen=(request.receivedSen||0)+allocated;remaining-=allocated;if(!remaining)break;}p.updatedAt=new Date().toISOString();await put('projects',p);await logActivity('CREATE','retentionPayment',p.id,`Recorded retention receipt for ${p.name}`);showToast('Retention receipt saved.');await showProjectLedger(id);await renderDashboard();if(currentView==='projects')await renderProjects();});
  $('ledgerBody').querySelectorAll('[data-pay-claim]').forEach(button=>button.addEventListener('click',()=>openClaimReceipt(id,button.dataset.payClaim)));
}
async function openClaimReceipt(projectId,claimId){const p=await getOne('projects',projectId);const claim=(p?.progressClaims||[]).find(c=>c.id===claimId);if(!p||!claim)return;const received=(claim.payments||[]).reduce((n,x)=>n+(Number(x.amountSen)||0),0),remaining=Math.max(0,claim.approvedSen-received);if(!remaining){showToast('This approved claim is already fully received.',true);return;}
  $('ledgerBody').innerHTML=`<button class="text-btn" id="returnToLedger">← Back to project</button><h3 class="ledger-section-title">Record claim receipt · ${escapeHtml(claim.reference||'Progress Claim')}</h3><p class="setting-meta">Approved amount remaining: ${money(remaining)}</p><form class="ledger-form" id="claimReceiptForm"><label>Amount received (RM)<input name="amount" type="number" min="0.01" max="${(remaining/100).toFixed(2)}" step="0.01" value="${(remaining/100).toFixed(2)}" required></label><label>Received date<input name="date" type="date" value="${todayISO()}" required></label><button class="btn btn-primary" type="submit">Save receipt</button></form>`;
  $('returnToLedger').onclick=()=>showProjectLedger(projectId);$('claimReceiptForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),amountSen=Math.round(Number(f.get('amount'))*100);if(amountSen>remaining){showToast('Receipt cannot exceed the remaining approved amount.',true);return;}claim.payments=claim.payments||[];claim.payments.push({id:uid(),amountSen,date:f.get('date')});p.updatedAt=new Date().toISOString();await put('projects',p);await logActivity('CREATE','claimReceipt',projectId,`Recorded payment for ${claim.reference||'Progress Claim'}`);showToast('Claim receipt saved.');await showProjectLedger(projectId);await renderDashboard();if(currentView==='projects')await renderProjects();};
}
async function markRetentionRequest(id){const p=await getOne('projects',id);if(!p)return;const s=retentionStats(p);if(!s.eligibleSen){showToast('There is no unrequested retention to record.',true);await showProjectLedger(id);return;}p.retentionRequests=p.retentionRequests||[];p.retentionRequests.push({id:uid(),requestedSen:s.eligibleSen,receivedSen:0,requestDate:todayISO()});p.updatedAt=new Date().toISOString();await put('projects',p);await logActivity('CREATE','retentionRequest',p.id,`Marked ${money(s.eligibleSen)} retention request as sent for ${p.name}`);showToast('Retention request marked as sent.');await showProjectLedger(id);await renderDashboard();if(currentView==='projects')await renderProjects();}
async function showRetentionLetter(id){const p=await getOne('projects',id);if(!p)return;const s=retentionStats(p);if(!s.eligibleSen){showToast('This project has no retention currently due.',true);return;}const c=await getOne('customers',p.customerId)||{};const sender=(await getOne('settings','letterSender'))?.value||{};const paragraphs=s.handedOver?`The project was handed over on ${dateDisplay(p.handoverDate)}. We kindly request release of the outstanding retention sum.`:`The first progress claim was submitted on ${dateDisplay(s.firstClaim?.claimDate)}, and two years have elapsed. We kindly request release of 50% of the accumulated retention sum.`;
  const senderAddress=sender.address?`<br>${escapeHtml(sender.address).replace(/\n/g,'<br>')}`:'';const senderContact=[sender.phone,sender.email].filter(Boolean).map(escapeHtml).join(' · ');
  $('ledgerTitle').textContent='Retention request letter';$('ledgerBody').innerHTML=`<article class="letter-page"><div class="sender">${escapeHtml(sender.companyName||'[Your company name]')}</div><p>${senderAddress?senderAddress.slice(4):''}${senderContact?`<br>${senderContact}`:''}</p><p>${escapeHtml(c.name||'[Customer name]')}<br>${escapeHtml(c.address||'[Customer address]').replace(/\n/g,'<br>')}<br>${escapeHtml(c.contact||'')}</p><p>${dateDisplay(todayISO())}</p><p>Dear ${escapeHtml(c.contact||'Sir / Madam')},</p><h3>REQUEST FOR RELEASE OF RETENTION SUM</h3><p><strong>Project:</strong> ${escapeHtml(p.name)}<br><strong>Project reference:</strong> ${escapeHtml(p.code)}</p><p>We refer to the above project and kindly request payment of the outstanding retention sum of <strong>${money(s.eligibleSen)}</strong>.</p><p>${paragraphs}</p><p>Please arrange payment at your earliest convenience. Should you require further information, please contact us.</p><p>Thank you.</p><p>Yours faithfully,</p><br><br><p>____________________________<br>${escapeHtml(sender.signatory||'Authorised Signatory')}</p></article><div class="letter-actions"><button class="btn btn-ghost" id="backToProject">Back to project</button><button class="btn btn-secondary" id="markRetentionSent">Mark as sent</button><button class="btn btn-primary" id="printRetentionLetter">Print / Save as PDF</button></div>`;
  $('backToProject').onclick=()=>showProjectLedger(id);$('markRetentionSent').onclick=()=>markRetentionRequest(id);$('printRetentionLetter').onclick=()=>window.print();
}

async function exportBackup(){
  const data={}; await Promise.all(BACKUP_STORES.map(async name=>{data[name]=await getAll(name);}));
  const backup={application:'CORELEDGER ProjectTrack',version:APP_VERSION,backupFormat:3,exportedAt:new Date().toISOString(),data};
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`CORELEDGER_ProjectTrack_Backup_${todayISO()}.json`;a.click();URL.revokeObjectURL(url);
  await put('settings',{key:'lastBackupAt',value:new Date().toISOString()});$('lastBackup').textContent=`Last backup: ${new Date().toLocaleString()}`;showToast('Backup exported successfully.');
}
async function restoreBackup(file){
  try{const parsed=JSON.parse(await file.text());if(parsed.application!=='CORELEDGER ProjectTrack'||![1,2,3].includes(parsed.backupFormat)||!parsed.data||!Array.isArray(parsed.data.customers)||!Array.isArray(parsed.data.projects))throw new Error('Invalid backup format');
    if(!confirm(`Restore backup exported ${parsed.exportedAt?new Date(parsed.exportedAt).toLocaleString():'at an unknown time'}?\n\nThis will replace all existing local records, import history and mapping profiles.`))return;
    const tx=db.transaction(BACKUP_STORES,'readwrite');for(const name of BACKUP_STORES){const s=tx.objectStore(name);s.clear();(parsed.data[name]||[]).forEach(item=>s.put(item));}
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});showToast('Backup restored successfully.');await refreshAll();
  }catch(err){console.error(err);showToast('Could not restore this file. Check that it is a valid ProjectTrack backup.',true);}finally{$('restoreFile').value='';}
}
function importHeaderKey(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function guessImportMapping(target,headers){
  const mapping={}; for(const field of IMPORT_FIELDS[target]){const aliases=[field.label,...(field.aliases||[])].map(importHeaderKey);let idx=headers.findIndex(h=>aliases.includes(importHeaderKey(h)));if(idx<0)idx=headers.findIndex(h=>aliases.some(a=>a&&importHeaderKey(h).includes(a)));mapping[field.key]=idx<0?'':String(idx);} return mapping;
}
function importHeaderRow(sheet){const rows=sheet.rows||[];const requested=Math.max(1,Number($('importHeaderRow').value)||1)-1;const firstNonEmpty=rows.findIndex(r=>r.some(v=>String(v??'').trim()!==''));const idx=requested<rows.length&&rows[requested].some(v=>String(v??'').trim()!=='')?requested:firstNonEmpty;return idx<0?{index:-1,headers:[],data:[]}: {index:idx,headers:rows[idx].map((v,i)=>String(v??'').trim()||`Column ${i+1}`),data:rows.slice(idx+1).map((r,i)=>({values:r,sourceRow:idx+i+2})).filter(x=>x.values.some(v=>String(v??'').trim()!==''))};}
function renderMappingFields(){
  const target=$('importTarget').value; const fields=IMPORT_FIELDS[target];
  if(!importState.headers.length){$('mappingFields').innerHTML='<div class="import-placeholder">Upload a file to view its column headings.</div>';return;}
  $('mappingFields').innerHTML=fields.map(f=>`<div class="mapping-item"><label for="map-${f.key}">${escapeHtml(f.label)} ${f.required?'<span>*</span>':''}</label><select id="map-${f.key}" data-map-field="${f.key}"><option value="">— Not mapped —</option>${importState.headers.map((h,i)=>`<option value="${i}" ${String(importState.mapping[f.key]??'')===String(i)?'selected':''}>${escapeHtml(h)} (Column ${i+1})</option>`).join('')}</select></div>`).join('');
  $('mappingFields').querySelectorAll('[data-map-field]').forEach(el=>el.addEventListener('change',()=>{importState.mapping[el.dataset.mapField]=el.value;buildImportPreview();}));
}
function parseImportAmount(value){if(value===null||value===undefined||String(value).trim()==='')return null;let s=String(value).trim().replace(/RM/ig,'').replace(/,/g,'').replace(/\s/g,'');let negative=false;if(/^\(.*\)$/.test(s)){negative=true;s=s.slice(1,-1);}const n=Number(s);if(!Number.isFinite(n))return NaN;return Math.round((negative?-n:n)*100);}
function mappedValue(row,key){const idx=importState.mapping[key];return idx===''||idx===undefined? '':String(row.values[Number(idx)]??'').trim();}
async function buildImportPreview(){
  if(!importState.rows.length){$('importPreview').innerHTML='<div class="import-placeholder">Your import preview will appear here.</div>';return;}
  const target=$('importTarget').value, fields=IMPORT_FIELDS[target], existing=await getAll(target), byCode=new Map(existing.map(r=>[String(r.code).toLowerCase(),r]));
  const customers=target==='projects'?await getAll('customers'):[]; const customerByCode=new Map(customers.map(c=>[String(c.code).toLowerCase(),c])); const seen=new Set();
  const behaviour=$('importBehaviour').value; const preview=[];
  for(const source of importState.rows){
    const data={};fields.forEach(f=>{data[f.key]=mappedValue(source,f.key);});
    const code=String(data.code||'').trim(), name=String(data.name||'').trim();let issues=[];
    if(!code)issues.push('Missing required code');if(!name)issues.push('Missing required name');
    const normalized=code.toLowerCase();if(normalized&&seen.has(normalized))issues.push('Duplicate code within this file');if(normalized)seen.add(normalized);
    let customer=null;if(target==='projects'){
      if(data.status&&!['Quotation','Awarded','In Progress','Completed','DLP Period','Closed'].includes(data.status))issues.push('Unrecognised project status');
      if(!data.customerCode)issues.push('Missing customer code');else {customer=customerByCode.get(data.customerCode.toLowerCase());if(!customer)issues.push(`Customer not found: ${data.customerCode}`);}
      if(data.contractValue!==''&&(Number.isNaN(parseImportAmount(data.contractValue))||parseImportAmount(data.contractValue)<0))issues.push('Invalid contract value (must be zero or more)');
      if(data.dlpMonths!==''&&(!Number.isFinite(Number(data.dlpMonths))||Number(data.dlpMonths)<0))issues.push('Invalid DLP months');
      for(const key of ['commencementDate','completionDate'])if(data[key]&& !ExcelImportEngine.normalizeDate(data[key]))issues.push(`Invalid ${key==='commencementDate'?'commencement':'completion'} date`);
      const start=ExcelImportEngine.normalizeDate(data.commencementDate),end=ExcelImportEngine.normalizeDate(data.completionDate);if(start&&end&&end<start)issues.push('Completion date is before commencement date');
    }
    const match=normalized?byCode.get(normalized):null;let status='new';if(match){status=behaviour==='update'?'update':'skip';if(status==='skip')issues.push('Code already exists — will be skipped');}
    if(issues.some(x=>x.startsWith('Missing')||x.startsWith('Duplicate code within')||x.startsWith('Customer not found')||x.startsWith('Invalid')||x.startsWith('Completion date')))status='invalid';
    preview.push({...source,data,customer,match,status,issues});
  }
  importState.preview=preview;
  const eligible=preview.filter(r=>['new','update'].includes(r.status));
  const scope=$('importScope').value;
  importState.selected=new Set((scope==='single'?eligible.slice(0,1):eligible).map(r=>r.sourceRow));
  renderImportPreview();
}
function renderImportPreview(){
  const rows=importState.preview, target=$('importTarget').value;const counts={new:rows.filter(r=>r.status==='new').length,update:rows.filter(r=>r.status==='update').length,skip:rows.filter(r=>r.status==='skip').length,invalid:rows.filter(r=>r.status==='invalid').length};
  $('previewSummary').textContent=`${rows.length} rows · ${counts.new} new · ${counts.update} update · ${counts.skip} skip · ${counts.invalid} invalid`;
  $('importSelectionInfo').textContent=`${importState.selected.size} row(s) selected for import.`;
  $('confirmImport').disabled=importState.selected.size===0;
  if(!rows.length){$('importPreview').innerHTML='<div class="import-placeholder">No data rows found in this worksheet.</div>';return;}
  $('importPreview').innerHTML=`<div class="import-counts"><span><strong>${counts.new}</strong> New</span><span><strong>${counts.update}</strong> Update</span><span><strong>${counts.skip}</strong> Skip</span><span><strong>${counts.invalid}</strong> Invalid</span></div><table class="preview-table"><thead><tr><th>Select</th><th>Excel row</th><th>Code</th><th>Name</th>${target==='projects'?'<th>Customer</th><th>Contract value</th>':''}<th>Result</th><th>Validation</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r.status==='invalid'?'invalid':''}"><td><input type="checkbox" data-import-row="${r.sourceRow}" ${importState.selected.has(r.sourceRow)?'checked':''} ${!['new','update'].includes(r.status)?'disabled':''} aria-label="Select Excel row ${r.sourceRow}"></td><td>${r.sourceRow}</td><td>${escapeHtml(r.data.code||'—')}</td><td>${escapeHtml(r.data.name||'—')}</td>${target==='projects'?`<td>${escapeHtml(r.data.customerCode||'—')}</td><td>${escapeHtml(r.data.contractValue||'—')}</td>`:''}<td><span class="import-status ${r.status}">${r.status.toUpperCase()}</span></td><td>${r.issues.length?`<ul class="import-error-list">${r.issues.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul>`:'Ready to import'}</td></tr>`).join('')}</tbody></table>`;
  $('importPreview').querySelectorAll('[data-import-row]').forEach(el=>el.addEventListener('change',()=>{const id=Number(el.dataset.importRow);if(el.checked)importState.selected.add(id);else importState.selected.delete(id);if($('importScope').value==='single'&&el.checked){importState.selected=new Set([id]);renderImportPreview();}else{$('importSelectionInfo').textContent=`${importState.selected.size} row(s) selected for import.`;$('confirmImport').disabled=importState.selected.size===0;}}));
}
async function loadImportSheet(index){
  const sheet=importState.sheets[Number(index)];if(!sheet)return;const parsed=importHeaderRow(sheet);importState.headers=parsed.headers;importState.rows=parsed.data;importState.selected.clear();
  const target=$('importTarget').value;const profileId=`${target}:${parsed.headers.map(importHeaderKey).join('|')}`;const profile=await getOne('mappingProfiles',profileId);
  importState.mapping=profile?.mapping||guessImportMapping(target,parsed.headers);renderMappingFields();$('saveMapping').disabled=!parsed.headers.length;$('refreshPreview').disabled=!parsed.headers.length;
  $('importFileInfo').textContent=`${importState.fileName} · ${sheet.name} · ${parsed.data.length} data row(s) · Header row ${parsed.index+1}`;
  $('importFileInfo').className='import-file-info success';await buildImportPreview();
}
async function handleImportFile(file){
  importState={...importState,sheets:[],rows:[],headers:[],fileName:file.name,file,selected:new Set(),mapping:{},preview:[]};
  $('importFileInfo').className='import-file-info';$('importFileInfo').textContent='Reading file locally…';$('mappingFields').innerHTML='<div class="import-placeholder">Reading worksheet headings…</div>';$('importPreview').innerHTML='<div class="import-placeholder">Preparing preview…</div>';
  try{importState.sheets=await ExcelImportEngine.readFile(file);if(!importState.sheets.length)throw new Error('No worksheets were found in this file.');$('importSheet').innerHTML=importState.sheets.map((s,i)=>`<option value="${i}">${escapeHtml(s.name)}</option>`).join('');$('importSheet').disabled=importState.sheets.length<2;await loadImportSheet(0);showToast('File read successfully. Review the column mapping before importing.');}
  catch(err){console.error(err);$('importFileInfo').className='import-file-info error';$('importFileInfo').textContent=err.message||'Unable to read this file.';$('mappingFields').innerHTML='<div class="import-placeholder">Unable to read the file.</div>';$('importPreview').innerHTML='<div class="import-placeholder">Fix the file issue and upload again.</div>';showToast(err.message||'Unable to read file.',true);}
}
async function saveMappingProfile(){
  if(!importState.headers.length)return;const target=$('importTarget').value;const id=`${target}:${importState.headers.map(importHeaderKey).join('|')}`;await put('mappingProfiles',{id,target,headers:importState.headers,mapping:{...importState.mapping},updatedAt:new Date().toISOString()});showToast('Mapping profile saved.');
}
async function confirmImport(){
  const target=$('importTarget').value, selected=importState.preview.filter(r=>importState.selected.has(r.sourceRow));if(!selected.length)return;
  if(!confirm(`Import ${selected.length} ${target==='customers'?'customer':'project'} record(s) from ${importState.fileName}?`))return;
  const existing=await getAll(target), byCode=new Map(existing.map(r=>[String(r.code).toLowerCase(),r]));const now=new Date().toISOString();const records=[],rowLogs=[];let created=0,updated=0;
  for(const row of selected){
    const d=row.data;let record;
    if(target==='customers'){
      const fields=['code','name','contact','phone','email','registrationNo','address','remarks'];const payload={};fields.forEach(k=>{if(d[k]!==undefined&&d[k]!== '')payload[k]=d[k];});const match=byCode.get(d.code.toLowerCase());record=match?{...match,...payload,updatedAt:now}:{...payload,id:uid(),createdAt:now,updatedAt:now};if(match)updated++;else created++;
    }else{
      const match=byCode.get(d.code.toLowerCase());const payload={code:d.code,name:d.name,customerId:row.customer.id};if(d.status!=='')payload.status=d.status;else if(!match)payload.status='In Progress';
      if(d.contractValue!=='')payload.contractValueSen=parseImportAmount(d.contractValue);
      if(d.commencementDate!=='')payload.commencementDate=ExcelImportEngine.normalizeDate(d.commencementDate);
      if(d.completionDate!=='')payload.completionDate=ExcelImportEngine.normalizeDate(d.completionDate);
      if(d.dlpMonths!=='')payload.dlpMonths=Number(d.dlpMonths);
      if(d.remarks!=='')payload.remarks=d.remarks;
      record=match?{...match,...payload,updatedAt:now}:{...payload,id:uid(),createdAt:now,updatedAt:now};if(match)updated++;else created++;
    }
    records.push(record);rowLogs.push({id:uid(),sourceRow:row.sourceRow,entity:target,entityCode:d.code,result:byCode.has(d.code.toLowerCase())?'UPDATED':'IMPORTED',message:byCode.has(d.code.toLowerCase())?'Existing record updated':'New record created',sourceData:row.values,createdAt:now});byCode.set(d.code.toLowerCase(),record);
  }
  const batchId=uid();const batch={id:batchId,fileName:importState.fileName,target,worksheet:$('importSheet').selectedOptions[0]?.textContent||'',scope:$('importScope').value,behaviour:$('importBehaviour').value,totalRows:importState.preview.length,selectedRows:selected.length,created,updated,skipped:importState.preview.filter(r=>r.status==='skip').length,invalid:importState.preview.filter(r=>r.status==='invalid').length,importedAt:now};
  try{
    const tx=db.transaction([target,'importBatches','importRows','activityLogs'],'readwrite');const recordStore=tx.objectStore(target);records.forEach(r=>recordStore.put(r));tx.objectStore('importBatches').put(batch);rowLogs.forEach(r=>{r.batchId=batchId;tx.objectStore('importRows').put(r);});tx.objectStore('activityLogs').put({id:uid(),action:'IMPORT',entity:target,entityId:batchId,description:`Imported ${created} new and updated ${updated} ${target} from ${importState.fileName}`,createdAt:now});
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
    if(target==='customers')window.customerCache=await getAll('customers');await refreshAll();await renderImportHistory();showToast(`Import complete: ${created} created, ${updated} updated.`);
    importState.selected.clear();await buildImportPreview();
  }catch(err){console.error(err);showToast(`Import failed: ${err.message||'Database error'}`,true);}
}
async function renderImportHistory(){
  const batches=(await getAll('importBatches')).sort((a,b)=>b.importedAt.localeCompare(a.importedAt));
  if(!batches.length){$('importHistory').innerHTML='<div class="import-placeholder">No import history yet.</div>';return;}
  $('importHistory').innerHTML=`<div style="overflow:auto"><table class="history-table"><thead><tr><th>Date</th><th>File</th><th>Target</th><th>Rows</th><th>Created</th><th>Updated</th><th>Skipped / Invalid</th></tr></thead><tbody>${batches.map(b=>`<tr><td>${new Date(b.importedAt).toLocaleString()}</td><td>${escapeHtml(b.fileName)}</td><td>${b.target==='customers'?'Customers':'Projects'}</td><td>${b.selectedRows}/${b.totalRows}</td><td>${b.created}</td><td>${b.updated}</td><td>${b.skipped} / ${b.invalid}</td></tr>`).join('')}</tbody></table></div>`;
}
function initImportCentre(){
  $('importFile').addEventListener('change',e=>{if(e.target.files?.[0])handleImportFile(e.target.files[0]);});
  $('importSheet').addEventListener('change',e=>loadImportSheet(e.target.value));
  $('importHeaderRow').addEventListener('change',()=>{if(importState.sheets.length)loadImportSheet($('importSheet').value||0);});
  $('importTarget').addEventListener('change',async()=>{if(importState.sheets.length)await loadImportSheet($('importSheet').value||0);});
  $('importBehaviour').addEventListener('change',buildImportPreview);$('importScope').addEventListener('change',buildImportPreview);
  $('saveMapping').addEventListener('click',saveMappingProfile);$('refreshPreview').addEventListener('click',buildImportPreview);$('confirmImport').addEventListener('click',confirmImport);$('refreshImportHistory').addEventListener('click',renderImportHistory);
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
  $('projectsTable').addEventListener('click',async e=>{const edit=e.target.closest('[data-edit-project]'),del=e.target.closest('[data-delete-project]'),detail=e.target.closest('[data-retention-detail]');if(edit){const r=await getOne('projects',edit.dataset.editProject);window.customerCache=await getAll('customers');openModal('project',r);}if(del)deleteProject(del.dataset.deleteProject);if(detail)showProjectLedger(detail.dataset.retentionDetail);});
  $('retentionAlerts').addEventListener('click',e=>{const detail=e.target.closest('[data-retention-detail]');if(detail)showProjectLedger(detail.dataset.retentionDetail);});
  $('closeLedger').addEventListener('click',closeLedger);$('ledgerBackdrop').addEventListener('click',e=>{if(e.target===$('ledgerBackdrop'))closeLedger();});
  $('ledgerBody').addEventListener('click',async e=>{const letter=e.target.closest('[data-letter]'),edit=e.target.closest('[data-ledger-edit]');if(letter)showRetentionLetter(letter.dataset.letter);if(edit){const r=await getOne('projects',edit.dataset.ledgerEdit);window.customerCache=await getAll('customers');closeLedger();openModal('project',r);}});
  $('exportBackup').addEventListener('click',exportBackup);$('restoreFile').addEventListener('change',e=>{if(e.target.files?.[0])restoreBackup(e.target.files[0]);});
  const senderRecord=await getOne('settings','letterSender');const senderValues=senderRecord?.value||{};const senderForm=$('senderProfileForm');for(const [name,value] of Object.entries(senderValues)){if(senderForm.elements[name])senderForm.elements[name].value=value;}
  senderForm.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(senderForm);const value={companyName:String(f.get('companyName')).trim(),address:String(f.get('address')).trim(),phone:String(f.get('phone')).trim(),email:String(f.get('email')).trim(),signatory:String(f.get('signatory')).trim()};await put('settings',{key:'letterSender',value});await logActivity('UPDATE','settings','letterSender','Updated retention letter sender details');showToast('Letter sender details saved.');});
  const last=await getOne('settings','lastBackupAt');$('lastBackup').textContent=`Last backup: ${last?.value?new Date(last.value).toLocaleString():'Not recorded'}`;
  renderDashboard();
  if('serviceWorker' in navigator && location.protocol!=='file:'){navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service worker registration failed',err));}
}
openDatabase().then(database=>{db=database;init();}).catch(err=>{console.error(err);document.body.innerHTML='<div style="padding:40px;font-family:Arial"><h2>ProjectTrack could not start</h2><p>Your browser may not support local database storage. Please use a current version of Chrome or Edge.</p></div>';});
async function batchRetention(){const [ps,cs,sr]=await Promise.all([getAll('projects'),getAll('customers'),getOne('settings','letterSender')]);const due=ps.map(p=>({p,s:retentionStats(p)})).filter(x=>x.s.eligibleSen>0);if(!due.length){showToast('No retention is currently ready to request.',true);return;}window.batchDue=due;window.batchCustomers=cs;window.batchSender=sr?.value||{};$('ledgerTitle').textContent='Combined retention request letters';$('ledgerBackdrop').classList.add('open');$('ledgerBackdrop').setAttribute('aria-hidden','false');$('ledgerBody').innerHTML='<p>Select projects. Letters are grouped by customer.</p>'+due.map(({p,s})=>{const c=cs.find(x=>x.id===p.customerId)||{};return `<label style="display:flex;gap:10px;padding:9px;border-bottom:1px solid #ddd"><input type="checkbox" data-batch="${escapeHtml(p.id)}" checked><span>${escapeHtml(p.name)}<small style="display:block">${escapeHtml(c.name||'Unknown customer')} · ${escapeHtml(p.code||'')}</small></span><b>${money(s.eligibleSen)}</b></label>`}).join('')+'<div class="letter-actions"><button class="btn btn-ghost" id="batchCancel">Cancel</button><button class="btn btn-primary" id="batchPreview">Preview letters</button></div>';$('batchCancel').onclick=closeLedger;$('batchPreview').onclick=()=>batchPreview(due.filter(({p})=>$('ledgerBody').querySelector(`[data-batch="${CSS.escape(String(p.id))}"]`)?.checked));}
function batchPreview(items){if(!items.length)return;const cs=window.batchCustomers||[],sender=window.batchSender||{},groups=new Map();items.forEach(x=>{const k=x.p.customerId||'unknown';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)});const pages=[...groups.entries()].map(([id,rows])=>{const c=cs.find(x=>x.id===id)||{},total=rows.reduce((n,x)=>n+x.s.eligibleSen,0),list=rows.map(({p,s})=>`<tr><td>${escapeHtml(p.name)} (${escapeHtml(p.code||'')})</td><td>${money(s.eligibleSen)}</td></tr>`).join('');return `<article class="letter-page" style="page-break-after:always"><div class="sender">${escapeHtml(sender.companyName||'[Your company name]')}</div><p>${escapeHtml(sender.address||'').replace(/\n/g,'<br>')}</p><p>${escapeHtml(c.name||'[Customer name]')}<br>${escapeHtml(c.address||'[Customer address]').replace(/\n/g,'<br>')}</p><p>${dateDisplay(todayISO())}</p><p>Dear ${escapeHtml(c.contact||'Sir / Madam')},</p><h3>REQUEST FOR RELEASE OF RETENTION SUM</h3><p>We request release of these due retention sums:</p><table class="data-table"><thead><tr><th>Project</th><th>Amount (RM)</th></tr></thead><tbody>${list}<tr><td><b>Total</b></td><td><b>${money(total)}</b></td></tr></tbody></table><p>Please arrange payment at your earliest convenience.</p><p>Yours faithfully,</p><br><br><p>____________________________<br>${escapeHtml(sender.signatory||'Authorised Signatory')}</p></article>`}).join('');$('ledgerBody').innerHTML=pages+'<div class="letter-actions"><button class="btn btn-ghost" id="batchBack">Back</button><button class="btn btn-secondary" id="batchMark">Mark selected as sent</button><button class="btn btn-primary" id="batchPrint">Print / Save as PDF</button></div>';$('batchBack').onclick=batchRetention;$('batchPrint').onclick=()=>window.print();$('batchMark').onclick=async()=>{for(const {p:old} of items){const p=await getOne('projects',old.id);if(!p)continue;const s=retentionStats(p);if(!s.eligibleSen)continue;p.retentionRequests=p.retentionRequests||[];p.retentionRequests.push({id:uid(),requestedSen:s.eligibleSen,receivedSen:0,requestDate:todayISO()});p.updatedAt=new Date().toISOString();await put('projects',p);await logActivity('CREATE','retentionRequest',p.id,`Marked ${money(s.eligibleSen)} retention as sent for ${p.name}`);}closeLedger();await renderDashboard();};}
const batchHead=document.querySelector('.retention-panel .panel-heading');if(batchHead){const b=document.createElement('button');b.className='btn btn-secondary';b.textContent='Create combined letter';b.onclick=batchRetention;batchHead.append(b);}
const saveFormWithRetentionHistory=saveForm;saveForm=async function(event){const isProject=editing?.type==='project',id=editing?.id,requests=isProject&&id?(await getOne('projects',id))?.retentionRequests||[]:[];await saveFormWithRetentionHistory(event);if(isProject&&id&&requests.length){const project=await getOne('projects',id);if(project){project.retentionRequests=requests;await put('projects',project);await renderDashboard();if(currentView==='projects')await renderProjects();}}};
