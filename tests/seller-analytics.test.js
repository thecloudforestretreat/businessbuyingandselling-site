import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import {onRequestPost} from "../functions/api/events.js";

const read = file => readFileSync(new URL("../" + file,import.meta.url),"utf8");
const seller = "/seller-financing-calculator/";
const tag = "calculator_submit";

function setup({width=1366, qa=false, optOut=false, blocked=false, rejected=false, other=false}={}) {
  const page=other?"/normalized-ebitda-calculator/":seller;
  const html=read(page.slice(1)+"index.html");
  const handlers={},inputs={},results={},docEvents={},rows=[],beacons=[];
  const query=qa?"?bbas_qa=seller":"?utm_source=partner&utm_medium=referral&utm_campaign=winter&price=987654";
  const win={
    innerWidth:width,innerHeight:840,crypto:webcrypto,location:new URL("https://businessbuyingandselling.com"+page+query),
    sessionStorage:{getItem:()=>null,setItem(){}},setTimeout(){},addEventListener(){}
  };
  const form={
    elements:inputs,dataset:{calculator:other?"normalized-ebitda":"seller-financing"},
    addEventListener:(event,fn)=>handlers[event]=fn,
    querySelector(selector){return results[selector.split('"')[1]]??={};}
  };
  const doc={
    readyState:"loading",body:{getAttribute:()=>"",scrollHeight:2000},documentElement:{scrollHeight:2000},
    querySelector:q=>q.startsWith("script[")?doc.tag:null, querySelectorAll:q=>q==="[data-calculator]"?[form]:[],
    createElement:()=>({}),head:{appendChild(s){doc.tag=s;}},
    addEventListener:(n,f)=>(docEvents[n]??=[]).push(f)
  };
  const navigator={globalPrivacyControl:optOut,sendBeacon:(url,blob)=>beacons.push(blob)};
  const ctx=vm.createContext({document:doc,window:win,URL,URLSearchParams,Blob,Intl,navigator,
    MutationObserver:class{observe(){}},setTimeout:fn=>fn(),
    fetch:async(url,opts)=>{const event=JSON.parse(opts.body);rows.push(event);return {status:rejected&&event.event_name===tag?503:201}}});
  for(const file of ["site","resource-calculators"])vm.runInContext(read("assets/js/"+file+".js"),ctx);
  for(const f of docEvents.DOMContentLoaded)f();
  if(blocked)win.gtag=()=>{throw new Error("tag unavailable")};
  doc.tag?.onload?.();
  rows.length=0;beacons.length=0; // Exclude automatic page views.
  const submit=()=>handlers.submit({preventDefault(){}});
  const google=()=>Array.from(win.dataLayer||[]).filter(a=>a[0]==="event"&&/^(?:calculator_submit|qa_seller_)/.test(a[1]));
  return {win,html,results,handlers,inputs,rows,beacons,submit,google,navigator};
}

for (const width of [1366,390]) {
  test("seller calculation at "+width+" reports one paired receipt per explicit submit",()=>{
    const x=setup({width});
    assert.doesNotMatch(x.html,/data-analytics-event="calculator_submit"/);
    for (const [name,value] of Object.entries({price:987654,down:187654,rate:0,amort:10,term:5})) x.inputs[name]={value};
    x.handlers.input(); x.handlers.reset();
    assert.equal(x.google().length,0);
    assert.equal(x.rows.length,0);
    x.submit();
    assert.equal(x.results.payment.textContent,"$6,667");
    assert.equal(x.results.balloon.textContent,"$400,000");
    assert.equal(x.google().length,1);
    assert.equal(x.rows.length,1);
    const p=x.google()[0][2];
    assert.equal(p.event_id,x.rows[0].metadata.event_id);
    assert.equal(p.send_to.length,2);
    assert.equal(x.rows[0].source,"partner");
    assert.equal(x.rows[0].campaign,"winter");
    assert.equal(x.rows[0].event_name,tag);
    assert.doesNotMatch(JSON.stringify([p,x.rows]),/987654|187654|\$6,667|form_submit_success/);
    x.inputs.rate.value=8;
    x.submit();
    assert.equal(x.results.payment.textContent,"$9,706");
    assert.equal(x.google().length,2);
    assert.notEqual(x.google()[0][2].event_id,x.google()[1][2].event_id);
  });
  test("QA is isolated at "+width,()=>{
    const x=setup({width,qa:true}); x.submit();
    assert.equal(x.rows.length,1);
    assert.equal(x.rows[0].event_name,width<768?"qa_seller_mobile":"qa_seller_desktop");
    assert.equal(x.rows[0].metadata.qa_test,1);
    assert.equal(x.google()[0][1],x.rows[0].event_name);
    assert.equal(x.google()[0][2].event_id,x.rows[0].metadata.event_id);
    assert.equal(x.win.dataLayer.filter(v=>v[0]==="event").length,1);
    assert.equal(x.win.dataLayer.find(v=>v[0]==="config")[2].send_page_view,false);
  });
}

test("blocked tag and failed first-party requests are independent",async()=>{
  const x=setup({blocked:true}); x.submit();assert.equal(x.rows.length,1);
  const y=setup({rejected:true});y.submit();
  await new Promise(r=>setImmediate(r));
  assert.equal(y.google().length,1);
  assert.equal(y.beacons.length,1);
  assert.deepEqual(JSON.parse(await y.beacons[0].text()),y.rows[0]);
});
test("disabled or GPC sessions still calculate without tracking",()=>{
  for (const optOut of [true,false]){
    const x=setup({optOut});
    if(!optOut)x.win.__BBAS_ANALYTICS_DISABLED__=true;
    x.submit();assert.ok(x.results.payment.textContent);
    assert.equal(x.google().length,0);assert.equal(x.rows.length,0);
  }
});
test("no submission for initial render, arithmetic failure or unrelated calculator",()=>{
  const x=setup();x.inputs.amort={value:10};x.inputs.rate={value:"9".repeat(305)};x.submit();
  assert.equal(x.google().length,0);assert.equal(x.rows.length,0);
  const y=setup({other:true});y.submit();assert.equal(y.google().length,0);
  assert.match(y.html,/data-analytics-event="calculator_submit"/);
});
test("D1 binds only approved calculation metadata and recognizes a retried receipt",async()=>{
  const sample=setup({qa:true});sample.submit();
  const payload=sample.rows[0];payload.metadata.price=557991;
  const saved=[];
  const DB={prepare(sql){return {bind(...args){return {async run(){
    assert.match(sql,/WHERE NOT EXISTS/);assert.equal(args[9],payload.metadata.event_id);
    const changes=saved.length?0:1;
    if(changes)saved.push(args);
    return {meta:{changes}};
  }}}}}};
  const post=()=>onRequestPost({env:{DB},request:new Request("https://businessbuyingandselling.com/api/events",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)})});
  assert.equal((await post()).status,201);
  assert.equal((await post()).status,200);
  assert.equal(saved.length,1);
  assert.doesNotMatch(JSON.stringify(saved),/557991/);
  payload.metadata.qa_test=0;assert.equal((await post()).status,400);
  payload.event_name="form_submit_success";assert.equal((await post()).status,400);
});

test("D1 SQL retains one receipt on replay and separates QA from customer calculations",async t=>{
  let sqlite;
  try {sqlite=await import("node:sqlite");} catch {return t.skip("Needs node:sqlite");}
  const db=new sqlite.DatabaseSync(":memory:");
  try {
    db.exec(read("db/migrations/0001_secure_listings.sql"));
    const DB={prepare(sql){return {bind(...args){return {async run(){
      return {meta:db.prepare(sql).run(...args)};
    }}}}}};
    for(const cfg of [{},{qa:true},{width:390,qa:true}]) {
      const x=setup(cfg);x.submit();
      const data=x.rows[0];
      const post=()=>onRequestPost({env:{DB},request:new Request("https://businessbuyingandselling.com/api/events",{
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)})});
      for (const status of [201,200]){
        const res=await post();
        assert.equal(res.status,status);
        const response=await res.json();
        assert.equal(response.duplicate,status===200);
        assert.equal(response.event_id,x.google()[0][2].event_id);
      }
    }
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM activity_events").get().n,3);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM activity_events WHERE event_name='calculator_submit'").get().n,1);
  } finally {db.close();}
});
