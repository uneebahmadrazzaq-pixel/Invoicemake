import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../public/editor/app.js',import.meta.url),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const button=()=>({hidden:false,disabled:false,setAttribute(){},removeAttribute(){}});
function setup() {
  const state={current:{clientId:'client',templateId:'costcousa',invoiceNumber:'100',items:[{qty:2,unit:10}]},invoices:[],clients:[{id:'client',name:'Customer'}],bulkInvoiceGroups:[]};
  const els={saveInvoice:button(),saveEditorInvoice:button(),downloadInvoice:button(),downloadInvoice5mb:button(),downloadInvoiceJpg:button(),bulkDownloadAll:button(),bulkDownload5mb:button(),bulkClientSelect:{value:'client'},bulkTemplateSelect:{value:'costcousa'},bulkInvoiceForms:{querySelectorAll:()=>[]}};
  const messages=[];
  const context=vm.createContext({state,els,invoiceSaveInProgress:false,invoiceExportInProgress:false,document:{getElementById:()=>null},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},window:{},console:{error(){}},localStorage:{setItem(){}},storageKey:'test',cloneInvoice:v=>JSON.parse(JSON.stringify(v)),syncInvoiceFromForm(){},persist:()=>Promise.resolve(),assertInvoiceSavedLocally(){},renderSavedInvoices(){},renderClients(){},renderBulkInvoiceForms(){},updateMetrics(){},showView(){},showBulkValidationIssues(){},showInvoiceSaveNotice:message=>messages.push(message)});
  vm.runInContext(slice('function invoiceDownloadSignature(','function assertInvoiceSavedLocally('),context);
  return {state,els,context,messages};
}

test('unsaved invoices and edits have no download buttons; cloud-confirmed saves unlock them',async()=>{
  const {state,els,context}=setup();
  context.updateInvoiceDownloadAvailability();
  assert.equal(els.downloadInvoice.hidden,true);
  let finish;
  context.persist=()=>new Promise(resolve=>finish=resolve);
  const saving=context.saveCurrentInvoice();
  assert.equal(context.isInvoiceSavedForDownload(state.current),false);
  finish();await saving;
  assert.equal(context.isInvoiceSavedForDownload(state.current),true);
  assert.equal(els.downloadInvoice.hidden,false);
  state.current.items[0].qty=3;
  context.updateInvoiceDownloadAvailability();
  assert.equal(els.downloadInvoice.hidden,true);
  assert.equal(context.requireInvoiceSavedForDownload(state.current),false);
});

test('failed cloud saves roll back and do not unlock any invoice download',async()=>{
  const {state,els,context}=setup();
  context.persist=()=>Promise.reject(new Error('Network unavailable'));
  await context.saveCurrentInvoice();
  assert.equal(state.invoices.length,0);
  assert.equal(els.downloadInvoice.hidden,true);
  assert.equal(context.invoiceSaveInProgress,false);
});

test('a failed save preserves edits made while the request was pending',async()=>{
  const {state,context}=setup();let reject;
  context.persist=()=>new Promise((_resolve,fail)=>reject=fail);
  const pending=context.saveCurrentInvoice();
  state.current.invoiceNumber='edited-during-save';
  reject(new Error('Network failed'));await pending;
  assert.equal(state.current.invoiceNumber,'edited-during-save');
  assert.equal(state.current.id,undefined);
});

test('download signatures ignore save metadata and key order, but not invoice content',()=>{
  const {state,context}=setup();
  const current=state.current;
  assert.equal(context.invoiceDownloadSignature({...current,savedAt:'a',status:'saved'}),context.invoiceDownloadSignature({...current,status:'draft',savedAt:'b'}));
  assert.notEqual(context.invoiceDownloadSignature(current),context.invoiceDownloadSignature({...current,clientId:'another-customer'}));
  assert.notEqual(context.invoiceDownloadSignature(current),context.invoiceDownloadSignature({...current,items:[{qty:3,unit:10}]}));
});

test('bulk downloads use saved snapshots, invalidate after edits and resave without duplicate invoice records',async()=>{
  const {state,els,context}=setup();
  const group={rows:[{qty:2,unit:10}],meta:{invoiceNumber:'100'},invoiceId:'bulk-1'};
  state.bulkInvoiceGroups=[group];
  context.buildBulkInvoices=()=>[{...JSON.parse(JSON.stringify(state.current)),id:group.invoiceId}];
  vm.runInContext(slice('async function generateBulkInvoices(','function downloadSampleCsv('),context);
  assert.equal(context.savedBulkDownloadInvoices().length,0);
  await context.generateBulkInvoices();
  assert.equal(els.bulkDownloadAll.hidden,false);
  assert.equal(context.savedBulkDownloadInvoices().length,1);
  group.meta.invoiceNumber='101';
  context.updateInvoiceDownloadAvailability();
  assert.equal(els.bulkDownloadAll.hidden,true);
  await context.generateBulkInvoices();
  assert.equal(state.invoices.length,1);
});

test('accounting must succeed before a saved invoice can be released',async()=>{
  const {state,context}=setup();
  await context.saveCurrentInvoice();
  await assert.rejects(context.recordInvoiceDownloadRelease([state.current],'pdf'),/tracking is unavailable/);
  let recorded;
  context.window.InvoiceCloud={recordInvoiceDownloads:async(invoices,format,id)=>{recorded={invoices,format,id};}};
  await context.recordInvoiceDownloadRelease([state.current],'pdf');
  assert.equal(recorded.format,'pdf');
  assert.equal(recorded.invoices[0].clientId,'client');
  state.current.invoiceNumber='unsaved edit';
  await assert.rejects(context.recordInvoiceDownloadRelease([state.current],'pdf'),/Save the invoices/);
});

test('bulk edits during a pending save do not unlock downloads for the wrong snapshot',async()=>{
  const {state,els,context}=setup();let finish;
  const group={rows:[{qty:1,unit:10}],meta:{invoiceNumber:'100'},invoiceId:'bulk-1'};
  state.bulkInvoiceGroups=[group];
  context.buildBulkInvoices=()=>[{...JSON.parse(JSON.stringify(state.current)),id:group.invoiceId}];
  let first=true;context.persist=()=>{if(first){first=false;return new Promise(resolve=>finish=resolve);}return Promise.resolve();};
  vm.runInContext(slice('async function generateBulkInvoices(','function downloadSampleCsv('),context);
  const pending=context.generateBulkInvoices();
  group.meta.invoiceNumber='changed-during-save';
  finish();await pending;
  assert.equal(group.meta.invoiceNumber,'changed-during-save');
  assert.equal(els.bulkDownloadAll.hidden,true);
  assert.equal(context.savedBulkDownloadInvoices().length,0);
});

test('all invoice download entry points require saved records, including compressed, JPG and bulk exports',()=>{
  for(const name of ['downloadCurrentInvoicePdf','downloadCurrentInvoicePdfUnder5Mb','downloadCurrentInvoiceJpg']) {
    assert.match(source.slice(source.indexOf(`async function ${name}()`),source.indexOf(`async function ${name}()`)+160),/requireInvoiceSavedForDownload/);
  }
  assert.match(slice('async function downloadBulkInvoices(','function getInvoicePdfFormat('),/savedBulkDownloadInvoices\(\)/);
  assert.match(slice('async function downloadSingleBulkInvoice(','async function downloadBulkInvoices('),/savedBulkDownloadInvoices\(\[groupIndex\]\)/);
});

test('download request IDs also work on the existing HTTP site without crypto.randomUUID',()=>{
  const {context}=setup();
  context.crypto={getRandomValues:bytes=>bytes.fill(12)};
  assert.match(context.invoiceDownloadRequestId(),/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
});

function batchSetup() {
  const env = setup();
  const {state,context} = env;
  state.bulkInvoiceGroups = Array.from({length:20}, (_, i) => ({
    invoiceId:'bulk-'+i, meta:{invoiceNumber:String(i)}, rows:Array(5).fill({qty:1,unit:10})
  }));
  context.buildBulkInvoices = () => state.bulkInvoiceGroups.map(g => ({...state.current,id:g.invoiceId,items:g.rows}));
  context.setTimeout = callback => callback();
  vm.runInContext(slice('function persist(', 'function seedDefaultInvoice('), context);
  vm.runInContext(slice('async function generateBulkInvoices(', 'function downloadSampleCsv('), context);
  return env;
}

test('20 invoices and their download markers save together even when local storage is full', async () => {
  const {context} = batchSetup();
  const writes = [];
  context.window.InvoiceCloud = {currentUser:{},saveStorage:async (_,data)=>{writes.push(data)}};
  context.localStorage.setItem = () => {throw new Error('QuotaExceededError')};
  await context.generateBulkInvoices();
  assert.equal(writes.length,1);
  assert.equal(writes[0].invoices.length,20);
  assert.ok(writes[0].bulkInvoiceGroups.every(g=>g.savedInvoiceId===g.invoiceId && g.savedInputSignature));
  assert.equal(context.savedBulkDownloadInvoices().length,20);
});

test('temporary network error retries once and a render error cannot undo a confirmed save', async () => {
  const {context,messages} = batchSetup();
  let calls = 0;
  context.window.InvoiceCloud = {currentUser:{},saveStorage:async ()=>{if(++calls===1) throw Error('Failed to fetch')}};
  context.renderClients = () => {throw Error('render')};
  await context.generateBulkInvoices();
  assert.equal(calls,2);
  assert.match(messages.at(-1),/saved to your account/);
  assert.equal(context.savedBulkDownloadInvoices().length,20);
});

test('account rejection keeps the draft and blocks bulk downloads', async () => {
  const {state,context,messages} = batchSetup();
  context.window.InvoiceCloud = {currentUser:{},saveStorage:async ()=>{throw Error('JWT expired')}};
  await context.generateBulkInvoices();
  assert.equal(state.invoices.length,0);
  assert.equal(state.bulkInvoiceGroups.length,20);
  assert.match(messages.at(-1),/sign in/);
  assert.equal(context.savedBulkDownloadInvoices().length,0);
});

test('autosave during a bulk upload retains the confirmed batch and the newer draft', async () => {
  const {state,context} = batchSetup();
  const writes = [];
  let finish;
  context.window.InvoiceCloud = {currentUser:{},saveStorage:(_,data,template,immediate)=>{
    writes.push(data);
    if (immediate) return new Promise(resolve=>finish=resolve);
  }};
  const saving = context.generateBulkInvoices();
  state.bulkInvoiceGroups[0].meta.invoiceNumber = 'edited';
  context.persist();
  assert.equal(writes.length,1);
  finish();
  await saving;
  assert.equal(writes.length,2);
  assert.equal(writes[1].invoices.length,20);
  assert.equal(writes[1].bulkInvoiceGroups[0].meta.invoiceNumber,'edited');
  assert.equal(context.savedBulkDownloadInvoices().length,0);
});

function largeBatch() {
  const env = setup();
  const {context,state,els} = env;
  const values = {
    invoiceNumber: Array.from({length:48},(_,i)=>String(415000+i)).join('\n'),
    orderDate: Array(48).fill('06-15-2026').join('\n'),
    taxRate: '',
    shippingAmount: Array(48).fill('26.16').join('\n')
  };
  state.current.templateId = els.bulkTemplateSelect.value = 'yiwuoudiya';
  state.bulkInvoiceGroups = Array.from({length:48},(_,i)=>({
    meta:{taxRate:0}, rows:Array.from({length:i<8?10:11},()=>({product:'Test',qty:1,unit:1}))
  }));
  Object.assign(els,{
    bulkCardType:{value:'Visa'},bulkCardLast4:{value:''},bulkApplyAllLists:{textContent:'Apply All Lists'},
    bulkBatchFieldGrid:{querySelector:q=>({value:values[q.split('"')[1]]})},
    generateBulk:button(),bulkSaveAll:button()
  });
  const writes = [];
  Object.assign(context,{
    setTimeout(){}, syncBulkDetailsFromCurrent(){}, applyClientToCurrent(){},
    getBulkInvoiceFieldDefinitions:()=>Object.keys(values).map((key,i)=>({key,type:['text','date','number','number'][i],required:true})),
    localStorage:{setItem(){throw Object.assign(Error('Cache full'),{name:'QuotaExceededError'})}},
    window:{InvoiceCloud:{currentUser:{},saveStorage:async (_,data,id,immediate)=>{if(immediate)writes.push(data)}}}
  });
  for(const [a,b] of [['function persist(','function seedDefaultInvoice('],['function syncBulkDetailsToCurrent(','function setBuilderStage('],['function normalizeBulkListValue(','function handleCsvUpload('],['async function generateBulkInvoices(','function downloadSampleCsv(']])vm.runInContext(slice(a,b),context);
  return {...env,values,writes};
}

test('Apply All and Save All handle 48 Yiwu invoices and 520 rows with full browser storage',async()=>{
  const {state,context,writes,messages}=largeBatch();
  let renders=0;
  context.renderBulkInvoiceForms=()=>renders++;
  context.applyAllBulkFieldLists();
  assert.equal(renders,1);
  assert.equal(state.bulkInvoiceGroups[47].meta.invoiceNumber,'415047');
  assert.equal(state.bulkInvoiceGroups[47].meta.orderDate,'2026-06-15');
  assert.equal(state.bulkInvoiceGroups[47].meta.shippingAmount,26.16);
  await context.generateBulkInvoices();
  assert.equal(writes.length,1);
  assert.equal(writes[0].invoices.length,48);
  assert.equal(writes[0].invoices.flatMap(i=>i.items).length,520);
  assert.equal(context.savedBulkDownloadInvoices().length,48);
  assert.match(messages.at(-1),/saved to your account/i);
});

test('Save All reports missing fields immediately before upload',async()=>{
  const {context,messages,writes}=largeBatch();
  await context.generateBulkInvoices();
  assert.equal(writes.length,0);
  assert.match(messages.at(-1),/required|highlighted/i);
});
