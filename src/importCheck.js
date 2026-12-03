'use strict';
/* Server-side copy of the planner's baseline-import checks (app.js impPiiScan and
   impValidate), so a payload posted straight to /api/baseline-import gets exactly the same
   rules as one pasted into the Baseline Imports screen: anything that looks like an SSN,
   EIN, account number, date of birth or street address is refused and never stored.
   Copied unchanged from app.js; keep the two in step. */
const IMP_TYPES=["individual","s_corp","partnership","c_corp"];
const IMP_FS={MFJ:"mfj", S:"single", SINGLE:"single", MFS:"mfs", HOH:"hoh", QSS:"mfj", QW:"mfj"};
function impPiiScan(obj){
  const hits=[];
  const keyBad=/(ssn|itin|\bein\b|^ein$|tax_?id|taxpayer_?id|account|acct|routing|iban|dob|birth|street|address|zip|postal)/i;
  const strRules=[
    [/\b\d{3}-\d{2}-\d{4}\b/, "an SSN/ITIN-formatted number"],
    [/\b\d{2}-\d{7}\b/, "an EIN-formatted number"],
    [/\b\d{9,17}\b/, "a 9–17 digit number (SSN, EIN or account number)"],
    [/\b\d{1,2}\/\d{1,2}\/(19|20)\d{2}\b/, "a date that may be a date of birth"],
    [/\b\d{1,6}\s+([A-Za-z0-9.]+\s){1,4}(st|street|ave|avenue|rd|road|blvd|boulevard|ln|lane|dr|drive|way|pkwy|parkway|ct|court|pl|place|hwy|highway|ter|terrace)\b\.?/i, "a street address"]
  ];
  const walk=(v,path)=>{
    if(v==null) return;
    if(Array.isArray(v)){ v.forEach((x,i)=>walk(x,path+"["+i+"]")); return; }
    if(typeof v==="object"){ Object.keys(v).forEach(k=>{ if(keyBad.test(k)) hits.push(path+"."+k+" — field name suggests personal or account data"); walk(v[k],path+"."+k); }); return; }
    if(typeof v==="string"){
      // ISO timestamps in source.* are expected; skip date-of-birth style checks on them.
      strRules.forEach(([re,what])=>{ if(re.test(v) && !/^\d{4}-\d{2}-\d{2}(T|$)/.test(v)) hits.push(path+" — contains "+what); });
    }
  };
  walk(obj,"payload");
  return hits;
}
function impValidate(p){
  const e=[];
  const isObj=x=>x&&typeof x==="object"&&!Array.isArray(x);
  const isNum=x=>typeof x==="number"&&isFinite(x);
  if(!isObj(p)) return ["The payload must be a JSON object."];
  if(p.schema!=="stratvian.baseline.v1") e.push('schema must be "stratvian.baseline.v1".');
  const S=p.source;
  if(!isObj(S)) e.push("source is required.");
  else{ ["app","workpaperId","version"].forEach(k=>{ if(typeof S[k]!=="string"||!S[k].trim()) e.push("source."+k+" is required (string)."); }); }
  const C=p.client;
  if(!isObj(C)) e.push("client is required.");
  else{
    if(typeof C.name!=="string"||!C.name.trim()) e.push("client.name is required.");
    if(IMP_TYPES.indexOf(C.type)<0) e.push("client.type must be one of "+IMP_TYPES.join(", ")+".");
    if(!Number.isInteger(C.taxYear)||C.taxYear<2020||C.taxYear>2050) e.push("client.taxYear must be a whole year between 2020 and 2050.");
    if(C.states!=null && !(Array.isArray(C.states)&&C.states.every(x=>typeof x==="string"&&/^[A-Za-z]{2}$/.test(x)))) e.push("client.states must be a list of two-letter state codes.");
    if(C.type==="individual"){
      if(!IMP_FS[String(C.filingStatus||"").toUpperCase()]) e.push("client.filingStatus must be MFJ, S, MFS, HOH or QSS for an individual.");
      if(!isObj(p.individual)) e.push("An individual client needs an individual block.");
    } else if(C.type){
      if(!isObj(p.business)) e.push("A business client needs a business block.");
    }
  }
  const numMap=(o,path)=>{ if(o==null) return; if(!isObj(o)){ e.push(path+" must be an object of line → amount."); return; }
    Object.keys(o).forEach(k=>{ if(!isNum(o[k])) e.push(path+"."+k+" must be a number (whole dollars)."); }); };
  if(isObj(p.individual)){
    const I=p.individual;
    numMap(I.f1040,"individual.f1040"); numMap(I.schedule1,"individual.schedule1");
    if(I.k1s!=null){ if(!Array.isArray(I.k1s)) e.push("individual.k1s must be a list.");
      else I.k1s.forEach((k,i)=>{ if(!isObj(k)){ e.push("individual.k1s["+i+"] must be an object."); return; }
        Object.keys(k).forEach(f=>{ if(f!=="entity"&&f!=="form"&&!isNum(k[f])) e.push("individual.k1s["+i+"]."+f+" must be a number."); }); }); }
    if(I.states!=null){ if(!Array.isArray(I.states)) e.push("individual.states must be a list.");
      else I.states.forEach((x,i)=>{ if(!isObj(x)||typeof x.code!=="string") e.push("individual.states["+i+"].code is required.");
        else ["taxableIncome","tax","payments"].forEach(f=>{ if(x[f]!=null&&!isNum(x[f])) e.push("individual.states["+i+"]."+f+" must be a number."); }); }); }
  }
  if(isObj(p.business)){
    const B=p.business;
    if(typeof B.form!=="string") e.push("business.form is required (e.g. \"1120-S\").");
    numMap(B.page1,"business.page1"); numMap(B.scheduleK,"business.scheduleK");
    if(B.owners!=null){ if(!Array.isArray(B.owners)) e.push("business.owners must be a list.");
      else B.owners.forEach((o,i)=>{ if(!isObj(o)) return;
        if(typeof o.label!=="string"||!/^owner\s+[A-Za-z0-9]{1,3}$/i.test(o.label.trim())) e.push("business.owners["+i+"].label must be a label like \"Owner A\" — never a name.");
        Object.keys(o).forEach(f=>{ if(f!=="label"&&!isNum(o[f])) e.push("business.owners["+i+"]."+f+" must be a number."); }); }); }
    ["officerComp","distributions","entityTax"].forEach(k=>{ if(B[k]!=null&&!isNum(B[k])) e.push("business."+k+" must be a number."); });
  }
  return e;
}

module.exports = { impPiiScan, impValidate, IMP_TYPES, IMP_FS };
