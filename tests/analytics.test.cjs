const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'analytics.js'), 'utf8');
function setup({ endpoint = 'https://formspree.io/f/test123', response, booking = false, shared = new Map() } = {}) {
  const events = [], docHandlers = {}, winHandlers = {}, formHandlers = {}, navigations = [];
  const button = { disabled: false };
  const status = {}, bookingStatus = {}, fallback = {id:'booking-fallback'};
  const frame = { contentWindow: {} };
  let resets = 0, requests = 0;
  const form = {
    elements: { name: { value: 'Test Person' }, email: { value: 'test@example.com' }, message: { value: 'Test message' } },
    querySelector: () => button, reportValidity: () => true,
    addEventListener: (k, fn) => { formHandlers[k] = fn; }, reset: () => { resets++; }
  };
  const mount = { querySelector: (s) => s === 'iframe' ? frame : null };
  const document = { readyState: 'complete', addEventListener: (k,fn) => {docHandlers[k]=fn;},
    getElementById: (id) => ({ 'contact-form': form, 'contact-status': status, 'calendly-embed': booking ? mount : null, 'booking-status':bookingStatus,'booking-fallback':fallback })[id] };
  const window = { SEQUOIA_SITE: { formEndpoint:endpoint, bookingUrl:'https://calendly.com/jobchen786/30min' },
    gtag: (_,name,params) => events.push([name,params]), location: {href:'https://sequoiabridge.us/',hostname:'sequoiabridge.us',assign: (s)=>navigations.push(s)},
    addEventListener: (k,fn) => { winHandlers[k]=fn; }, Calendly: {initInlineWidget:()=>{}} };
  const ctx = { window, document, URL, AbortController, setTimeout, clearTimeout, sessionStorage: {getItem:k=>shared.get(k),setItem:(k,v)=>shared.set(k,v)},
    fetch: (...args) => {requests++; return response ? response(...args) : Promise.resolve({ok:true,json:async()=>({ok:true})});} };
  vm.runInNewContext(source,ctx);
  return { form, button,status,events,navigations,docHandlers,frame,winHandlers,bookingStatus,fallback,
    submit:()=>formHandlers.submit({preventDefault(){}}), input:()=>formHandlers.input(), resets:()=>resets, requests:()=>requests,
    message:(event,payload,origin='https://calendly.com',source=frame.contentWindow)=>winHandlers.message({origin,source,data:{event,payload}}) };
}
const names = (s)=>s.events.map(e=>e[0]);
const booked = {invitee:{uri:'https://api.calendly.com/scheduled_events/event-1/invitees/invitee-1'}};
test('confirmed submission emits one lead, resets and locks until fresh input',async()=>{
  const s=setup(); s.input(); await s.submit(); await s.submit();
  assert.deepEqual(names(s),['contact_start','contact_attempt','contact_success','generate_lead']);
  assert.equal(s.resets(),1);assert.equal(s.button.disabled,true);assert.equal(s.requests(),1);
  assert.equal(s.events.at(-1)[1].lead_type,'contact');assert(!JSON.stringify(s.events).includes('test@example.com'));
  s.input(); assert.equal(s.button.disabled,false);
});
test('blank endpoint opens draft only, never generates a lead',async()=>{
  const s=setup({endpoint:''}); await s.submit(); assert.deepEqual(names(s),['contact_attempt','contact_mailto_open']);
  assert.equal(s.requests(),0);assert.equal(s.navigations.length,1);assert.equal(s.resets(),0);
});
test('HTTP 429/500, 2xx unconfirmed, JSON error and network error never generate leads or auto-mail',async()=>{
  for(const response of [async()=>({ok:false,status:429}),async()=>({ok:false,status:500}),async()=>({ok:true,json:async()=>({ok:false})}),async()=>({ok:true,json:async()=>{throw Error()}}),async()=>{throw Error()}]){
    const s=setup({response});await s.submit();assert.deepEqual(names(s),['contact_attempt','contact_error']);assert.equal(s.navigations.length,0);assert.equal(s.resets(),0);assert.equal(s.button.disabled,false);
  }
});
test('in-flight double click is blocked',async()=>{
  let resolve; const s=setup({response:()=>new Promise(r=>resolve=r)});const p=s.submit();await s.submit();
  assert.equal(s.requests(),1); resolve({ok:true,json:async()=>({ok:true})});await p;assert.equal(names(s).filter(x=>x==='generate_lead').length,1);
});
test('bad endpoint fails closed without disclosing form data',async()=>{
  const s=setup({endpoint:'http://example.com/'});await s.submit();assert.equal(s.requests(),0);assert.deepEqual(names(s),['contact_attempt','contact_error']);
});
test('Calendly completion requires correct origin, frame and invitee ID; repeated events deduplicated',()=>{
  const s=setup({booking:true});s.message('calendly.event_type_viewed',{});s.message('calendly.event_type_viewed',{});s.message('calendly.date_and_time_selected',{});
  s.message('calendly.event_scheduled',booked,'https://example.com');s.message('calendly.event_scheduled',booked,'https://calendly.com',{});s.message('calendly.event_scheduled',{});
  assert.deepEqual(names(s),['booking_view','booking_time_selected']);
  s.message('calendly.event_scheduled',booked);s.message('calendly.event_scheduled',booked);
  assert.deepEqual(names(s),['booking_view','booking_time_selected','booking_success','generate_lead']);assert.equal(s.events.at(-1)[1].lead_type,'booking');assert(!JSON.stringify(s.events).includes('invitee-1'));
});
test('session-level duplicate survives page reload',()=>{
  const shared=new Map();const a=setup({booking:true,shared});a.message('calendly.event_scheduled',booked);const b=setup({booking:true,shared});b.message('calendly.event_scheduled',booked);assert.deepEqual(names(b),[]);
});
test('outbound link sends category only, never raw URL',()=>{
  const s=setup();const a={href:'https://example.com/?email=person@example.com',getAttribute:()=> 'https://example.com/?email=person@example.com',classList:{contains:()=>false}};
  s.docHandlers.click({target:{closest:()=>a}});assert.deepEqual(names(s),['outbound_click']);assert.equal(s.events[0][1].destination,'other');assert(!JSON.stringify(s.events).includes('person@example.com'));
});
