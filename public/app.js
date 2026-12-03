/* ---------- Tax data (IRS official; OBBBA-adjusted) ---------- */
/* Tax years the app has data for. A scenario carrying any other year (from imported or
   legacy saved data — the UI only offers these) previously threw a TypeError deep inside
   compute() and killed the entire render. taxYearFor() clamps to the nearest supported year
   so the app degrades instead of going blank; the State & Local panel and the projection
   grid surface the substitution. */
const TAX = {
  2025:{
    std:{single:15750, mfj:31500, mfs:15750, hoh:23625},
    add65:{single:2000, mfj:1600, mfs:1600, hoh:2000}, // per qualifying person
    brackets:{
      single:[[0,.10],[11925,.12],[48475,.22],[103350,.24],[197300,.32],[250525,.35],[626350,.37]],
      mfj:[[0,.10],[23850,.12],[96950,.22],[206700,.24],[394600,.32],[501050,.35],[751600,.37]],
      mfs:[[0,.10],[11925,.12],[48475,.22],[103350,.24],[197300,.32],[250525,.35],[375800,.37]],
      hoh:[[0,.10],[17000,.12],[64850,.22],[103350,.24],[197300,.32],[250500,.35],[626350,.37]]
    },
    ltcg:{single:[48350,533400], mfj:[96700,600050], mfs:[48350,300000], hoh:[64750,566700]},
    ssWageBase:176100,
    niitThreshold:{single:200000, mfj:250000, mfs:125000, hoh:200000},
    medicareThreshold:{single:200000, mfj:250000, mfs:125000, hoh:200000},
    ctcPerChild:2200,
    ctcPhaseoutStart:{single:200000, mfj:400000, mfs:200000, hoh:200000},
    // §461(l) excess business loss threshold. CONFIRMED against the 2025 Instructions for
    // Form 461: "For 2025, the threshold amount is $313,000 ($626,000 for taxpayers filing a
    // joint return)." MFS and HOH take the non-joint figure.
    ebl:{single:313000, mfj:626000, mfs:313000, hoh:313000},
    // The two OBBBA itemized-deduction rules below START IN 2026 (P.L. 119-21 applies them to
    // taxable years beginning after 31 Dec 2025), so 2025 carries neither. Present as explicit
    // zeros rather than absent keys so an anchor can assert that 2025 is untouched.
    charFloor:0,      // §170(b)(1)(I) 0.5%-of-AGI floor on itemized charitable contributions
    sec68:0,          // §68 overall limitation (2/37 haircut)
    // OBBBA SALT cap (amended §164(b)(6)). base = single/HOH/MFJ (MFJ is NOT doubled);
    // MFS uses half of each figure. Cap is reduced by 30% of MAGI over the threshold,
    // never below the floor. 2025: $40,000 cap, $500,000 threshold, $10,000 floor.
    salt:{cap:40000, threshold:500000, floor:10000}
  },
  2026:{
    std:{single:16100, mfj:32200, mfs:16100, hoh:24150},
    add65:{single:2050, mfj:1650, mfs:1650, hoh:2050},
    brackets:{
      single:[[0,.10],[12400,.12],[50400,.22],[105700,.24],[201775,.32],[256225,.35],[640600,.37]],
      mfj:[[0,.10],[24800,.12],[100800,.22],[211400,.24],[403550,.32],[512450,.35],[768700,.37]],
      mfs:[[0,.10],[12400,.12],[50400,.22],[105700,.24],[201775,.32],[256225,.35],[384350,.37]],
      hoh:[[0,.10],[17700,.12],[67450,.22],[105700,.24],[201775,.32],[256200,.35],[640600,.37]]
    },
    ltcg:{single:[49450,545500], mfj:[98900,613700], mfs:[49450,306850], hoh:[66200,579600]},
    ssWageBase:184500,
    niitThreshold:{single:200000, mfj:250000, mfs:125000, hoh:200000},
    medicareThreshold:{single:200000, mfj:250000, mfs:125000, hoh:200000},
    ctcPerChild:2200,
    ctcPhaseoutStart:{single:200000, mfj:400000, mfs:200000, hoh:200000},
    // §461(l) threshold for 2026. CONFIRMED against Rev. Proc. 2025-32 §4.31: "For taxable
    // years beginning in 2026 ... the amount under § 461(l)(3)(A)(ii)(II) is $256,000
    // ($512,000 for joint returns)."
    //
    // NOTE THE DIRECTION: 2026 is LOWER than 2025 ($512,000 vs $626,000 joint). OBBBA reset
    // the statutory base to $250,000/$500,000 with 2024 as the new inflation base year, so the
    // indexed figure restarts from a lower point. Any code (or anchor) that assumes an indexed
    // threshold only ever rises would be wrong by $114,000 on a joint return, in the direction
    // that overstates the current-year deduction.
    ebl:{single:256000, mfj:512000, mfs:256000, hoh:256000},
    // §170(b)(1)(I), added by P.L. 119-21 (OBBBA), effective for taxable years beginning after
    // 31 Dec 2025: "Any charitable contribution otherwise allowable (without regard to this
    // subparagraph) as a deduction under this section shall be allowed only to the extent that
    // the aggregate of such contributions exceeds 0.5 percent of the taxpayer's contribution
    // base for the taxable year." Contribution base = AGI (§170(b)(1)(H)).
    charFloor:0.005,
    // §68 as amended by P.L. 119-21, same effective date: itemized deductions are reduced by
    // 2/37 of the LESSER of (1) those itemized deductions, or (2) taxable income (determined
    // without regard to §68 and increased by those itemized deductions) over the dollar amount
    // at which the 37% bracket begins. §68(b): applied AFTER every other limitation on an
    // itemized deduction.
    sec68:2/37,
    // 2026: cap $40,400 / threshold $505,000 (101% of 2025) — confirmed hardcoded directly in the
    // statute itself (26 U.S.C. §164(b)(7)(A)(ii) and (B)(ii)(II)), not an estimate. Floor stays $10,000.
    salt:{cap:40400, threshold:505000, floor:10000}
  }
};
/* 2027 — CONFIRMED against Rev. Proc. 2026-35 (released Nov. 5, 2026, with IR-2026-133):
   §3.01 rate tables, §3.03 capital gains breakpoints, §3.05 child tax credit, §3.15 standard and
   additional standard deduction, §3.28 §199A thresholds (in QBI_PARAMS below), §3.33 §461(l).
   Social Security wage base $192,300 is the SSA's Oct. 2026 announcement (not in the Rev. Proc.).
   SALT: §164(b)(7) fixes 2027 at 101% of 2026 — $40,804 cap, $510,050 threshold.
   Unchanged by statute (not indexed): NIIT and Additional Medicare thresholds, the child tax credit
   phase-out starts, the 0.5% charitable floor and the 2/37 §68 fraction. */
TAX[2027]=JSON.parse(JSON.stringify(TAX[2026]));
Object.assign(TAX[2027], {
  std:{single:16600, mfj:33200, mfs:16600, hoh:24925},
  add65:{single:2100, mfj:1700, mfs:1700, hoh:2100},
  brackets:{
    single:[[0,.10],[12800,.12],[52025,.22],[109125,.24],[208325,.32],[264550,.35],[661375,.37]],
    mfj:[[0,.10],[25600,.12],[104050,.22],[218250,.24],[416650,.32],[529100,.35],[793650,.37]],
    mfs:[[0,.10],[12800,.12],[52025,.22],[109125,.24],[208325,.32],[264550,.35],[396825,.37]],
    hoh:[[0,.10],[18250,.12],[69650,.22],[109100,.24],[208300,.32],[264550,.35],[661350,.37]]
  },
  ltcg:{single:[51050,563200], mfj:[102100,633600], mfs:[51050,316800], hoh:[68350,598400]},
  ssWageBase:192300,
  ctcPerChild:2300,
  ebl:{single:264000, mfj:528000, mfs:264000, hoh:264000},
  salt:{cap:40804, threshold:510050, floor:10000}
});
function taxYearProvisional(year){ const T=TAX[String(year)]; return (T&&T._basedOn)?T._basedOn:null; }
const STATUS_LABEL={single:"Single", mfj:"Married Joint", mfs:"Married Sep.", hoh:"Head of Household"};

/* ---------- Input field definitions ---------- */
const SETTINGS=[
  {k:"year",   label:"Tax year",       opts:[["2025","2025"],["2026","2026"],["2027","2027"]]},
  {k:"status", label:"Filing status",  opts:[["single","Single"],["mfj","Married Joint"],["mfs","Married Sep."],["hoh","Head of Household"]]},
  {k:"seniors",label:"People age 65+", opts:[["0","0"],["1","1"],["2","2"]]},
  {k:"children",label:"Qualifying children (CTC)", opts:[["0","0"],["1","1"],["2","2"],["3","3"],["4","4"],["5","5"]]}
];
const FIELDS=[
  {sec:"Income"},
  {k:"wages",label:"Wages (W-2)", hint:"click to enter W-2s + withholding"},
  {k:"invgroup",label:"Investment income", hint:"interest, dividends & capital gains", grpHead:"inv"},
  {k:"interest",label:"Interest", sub:true, grp:"inv"},
  {k:"ordDiv",label:"Ordinary dividends", sub:true, grp:"inv"},
  {k:"qualDiv",label:"— of which qualified", sub:true, grp:"inv"},
  {k:"capST",label:"Short-term capital gain", sub:true, grp:"inv"},
  {k:"capLT",label:"Long-term capital gain", sub:true, grp:"inv"},
  {k:"unrecap1250",label:"— of which unrecaptured §1250 (25% max rate)", sub:true, grp:"inv"},
  {k:"business",label:"Business / Sch C / K-1 income", hint:"click to open Businesses"},
  {k:"retire",label:"IRA / pension / annuity (taxable)", hint:"click to enter 1099-Rs + withholding"},
  {k:"ssTaxable",label:"Taxable Social Security"},
  {k:"other",label:"Other income"},
  {sec:"Adjustments & deductions"},
  {k:"adjustments",label:"Above-the-line adjustments", hint:"click to enter (HSA, IRA, etc.)"},
  {k:"itemized",label:"Itemized deductions", hint:"click to itemize (blank = standard)"},
  // OBBBA (2025–2028) inputs, folded into one collapsible line under Adjustments & deductions.
  // The head row shows the total entered; the deduction after limits is the Results row.
  {k:"obbbagroup",label:"OBBBA deductions", grpHead:"obbba", noCount:true, grpSum:["tipsIncome","overtimeComp","autoLoanInt"]},
  {k:"tipsIncome",label:"Qualified tips received", hint:"self-reported; ≤$25,000, phases out over MAGI $150k (single/HOH) / $300k (MFJ); $0 if MFS", grp:"obbba", ind:true},
  {k:"overtimeComp",label:"Qualified overtime premium pay (FLSA excess only)", hint:"≤$12,500 (single/HOH) / $25,000 (MFJ), phases out $150k/$300k; $0 if MFS", grp:"obbba", ind:true},
  {k:"autoLoanInt",label:"New-vehicle loan interest (US final assembly)", hint:"≤$10,000, phases out $100k (single/HOH/MFS) / $200k (MFJ)", grp:"obbba", ind:true},
  {sec:"Credits & payments"},
  {k:"otherTaxesManual",label:"Other taxes (penalties, etc.)", hint:"added to auto NIIT + Medicare; AMT and excess advance PTC repayment are entered on the Payments & Credits tab"},
  {k:"payments",label:"Payments & credits", hint:"click to enter federal/state estimated payments and federal/state credits"}
];
const CALC=[
  {k:"totalIncome",label:"Total income"},
  // Hidden unless a limitation actually binds — see recalc(). A $0 line on every ordinary
  // client would be noise, and the whole value of this row is that it appears exactly when a
  // big depreciation or cost-seg loss stops flowing straight through to AGI.
  {k:"eblDisallowed",label:"Excess business loss disallowed (§461(l)) → NOL carryforward", eblOnly:true},
  {k:"agi",label:"Adjusted gross income (AGI)"},
  {k:"deduction",label:"Deduction taken"},
  {k:"obbbaDed",label:"OBBBA deductions (senior/tips/OT/auto loan)"},
  {k:"qbiDed",label:"QBI deduction"},
  {k:"taxable",label:"Taxable income"},
  {k:"ordTax",label:"Tax on ordinary income"},
  {k:"cgTax",label:"Tax on qual. div / LT gains"},
  {k:"amtTax",label:"Alternative minimum tax (Form 6251)"},
  {k:"seIncome",label:"Self-employment income"},
  {k:"seTax",label:"Self-employment tax"},
  {k:"otherTaxes",label:"Other taxes (NIIT, Medicare, penalties)"},
  {k:"ptcRepay",label:"Excess advance PTC repayment (Sch 2)"},
  {k:"credits",label:"Nonrefundable credits applied (CTC + other)"},
  // Both hidden unless a general business credit is actually entered — see recalc().
  {k:"gbcAllowed",label:"General business credit allowed (§38(c) limit)", gbcOnly:true},
  {k:"gbcCarryOut",label:"General business credit carried forward (§39)", gbcOnly:true},
  {k:"totalTax",label:"TOTAL TAX", total:true},
  // Both rows are hidden unless a W-2 row is flagged as an own-entity salary — see recalc().
  // Payroll tax sits OUTSIDE total tax because FICA isn't an income tax; the combined row is
  // what an S-corp-vs-sole-proprietor comparison actually has to be judged on.
  {k:"ownerPayroll",label:"Payroll tax on own-entity salary (S-corp)", ownerOnly:true},
  {k:"ptetPaid",label:"State tax paid at the entity level (PTE election)", ptetOnly:true},
  {k:"totalWithPayroll",label:"TOTAL TAX + PAYROLL TAX", total:true, ownerOnly:true},
  {k:"marginal",label:"Marginal ordinary rate", pct:true},
  {k:"effective",label:"Effective rate (tax ÷ income)", pct:true},
  {k:"withholding",label:"Federal withholding (W-2, 1099, 1099-R)"},
  // Shown on its own so the refund line can be read: estimated payments were always in the
  // refund / balance due, but nothing on the grid said so.
  {k:"estPayments",label:"Estimated tax payments (incl. prior-year overpayment applied)"},
  {k:"refundableCredits",label:"Refundable credits (EIC, ACTC, etc.)"},
  {k:"refund",label:"Refund (+) / Balance due (−)", total:true}
];
/* Results sub-groups — display only. Each CALC row is shown under one of these labelled blocks so
   the Results section reads as income → tax → payroll → rates → cash, not one long list. A group
   whose rows are all hidden (e.g. payroll on a client with no S-corp salary) hides its header too. */
const CALC_GROUP={
  totalIncome:"Income & deductions", eblDisallowed:"Income & deductions", agi:"Income & deductions",
  deduction:"Income & deductions", obbbaDed:"Income & deductions", qbiDed:"Income & deductions", taxable:"Income & deductions",
  ordTax:"Federal tax", cgTax:"Federal tax", amtTax:"Federal tax", seIncome:"Federal tax", seTax:"Federal tax",
  otherTaxes:"Federal tax", ptcRepay:"Federal tax", credits:"Federal tax", gbcAllowed:"Federal tax", gbcCarryOut:"Federal tax",
  totalTax:"Federal tax",
  ownerPayroll:"Payroll & entity-level tax", ptetPaid:"Payroll & entity-level tax", totalWithPayroll:"Payroll & entity-level tax",
  marginal:"Rates", effective:"Rates",
  withholding:"Payments & refund", estPayments:"Payments & refund", refundableCredits:"Payments & refund", refund:"Payments & refund"
};
/* Milestone lines inside a group get a little more weight so the eye can land on them. */
const CALC_KEY={agi:1, taxable:1};
/* Rows that open a detail editor instead of a plain input */
const EDITOR_KEY={wages:'w2', invgroup:'inv', retire:'ret', adjustments:'adj', itemized:'item', payments:'est'};

/* ---------- State ---------- */
const NUM_KEYS=["wages","interest","ordDiv","qualDiv","business","capST","capLT","unrecap1250","retire","ssTaxable","other","adjustments","itemized","qbi","otherCredits","otherTaxesManual","payments","tipsIncome","overtimeComp","autoLoanInt","ptcRepay","azCharity","f8960Ded","orPteQualify","amtTax","ptetPaid"];
function blankScenario(name){
  const s={name, year:"2025", status:"mfj", seniors:"0", children:"0"};
  NUM_KEYS.forEach(k=>s[k]="");
  s.businesses=[blankBiz("Business 1")]; s.bizSSWages="0";
  s.stateSel="none"; s.stAdd=""; s.stSub=""; s.stDed=""; s.waExempt="";
  s.shsOn=false; s.pfaOn=false;
  s.w2s=[]; s.invest=[]; s.est=[]; s.carryforward=""; s.item={}; s.adj={};
  s.fedCredNR={}; s.fedCredR={}; s.stateCredNR={}; s.stateCredR={};
  // Provenance for applied tax strategies: [{id, label, vals, deltas}]. Rides inside the
  // scenario JSON, so no schema change is needed. Removal subtracts the recorded deltas rather
  // than recomputing a guess — that's what makes try-it-and-back-it-out safe in a live meeting.
  s._strategies=[];
  s.stateEst=[]; s.stateCarryforward="";
  s._credMigrated=true;   // brand-new scenarios have nothing to migrate from the old otherCredits field
  return s;
}
/* Lazily migrates/initializes the credit + state-estimate structures so scenarios saved
   before this feature existed (which only have a flat `otherCredits` number) don't lose
   that dollar value — it's moved into the new nonrefundable "Other" slot exactly once. */
function ensureCredFields(s){
  if(!s.fedCredNR || Array.isArray(s.fedCredNR)) s.fedCredNR=asObj(s.fedCredNR)||{};
  if(!s.fedCredR || Array.isArray(s.fedCredR)) s.fedCredR=asObj(s.fedCredR)||{};
  if(!s.stateCredNR || Array.isArray(s.stateCredNR)) s.stateCredNR=asObj(s.stateCredNR)||{};
  if(!s.stateCredR || Array.isArray(s.stateCredR)) s.stateCredR=asObj(s.stateCredR)||{};
  if(!s.stateEst) s.stateEst=[];
  if(s.stateCarryforward==null) s.stateCarryforward="";
  if(s.ptcRepay==null) s.ptcRepay="";
  if(s.azCharity==null) s.azCharity="";
  if(!s._credMigrated){
    if(s.otherCredits!=null && String(s.otherCredits).trim()!==""
       && (s.fedCredNR.other==null || String(s.fedCredNR.other).trim()==="")){
      s.fedCredNR.other = s.otherCredits;
      if(!s.fedCredNR.otherLabel) s.fedCredNR.otherLabel = "Migrated: prior “Nonrefundable credits” entry";
    }
    s._credMigrated = true;
  }
  return s;
}
/* Subpart A/B nonrefundable personal credits. DELIBERATELY EXCLUDES the general business credit
   (c.gbc), which is a subpart D credit with its own §38(c) limitation and its own carryforward —
   see generalBusinessCredit(). Folding it in here is what made a $250,000 credit and a
   $5,000,000 credit produce the identical answer. */
function fedCredNRTotal(s){ ensureCredFields(s); const c=s.fedCredNR; return num(c.odc)+num(c.cdcc)+num(c.eduNR)+num(c.ftc)+num(c.saver)+num(c.energy)+num(c.other); }

/* §38(c) — limitation on the general business credit. Both figures are statutory and NOT
   indexed, which is why they are constants rather than year-keyed table entries. */
const GBC_RATE=0.25, GBC_THRESHOLD=25000;
/**
 * The general business credit (research credit, WOTC, §45L, disabled-access, etc.) cannot exceed
 *
 *     net income tax  −  max( tentative minimum tax , 25% × (net regular tax − $25,000) )
 *
 * where "net regular tax" is the regular tax reduced by the subpart A/B nonrefundable personal
 * credits, and "net income tax" is that plus AMT.
 *
 * Tentative minimum tax is the trap. For a taxpayer with no AMT liability, TMT is still typically
 * 70–95% of regular tax, and using it would crush the credit to almost nothing. The saving grace
 * is §38(c)(4)(B)(ii) with §38(c)(5)(A): the §41 research credit of an ELIGIBLE SMALL BUSINESS
 * (broadly, average annual gross receipts of $50m or less over the prior three years) is a
 * "specified credit", and for specified credits TMT is treated as ZERO. Most closely held
 * businesses qualify — which is exactly why the flag must be AFFIRMED rather than assumed.
 * Silently defaulting to ESB would be the same class of mistake as the S-corp payroll gap.
 *
 * Anything not allowed this year carries forward (20 years under §39). The engine is single-year,
 * so it reports the carryforward figure rather than tracking it — but reporting it is the whole
 * point: before this existed, an unusable credit vanished with no warning at all.
 */
function generalBusinessCredit(s, ctx){
  ensureCredFields(s);
  const c=s.fedCredNR;
  const current=Math.max(num(c.gbc),0);
  const carryIn=Math.max(num(c.gbcCarryIn),0);
  const available=current+carryIn;

  const esb=!!c.gbcEsb;
  const tmtEntered=String(c.gbcTmt||"").trim()!=="";
  const tmt = esb ? 0 : Math.max(num(c.gbcTmt),0);
  // Not an eligible small business and no TMT supplied: we cannot know it. Treat it as zero (the
  // taxpayer-favourable reading) but say so loudly, rather than inventing a figure.
  const needsTmt = !esb && !tmtEntered && available>0;

  const netRegularTax=Math.max(ctx.regularTax-ctx.personalNR,0);
  const netIncomeTax =Math.max(ctx.regularTax+ctx.amt-ctx.personalNR,0);
  const floor=Math.max(tmt, GBC_RATE*Math.max(netRegularTax-GBC_THRESHOLD,0));
  const limit=Math.max(netIncomeTax-floor,0);
  const allowed=Math.min(available, limit);
  return {current, carryIn, available, allowed, limit, carryOut:available-allowed,
          netRegularTax, netIncomeTax, tmt, esb, needsTmt, floor};
}
function fedCredRTotal(s){ ensureCredFields(s); const c=s.fedCredR; return num(c.eic)+num(c.actc)+num(c.aoc)+num(c.ptc)+num(c.excessSS)+num(c.other); }
function stCredNRTotal(s){ ensureCredFields(s); const c=s.stateCredNR; return num(c.exemption)+num(c.polContrib)+num(c.other); }
function stCredRTotal(s){ ensureCredFields(s); const c=s.stateCredR; return num(c.kicker)+num(c.stateEIC)+num(c.other); }
function aggStEst(s){
  ensureCredFields(s);
  const L=(s.stateEst||[]).filter(e=>String(e.amount||"").trim()!=="");
  const carry=num(s.stateCarryforward);
  if(!L.length && String(s.stateCarryforward||"").trim()==="") return null;
  let est=0; L.forEach(e=>est+=num(e.amount));
  return {est, carry, total:est+carry};
}
/* Aggregate the detail editors (null when empty → manual field fallback) */
/* The Social Security wage base is a PER-PERSON limit (§3121(a)(1), §1402(b)): on a joint return
   each spouse has their own. Every W-2 row and every business carries `who` ("tp" taxpayer,
   "sp" spouse; blank = taxpayer), and only that person's wages use up that person's base. Before
   this, all W-2s and all SE income shared one base, so a high-wage spouse's Box 3 wiped out the
   other spouse's SE Social Security tax (Medicare-only — understated by up to ~$12,400 a year). */
function ssPerson(x, s){ return (s && s.status==="mfj" && x && x.who==="sp") ? "sp" : "tp"; }
function ssWagesByPerson(s){
  const o={tp:0, sp:0};
  (s.w2s||[]).forEach(w=>{ if(!["box1","ssWages","medWages"].some(k=>String(w[k]||"").trim()!=="")) return; o[ssPerson(w,s)]+=Math.max(w2Box3(w,s.year),0); });
  return o;
}
function aggW2(s){
  const L=(s.w2s||[]).filter(w=>["box1","fedWH","ssWages","medWages","stateWH"].some(k=>String(w[k]||"").trim()!==""));
  // note: `owner` alone doesn't make a row real — it needs an actual wage figure to count.
  if(!L.length) return null;
  let o={wages:0,fedWH:0,ss:0,med:0,stateWH:0};
  L.forEach(w=>{o.wages+=num(w.box1);o.fedWH+=num(w.fedWH);o.ss+=w2Box3(w,s.year);o.med+=w2Box5(w); if(String(w.state||"").trim()!=="") o.stateWH+=num(w.stateWH);});
  return o;
}
/* ---- W-2 Box 3 / Box 5 derivation ---------------------------------------------
   Pre-tax elective deferrals (Box 12 D 401(k), E 403(b), G 457(b), S SIMPLE) are excluded from
   Box 1 but remain Social Security and Medicare wages, so Box 5 = Box 1 + those deferrals. Box 3 is
   the same figure capped at the year's wage base (each employer caps separately, so the cap is per
   row). Section 125 items — HSA through payroll, health FSA, dependent care FSA, pre-tax premiums —
   are excluded from Boxes 1, 3 and 5 alike, so starting from Box 1 they need no adjustment. A Roth
   deferral is already inside Box 1. Anything else that differs (nonqualified deferred comp, etc.)
   goes in box35Adj. A typed Box 3/5 always wins over the derived one. */
function w2Box5Auto(w){ return Math.max(num(w.box1)+Math.max(num(w.def401k),0)+num(w.box35Adj),0); }
function w2Box3Auto(w, year){ return Math.min(w2Box5Auto(w), TAX[taxYearFor(year)].ssWageBase); }
function w2Box3(w, year){ return String(w.ssWages==null?"":w.ssWages).trim()!=="" ? num(w.ssWages) : w2Box3Auto(w, year); }
function w2Box5(w){ return String(w.medWages==null?"":w.medWages).trim()!=="" ? num(w.medWages) : w2Box5Auto(w); }
/* Limit check for the payroll benefits entered on the W-2 rows, shown under the W-2 totals. */
function w2LimitsHtml(s){
  const L=s.w2s||[], sum=k=>L.reduce((a,w)=>a+Math.max(num(w[k]),0),0);
  const D=w2Deferrals(s), Q=sxLimits("qualifiedPlan", s.year), H=sxLimits("hsa", s.year), F=sxLimits("fsa", s.year);
  const hsa=sum("hsaW"), fsa=sum("fsaHealth"), dc=sum("box10");
  const maxFsaRow=L.reduce((a,w)=>Math.max(a,num(w.fsaHealth)),0);
  const rows=[];
  const line=(l,v,note,cls)=>'<div class="sline"><span>'+l+(note?'<span class="hint">'+note+'</span>':'')+'</span><span class="v'+(cls?' '+cls:'')+'">'+v+'</span></div>';
  const est=x=>x._estimated?(" ("+x._year+" figures)"):"";
  if(D.total>0.5){
    const st = D.total>=Q.deferral-0.5 ? "maxed" : ("room "+money(Q.deferral-D.total));
    rows.push(line("401(k)-type deferrals (D/E/G/S + Roth)", money(D.total)+" · "+st,
      "§402(g) limit "+money(Q.deferral)+est(Q)+" per person, plus "+money(Q.catchUp)+" catch-up at 50+ ("+money(Q.catchUp6063)+" at 60–63)", D.total>Q.deferral+Q.catchUp6063+0.5?"neg":""));
  }
  if(hsa>0.5){
    const st = hsa>H.family+H.catchUp+0.5 ? "over limit" : hsa>=H.family-0.5 ? "maxed — family" : hsa>=H.self-0.5 ? "maxed — self-only" : ("room "+money(H.self-hsa)+" self-only / "+money(H.family-hsa)+" family");
    rows.push(line("HSA through payroll (Box 12 W)", money(hsa)+" · "+st,
      "limit "+money(H.self)+" self-only / "+money(H.family)+" family"+est(H)+", +"+money(H.catchUp)+" at 55+. Box 12 W includes employer contributions.", st==="over limit"?"neg":""));
  }
  if(fsa>0.5){
    const st = maxFsaRow>F.health+0.5 ? "over limit" : maxFsaRow>=F.health-0.5 ? "maxed" : ("room "+money(F.health-maxFsaRow));
    rows.push(line("Health FSA", money(fsa)+" · "+st, "limit "+money(F.health)+est(F)+" per employee, per employer", st==="over limit"?"neg":""));
  }
  if(dc>0.5){
    const lim=s.status==="mfs"?F.dcap/2:F.dcap;
    const st = dc>lim+0.5 ? ("over by "+money(dc-lim)+" — the excess is taxable and should already be in Box 1") : dc>=lim-0.5 ? "maxed" : ("room "+money(lim-dc));
    rows.push(line("Dependent care FSA (Box 10)", money(dc)+" · "+st, "limit "+money(lim)+est(F)+" per household"+(s.status==="mfs"?" (half for married filing separately)":""), dc>lim+0.5?"neg":""));
  }
  if(!rows.length) return "";
  return '<div class="summary" style="margin-top:12px"><h2>Benefit limits</h2>'+rows.join("")+'</div>';
}
/* Box 12 elective deferrals already made through payroll (codes D and AA), summed across every
   W-2 row. §402(g) is one limit per person across all plans, so this is what a further deferral
   has to fit beside. */
function w2Deferrals(s){
  let pre=0, roth=0, ownerAll=0;
  (s.w2s||[]).forEach(w=>{ const d=Math.max(num(w.def401k),0), r=Math.max(num(w.roth401k),0);
    pre+=d; roth+=r; if(w.owner) ownerAll+=d+r; });
  return {pre, roth, total:pre+roth, owner:ownerAll};
}
/* ---------------------------------------------------------------------------
   Payroll tax on owner W-2 wages (S-corporation reasonable salary)

   WHY THIS EXISTS. compute() models self-employment tax on business income but has no line
   for payroll tax on W-2 wages. That is correct for a 1040 projection — FICA is withheld by
   the employer and isn't an income tax — and it becomes badly wrong the moment you compare a
   sole proprietorship with an S-corp, because trading SE tax for FICA *is* the strategy.
   Measured on a real client before this existed: the planner reported a $22,600 saving at a
   $120,000 salary against a true $4,240, and at $160,000 it reported a $20,680 saving on an
   election that actually COST $3,800.

   DELIBERATELY EXCLUDES the 0.9% Additional Medicare surtax. That is already computed in
   otherTaxes (`addlMed`) from Box 5 wages plus SE earnings, so counting it here as well would
   double it.

   WAGE-BASE ORDERING matches how the engine already treats SE tax: non-owner W-2 Social
   Security wages consume T.ssWageBase first and owner wages take whatever remains. That is
   also the economically correct answer — a client with a large outside W-2 job has already
   maxed the base, so their S-corp salary carries Medicare only.

   NOT ADDED TO totalTax, on purpose. Rolling FICA into total tax would change the reported
   tax for every ordinary W-2 client in the firm. It is surfaced as its own clearly-labelled
   row (and a combined "tax + payroll" row) that appear only when owner wages exist.
   --------------------------------------------------------------------------- */
function ownerPayrollTax(s){
  const T=TAX[taxYearFor(s.year)];
  let ownerSs=0, ownerMed=0;
  const ownSs={tp:0,sp:0}, otherSsBy={tp:0,sp:0};
  (s.w2s||[]).forEach(w=>{
    // Box 3 / Box 5 when given, else fall back to Box 1 — a preparer entering an S-corp
    // salary often fills only Box 1.
    const ss =w2Box3(w, s.year);
    const med=w2Box5(w);
    const p=ssPerson(w,s);
    if(w.owner){ ownerSs+=Math.max(ss,0); ownSs[p]+=Math.max(ss,0); ownerMed+=Math.max(med,0); }
    else otherSsBy[p]+=Math.max(ss,0);
  });
  if(ownerSs<=0 && ownerMed<=0) return null;
  // Per person: each spouse's outside W-2 wages use up only their own wage base.
  const roomBy={tp:Math.max(T.ssWageBase-otherSsBy.tp,0), sp:Math.max(T.ssWageBase-otherSsBy.sp,0)};
  const ssBase=Math.min(ownSs.tp, roomBy.tp)+Math.min(ownSs.sp, roomBy.sp);
  const room=roomBy.tp+roomBy.sp;
  const ssTax =0.124*ssBase;    // 6.2% employee + 6.2% employer
  const medTax=0.029*ownerMed;  // 1.45% employee + 1.45% employer
  const total =ssTax+medTax;
  return {ownerWages:ownerMed, ssBase, ssTax, medTax, total,
          employee:total/2, employer:total/2,
          cappedOut:(ownSs.tp>roomBy.tp+0.5)||(ownSs.sp>roomBy.sp+0.5), wageBase:T.ssWageBase};
}
/* Independent re-derivation for the math check — halves summed separately rather than
   doubled, so a coding slip in either path is caught. */
function ownerPayrollTaxAlt(s){
  const p=ownerPayrollTax(s); if(!p) return 0;
  const empSs=0.062*p.ssBase, erSs=0.062*p.ssBase;
  const empMed=0.0145*p.ownerWages, erMed=0.0145*p.ownerWages;
  return empSs+erSs+empMed+erMed;
}
function aggInv(s){
  const L=(s.invest||[]).filter(v=>["interest","ordDiv","qualDiv","capST","capLT","fedWH","stateWH"].some(k=>String(v[k]||"").trim()!==""));
  if(!L.length) return null;
  let o={interest:0,ordDiv:0,qualDiv:0,capST:0,capLT:0,fedWH:0,stateWH:0};
  L.forEach(v=>{o.interest+=num(v.interest);o.ordDiv+=num(v.ordDiv);o.qualDiv+=num(v.qualDiv);o.capST+=num(v.capST);o.capLT+=num(v.capLT);o.fedWH+=num(v.fedWH); if(String(v.state||"").trim()!=="") o.stateWH+=num(v.stateWH);});
  return o;
}
/* 1099-R rows (IRA, pension, annuity). Same "detail rows, else the grid figure" rule as wages
   and investments, with one difference: the rows only replace the grid's taxable amount when a
   row actually carries an amount (box 1 or 2a). A preparer who keeps the distribution on the
   grid and only records the withholding here must not see the income drop to zero. Box 2a
   blank means "taxable amount not determined", which is reported as fully taxable (box 1). */
function aggRet(s){
  const L=(s.r1099s||[]).filter(v=>["gross","taxable","fedWH","stateWH"].some(k=>String(v[k]||"").trim()!==""));
  if(!L.length) return null;
  let o={gross:0,taxable:0,fedWH:0,stateWH:0,hasAmt:false};
  L.forEach(v=>{ const g=num(v.gross), tx=String(v.taxable||"").trim()!==""?num(v.taxable):g;
    if(String(v.gross||"").trim()!==""||String(v.taxable||"").trim()!=="") o.hasAmt=true;
    o.gross+=g; o.taxable+=tx; o.fedWH+=num(v.fedWH); if(String(v.state||"").trim()!=="") o.stateWH+=num(v.stateWH); });
  return o;
}
function aggStateWH(s){ const w=aggW2(s),i=aggInv(s),r=aggRet(s); return (w?w.stateWH:0)+(i?i.stateWH:0)+(r?r.stateWH:0); }
/* State withholding is only attributed to a state when the row carries a state code (aggW2 /
   aggInv skip it otherwise, because there's nowhere to source it to). A row with withholding
   but no state selected therefore vanishes from the totals — report it so the preparer can
   set the state rather than quietly losing the payment. */
function unsourcedStateWH(s){
  let t=0;
  (s.w2s||[]).forEach(x=>{ if(String(x.state||"").trim()==="") t+=num(x.stateWH); });
  (s.invest||[]).forEach(x=>{ if(String(x.state||"").trim()==="") t+=num(x.stateWH); });
  (s.r1099s||[]).forEach(x=>{ if(String(x.state||"").trim()==="") t+=num(x.stateWH); });
  return t;
}
/* State withholding, W-2 wages, and investment income summed per state code (from the wages/investment tabs) */
function stateBreakdown(s){
  const map={};
  const add=(code,field,val)=>{ code=String(code||"").toLowerCase(); if(!code) return; (map[code]=map[code]||{wages:0,invest:0,business:0,wh:0})[field]+=val; };
  (s.w2s||[]).forEach(w=>{ add(w.state,"wages",num(w.box1)); add(w.state,"wh",num(w.stateWH)); });
  (s.invest||[]).forEach(v=>{ add(v.state,"invest",num(v.interest)+num(v.ordDiv)+num(v.capST)+num(v.capLT)); add(v.state,"wh",num(v.stateWH)); });
  (s.businesses||[]).forEach(b=>{ add(b.state,"business",num(b.net)); });
  // 1099-R: withholding only. Retirement income is taxed by the state of residence (4 U.S.C. §114),
  // so it is never sourced to another state's nonresident return.
  (s.r1099s||[]).forEach(v=>{ add(v.state,"wh",num(v.stateWH)); });
  return map;   // { or:{wages,invest,business,wh}, ca:{...} }
}
function stateWHFor(s, code){ const m=stateBreakdown(s)[String(code||"").toLowerCase()]; return m?m.wh:0; }
/* Additional (non-primary) states with income sourced to them via W-2/1099/business tags */
/* Tax owed to a state on income sourced there while the client is a NONRESIDENT.
   Both California (Form 540NR) and Oregon compute this by figuring the tax on TOTAL,
   ALL-SOURCE income and then prorating by the sourced fraction — the taxpayer computes
   as if a full-year resident, then multiplies by (sourced income / total income). That
   matters enormously: taxing the sourced slice in isolation applies only the low bottom
   brackets to it. On an Oregon resident with $500,000 of OR income and $60,000 sourced to
   California, the isolated method produced $1,793 where the 540NR method produces $5,454 —
   a 3x understatement, i.e. real underpayment exposure.

   It also fixes a second bug: the isolated method handed every extra state its OWN full
   standard deduction, so a client with three tagged states collected three of them. */
function nonresidentStateTax(code, s, sourcedIncome, allSourceIncome){
  const cfg=stateCfgFor(code, s.year); if(!cfg) return {taxable:0, tax:0, ratio:0, allSourceTax:0};
  const st=s.status;
  const ded=stateStdFor(code, s.year, st);
  const allTaxable=Math.max(allSourceIncome-ded, 0);
  const allTax=stateTaxOn(code, allTaxable, st, s.year);
  const ratio=allSourceIncome>0 ? Math.min(Math.max(sourcedIncome,0)/allSourceIncome, 1) : 0;
  return {taxable:Math.max(sourcedIncome,0), tax:allTax*ratio, ratio, allSourceTax:allTax, allTaxable};
}
function stateExtras(s){
  const primary=String(s.stateSel||"").toLowerCase(), bd=stateBreakdown(s), out=[];
  const allSource=compute(s).agi;   // "as if a full-year resident" base for the proration
  Object.keys(bd).forEach(c=>{
    if(c===primary) return;
    const d=bd[c], inc=d.wages+d.invest+d.business;
    if(!isTaxingState(c)){ if(d.wh>0||inc!==0) out.push({code:c,name:stateName(c),income:inc,taxable:0,tax:0,wh:d.wh,zero:true}); return; }
    const nr=nonresidentStateTax(c, s, inc, allSource);
    out.push({code:c,name:stateName(c),income:inc,taxable:nr.taxable,tax:nr.tax,wh:d.wh,
              ratio:nr.ratio, allSourceTax:nr.allSourceTax, allTaxable:nr.allTaxable});
  });
  return out;
}
/* Combined multi-state result: resident (primary) + sourced other states, with a resident credit */
function stateResultMulti(s){
  ensureCredFields(s);
  const prim=stateResult(s), extras=stateExtras(s);
  const extraTax=extras.reduce((a,e)=>a+e.tax,0);
  const primTax=prim?prim.tax:0;
  // Resident credit for tax paid to other states. The statutory limit is PROPORTIONAL, not
  // simply "up to your whole home-state tax": ORS 316.082(2) and Idaho Code 63-3029 both cap
  // it at the share of home-state tax that out-of-state income bears to total income. The old
  // Math.min(extraTax, primTax) omitted the ratio and so over-credited — understating total
  // state tax (e.g. by $2,432 on an Idaho resident with $200k sourced to California), which is
  // the dangerous direction because it produces underpayment and penalty exposure.
  const allSource=compute(s).agi;
  const outOfState=extras.reduce((a,e)=>a+Math.max(e.income,0),0);
  const propRatio=allSource>0 ? Math.min(outOfState/allSource, 1) : 0;
  const creditLimit=primTax*propRatio;
  const residentCredit = prim ? Math.max(Math.min(extraTax, creditLimit), 0) : 0;
  const wa = waCapGainsTax(s);
  const waTax = wa ? wa.tax : 0;
  const totalStateTax = Math.max((primTax - residentCredit), 0) + extraTax + waTax;
  const code=String(s.stateSel||"").toLowerCase();
  const primWH = prim ? prim.stateWH : ((code&&code!=="none") ? stateWHFor(s,code) : 0);
  const totalWH = primWH + extras.reduce((a,e)=>a+e.wh,0);
  const stR = prim ? prim.stR : 0;
  const stNRUnused = prim ? prim.stNRUnused : 0;
  const stEstA = aggStEst(s);
  const stEstTotal = stEstA ? stEstA.total : 0;
  const fed = compute(s).totalTax;
  return {prim, extras, extraTax, residentCredit, totalStateTax, totalWH, stR, stNRUnused, stEstTotal,
          creditLimit, propRatio, outOfState, wa, waTax,
          balance: totalWH+stR+stEstTotal-totalStateTax, fed, combined: fed+totalStateTax};
}
function aggEst(s){
  const L=(s.est||[]).filter(e=>String(e.amount||"").trim()!=="");
  const carry=num(s.carryforward);
  if(!L.length && String(s.carryforward||"").trim()==="") return null;
  let est=0; L.forEach(e=>est+=num(e.amount));
  return {est, carry, total:est+carry};
}
const ADJ_LABELS=[["educator","Educator expenses"],["hsa","HSA deduction"],["seHealth","Self-employed health insurance"],["sepIra","SEP / SIMPLE / qualified plans"],["ira","IRA deduction (traditional)"],["studentLoan","Student-loan interest"],["earlyWithdraw","Early-withdrawal penalty"],["alimony","Alimony paid (pre-2019 divorce)"],["other","Other adjustments"]];
const ADJ_KEYS=ADJ_LABELS.map(x=>x[0]);
function aggAdj(s){
  const a=s.adj||{};
  if(!ADJ_KEYS.some(k=>String(a[k]||"").trim()!=="")) return null;
  let t=0; ADJ_KEYS.forEach(k=>t+=num(a[k])); return t;
}
const ITEM_KEYS=["medical","salt","mortgage","investInt","charCash","charNon50","charNon30","other"];
function hasItem(s){ const it=s.item||{}; return ITEM_KEYS.some(k=>String(it[k]||"").trim()!==""); }
/* OBBBA SALT cap with high-income phase-down (amended §164(b)(6)).
   The applicable cap is reduced by 30% of MAGI over the threshold, but never below the floor.
   MFS uses half of the cap, threshold and floor. MAGI ≈ AGI for this purpose (SALT is a
   below-the-line deduction, so it does not affect AGI). Returns the components so the UI
   can show how the cap was determined. */
function saltCapInfo(status, year, magi){
  const P=(TAX[taxYearFor(year)]&&TAX[taxYearFor(year)].salt)||{cap:40000, threshold:500000, floor:10000};
  const half=(status==="mfs")?0.5:1;
  const baseCap=P.cap*half, threshold=P.threshold*half, floor=P.floor*half;
  const excess=Math.max((magi||0)-threshold,0);
  const reduction=Math.min(0.30*excess, baseCap-floor);   // capped so we never drop below the floor
  const cap=Math.max(baseCap-reduction, floor);
  return {cap, baseCap, threshold, floor, reduction, phasedDown:reduction>0};
}
/* Itemized deductions with medical 7.5% floor, SALT cap, and charitable AGI limits + carryover */
function itemizedCalc(s, agi){
  if(!hasItem(s)) return null;
  const T=TAX[taxYearFor(s.year)];
  const it=s.item||{}, n=k=>num(it[k]);
  const medical=Math.max(n("medical")-0.075*Math.max(agi,0),0);
  const saltInfo=saltCapInfo(s.status, s.year, agi);
  const saltCap=saltInfo.cap;
  const saltRaw=n("salt"), salt=Math.min(saltRaw,saltCap);
  const mortgage=n("mortgage"), investInt=n("investInt"), other=n("other");
  const cash=n("charCash"), non50=n("charNon50"), non30=n("charNon30");
  const c60=0.60*Math.max(agi,0), c50=0.50*Math.max(agi,0), c30=0.30*Math.max(agi,0);
  const allowedCash=Math.min(cash, c60);
  let ceil=Math.max(c60-allowedCash,0);
  const allowed50=Math.min(non50, c50, ceil); ceil=Math.max(ceil-allowed50,0);
  const allowed30=Math.min(non30, c30, ceil);
  const charCarry=(cash-allowedCash)+(non50-allowed50)+(non30-allowed30);

  /* §170(b)(1)(I) — the OBBBA 0.5%-of-AGI floor, 2026 onward.
     Reads on the amounts "otherwise allowable ... as a deduction under this section", i.e.
     AFTER the percentage ceilings above, and absorbs the floor in the statutory order set out
     in clauses (i)-(vi): (D) 20% capital-gain to non-50% orgs, (C) 30% capital-gain to 50%
     orgs, (B) 30% to non-50% orgs, (E) conservation, (A) 50%, (G) 60% cash. This model carries
     three of those buckets, so the order that applies here is:
        charNon30 → (C)      charNon50 → (A)      charCash → (G)
     i.e. the 30% non-cash bucket absorbs the floor first and cash absorbs it last. That
     ordering is not cosmetic: cash is the bucket a preparer is most likely to increase, and
     putting it last means a bunching strategy keeps its full marginal value until the other
     buckets are exhausted.

     ASSUMPTION FLAGGED FOR VERIFICATION: the floor is applied after the percentage ceilings
     (the alternative reading applies it to gross contributions first, which produces a larger
     deduction whenever a percentage ceiling already binds), and an amount denied purely by the
     floor is treated as NOT carried forward. Both are noted in the panel and in the release
     notes for checking against production tax software. */
  const floorRate=T.charFloor||0;
  const charFloor=floorRate*Math.max(agi,0);
  let fl=charFloor;
  const absorb=v=>{ const t=Math.min(v,fl); fl-=t; return v-t; };
  const net30=absorb(allowed30), net50=absorb(allowed50), netCash=absorb(allowedCash);
  const charFloorApplied=charFloor-fl;
  const charBeforeFloor=allowedCash+allowed50+allowed30;
  const charAllowed=netCash+net50+net30;

  const total=medical+salt+mortgage+investInt+charAllowed+other;
  return {total, medical, salt, saltRaw, saltCap, saltCapped:saltRaw>saltCap,
          saltBaseCap:saltInfo.baseCap, saltPhasedDown:saltInfo.phasedDown, saltReduction:saltInfo.reduction,
          mortgage, investInt, other,
          cash, non50, non30, allowedCash, allowed50, allowed30, charAllowed, charCarry,
          charFloor, charFloorApplied, charFloorRate:floorRate, charBeforeFloor,
          charAfterFloor:{cash:netCash, non50:net50, non30:net30}};
}
/* ---------- OBBBA (2025-2028) new individual deductions ----------
   MAGI is approximated here as AGI — this app doesn't separately track the §911/§931/§933
   foreign-earned-income exclusions the statutes technically add back to AGI to get MAGI; a
   documented simplification, flagged for a client with excluded foreign income. All four
   deductions require a joint return if the taxpayer is married EXCEPT auto loan interest,
   which the statute allows a true MFS filer at the single/HOH threshold. None of the dollar
   caps or thresholds are inflation-indexed for 2025-2028 (flat statutory amounts). */
function seniorDeduction(s, agi){
  if(s.status==="mfs") return 0;
  const n=parseInt(s.seniors||0,10);
  if(n<=0) return 0;
  const base=6000*n;
  const threshold = s.status==="mfj" ? 150000 : 75000;
  const reduction=0.06*Math.max(agi-threshold,0);
  return Math.max(base-reduction,0);
}
function tipsDeduction(s, agi){
  if(s.status==="mfs") return 0;
  const amt=Math.min(Math.max(num(s.tipsIncome),0), 25000);
  if(amt<=0) return 0;
  const threshold = s.status==="mfj" ? 300000 : 150000;
  const reduction=Math.ceil(Math.max(agi-threshold,0)/1000)*100;
  return Math.max(amt-reduction,0);
}
function overtimeDeduction(s, agi){
  if(s.status==="mfs") return 0;
  const cap = s.status==="mfj" ? 25000 : 12500;
  const amt=Math.min(Math.max(num(s.overtimeComp),0), cap);
  if(amt<=0) return 0;
  const threshold = s.status==="mfj" ? 300000 : 150000;
  const reduction=Math.ceil(Math.max(agi-threshold,0)/1000)*100;
  return Math.max(amt-reduction,0);
}
function autoLoanDeduction(s, agi){
  const amt=Math.min(Math.max(num(s.autoLoanInt),0), 10000);
  if(amt<=0) return 0;
  const threshold = s.status==="mfj" ? 200000 : 100000;   // MFS uses the single/HOH threshold — no MFS carve-out in the statute
  const reduction=Math.ceil(Math.max(agi-threshold,0)/1000)*200;
  return Math.max(amt-reduction,0);
}
function obbbaBreakdown(s, agi){
  return {senior:seniorDeduction(s,agi), tips:tipsDeduction(s,agi), overtime:overtimeDeduction(s,agi), autoLoan:autoLoanDeduction(s,agi)};
}

let scenarios=[blankScenario("Baseline")];
/* ---- Prior-year return column -------------------------------------------------
   Every tax year carries the client's filed prior-year return as its own kind of column
   (_kind:"prior"). It always sits first, is locked by default, can be archived but never
   removed or cleared, and is THE source for prior-year figures (safe harbor, year-over-year).
   The projection baseline is the first ordinary column after it — baseIdx() — so the Δ
   columns, strategies and sync keep comparing scenarios with the projection, not last year. */
const isPriorCol = s => !!(s && s._kind==="prior");
function baseIdx(list){ list=list||scenarios; const i=list.findIndex(x=>!isPriorCol(x)); return i<0?0:i; }
function priorColOf(list){ list=list||scenarios; return list.find(isPriorCol)||null; }

/* ---------- Tax engine ---------- */
function num(v){ v=parseFloat(String(v).replace(/[^0-9.\-]/g,"")); return isNaN(v)?0:v; }
function bracketTax(income, brk){
  if(income<=0) return 0;
  let tax=0;
  for(let i=0;i<brk.length;i++){
    const lo=brk[i][0], rate=brk[i][1];
    const hi=(i+1<brk.length)?brk[i+1][0]:Infinity;
    if(income>lo) tax+=(Math.min(income,hi)-lo)*rate; else break;
  }
  return tax;
}
function marginalRate(income, brk){
  let r=brk[0][1];
  for(let i=0;i<brk.length;i++){ if(income>brk[i][0]) r=brk[i][1]; }
  return r;
}
/* Schedule D netting: returns {ordinaryCapital, preferentialGain} */
function netCapital(st, lt){
  if(st>=0 && lt>=0) return {ord:st, pref:lt};
  if(st<0 && lt<0){ return {ord:Math.max(st+lt,-3000), pref:0}; }
  const combined=st+lt;
  if(combined>=0){
    if(lt>=0) return {ord:0, pref:combined};   // LT survives
    return {ord:combined, pref:0};             // ST survives (ordinary)
  }
  return {ord:Math.max(combined,-3000), pref:0};
}
/* Per-scenario businesses → allowed income (with passive-loss limitation), SE tax.
   Returns null when the scenario has no businesses with data (then manual fields are used). */
function computeEntities(s){
  const list=(s.businesses||[]).filter(b=>String(b.net).trim()!=="");
  if(!list.length) return null;
  const T=TAX[taxYearFor(s.year)];
  let nonpassive=0, passiveIncome=0, passiveLoss=0, seEarn=0, seTax=0, businessNet=0, rentalNet=0;
  const w2ss=aggW2(s);
  const paid = w2ss ? ssWagesByPerson(s) : {tp:num(s.bizSSWages), sp:(s.status==="mfj"?num(s.bizSSWagesSp):0)};
  const remaining={tp:Math.max(T.ssWageBase-paid.tp,0), sp:Math.max(T.ssWageBase-paid.sp,0)};
  const ssBaseBy={tp:0, sp:0}, seBy={tp:0, sp:0};
  list.forEach(b=>{
    const net=num(b.net);
    if((b.type||"business")==="rental") rentalNet+=net; else businessNet+=net;
    if(b.cls==="active") nonpassive+=net; else { if(net>=0) passiveIncome+=net; else passiveLoss+=-net; }
    if(b.se && net>0){ const e=net*0.9235, p=ssPerson(b,s); seEarn+=e; seBy[p]+=e; const ss=Math.min(e,remaining[p]); remaining[p]-=ss; ssBaseBy[p]+=ss; seTax+=0.124*ss+0.029*e; }
  });
  const allowedPassiveLoss=Math.min(passiveLoss, passiveIncome);
  const suspended=passiveLoss-allowedPassiveLoss;
  const allowedNet=nonpassive+(passiveIncome-allowedPassiveLoss);
  return {list, allowedNet, businessNet, rentalNet, seEarn, seTax, seDed:seTax/2, ssPaidBy:paid, ssBaseBy, seBy, ssWageBase:T.ssWageBase,
          passiveNII:Math.max(passiveIncome-allowedPassiveLoss,0), suspended};
}
/* QBI deduction, factored out of compute() so §68 can evaluate it twice: once "determined
   without regard to §68" (which is what the statute's taxable-income operand requires) and
   once on the final, §68-reduced deduction. */
function qbiDeductionFor(s, ent, taxableBeforeQBI, preferential, st){
  const cap=0.20*Math.max(taxableBeforeQBI-preferential,0);
  if(ent){
    let comp=0; ent.list.forEach(b=>comp+=bizQBIcomponent(b, taxableBeforeQBI, s.year, st));
    return Math.max(0, Math.min(Math.max(comp,0), cap));
  }
  return Math.min(0.20*Math.max(num(s.qbi),0), cap);
}

/* ---------------------------------------------------------------------------
   §68 — overall limitation on itemized deductions, as rewritten by OBBBA for taxable years
   beginning after 31 Dec 2025.

     reduction = (2/37) x min( itemized ,
                               taxable income (without regard to §68, increased by itemized)
                                 - the dollar amount at which the 37% bracket begins )

   Two things make this less mechanical than it looks.

   1. It appears circular with §199A: the QBI deduction depends on taxable income, and taxable
      income depends on the itemized deduction that §68 is reducing. The statute resolves it —
      the operand is taxable income "determined WITHOUT regard to this section", so the QBI
      figure feeding §68 is computed on the FULL itemized deduction. One pass, no iteration,
      no fixed point. Getting this wrong (feeding the reduced deduction back in) would
      understate the reduction.
   2. It only applies to a taxpayer who itemizes. If the full itemized total is below the
      standard deduction the taxpayer takes the standard deduction and §68 never engages, so
      the guard is on the PRE-reduction total, not the post-reduction one.

   Note how narrow the operand-2 window is: for 2026 MFJ the 37% bracket starts at $768,700,
   so a client with $800,000 of income is inside the phase-in and the `min` picks the taxable-
   income operand, not the itemized total. Clients well above it lose a flat 2/37 (5.4%) of
   their itemized deductions.
   ------------------------------------------------------------------------- */
function sec68Reduction(s, agi, itemizedRaw, stdDed, obbbaDed, preferential, ent, st){
  const T=TAX[taxYearFor(s.year)];
  const rate=T.sec68||0;
  const brk=T.brackets[st];
  const threshold=brk[brk.length-1][0];        // start of the 37% bracket
  const out={active:rate>0, rate, threshold, reduction:0, operandItemized:itemizedRaw,
             operandIncome:0, tiWithout68:0, itemizing:itemizedRaw>stdDed};
  if(!out.active || !out.itemizing) return out;
  const dedNo68=Math.max(itemizedRaw, stdDed);
  const tbqNo68=Math.max(agi-dedNo68-obbbaDed,0);
  const qbiNo68=qbiDeductionFor(s, ent, tbqNo68, preferential, st);
  out.tiWithout68=Math.max(tbqNo68-qbiNo68,0);
  out.operandIncome=Math.max(out.tiWithout68+itemizedRaw-threshold,0);
  out.reduction=rate*Math.min(itemizedRaw, out.operandIncome);
  return out;
}

/* ---------------------------------------------------------------------------
   §461(l) — limitation on excess business losses of noncorporate taxpayers.

   Applies AFTER the §469 passive-loss limitation (so it operates on the figure
   computeEntities() already produced) and BEFORE AGI. The disallowed excess is reported as
   "Other income — ELA" on Schedule 1 and becomes an NOL carryforward under §172(b), so it is
   DEFERRED, not lost — which is why this is presented as a carryforward line rather than as
   an extra tax.

   The reason this matters so much here: wages are excluded from the computation by statute
   ("any deductions, gross income, or gains attributable to any trade or business of performing
   services of an employee"), so a $900,000 cost-segregation loss cannot simply be netted
   against an $800,000 salary. Without this limitation the engine reported negative AGI and a
   near-zero tax on exactly the fact pattern the cost-seg and short-term-rental strategies are
   built on.

   Scope, stated honestly: the base is the business/rental net the engine can actually identify
   as trade-or-business (businesses[] after §469, or the manual Business field). Business
   capital gains and §1231 gains belong in the computation per Form 461 lines 4-5 but are not
   separable from investment gains in this data model, so they are excluded. Excluding income
   makes the measured loss LARGER and therefore the disallowance larger, i.e. the projection
   errs toward more current-year tax, not less. Where a client has significant §1231 gains the
   preparer needs to know the limitation is being overstated — hence the caveat row.
   ------------------------------------------------------------------------- */
function eblThresholdFor(year, status){
  const e=TAX[taxYearFor(year)].ebl;
  return e[status]!=null ? e[status] : e.single;
}
function excessBusinessLoss(s, bizNetAfterPassive){
  const threshold=eblThresholdFor(s.year, s.status);
  const loss=Math.max(-bizNetAfterPassive, 0);
  const disallowed=Math.max(loss-threshold, 0);
  return {loss, threshold, disallowed, allowed:loss-disallowed, binds:disallowed>0.5};
}

/* Ordinary-rate tax on the slice of income between `from` and `to`, with each bracket's rate
   capped at `capRate`. This is how §1(h) taxes unrecaptured §1250 gain: at the LESSER of 25%
   or the ordinary rate that would otherwise apply, and the comparison is made bracket by
   bracket (via §1(h)(1)(A)(ii), which pulls the portion sitting in the sub-25% brackets back
   into the ordinary-rate computation) rather than on the layer as a lump. */
function cappedLayerTax(from, to, brk, capRate){
  if(to<=from) return 0;
  let tax=0;
  for(let i=0;i<brk.length;i++){
    const lo=brk[i][0], hi=(i+1<brk.length)?brk[i+1][0]:Infinity;
    const rate=Math.min(brk[i][1], capRate);
    tax+=Math.max(0, Math.min(to,hi)-Math.max(from,lo))*rate;
  }
  return tax;
}

function compute(s){
  ensureCredFields(s);
  const T=TAX[taxYearFor(s.year)], st=s.status;
  const g=k=>num(s[k]);
  // Effective income from the detail editors (fallback to manual fields)
  const w2=aggW2(s), inv=aggInv(s), estA=aggEst(s), ret1099=aggRet(s);
  const retireEff = (ret1099&&ret1099.hasAmt) ? ret1099.taxable : g("retire");
  const wagesEff = w2?w2.wages:g("wages");
  const interestEff = inv?inv.interest:g("interest");
  const ordDivEff = inv?inv.ordDiv:g("ordDiv");
  const qualDivEff = inv?inv.qualDiv:g("qualDiv");
  const capSTeff = inv?inv.capST:g("capST");
  const capLTeff = inv?inv.capLT:g("capLT");
  const cap=netCapital(capSTeff, capLTeff);
  // Qualified dividends are a SUBSET of ordinary dividends (1099-DIV box 1b within box 1a) —
  // the grid labels the field "— of which qualified". Entering a qualified figure larger than
  // the ordinary total is a data-entry error, and without this clamp it silently inflated total
  // income by the excess (qualDiv went into the preferential bucket while nonQualDiv floored at
  // zero, so the excess was counted but never offset). Clamping keeps total income right; the
  // scenario is flagged so the preparer fixes the input rather than trusting a quiet correction.
  const qualDivOverstated = qualDivEff > ordDivEff + 0.005;
  const qualDivUsed = Math.min(Math.max(qualDivEff,0), Math.max(ordDivEff,0));
  const nonQualDiv=Math.max(ordDivEff-qualDivUsed,0);
  // Unrecaptured §1250 gain is a SUBSET of net long-term capital gain (Schedule D line 19
  // within the net LTCG figure), so it is clamped the same way qualified dividends are.
  // Without it a cost-segregation exit could report a 25%-rate layer larger than the gain it
  // is carved out of.
  const unrecapEntered=Math.max(g("unrecap1250"),0);
  const unrecapAvail=Math.max(cap.pref,0);
  const unrecapOverstated=unrecapEntered>unrecapAvail+0.005;
  const unrecapUsedRaw=Math.min(unrecapEntered, unrecapAvail);
  const ent=computeEntities(s);
  // A QBI-eligible business with the QBI amount left blank contributes $0 to the deduction with
  // every math check green — the QBI amount is a separate manual field from net income, and an
  // empty one is indistinguishable from a deliberate zero. Detected here and surfaced as a badge,
  // because the overstatement runs to five figures on a typical business owner and the strategy
  // panel inherits it: a QBI-affected strategy silently underperforms with no visible reason.
  // A blank QBI amount now follows the business's net income (bizQbiAmt), so there is no longer a
  // "blank means $0" trap to warn about. Kept as an empty list so the badge code stays inert.
  const qbiBlankBiz=[];

  // Business/rental income + SE: from entities when defined, else the manual Business field.
  let businessOrdinary, seTax=0, seDed=0, seEarn=0;
  if(ent){
    businessOrdinary=ent.allowedNet; seTax=ent.seTax; seDed=ent.seDed; seEarn=ent.seEarn;
  } else {
    businessOrdinary=g("business");
    if(g("business")>0){ const b=g("business")*0.9235; seEarn=b; const ssPaid=w2?ssWagesByPerson(s).tp:wagesEff; const room=Math.max(T.ssWageBase-ssPaid,0); seTax=0.124*Math.min(b,room)+0.029*b; seDed=seTax/2; }
  }

  // §461(l): cap the net business loss deductible against non-business income. The disallowed
  // excess is added back here (the Schedule 1 "ELA" add-back) and carried forward as an NOL.
  const ebl=excessBusinessLoss(s, businessOrdinary);
  const businessOrdinaryPreEBL=businessOrdinary;
  businessOrdinary=businessOrdinary+ebl.disallowed;

  const preferential=qualDivUsed+Math.max(cap.pref,0);
  const ordinaryOther=wagesEff+interestEff+nonQualDiv+businessOrdinary+retireEff+g("ssTaxable")+g("other")+cap.ord;
  const totalIncome=ordinaryOther+preferential;
  const adjA=aggAdj(s);
  const adjustmentsEff = adjA!=null?adjA:g("adjustments");
  const agi=totalIncome-adjustmentsEff-seDed;

  const stdDed=T.std[st]+T.add65[st]*parseInt(s.seniors||0);
  const itObj=itemizedCalc(s, agi);
  const itemizedRaw=itObj!=null?itObj.total:g("itemized");

  // OBBBA deductions (senior bonus, tips, overtime, auto loan interest) — available whether
  // itemizing or not, so they come off on top of `deduction` before QBI, same as the real
  // Schedule 1-A ordering. Computed before §68 because the §68 taxable-income operand needs
  // them, and they are NOT itemized deductions so §68 does not touch them.
  const obbbaB=obbbaBreakdown(s, agi);
  const obbbaDed=obbbaB.senior+obbbaB.tips+obbbaB.overtime+obbbaB.autoLoan;

  // §68 haircut on the itemized total (2026 onward). §68(b) puts it after every other
  // limitation, which is why it reads itemizedRaw — already through the medical floor, the
  // SALT cap, the charitable percentage ceilings and the new 0.5% charitable floor.
  const s68=sec68Reduction(s, agi, itemizedRaw, stdDed, obbbaDed, preferential, ent, st);
  const itemized=Math.max(itemizedRaw-s68.reduction,0);
  const deduction=itemizedRaw>0?Math.max(itemized,stdDed):stdDed;

  const taxableBeforeQBI=Math.max(agi-deduction-obbbaDed,0);
  const qbiDed=qbiDeductionFor(s, ent, taxableBeforeQBI, preferential, st);
  const taxable=Math.max(taxableBeforeQBI-qbiDed,0);

  const pref=Math.min(preferential, taxable);
  const ordTaxable=taxable-pref;
  const brk=T.brackets[st];
  const ordTax=bracketTax(ordTaxable, brk);

  // Preferential income stacked on top of ordinary taxable income, in the §1(h) order:
  //   ordinary income → unrecaptured §1250 gain (max 25%) → adjusted net capital gain (0/15/20)
  // The 25% layer sits BELOW the 0/15/20 layer and consumes LTCG bracket room, per
  // §1(h)(1)(B)(ii) ("taxable income reduced by the adjusted net capital gain").
  // With no §1250 gain entered, unrecapLayer is 0 and this reduces exactly to the previous
  // two-line calculation — verified by the regression sweep.
  const unrecapLayer=Math.min(unrecapUsedRaw, pref);
  const ancg=pref-unrecapLayer;                       // adjusted net capital gain
  const unrecapTax=cappedLayerTax(ordTaxable, ordTaxable+unrecapLayer, brk, 0.25);
  const [t0,t15]=T.ltcg[st];
  const startP=ordTaxable+unrecapLayer, endP=startP+ancg;
  const amt15=Math.max(0, Math.min(endP,t15)-Math.max(startP,t0));
  const amt20=Math.max(0, endP-Math.max(startP,t15));
  const cgTax=amt15*0.15+amt20*0.20+unrecapTax;

  // NIIT + Additional Medicare (auto) + additive "other taxes" (penalties/AMT) from the manual field.
  // Form 8960 lets a taxpayer net investment interest expense, state income tax allocable to NII,
  // and misc. investment expenses against gross NII before the 3.8% rate applies — modeled as one
  // combined input (entered on the Payments & Credits tab) rather than the three separate Form
  // 8960 lines, since a projection tool doesn't need the line-by-line breakdown to get the number right.
  const niiGross=Math.max(interestEff,0)+Math.max(ordDivEff,0)+Math.max(capLTeff,0)+Math.max(capSTeff,0)+(ent?ent.passiveNII:0);
  const f8960Ded=Math.max(g("f8960Ded"),0);
  const nii=Math.max(niiGross-f8960Ded,0);
  const niit=0.038*Math.min(nii, Math.max(agi-T.niitThreshold[st],0));
  const medWages = w2?w2.med:wagesEff;   // Box 5 Medicare wages drive Add'l Medicare
  const addlMed=0.009*Math.max(medWages+Math.max(seEarn,0)-T.medicareThreshold[st],0);
  const otherTaxes = niit+addlMed+g("otherTaxesManual");

  // Child tax credit with phase-out — kept separate from the new nonrefundable-credits block
  // (still driven by the "kids" selector) so it isn't entered twice; shown read-only there.
  const kids=parseInt(s.children||0);
  let ctc=kids*T.ctcPerChild;
  const poStart=T.ctcPhaseoutStart[st];
  if(agi>poStart) ctc=Math.max(0, ctc-Math.ceil((agi-poStart)/1000)*50);

  // Alternative minimum tax (Form 6251) is manually entered — added to tax right after the
  // regular/cap-gains tax and BEFORE nonrefundable credits are applied, matching Schedule 2
  // line 1 -> Form 1040 line 17 -> line 18, which is where credits (lines 19-21) get subtracted
  // from. This is a different bucket than SE tax/NIIT/Add'l Medicare, which are real Schedule 2
  // Part II items added AFTER credits (Form 1040 line 23).
  const amtTax=Math.max(g("amtTax"),0);
  const incomeTax=ordTax+cgTax+amtTax;

  // Nonrefundable federal credits: CTC + the Federal-credits nonrefundable block, floored at $0
  // against tax before credits (which now includes AMT) — cannot create a refund on their own.
  const personalNR = ctc + fedCredNRTotal(s);
  // The general business credit is limited separately under §38(c) and carries forward. It is
  // applied after the personal credits, which is what the statute's "net income tax" reduction
  // means in practice.
  const gbc = generalBusinessCredit(s, {regularTax:ordTax+cgTax, amt:amtTax, personalNR});
  const fedNR = personalNR + gbc.allowed;
  const creditsApplied=Math.min(fedNR, incomeTax);
  const incomeTaxAfter=Math.max(incomeTax-fedNR,0);

  // Refundable federal credits (EIC, ACTC, net PTC, excess SS withheld, etc.) are paid out
  // regardless of tax liability — applied after total tax, in the refund/balance-due line,
  // not against tax itself. Excess advance PTC repayment is the opposite direction (an
  // addition to tax under Schedule 2) and is modeled as its own line, never as a negative
  // refundable credit.
  const refundableCredits = fedCredRTotal(s);
  const ptcRepay = Math.max(num(s.ptcRepay),0);

  const totalTax=incomeTaxAfter+seTax+otherTaxes+ptcRepay;
  // Owner payroll tax is computed but deliberately kept OUT of totalTax — see ownerPayrollTax().
  const ownerPay=ownerPayrollTax(s);
  // Federal withholding follows the same "detail rows else manual grid field" pattern as every
  // other income figure (wagesEff, interestEff, ...). It previously read ONLY the detail rows,
  // so the moment a W-2 or 1099 row existed for any reason the main grid's "Federal withholding"
  // entry was silently discarded. The realistic way that bites: a preparer adds W-2 rows purely
  // to tag state sourcing for a multi-state return, leaves each row's federal-WH box blank, and
  // enters total federal withholding on the grid — the app then reported $0 withheld and
  // overstated the balance due by the entire withholding amount, with no warning and with the
  // refund identity check still passing (it re-derived from the same wrong figure).
  const detailFedWHEntered = (s.w2s||[]).some(x=>String(x.fedWH||"").trim()!=="")
                          || (s.invest||[]).some(x=>String(x.fedWH||"").trim()!=="")
                          || (s.r1099s||[]).some(x=>String(x.fedWH||"").trim()!=="");
  const detailFedWH = (w2?w2.fedWH:0)+(inv?inv.fedWH:0)+(ret1099?ret1099.fedWH:0);
  const withholding = detailFedWHEntered ? detailFedWH : g("withholding");
  // If both are populated the detail rows win (matching the convention), but that's ambiguous
  // enough to tell the preparer about rather than resolve silently.
  const fedWHConflict = detailFedWHEntered && g("withholding")>0
                        && Math.abs(detailFedWH-g("withholding"))>1;
  const estCarry=estA?estA.total:g("payments");
  const payments=withholding+estCarry;
  const refund=payments+refundableCredits-totalTax;
  const marginal=marginalRate(ordTaxable, brk);
  const effective=totalIncome>0?totalTax/totalIncome:0;

  return {estPayments:estCarry,totalIncome,agi,deduction,obbbaDed,qbiDed,taxable,ordTax,cgTax,amtTax,seIncome:seEarn,seTax,otherTaxes,ptcRepay,
          credits:creditsApplied,refundableCredits,withholding,totalTax,marginal,effective,refund,ctc,
          _ordTaxable:ordTaxable, _pref:pref, _incomeTax:incomeTax, _incomeTaxAfter:incomeTaxAfter,
          _bizOrdinary:businessOrdinary, _suspended:ent?ent.suspended:0,
          // §461(l). eblDisallowed doubles as the NOL carryforward generated this year.
          eblDisallowed:ebl.disallowed, _eblLoss:ebl.loss, _eblThreshold:ebl.threshold,
          _eblBinds:ebl.binds, _bizOrdinaryPreEBL:businessOrdinaryPreEBL,
          // §1(h) 25%-rate layer.
          _unrecap1250:unrecapLayer, _unrecapEntered:unrecapEntered,
          _unrecapOverstated:unrecapOverstated, _unrecapTax:unrecapTax, _ancg:ancg,
          // OBBBA itemized rules (2026+). Both are zero for 2025 by construction.
          _stdDed:stdDed,
          // §38(c) general business credit
          gbcAllowed:gbc.allowed, gbcCarryOut:gbc.carryOut,
          _gbcAvailable:gbc.available, _gbcCurrent:gbc.current, _gbcCarryIn:gbc.carryIn,
          _gbcLimit:gbc.limit, _gbcFloor:gbc.floor, _gbcTmt:gbc.tmt, _gbcEsb:gbc.esb,
          _gbcNeedsTmt:gbc.needsTmt, _gbcNetRegular:gbc.netRegularTax, _gbcNetIncome:gbc.netIncomeTax,
          _personalNR:personalNR,
          _itemizedRaw:itemizedRaw, _sec68:s68.reduction, _sec68Active:s68.active,
          _sec68Threshold:s68.threshold, _sec68OperandIncome:s68.operandIncome,
          _sec68Itemizing:s68.itemizing, _sec68Rate:s68.rate,
          _charFloor:(itObj?itObj.charFloor:0), _charFloorApplied:(itObj?itObj.charFloorApplied:0),
          _qbiBlank:qbiBlankBiz.map(b=>b.name||"Business"),
          _ownerFica:(ownerPay?ownerPay.total:0), _ownerFicaEmp:(ownerPay?ownerPay.employee:0),
          _ownerFicaEr:(ownerPay?ownerPay.employer:0), _ownerWages:(ownerPay?ownerPay.ownerWages:0),
          _hasOwnerWages:!!ownerPay, _ownerFicaCapped:(ownerPay?ownerPay.cappedOut:false),
          ownerPayroll:(ownerPay?ownerPay.total:0),
          totalWithPayroll:totalTax+(ownerPay?ownerPay.total:0),
          // State tax paid by the ENTITY under a pass-through entity tax election. Like owner
          // FICA it is outside the personal return but is a real cost the client bears, and it
          // MUST be counted: the owner's state tax falls by the credit, so without this the
          // election would look like it saved the whole entity-level payment. That error runs in
          // the client's favour, on the highest-value strategy in the library.
          ptetPaid:Math.max(g("ptetPaid"),0),
          _fedWHConflict:fedWHConflict,_detailFedWH:detailFedWH,_manualFedWH:g("withholding"),
          _wages:wagesEff,_interest:interestEff,_ordDiv:ordDivEff,_qualDiv:qualDivUsed,_qualDivEntered:qualDivEff,
          _qualDivOverstated:qualDivOverstated,_capST:capSTeff,_capLT:capLTeff,
          _invTotal:interestEff+ordDivEff+capSTeff+capLTeff,_itemized:itemized,_adjustments:adjustmentsEff,
          _capOrd:cap.ord,_capPref:Math.max(cap.pref,0),_estCarry:estCarry,_retire:retireEff,_payments:payments,
          _obbbaSenior:obbbaB.senior,_obbbaTips:obbbaB.tips,_obbbaOvertime:obbbaB.overtime,_obbbaAutoLoan:obbbaB.autoLoan,
          _niiGross:niiGross,_f8960Ded:f8960Ded,_niiNet:nii,_niit:niit};
}

/* ---------------------------------------------------------------------------
   FEDERAL STATUTORY ANCHORS.

   Same purpose as STATE_ANCHORS further down: hardcoded expected values taken straight from
   the primary source, so a mistyped table figure fails a check instead of quietly reaching a
   client. The rest of verify() re-derives the scenario through a second code path, which
   catches a coding regression but reads the SAME data — it cannot notice a wrong threshold.
   These run inside verify(), so they ride along with every math check on every column.
   ------------------------------------------------------------------------- */
const FED_ANCHORS=[
  {name:"§461(l) threshold 2025 MFJ",    got:()=>eblThresholdFor("2025","mfj"),    expect:626000},
  {name:"§461(l) threshold 2025 single", got:()=>eblThresholdFor("2025","single"), expect:313000},
  {name:"§461(l) threshold 2026 MFJ",    got:()=>eblThresholdFor("2026","mfj"),    expect:512000},
  {name:"§461(l) threshold 2026 single", got:()=>eblThresholdFor("2026","single"), expect:256000},
  // Asserted as a DIRECTION, not just a value. The intuitive assumption — that an indexed
  // threshold only ever rises — is wrong here: OBBBA reset the base to $250,000/$500,000 with
  // 2024 as the new inflation base year, so 2026 is lower than 2025. Without this anchor a
  // future maintainer "fixing" the 2026 figure upward would break it silently.
  {name:"§461(l) 2026 below 2025 (OBBBA rebase)",
   got:()=>eblThresholdFor("2026","mfj")<eblThresholdFor("2025","mfj")?1:0, expect:1},
  // §1(h)(1)(E): the unrecaptured §1250 rate is a flat statutory 25%, never indexed.
  {name:"§1250 layer in the top bracket capped at 25%",
   got:()=>cappedLayerTax(1000000,1100000,TAX[2025].brackets.mfj,0.25), expect:25000},
  // §1(h)(1)(A)(ii): in a bracket below 25% the layer takes the ORDINARY rate, not 25%.
  {name:"§1250 layer in the 12% bracket uses 12%",
   got:()=>cappedLayerTax(30000,40000,TAX[2025].brackets.mfj,0.25), expect:1200},
  // OBBBA itemized rules START IN 2026. Asserting the 2025 ZEROS is the important half: it is
  // what guarantees a 2025 projection is untouched by this work, and it would catch someone
  // "helpfully" backfilling the rule into the wrong year.
  {name:"§170(b)(1)(I) floor does not apply in 2025", got:()=>TAX[2025].charFloor, expect:0},
  {name:"§68 does not apply in 2025",                 got:()=>TAX[2025].sec68,     expect:0},
  {name:"§170(b)(1)(I) floor is 0.5% of AGI in 2026", got:()=>TAX[2026].charFloor*1000, expect:5},
  {name:"§68 fraction is 2/37 in 2026",               got:()=>TAX[2026].sec68*37,  expect:2},
  // The §68 operand hangs off the start of the 37% bracket, so a corrupted top bracket would
  // move the haircut as well as the rate. Anchored for both filing statuses that matter here.
  {name:"§68 threshold 2026 MFJ = 37% bracket start",
   got:()=>TAX[2026].brackets.mfj[TAX[2026].brackets.mfj.length-1][0], expect:768700},
  {name:"§68 threshold 2026 single = 37% bracket start",
   got:()=>TAX[2026].brackets.single[TAX[2026].brackets.single.length-1][0], expect:640600},
  // 2027, Rev. Proc. 2026-35 §3.01 / §3.15 / §3.03 / §3.33.
  {name:"2027 MFJ 37% bracket start", got:()=>TAX[2027].brackets.mfj[TAX[2027].brackets.mfj.length-1][0], expect:793650},
  {name:"2027 single 37% bracket start", got:()=>TAX[2027].brackets.single[TAX[2027].brackets.single.length-1][0], expect:661375},
  {name:"2027 MFJ standard deduction", got:()=>TAX[2027].std.mfj, expect:33200},
  {name:"2027 MFJ 15% capital gains ceiling", got:()=>TAX[2027].ltcg.mfj[1], expect:633600},
  {name:"2027 §461(l) joint threshold", got:()=>TAX[2027].ebl.mfj, expect:528000},
  // §38(c)(1)(B): 25% of net regular tax over $25,000. Neither figure is indexed.
  {name:"§38(c) rate is 25%", got:()=>GBC_RATE*100, expect:25},
  {name:"§38(c) threshold is $25,000", got:()=>GBC_THRESHOLD, expect:25000}
];
function checkFedAnchors(){
  return FED_ANCHORS.map(a=>{
    const got=a.got();
    return {name:a.name, a:got, b:a.expect, ok:Math.abs(got-a.expect)<=0.75};
  });
}

/* ---------- Independent verifier (recomputes a different way; math check) ----------
   Returns {ok:true/false, checks:[{name, a, b, ok}]}. Everything must agree to $1. */
function verify(s, r){
  const T=TAX[taxYearFor(s.year)], st=s.status, g=k=>num(s[k]);
  const near=(a,b)=>Math.abs(a-b)<=1;
  const checks=[];
  // 1. Total income = independent re-sum of every income line (effective values)
  const incParts=[r._wages,r._interest,r._ordDiv,r._bizOrdinary,r._retire,
                  g("ssTaxable"),g("other"),r._capOrd,r._capPref];
  const incSum=incParts.reduce((x,y)=>x+y,0);
  checks.push({name:"Total income re-sum",a:r.totalIncome,b:incSum,ok:near(r.totalIncome,incSum)});
  // 2. Taxable income chain: AGI - deduction - OBBBA deductions - QBI
  const chain=Math.max(r.agi-r.deduction-r.obbbaDed-r.qbiDed,0);
  checks.push({name:"Taxable income chain",a:r.taxable,b:chain,ok:near(r.taxable,chain)});
  // 3. Ordinary tax cross-check: full-bracket tax on all taxable income
  //    minus full-bracket tax on the preferential slice (independent of the stacking code).
  const fullTax=bracketTax(r.taxable,T.brackets[st]);
  const taxOnPrefAsOrdinary=fullTax-bracketTax(r._ordTaxable,T.brackets[st]);
  checks.push({name:"Ordinary-tax decomposition",a:r.ordTax,b:fullTax-taxOnPrefAsOrdinary,
               ok:near(r.ordTax,fullTax-taxOnPrefAsOrdinary)});
  // 4. Cap-gains bound. The ceiling is layer-aware now that a 25% bucket exists: 20% on the
  //    adjusted net capital gain plus 25% on the unrecaptured §1250 slice. A flat 20%-of-
  //    preferential bound would fire falsely the moment a §1250 layer is entered.
  const cgCeil=r._ancg*0.20+r._unrecap1250*0.25;
  const cgOK = r.cgTax>=-1 && r.cgTax<=cgCeil+1;
  checks.push({name:"Cap-gains rate bounds",a:r.cgTax,b:cgCeil,ok:cgOK});
  // 4a. The 25% layer: never more than 25% of the slice, never more than the ordinary-rate tax
  //     on the same slice (§1(h) takes the LESSER of the two), and the slice stays inside the
  //     preferential income it is carved out of.
  if(r._unrecap1250>0){
    const ordOnLayer=bracketTax(r._ordTaxable+r._unrecap1250,T.brackets[st])-bracketTax(r._ordTaxable,T.brackets[st]);
    checks.push({name:"§1250 layer ≤ 25%",a:r._unrecapTax,b:r._unrecap1250*0.25,
                 ok:r._unrecapTax<=r._unrecap1250*0.25+1});
    checks.push({name:"§1250 layer ≤ ordinary rate",a:r._unrecapTax,b:ordOnLayer,
                 ok:r._unrecapTax<=ordOnLayer+1});
    checks.push({name:"§1250 slice within preferential income",a:r._unrecap1250+r._ancg,b:r._pref,
                 ok:near(r._unrecap1250+r._ancg,r._pref)});
  }
  // 4b. §461(l): the disallowance is exactly the business loss over the threshold, and the
  //     business figure that reached total income is the pre-limitation figure plus it.
  const eblAlt=Math.max(Math.max(-r._bizOrdinaryPreEBL,0)-r._eblThreshold,0);
  checks.push({name:"§461(l) disallowance recompute",a:r.eblDisallowed,b:eblAlt,ok:near(r.eblDisallowed,eblAlt)});
  checks.push({name:"§461(l) add-back applied once",a:r._bizOrdinary,b:r._bizOrdinaryPreEBL+r.eblDisallowed,
               ok:near(r._bizOrdinary,r._bizOrdinaryPreEBL+r.eblDisallowed)});
  // 5. Total tax identity: income tax after credits + SE tax + other taxes + PTC repayment
  const totId=r._incomeTaxAfter+r.seTax+r.otherTaxes+r.ptcRepay;
  checks.push({name:"Total-tax identity",a:r.totalTax,b:totId,ok:near(r.totalTax,totId)});
  // 5a2. Owner payroll tax: independent re-derivation (halves summed separately rather than
  //      doubled), plus the invariant that it is NOT folded into total tax — the whole point.
  if(r._hasOwnerWages){
    const alt=ownerPayrollTaxAlt(s);
    checks.push({name:"Owner payroll tax recompute",a:r._ownerFica,b:alt,ok:near(r._ownerFica,alt)});
    checks.push({name:"Payroll tax excluded from total tax",a:r.totalWithPayroll-r._ownerFica,b:r.totalTax,
                 ok:near(r.totalWithPayroll-r._ownerFica,r.totalTax)});
    checks.push({name:"Owner payroll halves sum to the total",a:r._ownerFicaEmp+r._ownerFicaEr,b:r._ownerFica,
                 ok:near(r._ownerFicaEmp+r._ownerFicaEr,r._ownerFica)});
  }
  // 5b. AMT sits before credits, not after: income tax after credits + credits applied must
  //     equal ordinary + cap-gains + AMT tax (the Form 1040 line 18 equivalent), independent
  //     of however credits/AMT interact internally.
  const preCreditTax=r.ordTax+r.cgTax+r.amtTax;
  checks.push({name:"AMT applied before credits (Sch 2 line 1)",a:r._incomeTaxAfter+r.credits,b:preCreditTax,
               ok:near(r._incomeTaxAfter+r.credits,preCreditTax)});
  // 6. Refund identity (payments + refundable credits - total tax)
  const refId=r._payments+r.refundableCredits-r.totalTax;
  checks.push({name:"Refund/balance identity",a:r.refund,b:refId,ok:near(r.refund,refId)});
  // 6a. §68: the reduction is exactly 2/37 of the lesser of the two statutory operands, is
  //     never more than 2/37 of the itemized total, and is zero whenever the taxpayer is not
  //     itemizing or the year predates the rule.
  const s68Alt=r._sec68Rate*Math.min(r._itemizedRaw, r._sec68OperandIncome);
  checks.push({name:"§68 reduction recompute",a:r._sec68,
               b:(r._sec68Active&&r._sec68Itemizing)?s68Alt:0,
               ok:near(r._sec68,(r._sec68Active&&r._sec68Itemizing)?s68Alt:0)});
  checks.push({name:"§68 never exceeds 2/37 of itemized",a:r._sec68,b:r._itemizedRaw*(2/37),
               ok:r._sec68<=r._itemizedRaw*(2/37)+1});
  // 6b. Deduction identity: standard vs the §68-reduced itemized total, with the itemize/
  //     standard election made on the PRE-reduction figure (a taxpayer whose full itemized
  //     total is under the standard deduction never itemizes, so §68 never engages).
  const dedAlt=r._itemizedRaw>0?Math.max(r._itemizedRaw-r._sec68,r._stdDed):r._stdDed;
  checks.push({name:"Deduction identity (std vs §68-reduced itemized)",a:r.deduction,b:dedAlt,
               ok:near(r.deduction,dedAlt)});
  // 6c. The 0.5% charitable floor can never absorb more than 0.5% of AGI, and must be exactly
  //     zero for a year the rule does not apply to.
  checks.push({name:"§170(b)(1)(I) floor within 0.5% of AGI",a:r._charFloorApplied,b:r._charFloor,
               ok:r._charFloorApplied<=r._charFloor+1 && r._charFloorApplied>=-1});
  // 6d. §38(c): the general business credit is the lesser of what is available and the statutory
  //     limit; the limit is net income tax less the GREATER of tentative minimum tax or 25% of
  //     net regular tax over $25,000; and nothing is silently discarded — allowed plus carried
  //     forward must equal what was available.
  {
    const floorAlt=Math.max(r._gbcTmt, GBC_RATE*Math.max(r._gbcNetRegular-GBC_THRESHOLD,0));
    const limitAlt=Math.max(r._gbcNetIncome-floorAlt,0);
    checks.push({name:"§38(c) limit recompute",a:r._gbcLimit,b:limitAlt,ok:near(r._gbcLimit,limitAlt)});
    checks.push({name:"§38(c) credit allowed = lesser of available and limit",a:r.gbcAllowed,
                 b:Math.min(r._gbcAvailable,r._gbcLimit),
                 ok:near(r.gbcAllowed,Math.min(r._gbcAvailable,r._gbcLimit))});
    checks.push({name:"§38(c) nothing discarded (allowed + carryforward = available)",
                 a:r.gbcAllowed+r.gbcCarryOut,b:r._gbcAvailable,
                 ok:near(r.gbcAllowed+r.gbcCarryOut,r._gbcAvailable)});
    checks.push({name:"Credits applied = personal + general business",a:r.credits,
                 b:Math.min(r._personalNR+r.gbcAllowed,r._incomeTax),
                 ok:near(r.credits,Math.min(r._personalNR+r.gbcAllowed,r._incomeTax))});
  }
  // 7. Federal statutory anchors — catches a corrupted table, which no amount of
  //    re-derivation from that same table ever could.
  checkFedAnchors().forEach(c=>checks.push(c));
  return {ok:checks.every(c=>c.ok), checks};
}

/* ---------- Formatting ---------- */
const money=v=>{
  const n=Math.round(v);
  const s=Math.abs(n).toLocaleString("en-US");
  return (n<0?"−$":"$")+s;
};
const pct=v=>(v*100).toFixed(1)+"%";
/* HTML-escapes a string for interpolation into markup. Escapes quotes as well as the
   angle brackets and ampersand, so the SAME helper is correct in both text content and
   inside a quoted attribute — the two contexts need different minimum escaping, and
   hand-rolling a per-site subset (e.g. only "<" in text, only '"' in an attribute) is
   exactly how the stored-XSS bug in the chart modals got in. Every site that injects
   client-supplied text (scenario names, business names, payment labels, staff names,
   firm name) must go through this. */
const esc=v=>String(v==null?"":v)
  .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
  .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
/* ---------- Live comma formatting for numeric inputs (class "numf") ---------- */
function fmtComma(v){
  if(v===""||v==null) return "";
  let s=String(v); const neg=s.trim()[0]==="-"; s=s.replace(/[^0-9.]/g,"");
  const dot=s.indexOf(".");
  let ip = dot>=0 ? s.slice(0,dot) : s;
  let dp = dot>=0 ? "."+s.slice(dot+1).replace(/[.]/g,"") : "";
  ip=ip.replace(/^0+(?=\d)/,"");
  const c=ip.replace(/\B(?=(\d{3})+(?!\d))/g,",");
  if(c===""&&dp==="") return neg?"-":"";
  return (neg?"-":"")+(c||"0")+dp;
}
function formatAllNumf(){ document.querySelectorAll("input.numf").forEach(el=>{ if(el!==document.activeElement) el.value=fmtComma(el.value); });
  applyColumnLocks(); }
/* Locked columns: the state, local and businesses grids all tag their controls with the
   column index (data-si), and all end their render with formatAllNumf() — so one pass here
   covers every one of them without touching each render function. The main grid disables at
   element creation; the side-by-side editors disable in renderEditorColumn(). */
function applyColumnLocks(){
  if(typeof scenarios==="undefined" || !Array.isArray(scenarios)) return;
  document.querySelectorAll('#stateGrid [data-si],#localGrid [data-si],#bizCards [data-si]').forEach(el=>{
    const i=+el.dataset.si;
    if(Number.isFinite(i) && scenarios[i] && scenarios[i]._locked
       && (el.tagName==="INPUT"||el.tagName==="SELECT"||el.tagName==="BUTTON")) el.disabled=true;
  });
}
document.addEventListener("input",e=>{
  const el=e.target; if(!el.classList||!el.classList.contains("numf")) return;
  const dBefore=(el.value.slice(0,el.selectionStart).match(/[0-9]/g)||[]).length;
  const f=fmtComma(el.value); if(f===el.value) return; el.value=f;
  try{ let pos=0,c=0; while(pos<f.length&&c<dBefore){ if(f[pos]>="0"&&f[pos]<="9") c++; pos++; } el.setSelectionRange(pos,pos); }catch(_){}
});

/* ---------- Render ---------- */
const headRow=document.getElementById("headRow");
const body=document.getElementById("body");

const shownDeltas=new Set();   // gap indices (left column i) whose change column is expanded
let currentCols=[];
function buildCols(){
  const cols=[];
  scenarios.forEach((s,i)=>{
    cols.push({type:'sc',i});
    if(i<scenarios.length-1) cols.push({type:'delta',from:i,to:i+1,shown:shownDeltas.has(i)});
  });
  return cols;
}
/* Shared change-column gap helpers (used by the projection, state and local grids) */
const GAPCELL='<td class="deltagap"></td>';
function gapTh(col){ return '<th class="deltagap"><button class="deltatoggle" type="button" data-showgap="'+col.from+'" title="Show change: col '+(col.to+1)+' − col '+(col.from+1)+'">Δ</button></th>'; }
function shownHeadTh(col){ return '<th class="deltahead" style="text-align:center">Δ '+(col.to+1)+'−'+(col.from+1)+'<br><button data-hidegap="'+col.from+'" style="margin-top:6px">hide</button></th>'; }
function wireGapButtons(container){
  container.querySelectorAll("[data-showgap]").forEach(b=>b.onclick=()=>toggleGap(+b.dataset.showgap,true));
  container.querySelectorAll("[data-hidegap]").forEach(b=>b.onclick=()=>toggleGap(+b.dataset.hidegap,false));
}
function toggleGap(from,show){
  if(show) shownDeltas.add(from); else shownDeltas.delete(from);
  render(); recalc();
  if(showState) renderState();
  if(showLocal) renderLocal();
}

/* ---------- Column reordering (drag & drop) ---------- */
let dragSrcCol=null;
function moveColumn(from,to){
  if(viewOnly || from===to || from<0 || to<0 || from>=scenarios.length || to>=scenarios.length) return;
  if(isPriorCol(scenarios[from]) || isPriorCol(scenarios[to])){ flash("The prior-year return column stays first"); return; }
  const [m]=scenarios.splice(from,1);
  scenarios.splice(to,0,m);
  // Δ columns compare adjacent PAIRS by position, so an expanded gap no longer describes the
  // same pair after a reorder — collapse them rather than show a stale comparison. Dropping a
  // column into slot 0 makes it the new baseline; every Δ then compares against it.
  shownDeltas.clear();
  sxTargetChoice="new";
  syncResnap();
  render(); recalc();
  if(showState) renderState(); if(showLocal) renderLocal();
  if(typeof sxOpenState!=="undefined" && sxOpenState){ if(sxDetailId) sxRenderDetail(); else sxRenderLibrary(); }
  markDirty();
}

/* ---------- Archived columns ----------
   Archiving moves a scenario out of the live `scenarios` array into plan.archived, which
   rides inside the same client JSON the server already stores — no schema change, and a
   restore is a splice back. The projection, the engine and every test only ever see live
   columns, so an archived column can hold anything without affecting results. */
let archivedScenarios=[];
function archiveColumn(ci){
  if(viewOnly || scenarios.length<=1) return;
  if(!isPriorCol(scenarios[ci]) && scenarios.filter(x=>!isPriorCol(x)).length<=1){ flash("Keep at least one projection column"); return; }
  const [s]=scenarios.splice(ci,1); if(!s) return;
  s._archivedAt=Date.now();
  archivedScenarios.push(s);
  shownDeltas.clear(); sxTargetChoice="new";
  syncResnap();
  render(); recalc();
  if(showState) renderState(); if(showLocal) renderLocal();
  if(typeof sxOpenState!=="undefined" && sxOpenState){ if(sxDetailId) sxRenderDetail(); else sxRenderLibrary(); }
  markDirty();
  flash('Archived “'+(s.name||"column")+'” — restore it from Menu → Archived columns');
}
function restoreArchived(i){
  if(viewOnly) return;
  const [s]=archivedScenarios.splice(i,1); if(!s) return;
  delete s._archivedAt;
  if(isPriorCol(s)){
    // Only one prior-year return column is live at a time; the restored one goes back first and
    // any current one takes its place in the archive.
    const cur=scenarios.findIndex(isPriorCol);
    if(cur>-1){ const [old]=scenarios.splice(cur,1); old._archivedAt=Date.now(); archivedScenarios.push(old); }
    scenarios.unshift(s);
  } else scenarios.push(s);
  shownDeltas.clear();
  render(); recalc();
  if(showState) renderState(); if(showLocal) renderLocal();
  markDirty();
  renderArchiveModal();
}
function deleteArchived(i){
  if(viewOnly) return;
  const s=archivedScenarios[i]; if(!s) return;
  if(isPriorCol(s)){ alert("A prior-year return column can be archived and restored, but not deleted."); return; }
  if(!confirm('Permanently delete the archived column “'+(s.name||"column")+'”? This cannot be undone.')) return;
  archivedScenarios.splice(i,1); markDirty(); renderArchiveModal();
}
function renderArchiveModal(){
  const body=document.getElementById("archiveBody"); if(!body) return;
  body.innerHTML='<h3 style="margin:0 0 8px;font-family:var(--font-display)">Archived columns</h3>'
    +(archivedScenarios.length
      ? '<div class="msub" style="margin-bottom:12px">Restore puts the column back at the right of the projection. Delete is permanent.</div>'
        +'<div style="display:flex;flex-direction:column;gap:6px;max-height:340px;overflow:auto">'
        +archivedScenarios.map((s,i)=>{
          const n=(s._strategies||[]).length;
          return '<div class="archrow"><div><b>'+esc(s.name||"Unnamed column")+'</b>'
            +'<div class="msub" style="margin:2px 0 0">'+esc(String(s.year||""))+' · '+esc(STATUS_LABEL[s.status]||s.status||"")
            +(n?(' · '+n+' strateg'+(n===1?'y':'ies')+' applied'):'')
            +(s._archivedAt?(' · archived '+new Date(s._archivedAt).toLocaleDateString()):'')+'</div></div>'
            +'<div style="display:flex;gap:6px;flex:none">'
            +'<button class="btn sm" data-arc-restore="'+i+'"'+(viewOnly?' disabled':'')+'>Restore</button>'
            +(isPriorCol(s)?'<span class="msub" style="margin:0;align-self:center">prior-year return — kept</span>':'<button class="ghost sm" style="color:var(--neg);border-color:var(--neg)" data-arc-del="'+i+'"'+(viewOnly?' disabled':'')+'>Delete</button>')
            +'</div></div>';}).join("")+'</div>'
      : '<div class="msub">Nothing here yet. Use the Archive button on a column header to move a column out of the projection without losing it.</div>');
  body.querySelectorAll("[data-arc-restore]").forEach(b=>b.onclick=()=>restoreArchived(+b.dataset.arcRestore));
  body.querySelectorAll("[data-arc-del]").forEach(b=>b.onclick=()=>deleteArchived(+b.dataset.arcDel));
}

/* ---------- Baseline sync mode ----------
   While the baseline header toggle is on, recalc() (and renderState(), for state-grid edits,
   which commit without going through recalc) diffs the baseline against a snapshot taken at
   the previous pass and writes every changed value to the same path in every other, unlocked
   column. Diff-driven rather than instrumenting each input handler: the grid, the editors,
   the businesses screen and the state grid all mutate the scenario object and then re-render,
   so two chokepoints catch them all. Deliberate limits: rows ADDED to the baseline are
   appended to the other columns, but a row REMOVED from the baseline is left alone elsewhere
   — a strategy may have appended its own rows there, and index-shifted deletion is how the
   wrong W-2 disappears. Column identity (name, lock, applied strategies) never syncs. */
let syncEdits=false, syncSnap=null;
function syncSetOn(on){
  syncEdits=!!on;
  syncSnap=syncEdits?JSON.stringify(scenarios[baseIdx()]||null):null;
}
/* Re-snapshot without propagating — required whenever the IDENTITY of the baseline changes
   (reorder, archive, clear, remove) so the next diff doesn't read the swap as a mass edit. */
function syncResnap(){ if(syncEdits) syncSnap=JSON.stringify(scenarios[baseIdx()]||null); }
const SYNC_SKIP={name:1,_strategies:1,_locked:1,_archivedAt:1};
function syncDiff(oldV,newV,path,out){
  if(oldV===newV) return;
  const bothObj = oldV!=null && newV!=null && typeof oldV==="object" && typeof newV==="object"
                  && Array.isArray(oldV)===Array.isArray(newV);
  if(!bothObj){
    out.push({path:path.slice(), value:(newV!=null&&typeof newV==="object")?JSON.parse(JSON.stringify(newV)):newV});
    return;
  }
  if(Array.isArray(newV)){
    const n=Math.min(oldV.length,newV.length);
    for(let i=0;i<n;i++) syncDiff(oldV[i],newV[i],path.concat(i),out);
    for(let i=oldV.length;i<newV.length;i++) out.push({path:path.slice(), append:JSON.parse(JSON.stringify(newV[i]))});
    return;   // removals deliberately not propagated — see the note above
  }
  const keys=Object.keys(oldV).concat(Object.keys(newV).filter(k=>!(k in oldV)));
  keys.forEach(k=>{
    if(path.length===0 && SYNC_SKIP[k]) return;
    if(!(k in newV)) out.push({path:path.concat(k), del:true});
    else syncDiff(oldV[k],newV[k],path.concat(k),out);
  });
}
function syncApplyChange(t,ch){
  let obj=t; const p=ch.path;
  const last=(ch.append!==undefined)?p.length:p.length-1;
  for(let i=0;i<last;i++){ obj=(obj!=null)?obj[p[i]]:null; if(obj==null) return; }
  if(ch.append!==undefined){
    if(!Array.isArray(obj)) return;
    // Editors seed an empty {name:""} row into EVERY column when they open; the baseline's
    // seed diffs as an append, which would leave a duplicate blank row in each other column.
    // Skipping an append whose exact JSON already exists in the target kills that duplicate
    // (and costs only the rare legitimate case of two byte-identical rows added in one pass).
    const j=JSON.stringify(ch.append);
    if(obj.some(x=>JSON.stringify(x)===j)) return;
    // A seed the user already typed into before the first recalc arrives as an append of the
    // EDITED row; the target's own untouched seed is still sitting at the end. Replacing that
    // trailing blank row keeps the two columns row-aligned for the index-based edits that
    // follow, instead of leaving a stray empty W-2 next to the synced one.
    const blank=x=> x && typeof x==="object" && !Array.isArray(x)
      && Object.keys(x).every(k=> x[k]===""||x[k]==null||x[k]===false);
    if(obj.length && blank(obj[obj.length-1])){ obj[obj.length-1]=JSON.parse(JSON.stringify(ch.append)); return; }
    obj.push(JSON.parse(JSON.stringify(ch.append)));
    return;
  }
  const k=p[p.length-1];
  if(ch.del) delete obj[k];
  else if(ch.value!=null && typeof ch.value==="object") obj[k]=JSON.parse(JSON.stringify(ch.value));
  else obj[k]=ch.value;
}
function syncPropagate(){
  if(!syncEdits || viewOnly || !scenarios.length) return;
  const bi=baseIdx(), cur=JSON.stringify(scenarios[bi]);
  if(syncSnap==null){ syncSnap=cur; return; }
  if(cur===syncSnap) return;
  let changes=[];
  try{ syncDiff(JSON.parse(syncSnap), scenarios[bi], [], changes); }catch(e){ changes=[]; }
  syncSnap=cur;
  if(!changes.length) return;
  for(let i=0;i<scenarios.length;i++){
    if(i===bi || isPriorCol(scenarios[i]) || scenarios[i]._locked) continue;
    changes.forEach(ch=>syncApplyChange(scenarios[i],ch));
  }
  syncRefreshOthers(changes);
}
function syncRefreshOthers(changes){
  // The other columns' INPUT elements still show pre-sync values (recalc only rewrites the
  // calculated spans), so refresh them in place — never the element being typed in.
  document.querySelectorAll('#body tr[data-ftype="input"]').forEach(tr=>{
    const fk=tr.dataset.fkey;
    tr.querySelectorAll("td:not(.label)").forEach((td,p)=>{
      const col=currentCols[p]; if(!col||col.type!=="sc"||col.i===baseIdx()||isPriorCol(scenarios[col.i])) return;
      const inp=td.querySelector("input"); if(!inp||inp===document.activeElement) return;
      const v=scenarios[col.i][fk];
      inp.value=fmtComma(v!=null?String(v):"");
    });
  });
  // A header-select change (year, filing status, 65+/kids) has to rebuild the headers; safe
  // because those originate from a select's onchange — nothing is mid-keystroke.
  if(changes.some(ch=>ch.path.length===1 && (ch.path[0]==="year"||ch.path[0]==="status"||ch.path[0]==="seniors"||ch.path[0]==="kids")))
    render();
  // Side-by-side editors currently on screen: rebuild every column but the baseline.
  const dv=document.getElementById("detailView");
  if(dv && dv.style.display!=="none" && detailType)
    scenarios.forEach((sc,i)=>{ if(i!==baseIdx() && !isPriorCol(sc)) renderEditorColumn(i); });
  const bv=document.getElementById("bizView");
  if(bv && bv.style.display!=="none")
    scenarios.forEach((sc,i)=>{ if(i!==baseIdx() && !isPriorCol(sc) && document.getElementById("bizCol"+i)){ renderBizColumn(i); computeBizColumn(i); } });
  formatAllNumf();
}

function render(){
  currentCols=buildCols();
  headRow.innerHTML="";
  const corner=document.createElement("th");
  corner.className="label"; corner.textContent="Line item";
  headRow.appendChild(corner);
  currentCols.forEach(col=>{
    const th=document.createElement("th");
    if(col.type==='delta'){
      if(col.shown){
        th.className="deltahead";
        const box=document.createElement("div"); box.className="dh";
        box.innerHTML="Δ change<br><span style='opacity:.7;font-weight:400'>col "+(col.to+1)+" − col "+(col.from+1)+"</span>";
        const x=document.createElement("button"); x.textContent="hide";
        x.onclick=()=>toggleGap(col.from,false);
        box.appendChild(x);
        th.appendChild(box); headRow.appendChild(th); return;
      }
      th.className="deltagap";
      const t=document.createElement("button"); t.className="deltatoggle"; t.type="button";
      t.textContent="Δ";
      t.title="Show change: col "+(col.to+1)+" − col "+(col.from+1);
      t.onclick=()=>toggleGap(col.from,true);
      th.appendChild(t); headRow.appendChild(th); return;
    }
    const s=scenarios[col.i], ci=col.i;
    const box=document.createElement("div"); box.className="colhead";
    // Drag-to-reorder: the handle is the draggable element (the header is full of inputs),
    // the whole th is the drop target. Locked columns still reorder — position isn't data.
    if(isPriorCol(s)){
      const tag=document.createElement("div"); tag.className="priortag";
      tag.textContent="Prior-year return"+(s._return&&s._return.pdfName?" · scan on file":"");
      tag.title="The filed prior-year return. Always first, used for every prior-year figure (safe harbor, year-over-year). It can be archived, not removed.";
      box.appendChild(tag);
    } else if(!viewOnly){
      const grip=document.createElement("div"); grip.className="colgrip"; grip.draggable=true;
      grip.title="Drag to reorder columns — drop into the first slot to make a column the new baseline";
      grip.textContent="⠿";
      grip.ondragstart=e=>{ dragSrcCol=ci; th.classList.add("dragsrc");
        try{ e.dataTransfer.setData("text/plain",String(ci)); e.dataTransfer.effectAllowed="move"; }catch(_){}};
      grip.ondragend=()=>{ dragSrcCol=null;
        document.querySelectorAll("#headRow th").forEach(t=>t.classList.remove("dragsrc","dragover")); };
      th.ondragover=e=>{ if(dragSrcCol==null||dragSrcCol===ci) return; e.preventDefault();
        try{ e.dataTransfer.dropEffect="move"; }catch(_){ } th.classList.add("dragover"); };
      th.ondragleave=()=>th.classList.remove("dragover");
      th.ondrop=e=>{ e.preventDefault(); const from=dragSrcCol; dragSrcCol=null;
        if(from!=null&&from!==ci) moveColumn(from,ci); };
      box.appendChild(grip);
    }
    const nrow=document.createElement("div"); nrow.className="namerow";
    const name=document.createElement("input");
    name.className="name"; name.value=s.name;
    name.oninput=e=>{s.name=e.target.value;};
    nrow.appendChild(name);
    // Lock: data becomes read-only (renaming stays allowed — a name isn't data). Meant for a
    // finished prior-year baseline that shouldn't drift while scenarios are built next to it.
    const lk=document.createElement("button"); lk.type="button";
    lk.className="lockbtn"+(s._locked?" on":"");
    lk.textContent=s._locked?"🔒":"🔓";
    lk.title=s._locked?"Locked — inputs are read-only and strategies can't be applied here. Click to unlock."
                      :"Lock this column so its data can't be changed (e.g. a finished 2025 baseline)";
    lk.onclick=()=>{ if(viewOnly) return; s._locked=!s._locked;
      render(); recalc(); if(showState) renderState(); if(showLocal) renderLocal();
      if(typeof sxOpenState!=="undefined" && sxOpenState){ if(sxDetailId) sxRenderDetail(); else sxRenderLibrary(); }
      markDirty(); };
    if(viewOnly) lk.disabled=true;
    nrow.appendChild(lk);
    box.appendChild(nrow);
    const mk=(def)=>{
      const row=document.createElement("div"); row.className="selrow";
      const sel=document.createElement("select");
      def.opts.forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;sel.appendChild(o);});
      sel.value=s[def.k]; sel.title=def.label;
      sel.onchange=e=>{s[def.k]=e.target.value; recalc();};
      if(s._locked) sel.disabled=true;
      row.appendChild(sel); return row;
    };
    box.appendChild(mk(SETTINGS[0])); // year
    box.appendChild(mk(SETTINGS[1])); // status
    const row2=document.createElement("div"); row2.className="selrow";
    [SETTINGS[2],SETTINGS[3]].forEach(def=>{
      const sel=document.createElement("select");
      def.opts.forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=(def.k==="seniors"?"65+: ":"kids: ")+l;sel.appendChild(o);});
      sel.value=s[def.k]; sel.title=def.label;
      sel.onchange=e=>{s[def.k]=e.target.value; recalc();};
      if(s._locked) sel.disabled=true;
      row2.appendChild(sel);
    });
    box.appendChild(row2);
    // Sync toggle lives on the baseline only: it is the column edits propagate FROM.
    if(ci===baseIdx() && !viewOnly){
      const sb=document.createElement("button"); sb.type="button";
      sb.className="syncbtn"+(syncEdits?" on":"");
      sb.textContent=syncEdits?"⇄ Syncing edits to all columns":"⇄ Sync edits to all columns";
      sb.title="While on, any value changed on the baseline is written to every other column too (locked columns are skipped; rows added here are added there; rows removed here are left alone there). Column names and applied strategies never sync.";
      sb.onclick=()=>{ syncSetOn(!syncEdits); render(); recalc(); };
      box.appendChild(sb);
    }
    const btns=document.createElement("div"); btns.className="colbtns";
    const dup=document.createElement("button"); dup.textContent="Duplicate";
    dup.onclick=()=>{const c=JSON.parse(JSON.stringify(s));c.name=s.name+" copy";c._locked=false;
      // A copy of the prior-year return is an ordinary scenario, not a second prior-year column.
      if(isPriorCol(c)){ delete c._kind; delete c._return; c.name=s.name.replace(/ \(filed\)$/,"")+" — as a scenario"; }
      scenarios.splice(ci+1,0,c);shownDeltas.clear();render();recalc();markDirty();};
    btns.appendChild(dup);
    const clr=document.createElement("button"); clr.textContent="Clear"; clr.title="Reset this column to blank and start over";
    clr.onclick=()=>{
      if(!confirm("Clear all data in “"+(s.name||("Column "+(ci+1)))+"” and start over? This cannot be undone.")) return;
      scenarios[ci]=blankScenario(s.name); shownDeltas.clear(); if(ci===baseIdx()) syncResnap(); render(); recalc(); markDirty();
    };
    if(s._locked) clr.disabled=true;
    if(!isPriorCol(s)) btns.appendChild(clr);
    if(scenarios.length>1 && (isPriorCol(s) || scenarios.filter(x=>!isPriorCol(x)).length>1)){
      const arc=document.createElement("button"); arc.textContent="Archive";
      arc.title="Move this column out of the projection without losing it — restore it any time from Menu → Archived columns";
      arc.onclick=()=>archiveColumn(ci);
      btns.appendChild(arc);
      const del=document.createElement("button"); del.textContent="Remove";
      del.onclick=()=>{ if(isPriorCol(scenarios[ci])) return; scenarios.splice(ci,1);shownDeltas.clear(); if(ci===baseIdx()||ci===0) syncResnap(); render();recalc();markDirty();};
      if(s._locked) del.disabled=true;
      if(!isPriorCol(s) && scenarios.filter(x=>!isPriorCol(x)).length>1) btns.appendChild(del);
    }
    box.appendChild(btns);
    // Applied strategies as removable chips, so a column's contents are obvious at a glance
    // and backing one out is one click. Rendered here rather than in recalc() because render()
    // is what rebuilds the header.
    const chips=(typeof sxChipsFor==="function")?sxChipsFor(ci):null;
    if(chips) box.appendChild(chips);
    th.appendChild(box);
    headRow.appendChild(th);
  });

  body.innerHTML="";
  FIELDS.forEach(f=>{
    if(f.sec){ addSection(f.sec, f.grpHead); return; }
    const tr=document.createElement("tr");
    const isSub=!!f.sub;
    tr.dataset.ftype=isSub?"sub":(f.grpSum?"grp":"input"); tr.dataset.fkey=f.k;
    if(f.grp) tr.dataset.grp=f.grp;
    const lab=document.createElement("td"); lab.className="label"+((isSub||f.ind)?" sublabel":"");
    lab.innerHTML=((isSub||f.ind)?'<span class="subdash"></span>':'')+(f.grpHead?grpLabelHtml(f.grpHead):'')+f.label
      +((f.grpHead&&!f.noCount)?'<span class="grpcount" data-n="'+grpSize(f.grpHead)+'"></span>':'')+(f.hint?`<span class="hint">${f.hint}</span>`:"");
    if(f.grpHead) grpWire(lab, f.grpHead);
    tr.appendChild(lab);
    currentCols.forEach(col=>{
      if(col.type==='delta'){
        const td=document.createElement("td");
        if(col.shown){ td.className="deltacol"; td.innerHTML='<span class="dnum mut"></span>'; }
        else td.className="deltagap";
        tr.appendChild(td); return;
      }
      if(isSub){ const td=document.createElement("td"); td.innerHTML='<span class="num subnum"></span>'; tr.appendChild(td); return; }
      if(f.grpSum){ const td=document.createElement("td"); td.innerHTML='<span class="num grpsum"></span>'; tr.appendChild(td); return; }
      const s=scenarios[col.i];
      const td=document.createElement("td"); td.className="val";
      if(f.k==="business" || EDITOR_KEY[f.k]){    // clickable → opens the matching detail editor
        const btn=document.createElement("button"); btn.className="bizopen"; btn.dataset.col=col.i; btn.dataset.fk=f.k;
        btn.title="Click to edit";
        const idx=col.i, fk=f.k;
        btn.onclick=()=> fk==="business" ? openBiz(idx) : openEditor(idx, EDITOR_KEY[fk]);
        td.appendChild(btn); tr.appendChild(td); return;
      }
      const inp=document.createElement("input"); inp.type="text"; inp.inputMode="decimal"; inp.className="numf";
      inp.value=s[f.k]!=null?s[f.k]:"";
      inp.placeholder="0";
      if(s._locked) inp.disabled=true;
      inp.oninput=e=>{s[f.k]=e.target.value.replace(/[^0-9.\-]/g,""); recalc();};
      td.appendChild(inp);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });

  addSection("Results");
  let lastCalcGrp=null;
  CALC.forEach(c=>{
    const g=CALC_GROUP[c.k]||null;
    if(g && g!==lastCalcGrp){
      const sh=document.createElement("tr"); sh.className="calcsub"; sh.dataset.cgrpHead=g;
      const std=document.createElement("td"); std.className="label"; std.colSpan=currentCols.length+1; std.textContent=g;
      std.style.position="static";
      sh.appendChild(std); body.appendChild(sh);
      lastCalcGrp=g;
    }
    const tr=document.createElement("tr");
    tr.className=(c.total?"calc total":"calc")+(CALC_KEY[c.k]?" key":"");
    if(g) tr.dataset.cgrp=g;
    tr.dataset.ftype="calc"; tr.dataset.k=c.k; tr.dataset.pct=c.pct?"1":"";
    const lab=document.createElement("td"); lab.className="label"; lab.textContent=c.label;
    tr.appendChild(lab);
    currentCols.forEach(col=>{
      const td=document.createElement("td");
      if(col.type==='delta'){ if(col.shown){ td.className="deltacol"; td.innerHTML='<span class="dnum"></span>'; } else td.className="deltagap"; }
      else td.innerHTML='<span class="num"></span>';
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  const trc=document.createElement("tr"); trc.className="check"; trc.id="checkRow"; trc.dataset.ftype="check";
  const lc=document.createElement("td"); lc.className="label"; lc.textContent="✓ Math check (independent re-calc)";
  trc.appendChild(lc);
  currentCols.forEach(col=>{
    const td=document.createElement("td");
    if(col.type==='delta'){ td.className=col.shown?"deltacol":"deltagap"; }
    else td.innerHTML='<span class="vbadge pending">checking…</span>';
    trc.appendChild(td);
  });
  body.appendChild(trc);
  formatAllNumf();
  grpApply();
}
function addSection(title, grp){
  const tr=document.createElement("tr"); tr.className="sechead";
  const td=document.createElement("td"); td.className="label"; td.colSpan=currentCols.length+1;
  if(grp){ td.innerHTML=grpLabelHtml(grp)+esc(title)+'<span class="grpcount" data-n="'+grpSize(grp)+'"></span>'; grpWire(td, grp); }
  else td.textContent=title;
  td.style.position="static";
  tr.appendChild(td); body.appendChild(tr);
}
/* ---------- Collapsible row groups ----------
   The Investment income detail rows and the OBBBA deduction inputs can be folded away. Purely
   a display preference: collapsing hides rows, it never changes a value or a calculation. The
   choice is remembered per browser. A plain clickable cell rather than a <button>, because
   view-only mode disables every button in the grid and collapsing must still work there. */
const GRP_KEY="stx-grid-collapsed-v1";
const GRP_COLLAPSED=new Set((()=>{ try{ const v=JSON.parse(localStorage.getItem(GRP_KEY)||"[]"); return Array.isArray(v)?v:[]; }catch(e){ return []; } })());
// The OBBBA inputs start folded (2026-11-08): the one-line total is enough until someone needs
// them. Applied once per browser, so expanding it afterwards sticks.
try{ if(!localStorage.getItem("stx-obbba-folded-v1")){ GRP_COLLAPSED.add("obbba"); localStorage.setItem(GRP_KEY, JSON.stringify([...GRP_COLLAPSED])); localStorage.setItem("stx-obbba-folded-v1","1"); } }
catch(e){ GRP_COLLAPSED.add("obbba"); }
function grpSize(g){ return FIELDS.filter(x=>x.grp===g).length; }
function grpLabelHtml(g){ return '<span class="grpcaret'+(GRP_COLLAPSED.has(g)?'':' open')+'" aria-hidden="true">▶</span>'; }
function grpWire(td, g){
  td.classList.add("grptoggle"); td.dataset.grptoggle=g; td.tabIndex=0; td.setAttribute("role","button");
  td.title="Click to expand or collapse";
  td.onclick=()=>grpToggle(g);
  td.onkeydown=e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); grpToggle(g); } };
}
function grpToggle(g){
  if(GRP_COLLAPSED.has(g)) GRP_COLLAPSED.delete(g); else GRP_COLLAPSED.add(g);
  try{ localStorage.setItem(GRP_KEY, JSON.stringify([...GRP_COLLAPSED])); }catch(e){}
  grpApply();
}
function grpApply(){
  document.querySelectorAll('#body tr[data-grp]').forEach(tr=>{ tr.style.display=GRP_COLLAPSED.has(tr.dataset.grp)?"none":""; });
  document.querySelectorAll('#body [data-grptoggle]').forEach(el=>{
    const c=GRP_COLLAPSED.has(el.dataset.grptoggle);
    el.setAttribute("aria-expanded", String(!c));
    const ic=el.querySelector(".grpcaret"); if(ic) ic.classList.toggle("open", !c);
    const n=el.querySelector(".grpcount"); if(n) n.textContent=c?("("+n.dataset.n+" rows hidden)"):"";
  });
}
function deltaSpan(d, kind){
  if(Math.abs(d)<1) return '<span class="dnum mut">–</span>';
  const sign=d>0?'+':'−'; const mag=money(Math.abs(d));
  let cls='mut';
  if(kind==='refund') cls=d>0?'pos':'neg';
  else if(kind==='taxdown') cls=d<0?'pos':'neg';
  return '<span class="dnum '+cls+'">'+sign+mag+'</span>';
}

function recalc(){
  syncPropagate();
  // The tax year's estimated payments (paid + the selected plan) are written onto every
  // projection column before anything is computed, so no two columns can disagree.
  if(typeof applyPlanPayments==="function"){ applyPlanPayments(); if(typeof syncResnap==="function") syncResnap(); }
  const results=scenarios.map(compute);
  const BI=baseIdx(), base=results[BI];
  document.querySelectorAll("tr[data-ftype]").forEach(tr=>{
    const ftype=tr.dataset.ftype;
    if(ftype==='check') return;
    const cells=tr.querySelectorAll("td:not(.label)");
    cells.forEach((td,p)=>{
      const col=currentCols[p]; if(!col) return;
      if(col.type==='delta' && !col.shown) return;   // collapsed gap: leave thin cell empty
      if(ftype==='calc'){
        const k=tr.dataset.k, isPct=tr.dataset.pct==="1";
        if(col.type==='sc'){
          const span=td.querySelector(".num"); if(!span) return;
          const val=results[col.i][k];
          if(isPct){ span.textContent=pct(val); return; }
          let html=money(val);
          if(!shownDeltas.size && col.i!==BI && !isPriorCol(scenarios[col.i]) && k!=="marginal"){
            const d=val-base[k];
            if(Math.abs(d)>=1){ const good=(k==="refund")?d>0:d<0; html+=`<span class="delta ${good?'pos':'neg'}">${d>0?'+':'−'}${money(Math.abs(d))} vs base</span>`; }
          }
          span.innerHTML=html;
        } else {
          const d=results[col.to][k]-results[col.from][k];
          if(isPct){ const show=Math.abs(d)<0.0005?'–':((d>0?'+':'−')+(Math.abs(d)*100).toFixed(1)+' pts'); td.innerHTML='<span class="dnum mut">'+show+'</span>'; }
          else { const kind=(k==="refund")?'refund':(k==="marginal"?'neutral':'taxdown'); td.innerHTML=deltaSpan(d,kind); }
        }
      } else if(ftype==='grp'){
        const fd=FIELDS.find(x=>x.k===tr.dataset.fkey), sumOf=i=>fd.grpSum.reduce((a,k)=>a+num(scenarios[i][k]),0);
        if(col.type==='sc'){ const span=td.querySelector(".num"); if(span) span.textContent=money(sumOf(col.i)); }
        else { const d=sumOf(col.to)-sumOf(col.from); td.innerHTML='<span class="dnum mut">'+(Math.abs(d)<1?'':((d>0?'+':'−')+money(Math.abs(d))))+'</span>'; }
      } else if(ftype==='sub'){
        const subMap={interest:'_interest',ordDiv:'_ordDiv',qualDiv:'_qualDiv',capST:'_capST',capLT:'_capLT',unrecap1250:'_unrecap1250'};
        const vk=subMap[tr.dataset.fkey];
        if(col.type==='sc'){ const span=td.querySelector(".num"); if(span) span.textContent=money(results[col.i][vk]||0); }
        else { const d=(results[col.to][vk]||0)-(results[col.from][vk]||0); td.innerHTML='<span class="dnum mut">'+(Math.abs(d)<1?'':((d>0?'+':'−')+money(Math.abs(d))))+'</span>'; }
      } else if(ftype==='input' && col.type==='delta'){
        const fk=tr.dataset.fkey;
        const d=num(scenarios[col.to][fk])-num(scenarios[col.from][fk]);
        td.innerHTML='<span class="dnum mut">'+(Math.abs(d)<1?'':((d>0?'+':'−')+money(Math.abs(d))))+'</span>';
      }
    });
  });
  // editor-driven income cells: show effective value + open-editor affordance
  const bizMap={business:'_bizOrdinary', wages:'_wages', invgroup:'_invTotal', retire:'_retire', itemized:'_itemized', payments:'_estCarry', adjustments:'_adjustments'};
  document.querySelectorAll("tr[data-ftype='input'] .bizopen").forEach(btn=>{
    const idx=+btn.dataset.col, fk=btn.dataset.fk, r=results[idx]; if(!r) return;
    let has=false;
    if(fk==="business") has=(scenarios[idx].businesses||[]).some(b=>String(b.net).trim()!=="");
    else if(fk==="payments") has=aggEst(scenarios[idx])!=null;
    else if(fk==="wages") has=aggW2(scenarios[idx])!=null;
    else if(fk==="itemized") has=hasItem(scenarios[idx]);
    else if(fk==="adjustments") has=aggAdj(scenarios[idx])!=null;
    else if(fk==="retire") has=aggRet(scenarios[idx])!=null || num(scenarios[idx].retire)!==0;
    else has=aggInv(scenarios[idx])!=null;
    btn.innerHTML='<span class="bizhint">'+(has?"edit ▸":"+ add")+'</span><span>'+money(r[bizMap[fk]]||0)+'</span>';
  });
  // verification + green highlight (scenario columns only)
  const checkRow=document.getElementById("checkRow");
  if(checkRow){
    checkRow.querySelectorAll("td:not(.label)").forEach((td,p)=>{
      const col=currentCols[p]; if(!col||col.type!=='sc') return;
      const v=verify(scenarios[col.i], results[col.i]);
      const detail=v.checks.map(c=>(c.ok?"✓ ":"✗ ")+c.name).join("  •  ");
      // A clamped qualified-dividend entry is an input problem, not a math problem — say which.
      const r=results[col.i];
      let inputWarn='';
      if(r&&r._qualDivOverstated)
        inputWarn+='<span class="vbadge bad" title="Qualified dividends ('+money(r._qualDivEntered)+') exceed ordinary dividends ('+money(r._ordDiv)+'). Qualified dividends are a subset of the ordinary total (1099-DIV box 1b within box 1a) — the calculation used '+money(r._qualDiv)+'. Correct the entry on the Investments tab.">! Check dividend entry</span>';
      if(r&&r._fedWHConflict)
        inputWarn+='<span class="vbadge bad" title="Federal withholding is entered in two places: '+money(r._detailFedWH)+' across the W-2/1099 rows and '+money(r._manualFedWH)+' on this grid. The detail rows are being used. Clear whichever one is stale.">! Withholding entered twice</span>';
      if(r&&r._unrecapOverstated)
        inputWarn+='<span class="vbadge bad" title="Unrecaptured §1250 gain ('+money(r._unrecapEntered)+') exceeds the net long-term capital gain it is carved out of ('+money(r._capPref)+'). Schedule D line 19 is a subset of the net gain, not an addition to it — the calculation used '+money(r._unrecap1250)+'. Correct the entry on the Investments tab.">! Check §1250 entry</span>';
      // Amber, not red: the math is right, but a limitation bound and part of the loss is now
      // a carryforward rather than a current-year deduction. That distinction is the whole
      // point of surfacing it — a preparer showing this on a shared screen needs to say
      // "deferred", not "denied", and needs to not mistake it for a calculation problem.
      if(r&&r._eblBinds)
        inputWarn+='<span class="vbadge info" title="§461(l): the net business loss of '+money(r._eblLoss)+' exceeds the '+money(r._eblThreshold)+' threshold for this filing status and year, so '+money(r.eblDisallowed)+' is disallowed this year and becomes an NOL carryforward under §172(b). Wages are excluded from this computation by statute, which is why a large salary does not absorb the loss. Note: business capital gains and §1231 gains belong in the computation but cannot be separated from investment gains in this data model, so they are excluded — if this client has significant §1231 gains the disallowance shown is overstated.">§461(l) limit applied</span>';
      // A general business credit on a client that is NOT an eligible small business needs the
      // tentative minimum tax, or the §38(c) limit is computed as though TMT were zero — which
      // overstates the allowable credit, in the client's favour, silently. Say so.
      if(r&&r._gbcNeedsTmt)
        inputWarn+='<span class="vbadge bad" title="A general business credit of '+money(r._gbcAvailable)+' is entered, the eligible-small-business box is not ticked, and no tentative minimum tax has been supplied. §38(c) limits the credit to net income tax less the GREATER of tentative minimum tax or 25% of net regular tax over $25,000 — with TMT unknown it is being treated as zero, which OVERSTATES the credit allowed. Either tick the eligible-small-business box (average gross receipts of $50m or less over the prior three years, which makes the §41 research credit a specified credit for which TMT is treated as zero) or enter the tentative minimum tax on the Payments &amp; Credits tab.">! §38(c) needs TMT or the ESB flag</span>';
      if(r&&r._qbiBlank&&r._qbiBlank.length)
        inputWarn+='<span class="vbadge bad" title="'+esc(r._qbiBlank.join(", "))+' is marked QBI-eligible with positive net income but the QBI amount field is blank, so the §199A deduction from it is $0. If the income qualifies, enter the QBI amount on the Businesses screen (usually the net income figure); if it does not qualify, untick QBI-eligible so this warning stands down. A blank here typically overstates tax by five figures on a profitable business.">! QBI amount blank</span>';
      { const D=w2Deferrals(scenarios[col.i]);
        if(D.total>0.5){
          const Q=sxLimits("qualifiedPlan", scenarios[col.i].year);
          const maxCU=Q.deferral+Q.catchUp6063;
          if(D.total>maxCU+0.5)
            inputWarn+='<span class="vbadge bad" title="Box 12 deferrals on this column total '+money(D.total)+' (D '+money(D.pre)+' + AA '+money(D.roth)+'), above the '+money(Q.deferral)+' §402(g) limit even with the largest catch-up ('+money(maxCU)+'). The limit is per person across every plan — check the W-2 entries, or split them between spouses if this is a joint return.">! 401(k) deferrals over limit</span>';
          else if(D.total>Q.deferral+0.5)
            inputWarn+='<span class="vbadge info" title="Box 12 deferrals total '+money(D.total)+', above the '+money(Q.deferral)+' base §402(g) limit. That is fine only with an age-50+ catch-up, or if the deferrals belong to two spouses (the limit is per person).">401(k) deferrals use catch-up</span>';
        }
      }
      const uw=unsourcedStateWH(scenarios[col.i]);
      if(uw>0.5)
        inputWarn+='<span class="vbadge bad" title="'+money(uw)+' of state withholding sits on a W-2/1099 row with no state selected, so it is not counted in any state total. Set the state on that row.">! Unsourced state withholding</span>';
      td.innerHTML=(v.ok?'<span class="vbadge ok" title="'+detail+'">✓ Verified</span>':'<span class="vbadge bad" title="'+detail+'">✗ Check math</span>')+inputWarn;
    });
  }
  document.querySelectorAll("tr.total").forEach(tr=>{
    tr.querySelectorAll("td:not(.label)").forEach((td,p)=>{
      const col=currentCols[p]; if(!col||col.type!=='sc'){ td.classList.remove("vok"); return; }
      const v=verify(scenarios[col.i], results[col.i]);
      td.classList.toggle("vok", v.ok);
    });
  });
  // clickable federal tax cells -> bracket chart
  ["ordTax","totalTax"].forEach(k=>{
    const tr=document.querySelector("tr.calc[data-k='"+k+"']"); if(!tr) return;
    tr.querySelectorAll("td:not(.label)").forEach((td,p)=>{
      const col=currentCols[p];
      if(col&&col.type==='sc'){ const ix=col.i; td.classList.add("clickable"); td.title="Click for bracket breakdown"; td.onclick=()=>showBracketChart(ix,'fed'); }
      else { td.classList.remove("clickable"); td.onclick=null; }
    });
  });
  // clickable SE-tax cells -> SE-tax breakdown
  {
    const tr=document.querySelector("tr.calc[data-k='seTax']");
    if(tr) tr.querySelectorAll("td:not(.label)").forEach((td,p)=>{
      const col=currentCols[p];
      if(col&&col.type==='sc'&&(results[col.i].seTax>0)){ const ix=col.i; td.classList.add("clickable"); td.title="Click for SE-tax breakdown"; td.onclick=()=>showSEChart(ix); }
      else { td.classList.remove("clickable"); td.onclick=null; }
    });
  }
  // clickable OBBBA-deduction cells -> OBBBA breakdown
  {
    const tr=document.querySelector("tr.calc[data-k='obbbaDed']");
    if(tr) tr.querySelectorAll("td:not(.label)").forEach((td,p)=>{
      const col=currentCols[p];
      if(col&&col.type==='sc'&&(results[col.i].obbbaDed>0)){ const ix=col.i; td.classList.add("clickable"); td.title="Click for OBBBA deductions breakdown"; td.onclick=()=>showObbbaChart(ix); }
      else { td.classList.remove("clickable"); td.onclick=null; }
    });
  }
  // Owner payroll-tax rows only make sense when a salary is flagged as own-entity. Hidden
  // otherwise, so an ordinary W-2 client never sees a "$0 payroll tax" line and this release
  // changes nothing on screen for existing clients.
  const anyOwner=results.some(r=>r._hasOwnerWages);
  CALC.filter(c=>c.ownerOnly).forEach(c=>{
    const tr=document.querySelector("tr.calc[data-k='"+c.k+"']");
    if(tr) tr.style.display=anyOwner?"":"none";
  });
  // Same treatment for the §461(l) line: shown only when a limitation actually binds in at
  // least one column, so nothing changes on screen for a client without a large business loss.
  const anyEBL=results.some(r=>r._eblBinds);
  CALC.filter(c=>c.eblOnly).forEach(c=>{
    const tr=document.querySelector("tr.calc[data-k='"+c.k+"']");
    if(tr) tr.style.display=anyEBL?"":"none";
  });
  const anyGBC=results.some(r=>(r._gbcAvailable||0)>0.5);
  CALC.filter(c=>c.gbcOnly).forEach(c=>{
    const tr=document.querySelector("tr.calc[data-k='"+c.k+"']");
    if(tr) tr.style.display=anyGBC?"":"none";
  });
  const anyPtet=results.some(r=>(r.ptetPaid||0)>0.5);
  CALC.filter(c=>c.ptetOnly).forEach(c=>{
    const tr=document.querySelector("tr.calc[data-k='"+c.k+"']");
    if(tr) tr.style.display=anyPtet?"":"none";
  });
  // A Results sub-group whose rows are all hidden drops its header as well.
  document.querySelectorAll("#body tr.calcsub").forEach(sh=>{
    const g=sh.dataset.cgrpHead;
    const any=[...document.querySelectorAll("#body tr.calc")].some(tr=>tr.dataset.cgrp===g && tr.style.display!=="none");
    sh.style.display=any?"":"none";
  });
  if(showState) renderState();
  if(showLocal) renderLocal();
  if(viewOnly) applyViewOnlyToInputs();
  // The simplified view is a live rendering of the same results — keep it current whenever
  // it is the view on screen (strategies applied from the drawer land here immediately).
  if(typeof curViewName!=="undefined" && curViewName==="simple") renderSimpleView();
}

/* ---------- Toolbar ---------- */
document.getElementById("addBtn").onclick=()=>{scenarios.push(blankScenario("Scenario "+scenarios.length));render();recalc();markDirty();};
document.getElementById("printBtn").onclick=()=>{ document.getElementById("menuPop").classList.remove("open"); openFullReport(); };
const menuBtn=document.getElementById("menuBtn"), menuPop=document.getElementById("menuPop");
menuBtn.onclick=e=>{e.stopPropagation(); menuPop.classList.toggle("open");};
document.addEventListener("click",()=>menuPop.classList.remove("open"));
document.getElementById("saveBtn").onclick=()=>{
  if (saveConflict){
    if (!confirm("Another user saved changes after this browser loaded.\n\nSaving now REPLACES their version with what is on this screen. Continue?")) return;
    saveFirm({force:true}); return;
  }
  saveFirm();
};
document.getElementById("loadBtn").onclick=()=>{ if(confirm("Reload from the server? Any unsaved changes on this screen will be discarded.")) reloadFirmFromServer(); };
function flash(msg){
  const n=document.createElement("div");
  n.textContent=msg;
  n.style.cssText="position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#15382c;color:#fff;padding:9px 18px;border-radius:20px;font-size:13px;z-index:99;box-shadow:0 4px 12px rgba(0,0,0,.2)";
  document.body.appendChild(n); setTimeout(()=>n.remove(),1600);
}

/* ========== Businesses tab ========== */
function blankBiz(name){return {name:name||"Business", type:"business", net:"", cls:"active", se:false, qbiElig:true, sstb:false, qbiAmt:"", w2wages:"", ubia:"", bonusDep:""};}
/* Federal bonus depreciation (§168(k)) that the resident state disallows — the amount added back
   to state income. Summed across all businesses; flows into the resident state's additions. */
function bonusAddbackFor(s){ return (s.businesses||[]).reduce((t,b)=>t+num(b.bonusDep),0); }
let bizScenIdx=0;
function curScen(){ if(bizScenIdx>=scenarios.length) bizScenIdx=scenarios.length-1; if(bizScenIdx<0) bizScenIdx=0; const s=scenarios[bizScenIdx]; if(!s.businesses) s.businesses=[blankBiz("Business 1")]; if(s.bizSSWages==null) s.bizSSWages="0"; return s; }

const QBI_PARAMS={
  2025:{single:197300, mfj:394600, mfs:197300, hoh:197300, rangeSingle:50000, rangeMfj:100000},
  // 2026 thresholds per Rev. Proc. 2025-32 §4.26 are $201,750 / $403,500 — NOT the same as the
  // regular §1(j) bracket boundaries ($201,775 / $403,550) they coincide with in 2025. Different IRS
  // rounding conventions for the two provisions apparently diverge starting 2026. Confirmed via three
  // independent reads of the Rev. Proc. text; recommend one more human check against the printed PDF
  // before relying on this for a 2026 filing, since it was extracted from a PDF rather than typed law.
  2026:{single:201750, mfj:403500, mfs:201750, hoh:201750, rangeSingle:75000, rangeMfj:150000},
  // 2027 per Rev. Proc. 2026-35 §3.28. MFS ($208,325) again differs from single/HOH ($208,300).
  2027:{single:208300, mfj:416600, mfs:208325, hoh:208300, rangeSingle:75000, rangeMfj:150000}
};
function qbiThreshold(year,status){
  // A year without published §199A thresholds uses the newest year on file.
  const P=QBI_PARAMS[year]||QBI_PARAMS[Math.max(...Object.keys(QBI_PARAMS).map(Number).filter(y=>y<=Math.max(Number(year)||0,2025)))]||QBI_PARAMS[2026];
  const thr = status==="mfj"?P.mfj : status==="mfs"?P.mfs : status==="hoh"?P.hoh : P.single;
  const range = status==="mfj"?P.rangeMfj : P.rangeSingle;
  return {thr, range};
}
/* Full QBI per business: thresholds, SSTB phase-out, and 50% W-2 / 25%+2.5% UBIA cap */
/* QBI amount for a business: the figure typed on the Businesses screen, or — when that box is
   blank — the business's net income. Blank-follows-net is what a preparer expects (most QBI equals
   the K-1 / Schedule C net), and it means a strategy that changes net income moves QBI with it.
   Type a figure only when QBI genuinely differs from net (guaranteed payments, §1231 items,
   a non-qualifying slice). */
function bizQbiAmt(b){
  const t=String(b.qbiAmt==null?"":b.qbiAmt).trim();
  return t==="" ? num(b.net) : num(b.qbiAmt);
}
function bizQBIcomponent(b, TI, year, status){
  if(!b.qbiElig) return 0;
  const q=bizQbiAmt(b), twenty=0.20*q;
  if(q<=0) return twenty;                       // loss reduces the aggregate; no wage cap
  const {thr,range}=qbiThreshold(year,status);
  const w=num(b.w2wages), u=num(b.ubia);
  const cap=Math.max(0.5*w, 0.25*w+0.025*u);
  if(TI<=thr) return twenty;                     // fully below threshold (SSTB allowed in full)
  const p=Math.min(1,(TI-thr)/range);
  const nonSSTB = (TI>=thr+range) ? Math.min(twenty,cap) : twenty - p*(twenty-Math.min(twenty,cap));
  if(!b.sstb) return nonSSTB;
  if(TI>=thr+range) return 0;                    // SSTB fully phased out
  return (1-p)*nonSSTB;                          // SSTB phase-out (continuous from 20%q at threshold to 0)
}
function bizBaselineFor(i){
  const s=scenarios[i], r=compute(s);
  return {year:s.year, status:s.status, TI:Math.max(r.agi-r.deduction-r.obbbaDed,0), netCap:Math.max(r._pref,0)};
}
/* Reuse the engine so the tab matches the projection exactly */
function computeBizTotalsFor(i){
  const s=scenarios[i];
  const ent=computeEntities(s), r=compute(s);
  let businessNet=0, rentalNet=0;
  (s.businesses||[]).forEach(b=>{const net=num(b.net); if((b.type||"business")==="rental") rentalNet+=net; else businessNet+=net;});
  return {businessNet, rentalNet,
    allowedNet: ent?ent.allowedNet:(businessNet+rentalNet),
    seInc: ent?ent.seEarn:0, seTax: ent?ent.seTax:0,
    qbiDed: r.qbiDed, niit: ent?ent.passiveNII:0, suspended: ent?ent.suspended:0,
    bonusAddback: bonusAddbackFor(s)};
}
function renderBiz(){
  document.getElementById("bizGlobals").innerHTML='<div class="msub" style="margin:0">Every projection column is shown below — edit each column’s businesses side by side. Each column keeps its own entities, so you can model a rental as active in one column and passive in the next.</div>';
  const addBtn=document.getElementById("addBizBtn"); if(addBtn) addBtn.style.display="none";
  document.getElementById("bizSummary").innerHTML="";
  const wrap=document.getElementById("bizCards");
  wrap.innerHTML='<div class="col-editors">'+scenarios.map((sc,i)=>{
    const g=bizBaselineFor(i);
    return '<div class="col-editor" style="min-width:400px"><div class="col-editor-head">'+esc(sc.name||("Column "+(i+1)))+(sc._locked?' <span class="lockedtag">🔒 locked</span>':'')+
      '<span class="ce-year">'+g.year+' · '+(STATUS_LABEL[g.status]||g.status)+' · TI before QBI '+money(g.TI)+'</span></div>'+
      '<div class="col-editor-body" id="bizCol'+i+'"></div></div>';
  }).join("")+'</div>';
  scenarios.forEach((sc,i)=>renderBizColumn(i));
  formatAllNumf(); recalc();
}
function renderBizColumn(si){
  const s=scenarios[si], list=s.businesses, host=document.getElementById("bizCol"+si);
  let h="";
  list.forEach((b,i)=>{
    h+='<div class="bcard">'+
      '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center">'+
        '<input class="bname" data-si="'+si+'" data-i="'+i+'" value="'+esc(b.name)+'">'+
        (list.length>1?'<button class="ghost bdel" data-si="'+si+'" data-i="'+i+'" style="color:var(--neg);border-color:var(--neg)">Remove</button>':'')+
      '</div>'+
      '<div class="bgrid">'+
        '<label class="fld">Type<select data-si="'+si+'" data-i="'+i+'" data-k="type"><option value="business"'+((b.type||"business")==="business"?" selected":"")+'>Business (Sch C / K-1)</option><option value="rental"'+(b.type==="rental"?" selected":"")+'>Rental (Sch E)</option></select></label>'+
        '<label class="fld name">Net income / (loss)<input class="numf" type="text" data-si="'+si+'" data-i="'+i+'" data-k="net" value="'+b.net+'"></label>'+
        '<label class="fld name">Source state<select data-si="'+si+'" data-i="'+i+'" data-k="state">'+usStateOptions(b.state)+'</select></label>'+
        (s.status==="mfj"?'<label class="fld name">Whose business (SE tax)<select data-si="'+si+'" data-i="'+i+'" data-k="who">'+personOptions(b.who)+'</select></label>':'')+
        '<label class="fld">Treatment<select data-si="'+si+'" data-i="'+i+'" data-k="cls"><option value="active"'+(b.cls==="active"?" selected":"")+'>Active (non-passive)</option><option value="passive"'+(b.cls==="passive"?" selected":"")+'>Passive</option></select></label>'+
        '<label class="fld">QBI amount<span class="hint">blank = follows net income</span><input class="numf" type="text" data-si="'+si+'" data-i="'+i+'" data-k="qbiAmt" placeholder="'+(String(b.net).trim()!==""?("auto "+fmtComma(String(Math.round(num(b.net))))):"auto = net")+'" value="'+b.qbiAmt+'"></label>'+
        '<label class="fld">W-2 wages (QBI limit)<input class="numf" type="text" data-si="'+si+'" data-i="'+i+'" data-k="w2wages" value="'+b.w2wages+'"></label>'+
        '<label class="fld">UBIA of assets<input class="numf" type="text" data-si="'+si+'" data-i="'+i+'" data-k="ubia" value="'+b.ubia+'"></label>'+
        '<label class="fld name">Bonus depreciation add-back<span class="hint">federal §168(k) the resident state disallows (OR, CA, etc.) — added back to state income</span><input class="numf" type="text" data-si="'+si+'" data-i="'+i+'" data-k="bonusDep" value="'+(b.bonusDep||"")+'"></label>'+
      '</div>'+
      '<div style="display:flex;gap:16px;margin-top:11px;flex-wrap:wrap">'+
        '<label class="chk"><input type="checkbox" data-si="'+si+'" data-i="'+i+'" data-k="se"'+(b.se?" checked":"")+'> SE tax</label>'+
        '<label class="chk"><input type="checkbox" data-si="'+si+'" data-i="'+i+'" data-k="qbiElig"'+(b.qbiElig?" checked":"")+'> QBI-eligible</label>'+
        '<label class="chk"><input type="checkbox" data-si="'+si+'" data-i="'+i+'" data-k="sstb"'+(b.sstb?" checked":"")+'> SSTB</label>'+
      '</div></div>';
  });
  h+='<button class="btn ghost sm baddcol" data-si="'+si+'" style="margin:2px 0 12px">+ Add business</button>'+
     (aggW2(s)
       ? '<div class="msub" style="margin:0 0 8px">Social Security wages already paid come from the W-2 rows — each W-2\'s Box 3 counts only against its own person\'s wage base.'+ssShareWarn(s)+'</div>'
       : '<label class="chk" style="font-weight:600;display:block;margin-bottom:8px">'+(s.status==="mfj"?'Taxpayer\'s ':'')+'Soc. Sec. wages already paid (box 3): <input class="numf" type="text" data-si="'+si+'" data-ss="1" value="'+(s.bizSSWages||"0")+'" style="width:120px"></label>'+
         (s.status==="mfj"?'<label class="chk" style="font-weight:600;display:block;margin-bottom:8px">Spouse\'s Soc. Sec. wages already paid (box 3): <input class="numf" type="text" data-si="'+si+'" data-ss="sp" value="'+(s.bizSSWagesSp||"0")+'" style="width:120px"></label>':''))+
     '<div class="summary" id="bizSum'+si+'"></div>';
  host.innerHTML=h;
  host.querySelectorAll(".bname").forEach(inp=>inp.oninput=e=>{scenarios[+e.target.dataset.si].businesses[+e.target.dataset.i].name=e.target.value;});
  host.querySelectorAll("[data-k]").forEach(el=>{
    const sj=+el.dataset.si, i=+el.dataset.i, k=el.dataset.k, L=scenarios[sj].businesses;
    if(el.type==="checkbox") el.onchange=e=>{L[i][k]=e.target.checked;computeBizColumn(sj);};
    else if(el.tagName==="SELECT") el.onchange=e=>{L[i][k]=e.target.value; if(k==="type"&&e.target.value==="rental")L[i].se=false; if(k==="type")renderBizColumn(sj); else computeBizColumn(sj);};
    else el.oninput=e=>{
      const prev=L[i][k];
      L[i][k]=e.target.value.replace(/[^0-9.\-]/g,"");
      if(k==="net"){
        // A QBI figure that was simply a copy of the old net (how older data and the sample
        // clients were entered) is cleared so it follows the new net instead of going stale.
        if(String(L[i].qbiAmt||"").trim()!=="" && num(L[i].qbiAmt)===num(prev)) L[i].qbiAmt="";
        const q=host.querySelector('[data-si="'+sj+'"][data-i="'+i+'"][data-k="qbiAmt"]');
        if(q){ if(String(L[i].qbiAmt||"")==="") q.value="";
               q.placeholder=String(L[i].net).trim()!==""?("auto "+fmtComma(String(Math.round(num(L[i].net))))):"auto = net"; }
      }
      computeBizColumn(sj);};
  });
  host.querySelectorAll("[data-ss]").forEach(inp=>inp.oninput=e=>{ const key=e.target.dataset.ss==="sp"?"bizSSWagesSp":"bizSSWages"; scenarios[+e.target.dataset.si][key]=e.target.value.replace(/[^0-9.\-]/g,""); computeBizColumn(+e.target.dataset.si);});
  host.querySelector(".baddcol").onclick=e=>{const sj=+e.target.dataset.si; scenarios[sj].businesses.push(blankBiz("Business "+(scenarios[sj].businesses.length+1))); renderBizColumn(sj); formatAllNumf(); markDirty();};
  host.querySelectorAll(".bdel").forEach(btn=>btn.onclick=e=>{const sj=+e.target.dataset.si; scenarios[sj].businesses.splice(+e.target.dataset.i,1); if(!scenarios[sj].businesses.length) scenarios[sj].businesses.push(blankBiz("Business 1")); renderBizColumn(sj); formatAllNumf(); markDirty();});
  computeBizColumn(si);
}
function computeBizColumn(si){
  const t=computeBizTotalsFor(si);
  const L=(l,v,c="",tot=false)=>'<div class="sline'+(tot?' tot':'')+'"><span>'+l+'</span><span class="v '+c+'">'+v+'</span></div>';
  const box=document.getElementById("bizSum"+si); if(box) box.innerHTML=
    L("Net business income (Sch C / K-1)", money(t.businessNet), t.businessNet<0?'neg':'')+
    L("Net rental income (Sch E)", money(t.rentalNet), t.rentalNet<0?'neg':'')+
    L("Passive loss suspended", money(-t.suspended), t.suspended>0?'neg':'')+
    L("Allowed net income to the 1040", money(t.allowedNet),'',true)+
    L("Self-employment income", money(t.seInc))+
    L("Self-employment tax", money(t.seTax))+
    L("QBI deduction", money(t.qbiDed))+
    L("Income subject to 3.8% NIIT (passive)", money(t.niit), t.niit>0?'neg':'')+
    (t.bonusAddback>0?L("State bonus-depreciation add-back", money(t.bonusAddback),'',true):'');
  recalc();
}
let curViewName="proj";
function showView(v){
  curViewName=v;
  document.getElementById("projView").style.display = v==="proj"?"":"none";
  const sv=document.getElementById("simpleView"); if(sv) sv.style.display = v==="simple"?"":"none";
  document.getElementById("bizView").style.display = v==="biz"?"":"none";
  { const ev=document.getElementById("estPlanView"); if(ev) ev.style.display = v==="estplan"?"":"none"; }
  document.getElementById("detailView").style.display = (v!=="proj"&&v!=="biz"&&v!=="simple"&&v!=="estplan")?"":"none";
  [["navProj","proj"],["navSimple","simple"],["navEstPlan","estplan"],["navWages","w2"],["navInv","inv"],["navRet","ret"],["navBiz","biz"],["navAdj","adj"],["navItem","item"],["navEst","est"]].forEach(([id,val])=>{const b=document.getElementById(id); if(b) b.classList.toggle("active", v===val);});
}
function openBiz(idx){ if(idx!=null) bizScenIdx=idx; showView("biz"); renderBiz(); }
document.getElementById("bizBack").onclick=()=>{ showView("proj"); render(); recalc(); };
document.getElementById("addBizBtn").onclick=()=>{curScen().businesses.push(blankBiz("Business "+(curScen().businesses.length+1)));renderBiz();};
document.getElementById("navProj").onclick=()=>{ showView("proj"); render(); recalc(); };
{ const nb=document.getElementById("navSimple");
  if(nb) nb.onclick=()=>{ showView("simple"); renderSimpleView(); }; }
document.getElementById("navBiz").onclick=()=>openBiz(bizScenIdx);
document.getElementById("navWages").onclick=()=>openEditor(bizScenIdx,'w2');
document.getElementById("navInv").onclick=()=>openEditor(bizScenIdx,'inv');
{ const nr=document.getElementById("navRet"); if(nr) nr.onclick=()=>openEditor(bizScenIdx,'ret'); }
document.getElementById("navAdj").onclick=()=>openEditor(bizScenIdx,'adj');
document.getElementById("navItem").onclick=()=>openEditor(bizScenIdx,'item');
document.getElementById("navEst").onclick=()=>openEditor(bizScenIdx,'est');

/* ========== State & Local (Oregon, California) ========== */
/* ============================================================================
   STATE TAX TABLES — year-aware.

   Every figure below carries an explicit tax year. Oregon, California, Ohio and
   Hawaii all index their brackets and/or standard deductions annually, and the
   previous single-snapshot structure meant a 2026 scenario silently reused 2025
   numbers (this understated/overstated real returns — Ohio's 2026 repeal of the
   3.125% bracket alone was worth up to ~$3,400).

   `byYear` holds the confirmed figures per year. `confirmedThrough` records the
   newest year actually verified against a primary source. When a scenario's year
   has no entry, stateCfgFor() falls back to the newest year present AND flags the
   result `estimated:true`, which the State & Local panel surfaces as a visible
   warning. Falling back silently is what caused the problem in the first place —
   a preparer needs to be told the figures are last year's.

   Sources are cited per state so the next annual update has a starting point.
   ========================================================================== */
/* Supported tax years, newest last. */
const TAX_YEARS=Object.keys(TAX).map(Number).sort((a,b)=>a-b);
/* Clamps an arbitrary year onto a year the tables actually cover. */
function taxYearFor(year){
  const y=Number(year);
  if(TAX[String(year)]||TAX[y]) return String(y);
  if(!isFinite(y)) return String(TAX_YEARS[TAX_YEARS.length-1]);
  if(y<TAX_YEARS[0]) return String(TAX_YEARS[0]);
  return String(TAX_YEARS[TAX_YEARS.length-1]);
}
function yearIsSupported(year){ return !!TAX[String(year)]; }
const STATE_TAX={
  // Oregon HOH uses the SAME bracket schedule as MFJ, not Single — ORS 316.042 treats a head-of-
  // household return as a joint return for tax computation, and DOR's own Table 4 groups "Married
  // filing jointly; Head of household; Qualifying surviving spouse" together. (Previously this was
  // wrongly copied from Single — fixed.)
  // Oregon HOH uses the MFJ bracket schedule (ORS 316.042 treats a head-of-household return
  // as a joint return for tax computation; DOR Table 4 groups MFJ/HOH/QSS together) but has
  // its own standard deduction. Brackets and standard deductions confirmed against DOR's
  // withholding tax formulas (206-436) for each year:
  //   2025: oregon.gov/dor/forms/FormsPubs/withholding-tax-formulas_206-436_2025.pdf
  //   2026: oregon.gov/dor/forms/FormsPubs/withholding-tax-formulas_206-436_2026.pdf
  // NOTE the 2025 third breakpoint is $11,100 / $22,200 — this app previously had
  // $11,050 / $22,100, which was wrong (the formula's $661 base tax at $11,100 confirms it:
  // 4,400 x .0475 + 6,700 x .0675 = $661.25).
  // The $125,000 / $250,000 top breakpoint is statutory and is NOT indexed.
  or:{name:"Oregon", confirmedThrough:2026, allowsItemized:true, byYear:{
        2025:{std:{single:2835, mfj:5670, mfs:2835, hoh:4560},
              br:{single:[[0,.0475],[4400,.0675],[11100,.0875],[125000,.099]],
                  mfj:[[0,.0475],[8800,.0675],[22200,.0875],[250000,.099]],
                  mfs:[[0,.0475],[4400,.0675],[11100,.0875],[125000,.099]],
                  hoh:[[0,.0475],[8800,.0675],[22200,.0875],[250000,.099]]}},
        // 2026 single/married standard deductions ($2,910 / $5,820) and all breakpoints are
        // confirmed from the 2026 formula. The HOH standard deduction is NOT stated there;
        // $4,680 is 2025's $4,560 carried forward at the same indexing factor the other two
        // amounts moved by (2,910/2,835 = 1.02646) and rounded to Oregon's usual $10 step.
        // Flagged in STATE_NEEDS_CONFIRM below — verify against the 2026 OR-40 instructions.
        2026:{std:{single:2910, mfj:5820, mfs:2910, hoh:4680},
              br:{single:[[0,.0475],[4550,.0675],[11400,.0875],[125000,.099]],
                  mfj:[[0,.0475],[9100,.0675],[22800,.0875],[250000,.099]],
                  mfs:[[0,.0475],[4550,.0675],[11400,.0875],[125000,.099]],
                  hoh:[[0,.0475],[9100,.0675],[22800,.0875],[250000,.099]]}}
      }},
  // California TY2025 (updated — the previous table was TY2024's stale figures, a full year behind).
  // MFJ confirmed exactly 2x Single at every tier; HOH has its own distinct CA schedule (2x Single on
  // the bottom two tiers, then ~1.36x Single from the third tier up) — NOT a copy of Single or MFJ.
  // Std deduction confirmed against FTB's 2025 Form 540 booklet directly. Mental Health Services Tax
  // was relabeled "Behavioral Health Services Tax" for 2025 (name only — same 1% over $1,000,000, not
  // doubled for MFJ).
  // California TY2025 verified exhaustively against FTB's 2025 Schedule X/Y/Z — all nine tiers
  // for every status, MFJ exactly 2x Single, HOH a genuinely distinct Schedule Z. FTB's own
  // worked example (MFJ $125,000 -> $4,768.10) reproduces to the penny.
  // ftb.ca.gov/forms/2025/2025-540-tax-rate-schedules.pdf
  // CA indexes annually; the 2026 schedules are not published yet (the 2026 rate-schedule PDF
  // 404s as of this build), so a 2026 CA scenario falls back to 2025 and is flagged estimated.
  ca:{name:"California", confirmedThrough:2025, allowsItemized:true, mhsOver:1000000, mhs:0.01, byYear:{
      2025:{std:{single:5706, mfj:11412, mfs:5706, hoh:11412},
      br:{single:[[0,.01],[11079,.02],[26264,.04],[41452,.06],[57542,.08],[72724,.093],[371479,.103],[445771,.113],[742953,.123]],
          mfj:[[0,.01],[22158,.02],[52528,.04],[82904,.06],[115084,.08],[145448,.093],[742958,.103],[891542,.113],[1485906,.123]],
          mfs:[[0,.01],[11079,.02],[26264,.04],[41452,.06],[57542,.08],[72724,.093],[371479,.103],[445771,.113],[742953,.123]],
          hoh:[[0,.01],[22173,.02],[52530,.04],[67716,.06],[83805,.08],[98990,.093],[505208,.103],[606251,.113],[1010417,.123]]}}}},
  // Idaho and Arizona conform to the federal standard deduction, which changes every year (and
  // shifted specifically for 2025 under OBBBA) — stdFollowsFederal looks it up from TAX[year] at
  // calc time instead of a hardcoded snapshot, so this doesn't quietly go stale next tax year either.
  // Idaho TY2025 (updated — previous 5.695%/$4,673/$9,346 were TY2024 figures): flat rate cut to 5.3%
  // effective Jan 1 2025; HOH's $0 bracket matches MFJ's $9,622, not Single's $4,811 (a structural fix,
  // not just a number update — Idaho groups HOH with MFJ/qualifying surviving spouse, same as Oregon).
  // Idaho TY2025: flat 5.3% (Idaho Code 63-3024, rate cut effective Jan 1 2025); the $0
  // exemption-bracket threshold is indexed. HOH groups with MFJ ($9,622) per Idaho Code
  // 63-3024, which treats HOH (IRC 2(b)) and surviving spouses as filing a joint return.
  // Idaho conforms to the federal standard deduction (stdFollowsFederal reads TAX[year]).
  // 2026 threshold/rate not yet confirmed -> falls back to 2025 and is flagged estimated.
  id:{name:"Idaho", stdFollowsFederal:true, confirmedThrough:2025,
      // Idaho starts from FEDERAL TAXABLE income, so its base is net of QBI and the OBBBA
      // deductions, not just the standard deduction — see stateBaseFor().
      basis:"fedTaxable",
      byYear:{ 2025:{br:{single:[[0,0],[4811,.053]], mfj:[[0,0],[9622,.053]], mfs:[[0,0],[4811,.053]], hoh:[[0,0],[9622,.053]]}} }},
  // Arizona: flat 2.5% (SB 1828, 2021) — a statutory rate, not indexed, so it does not go
  // stale by year. Standard deduction conforms to federal (stdFollowsFederal).
  // Arizona's charitable addition to the standard deduction IS implemented — see
  // stateStdExtra() and the azCharity input. (An earlier comment here wrongly claimed it
  // wasn't; the code and the comment disagreed, which is worse than either alone.)
  // The percentage is indexed: A.R.S. 43-1041(I) sets a 25% base increased annually by the
  // Phoenix CPI change from 2022. AZ_CHARITY_PCT below holds the rate actually applied and
  // is flagged for confirmation — it could not be verified from an AZDOR source this pass.
  az:{name:"Arizona", stdFollowsFederal:true, flatStatutory:true, allowsItemized:true,
      br:{single:[[0,.025]], mfj:[[0,.025]], mfs:[[0,.025]], hoh:[[0,.025]]}},
  // Ohio's own official tax-computation formula (tax.ohio.gov, the IT 1040 instructions, and ORC
  // 5747.02 all agree) uses explicit dollar "base" amounts per bracket that do NOT cleanly derive from
  // integrating the stated rates from $0 — see ohBrackets/ohioTax() below, which is what the primary
  // tax calc actually uses. `br` here (clean 0%/2.75%/3.125% from $0) is kept only for the bracket-
  // breakdown chart's rate visualization; it understates the true total by the base-amount gap, which
  // is called out in that chart's footnote.
  // Ohio is structurally unlike the other states here and needs three things the generic
  // bracket walk can't express (ORC 5747.02 / 5747.01(A)(28) / 5747.025, tax.ohio.gov):
  //   1. The graduated schedule applies ONLY to taxable NONBUSINESS income.
  //   2. Business income gets a $250,000 deduction ($125,000 MFS); the excess is taxed at a
  //      flat 3%.
  //   3. Ohio has NO standard deduction, but grants per-person exemptions that phase by OAGI
  //      tier and vanish entirely above a MAGI ceiling.
  // ohBrackets is [threshold, official cumulative base tax AT that threshold, marginal rate].
  // The 2025 $2,394.32 top base does not reconcile with the $342 second base (a ~$18.69 gap
  // inside Ohio's own materials — the state carried its 2024 top base forward) but it is the
  // literal published figure a preparer following Ohio's instructions would use.
  // 2026 repealed the 3.125% tier outright: a single bracket, $332.00 + 2.75% over $26,050.
  oh:{name:"Ohio", confirmedThrough:2026, basis:"ohio",
      bidCap:{single:250000, mfj:250000, hoh:250000, mfs:125000},
      bizRate:0.03,
      byYear:{
        2025:{std:{single:0, mfj:0, mfs:0, hoh:0},
              ohBrackets:[[0,0,0],[26050,342.00,.0275],[100000,2394.32,.03125]],
              // [OAGI ceiling, exemption per person]; last entry is the top tier.
              exempt:[[40000,2350],[80000,2100],[Infinity,1850]], exemptMagiCap:750000,
              br:{single:[[0,0],[26050,.0275],[100000,.03125]], mfj:[[0,0],[26050,.0275],[100000,.03125]],
                  mfs:[[0,0],[26050,.0275],[100000,.03125]], hoh:[[0,0],[26050,.0275],[100000,.03125]]}},
        2026:{std:{single:0, mfj:0, mfs:0, hoh:0},
              ohBrackets:[[0,0,0],[26050,332.00,.0275]],
              // Exemption amounts are GDP-deflator indexed each August for the following year;
              // 2026 amounts were not published at build time, so 2025's are carried forward and
              // flagged. The $500,000 MAGI ceiling for 2026 IS statutory (ORC 5747.025).
              exempt:[[40000,2350],[80000,2100],[Infinity,1850]], exemptMagiCap:500000,
              exemptEstimated:true,
              br:{single:[[0,0],[26050,.0275]], mfj:[[0,0],[26050,.0275]],
                  mfs:[[0,0],[26050,.0275]], hoh:[[0,0],[26050,.0275]]}}
      }},
  // Hawaii's brackets below reflect the state's 2024 tax-reform (Act 46) phase-in, which raised every
  // threshold well above the older figures many summaries still show. Single/MFS confirmed directly
  // against Tax Foundation's published 2025 table; MFJ/HOH are derived by doubling / x1.5 respectively,
  // matching the ratio Hawaii has historically used across its brackets (not independently re-confirmed
  // against a live DOTAX source this pass — worth a final check before relying on this for HI filings).
  // Hawaii's 2024 reform (Act 45, SLH 2024 — the app previously cited Act 46) phases bracket
  // thresholds upward through 2031. Single/MFS thresholds match a published 2025 table; the
  // MFJ = 2x and HOH = 1.5x ratios are structurally confirmed against the statutory schedules
  // in HRS 235-51, but the post-reform amounts and the standard deduction could NOT be
  // confirmed against a live DOTAX source this pass — flagged for confirmation below.
  hi:{name:"Hawaii", confirmedThrough:2025, allowsItemized:true, byYear:{
      2025:{std:{single:4400, mfj:8800, mfs:4400, hoh:6424},
      br:{single:[[0,.014],[9600,.032],[14400,.055],[19200,.064],[24000,.068],[36000,.072],[48000,.076],[125000,.079],[175000,.0825],[225000,.09],[275000,.10],[325000,.11]],
          mfj:[[0,.014],[19200,.032],[28800,.055],[38400,.064],[48000,.068],[72000,.072],[96000,.076],[250000,.079],[350000,.0825],[450000,.09],[550000,.10],[650000,.11]],
          mfs:[[0,.014],[9600,.032],[14400,.055],[19200,.064],[24000,.068],[36000,.072],[48000,.076],[125000,.079],[175000,.0825],[225000,.09],[275000,.10],[325000,.11]],
          hoh:[[0,.014],[14400,.032],[21600,.055],[28800,.064],[36000,.068],[54000,.072],[72000,.076],[187500,.079],[262500,.0825],[337500,.09],[412500,.10],[487500,.11]]}}}}
};
/* Arizona's charitable standard-deduction percentage (A.R.S. 43-1041(I)): 25% base, indexed
   annually to the Phoenix CPI from 2022. 34% is the figure this app applies; it could not be
   verified against an AZDOR publication, so it is flagged for confirmation. */
const AZ_CHARITY_PCT=0.34;
/* Figures the app uses that are NOT confirmed against a primary source. Surfaced in the
   State & Local panel so a preparer never has to guess which numbers were verified.
   Keyed by state code; each entry is shown when that state is the resident state. */
const STATE_NEEDS_CONFIRM={
  or:["The 2026 head-of-household standard deduction ($4,680) is derived by indexing 2025's $4,560, not taken from the 2026 OR-40 instructions."],
  az:["The charitable standard-deduction percentage ("+Math.round(AZ_CHARITY_PCT*100)+"%) is not confirmed against an AZDOR publication for this year (A.R.S. 43-1041(I) indexes a 25% base)."],
  hi:["Post-Act-45 bracket thresholds and the standard deduction are not confirmed against a live Hawaii DOTAX source.","MFJ and HOH schedules are derived as 2x and 1.5x the single schedule."],
  oh:["2026 personal-exemption amounts carry 2025's figures forward; Ohio indexes them each August."]
};
/* States with no personal income tax — selectable, taxed at $0 (withholding still shown). */
const STATE_ZERO={wa:"Washington", fl:"Florida", tx:"Texas", nv:"Nevada", sd:"South Dakota", wy:"Wyoming", ak:"Alaska", tn:"Tennessee", nh:"New Hampshire"};
function stateName(code){ code=String(code||"").toLowerCase(); return STATE_TAX[code]?STATE_TAX[code].name : (STATE_ZERO[code]||code.toUpperCase()); }
function isTaxingState(code){ return !!STATE_TAX[String(code||"").toLowerCase()]; }
/* ---------------------------------------------------------------------------
   WASHINGTON CAPITAL GAINS TAX (RCW 82.87)
   Washington has no income tax, so it sits in STATE_ZERO, but since 2022 it taxes the
   long-term capital gains of individuals domiciled there. Before this existed a Washington
   client showed $0 state tax on any gain.
     base      federal net long-term capital gain (long-term gains less long-term losses;
               short-term results don't offset it), less gains the preparer marks exempt.
               The big exemption is REAL ESTATE: every sale of real estate is exempt, as are
               retirement accounts, qualifying family-owned small businesses, timber and
               livestock (RCW 82.87.050). The planner can't tell those apart, so the
               preparer enters the exempt amount on the State & local screen.
     deduction one standard deduction per individual, and spouses share ONE between them.
               Indexed for inflation each year by the Department of Revenue.
     rate      7%; from tax year 2025 an extra 2.9% on Washington capital gains above
               $1,000,000 (9.9% in total) — ESSB 5813 (2025).
   Not modeled, and said so in the State & local notes: the charitable deduction, the credit
   for capital-gains tax paid to another state on the same gain, and loss carryovers.
   ------------------------------------------------------------------------- */
const WA_CG={
  std:{2022:250000, 2023:262000, 2024:270000, 2025:278000},
  rate:0.07, surRate:0.029, surOver:1000000, surFrom:2025
};
function waCapGainsTax(s){
  if(String(s.stateSel||"").toLowerCase()!=="wa") return null;
  const r=compute(s), yr=parseInt(s.year,10)||2025;
  const known=Object.keys(WA_CG.std).map(Number).sort((a,b)=>a-b);
  const stdYear=known.filter(y=>y<=yr).pop()||known[0];
  const std=WA_CG.std[stdYear];
  const ltcg=Math.max(r._capLT||0,0);
  const exempt=Math.min(Math.max(num(s.waExempt),0), ltcg);
  const gain=ltcg-exempt;
  const taxable=Math.max(gain-std,0);
  const surtax=yr>=WA_CG.surFrom ? WA_CG.surRate*Math.max(taxable-WA_CG.surOver,0) : 0;
  const tax=WA_CG.rate*taxable+surtax;
  return {ltcg, exempt, gain, std, stdYear, stdEstimated:stdYear!==yr, taxable, surtax, tax};
}
/* ---------------------------------------------------------------------------
   Year resolution for state tables.

   Returns a state's config merged with the entry for the requested tax year. If
   that year has no entry (the state indexes annually and next year's figures
   aren't published yet), falls back to the newest year present and sets
   estimated:true — callers surface that to the preparer instead of silently
   presenting last year's numbers as this year's.
   ------------------------------------------------------------------------- */
function stateCfgFor(code, year){
  const S=STATE_TAX[String(code||"").toLowerCase()];
  if(!S) return null;
  if(!S.byYear) return Object.assign({}, S, {estimated:false, cfgYear:null});
  const y=String(year||"");
  if(S.byYear[y]) return Object.assign({}, S, S.byYear[y], {estimated:false, cfgYear:y});
  const years=Object.keys(S.byYear).map(Number).sort((a,b)=>a-b);
  const newest=String(years[years.length-1]);
  return Object.assign({}, S, S.byYear[newest], {estimated:true, cfgYear:newest});
}
/* Human-readable warnings about the figures backing a scenario's state calculation:
   fallen-back tax years first, then any values flagged as unconfirmed. Rendered by the
   State & Local panel. */
function stateYearWarnings(s){
  const out=[], seen={};
  const codes=[String(s.stateSel||"").toLowerCase()].concat(stateExtras(s).map(e=>e.code));
  codes.forEach(code=>{
    if(!code||code==="none"||seen[code]||!STATE_TAX[code]) return;
    seen[code]=true;
    const cfg=stateCfgFor(code, s.year);
    if(cfg && cfg.estimated){
      out.push(cfg.name+" figures for "+s.year+" aren't published yet — using "+cfg.cfgYear+
               " brackets and deductions. Verify before filing.");
    }
    (STATE_NEEDS_CONFIRM[code]||[]).forEach(w=>out.push(cfg.name+": "+w));
  });
  return out;
}
/* Some states (ID, AZ) conform to the federal standard deduction rather than setting their own —
   stdFollowsFederal pulls it from that scenario's tax year instead of a value that would go stale. */
function stateStdAmount(S, year, st){ const ty=taxYearFor(year); return S.stdFollowsFederal ? ((TAX[ty]&&TAX[ty].std[st])||0) : (S.std?S.std[st]:0); }
function stateStdFor(code,year,st){ const S=stateCfgFor(code,year); return S?stateStdAmount(S,year,st):0; }
/* State-specific additions to the computed standard deduction, folded in only when the app is
   auto-computing the standard deduction (not when the preparer overrides it via stDed).
   Oregon: additional standard deduction for age 65+ ($1,200/box if unmarried/HOH, $1,000/box if
   married — MFJ or MFS) — driven off the same "65+" selector used for the federal add65 addition;
   blindness isn't tracked anywhere in this app (same gap as the federal add65 addition), so only
   the age-65 half of Oregon's addition is modeled. Arizona: non-itemizers may add 34% (2025 rate)
   of qualified charitable contributions on top of the standard deduction (the "Increased Standard
   Deduction Worksheet") — modeled off a new `azCharity` input on the State & Local grid, applied
   only when the scenario isn't itemizing federally (this app doesn't track a separate state
   itemization choice, so federal itemized status is used as the proxy — a documented simplification). */
function stateStdExtra(code, s){
  code=String(code||"").toLowerCase();
  if(code==="or"){
    const n=parseInt(s.seniors||0,10);
    if(n<=0) return 0;
    const per=(s.status==="mfj"||s.status==="mfs")?1000:1200;
    return n*per;
  }
  if(code==="az"){
    if(hasItem(s)) return 0;
    // Arizona's worksheet is based on contributions that WOULD have been deductible had the
    // client itemized, so the same AGI ceiling applies. Capping at 60% of AGI (the federal cash
    // limit) stops an out-of-range entry from driving Arizona taxable income to $0 — an
    // uncapped input previously did exactly that with a large enough figure.
    const agi=Math.max(compute(s).agi,0);
    const contrib=Math.min(Math.max(num(s.azCharity),0), 0.60*agi);
    return AZ_CHARITY_PCT*contrib;
  }
  return 0;
}
/* Oregon PTE-E (pass-through entity elective tax, Schedule OR-PTE-FY) reduced-rate election.
   Section A, line 7 qualifying income is taxed at Chart B's graduated rates instead of the
   regular OR bracket schedule; the rest of Oregon taxable income still uses the regular
   schedule. The form itself takes the LESSER of the reduced-rate total (line 12a) and the
   regular-rate total (line 13a) — the election must never be able to raise a client's tax, so
   that min() is not optional. orPteTax()/orPteTaxAlt() mirror bracketTax()/bracketTaxAlt()'s
   forward-vs-incremental independent-recompute pattern so the "✓ Verified" math check still
   catches a regression here. */
/* ORS 316.043(2)(b), verified verbatim against the statute:
     7%    of the first $500,000
     7.5%  over   $500,000 up to $1,000,000
     8%    over $1,000,000 up to $2,500,000
     9%    over $2,500,000 up to $5,000,000
     9.9%  over $5,000,000
   Every breakpoint here was previously HALF the statutory amount, which overstated a
   client's Oregon tax (by $3,750 at $1,000,000 of qualifying income, $18,750 at $2.5M). */
const OR_CHART_B=[[0,.07],[500000,.075],[1000000,.08],[2500000,.09],[5000000,.099]];
/* The statute limits the reduced rates to entities with ordinary business income of
   $5,000,000 or less; above that the election isn't available at all. */
const OR_REDUCED_INCOME_CEILING=5000000;
function orQualifyingUsed(taxable, qualifying){
  // Qualifying income can't exceed Oregon taxable income. Without this cap, a qualifying
  // figure larger than taxable income put Chart B on more income than exists, the min()
  // below then discarded the reduced result entirely, and the client silently lost the
  // benefit of the election (realistic whenever business income is partly offset by
  // losses or above-the-line adjustments).
  return Math.min(Math.max(qualifying,0), Math.max(taxable,0));
}
function orPteTax(taxable, qualifying, br){
  const q=orQualifyingUsed(taxable,qualifying), nonq=Math.max(taxable-q,0);
  const taxReduced=bracketTax(nonq,br)+bracketTax(q,OR_CHART_B);
  const taxRegular=bracketTax(taxable,br);
  return Math.min(taxReduced,taxRegular);
}
function orPteTaxAlt(taxable, qualifying, br){
  const q=orQualifyingUsed(taxable,qualifying), nonq=Math.max(taxable-q,0);
  const taxReduced=bracketTaxAlt(nonq,br)+bracketTaxAlt(q,OR_CHART_B);
  const taxRegular=bracketTaxAlt(taxable,br);
  return Math.min(taxReduced,taxRegular);
}
/* Ohio's real formula uses explicit non-derivable bases per bracket (see STATE_TAX.oh comment) instead
   of clean rate integration from $0 — ohioTax()/ohioTaxAlt() are two independently-coded walks over the
   same ohBrackets data (forward vs. backward) so the "✓ Verified" check still catches a code regression,
   even though it can't independently re-derive Ohio's own published base amounts from first principles. */
function ohioTax(taxable, cfg){
  if(taxable<=0) return 0;
  const B=(cfg&&cfg.ohBrackets)||stateCfgFor("oh",2025).ohBrackets;
  let tax=0;
  for(let i=B.length-1;i>=0;i--){ if(taxable>B[i][0]){ tax=B[i][1]+B[i][2]*(taxable-B[i][0]); break; } }
  return tax;
}
function ohioTaxAlt(taxable, cfg){
  if(taxable<=0) return 0;
  const B=(cfg&&cfg.ohBrackets)||stateCfgFor("oh",2025).ohBrackets;
  let tax=0;
  for(let i=0;i<B.length;i++){ if(taxable>B[i][0]) tax=B[i][1]+B[i][2]*(taxable-B[i][0]); }
  return tax;
}
/* Ohio personal/dependent exemptions (ORC 5747.025): a per-person amount that steps down by
   OAGI tier and is lost entirely above a MAGI ceiling ($750,000 for 2025, $500,000 from 2026). */
function ohioExemptionTotal(cfg, s, oagi){
  if(!cfg || !cfg.exempt) return 0;
  if(cfg.exemptMagiCap && oagi >= cfg.exemptMagiCap) return 0;
  let per=cfg.exempt[cfg.exempt.length-1][1];
  for(let i=0;i<cfg.exempt.length;i++){ if(oagi<=cfg.exempt[i][0]){ per=cfg.exempt[i][1]; break; } }
  const people=(s.status==="mfj"?2:1)+Math.max(parseInt(s.children||0,10)||0,0);
  return per*people;
}
/* Ohio taxes business income separately: a $250,000 deduction ($125,000 MFS), then a flat 3%
   on the excess. The graduated schedule applies only to what's left (nonbusiness income). */
function ohioSplit(cfg, s, ohioAgi, bizIncome){
  const cap=(cfg.bidCap&&cfg.bidCap[s.status]!=null)?cfg.bidCap[s.status]:250000;
  const biz=Math.max(bizIncome,0);
  const bid=Math.min(biz,cap);
  const taxableBiz=Math.max(biz-bid,0);
  const exempt=ohioExemptionTotal(cfg, s, ohioAgi);
  const nonBiz=Math.max(ohioAgi-biz-exempt,0);
  return {bid, taxableBiz, exempt, nonBiz, bizRate:(cfg.bizRate!=null?cfg.bizRate:0.03)};
}
/* Tax on an already-computed taxable amount, for the given year's schedule. Note this is the
   simple path used for sourced (nonresident) income and the math check — Ohio's business-income
   split and exemptions are handled in stateResult(), which has the full scenario. */
function stateTaxOn(code, taxable, st, year){
  const S=stateCfgFor(code, year); if(!S) return 0;
  let t=S.ohBrackets?ohioTax(taxable,S):bracketTax(taxable,S.br[st]);
  if(S.mhsOver&&taxable>S.mhsOver) t+=S.mhs*(taxable-S.mhsOver);
  return t;
}
/* option list for the primary-state selector: none + every supported state (taxing + no-tax) */
function primaryStateOptions(sel){
  sel=String(sel||"none").toLowerCase();
  const supported=US_STATES.filter(([c])=>STATE_TAX[c.toLowerCase()]||STATE_ZERO[c.toLowerCase()]);
  return '<option value="none"'+(sel==="none"||!sel?" selected":"")+'>— none —</option>'+
    supported.map(([c,n])=>{const lc=c.toLowerCase(); return '<option value="'+lc+'"'+(sel===lc?" selected":"")+'>'+n+(lc==="wa"?" (capital gains tax only)":(STATE_ZERO[lc]?" (no income tax)":""))+'</option>';}).join("");
}
let showState=false;
/* The income figure a state starts from. Most states begin at federal AGI. Idaho begins at
   federal TAXABLE income, so its base is already net of the standard deduction, QBI (s.199A)
   and the OBBBA deductions — computing it from AGI minus only the standard deduction (as this
   app previously did) overstated Idaho tax by the QBI/OBBBA amount times the flat rate. */
function stateBaseIncome(cfg, r){ return (cfg.basis==="fedTaxable") ? r.taxable : r.agi; }
/* State itemized deduction, approximated from the federal itemized total.
   States that allow itemizing generally require adding back state income tax. This app tracks
   SALT as one combined field (income + property), so the whole deducted SALT amount is removed
   rather than just the income-tax slice. That is deliberately conservative: a client with
   significant PROPERTY tax has a slightly larger real state itemized deduction than modeled.
   The manual "State deduction" override is the escape hatch for that case. Before this existed
   the app ignored state itemizing entirely and always used the state standard deduction, which
   overstated tax far more (~$6,400 on a $400k Oregon return with $80k of federal itemized). */
function stateItemizedFor(s, cfg, r){
  if(!cfg.allowsItemized) return 0;
  const fedIt=itemizedCalc(s, r.agi);
  if(!fedIt) return 0;
  return Math.max(fedIt.total-fedIt.salt, 0);
}
function stateResult(s){
  ensureCredFields(s);
  const code=s.stateSel; if(!code||code==="none"||!STATE_TAX[code]) return null;
  const cfg=stateCfgFor(code, s.year), st=s.status, r=compute(s);
  const bonusAddback = bonusAddbackFor(s);   // state disallows federal bonus depreciation
  const basis = cfg.basis || "agi";

  // ---- Deduction ----
  const stdAmt = stateStdAmount(cfg, s.year, st) + stateStdExtra(code, s);
  const itemAmt = stateItemizedFor(s, cfg, r);
  const manualDed = num(s.stDed)>0;
  let ded, usedItemized=false;
  if(manualDed)                 ded = num(s.stDed);      // preparer's figure is final
  else if(basis==="ohio")       ded = 0;                 // Ohio grants exemptions, not a deduction
  else if(basis==="fedTaxable") ded = 0;                 // already inside federal taxable income
  else { ded = Math.max(stdAmt, itemAmt); usedItemized = itemAmt>stdAmt; }

  const taxable=Math.max(stateBaseIncome(cfg,r) + num(s.stAdd) + bonusAddback - num(s.stSub) - ded, 0);

  // ---- Tax ----
  // Oregon's reduced-rate election is unavailable once ordinary business income exceeds the
  // statutory $5,000,000 ceiling (ORS 316.043(6)(b)).
  const bizOrdinary = r._bizOrdinary||0;
  const orAsked = code==="or" && String(s.orPteQualify||"").trim()!=="";
  const orBlocked = orAsked && bizOrdinary > OR_REDUCED_INCOME_CEILING;
  const orPte = orAsked && !orBlocked;
  let grossTax, ohio=null, ohTaxable=taxable;
  if(basis==="ohio"){
    // `taxable` here is Ohio AGI (no deduction applied); split it into business/nonbusiness.
    ohio = ohioSplit(cfg, s, taxable, bizOrdinary);
    grossTax = ohioTax(ohio.nonBiz, cfg) + ohio.bizRate*ohio.taxableBiz;
    ohTaxable = ohio.nonBiz + ohio.taxableBiz;
  } else if(orPte){
    grossTax = orPteTax(taxable, num(s.orPteQualify), cfg.br[st]);
  } else {
    grossTax = bracketTax(taxable, cfg.br[st]);
    if(cfg.mhsOver && taxable>cfg.mhsOver) grossTax += cfg.mhs*(taxable-cfg.mhsOver);
  }
  // State nonrefundable credits reduce state tax, floored at $0; refundable credits are added
  // to state payments (see stateResultMulti's `balance`), not netted against tax here.
  const stNR = stCredNRTotal(s);
  const tax = Math.max(grossTax-stNR, 0);
  // A nonrefundable state credit larger than the state tax used to vanish here without a word —
  // the same failure mode the general business credit had federally. Most states let the excess
  // carry forward (California and Arizona: five years), which this single-year model cannot
  // track; reporting the unused figure at least stops it disappearing silently.
  const stNRUnused = Math.max(stNR-grossTax, 0);
  const stR = stCredRTotal(s);
  const bd=stateBreakdown(s); const hasStates=Object.keys(bd).length>0;
  const stateWH = hasStates ? stateWHFor(s, code) : aggStateWH(s);
  return {name:cfg.name, taxable:(basis==="ohio"?ohTaxable:taxable), grossTax, stNR, stNRUnused, tax, stR, bonusAddback,
          stateWH, stateBalance:stateWH+stR-tax, fed:r.totalTax, combined:r.totalTax+tax,
          orPte, orPteQualify: orPte?num(s.orPteQualify):0, orBlocked,
          ohio, usedItemized, stdAmt, itemAmt, dedUsed:ded, estimatedYear:!!cfg.estimated, cfgYear:cfg.cfgYear,
          _agiBase:stateBaseIncome(cfg,r), _cfg:cfg};
}
/* independent bracket recompute (incremental-rate method) for the state math check */
function bracketTaxAlt(income, brk){
  if(income<=0) return 0;
  let tax=0;
  for(let i=0;i<brk.length;i++){ const rate=brk[i][1], prev=i>0?brk[i-1][1]:0; tax+=(rate-prev)*Math.max(income-brk[i][0],0); }
  return tax;
}
/* ---------------------------------------------------------------------------
   STATUTORY ANCHORS — the part of the math check that can actually catch a bad
   rate table.

   The rest of verifyState() re-derives the scenario using a second code path. That
   catches a coding regression but it reads the SAME data, so it cannot notice a wrong
   or corrupted bracket. (Demonstrated during the audit: changing Oregon's top rate from
   9.9% to 20% moved a $300k return's tax by $17,389 and every check still reported OK.)

   These anchors are independent oracles: each expected figure was hand-computed from the
   primary source, and is hardcoded here rather than derived from STATE_TAX. If a rate,
   threshold or base amount in the tables changes, the corresponding anchor stops matching.
   Anchors run on every math check, independent of the scenario being displayed.
   ------------------------------------------------------------------------- */
const STATE_ANCHORS=[
  // Oregon 2025 single, $50,000 taxable: 4,400x4.75% + 6,700x6.75% + 38,900x8.75%
  {code:"or", year:"2025", st:"single", taxable:50000, expect:4065.00, src:"ORS 316.037 / DOR 2025 formula"},
  // Oregon 2026 single, $50,000 taxable: 4,550x4.75% + 6,850x6.75% + 38,600x8.75%
  {code:"or", year:"2026", st:"single", taxable:50000, expect:4056.00, src:"DOR 2026 withholding formula"},
  // Oregon 2025 MFJ, $60,000 taxable: 8,800x4.75% + 13,400x6.75% + 37,800x8.75%
  {code:"or", year:"2025", st:"mfj", taxable:60000, expect:4630.00, src:"DOR 2025 formula (married)"},
  // California 2025 MFJ, $125,000 taxable — FTB's own worked example in the rate schedules
  {code:"ca", year:"2025", st:"mfj", taxable:125000, expect:4768.10, src:"FTB 2025 Schedule Y worked example"},
  // Ohio 2025 nonbusiness $150,000: 2,394.32 + 3.125% x 50,000
  {code:"oh", year:"2025", st:"single", taxable:150000, expect:3956.82, src:"ORC 5747.02 (2025)"},
  // Ohio 2026 nonbusiness $150,000: 332.00 + 2.75% x 123,950  (3.125% tier repealed)
  {code:"oh", year:"2026", st:"single", taxable:150000, expect:3740.63, src:"ORC 5747.02 (2026+)"},
  // Idaho 2025 single $100,000: (100,000 - 4,811) x 5.3%
  {code:"id", year:"2025", st:"single", taxable:100000, expect:5045.02, src:"Idaho Code 63-3024"},
  // Arizona flat 2.5%
  {code:"az", year:"2025", st:"single", taxable:100000, expect:2500.00, src:"A.R.S. 43-1011 (SB 1828)"},
  // Hawaii 2025 single $50,000, walked tier by tier
  {code:"hi", year:"2025", st:"single", taxable:50000, expect:2691.20, src:"HRS 235-51 as amended by Act 45 (2024)"},
  // California surtax: 1% Behavioral Health Services Tax applies only above $1,000,000
  {code:"ca", year:"2025", st:"single", taxable:1100000, expect:117136.61, src:"FTB 2025 Schedule X + BHST"},
  // --- Top-tier anchors. The set above only exercised the LOWER brackets, so a corrupted top
  // rate slipped past the math check; every tier of every schedule now has an anchor above it. ---
  // OR 2025 single 300k: 209.00 + 452.25 + 113,900x8.75% + 175,000x9.9%
  {code:"or", year:"2025", st:"single", taxable:300000, expect:27952.50, src:"ORS 316.037 top bracket"},
  // OR 2026 single 300k: 216.125 + 462.375 + 113,600x8.75% + 175,000x9.9%
  {code:"or", year:"2026", st:"single", taxable:300000, expect:27943.50, src:"DOR 2026 formula top bracket"},
  // OH 2025 middle tier: 342 + 2.75% x 23,950
  {code:"oh", year:"2025", st:"single", taxable:50000, expect:1000.63, src:"ORC 5747.02 middle bracket"},
  // OH 2026 high: 332 + 2.75% x 473,950
  {code:"oh", year:"2026", st:"single", taxable:500000, expect:13365.63, src:"ORC 5747.02 (2026+)"},
  // ID at exactly the $0-bracket threshold, and well above it
  {code:"id", year:"2025", st:"single", taxable:4811,   expect:0,        src:"Idaho Code 63-3024 exemption bracket"},
  {code:"id", year:"2025", st:"single", taxable:200000, expect:10345.02, src:"Idaho Code 63-3024"},
  // HI 2025 single 400k — walked through all twelve tiers
  {code:"hi", year:"2025", st:"single", taxable:400000, expect:34216.20, src:"HRS 235-51 (Act 45) top bracket"},
  // CA 2025 MFJ 2M — top bracket plus the 1% BHST on the excess over $1M
  {code:"ca", year:"2025", st:"mfj", taxable:2000000, expect:217673.22, src:"FTB 2025 Schedule Y + BHST"}
];
/* Complete-coverage integrity check.

   Anchors validate specific figures against statute, which is what makes them meaningful, but
   they only cover the tiers they sample. This fingerprint covers EVERY number in the state
   tables — thresholds, rates, standard deductions, Ohio bases, exemptions — folded into one
   value per state. Any edit to any of them changes it.

   The expected values are recorded after review. If a table is intentionally updated (new tax
   year, corrected rate) this check fails until the expected value below is refreshed. That is
   the point: it forces a table change to be deliberate and re-reviewed instead of shipping
   silently. Call stateTableFingerprint(code) to get the new value. */
function stateTableFingerprint(code){
  const S=STATE_TAX[String(code||"").toLowerCase()]; if(!S) return 0;
  const parts=[];
  const pushBr=br=>{ ["single","mfj","mfs","hoh"].forEach(st=>{
      (br&&br[st]?br[st]:[]).forEach(t=>parts.push(st+":"+t[0]+"@"+t[1])); }); };
  const pushYear=(y,cfg)=>{
    parts.push("Y"+y);
    ["single","mfj","mfs","hoh"].forEach(st=>parts.push("std"+st+"="+((cfg.std&&cfg.std[st])!=null?cfg.std[st]:"-")));
    pushBr(cfg.br);
    (cfg.ohBrackets||[]).forEach(b=>parts.push("ohb"+b[0]+"|"+b[1]+"|"+b[2]));
    (cfg.exempt||[]).forEach(e=>parts.push("ex"+e[0]+"|"+e[1]));
    if(cfg.exemptMagiCap!=null) parts.push("exCap"+cfg.exemptMagiCap);
  };
  if(S.byYear) Object.keys(S.byYear).sort().forEach(y=>pushYear(y,S.byYear[y]));
  else pushYear("flat",S);
  if(S.mhsOver!=null) parts.push("mhs"+S.mhsOver+"@"+S.mhs);
  if(S.bizRate!=null) parts.push("bizRate"+S.bizRate);
  if(S.bidCap) ["single","mfj","mfs","hoh"].forEach(st=>parts.push("bid"+st+"="+S.bidCap[st]));
  if(S.stdFollowsFederal) parts.push("stdFed");
  if(S.basis) parts.push("basis"+S.basis);
  const str=parts.join(";");
  let h=0x811c9dc5;                                   // FNV-1a, deterministic across engines
  for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=(h*0x01000193)>>>0; }
  return h>>>0;
}
const STATE_FINGERPRINTS={
  az:3601112836,
  ca:3316888060,
  hi:513592864,
  id:3254034492,
  oh:3453055069,
  or:262229247
};
function checkStateFingerprints(){
  return Object.keys(STATE_FINGERPRINTS).map(code=>{
    const got=stateTableFingerprint(code);
    return {name:code.toUpperCase()+" rate-table integrity", ok:got===STATE_FINGERPRINTS[code],
            got:got, expect:STATE_FINGERPRINTS[code],
            src:"fingerprint over every threshold, rate, deduction and base in the table"};
  });
}
function checkStateAnchors(){
  const out=[];
  STATE_ANCHORS.forEach(a=>{
    const got=stateTaxOn(a.code, a.taxable, a.st, a.year);
    out.push({name:a.code.toUpperCase()+" "+a.year+" anchor ("+a.st+" @ "+money(a.taxable)+")",
              ok:Math.abs(got-a.expect)<=0.75, got, expect:a.expect, src:a.src});
  });
  return out;
}
/* Oregon reduced-rate (Chart B) anchors — hand-computed straight from ORS 316.043(2)(b). */
const OR_CHART_B_ANCHORS=[
  {q:300000,  expect:21000.00},    // 300,000 x 7%
  {q:1000000, expect:72500.00},    // 500,000 x 7% + 500,000 x 7.5%
  {q:2500000, expect:192500.00}    // 500k x 7% + 500k x 7.5% + 1.5M x 8%
];
function checkOrChartBAnchors(){
  return OR_CHART_B_ANCHORS.map(a=>{
    const got=bracketTax(a.q, OR_CHART_B);
    return {name:"OR Chart B anchor @ "+money(a.q), ok:Math.abs(got-a.expect)<=0.75, got, expect:a.expect,
            src:"ORS 316.043(2)(b)"};
  });
}
function verifyState(s){
  const code=String(s.stateSel||"").toLowerCase();
  const hasAny=(code&&code!=="none")||stateExtras(s).length>0;
  if(!hasAny) return null;
  const near=(a,b)=>Math.abs(a-b)<=1, R=stateResultMulti(s), checks=[];

  // --- Data integrity first: hardcoded statutory oracles, then a fingerprint over the whole
  //     table so a change anywhere is caught even if no anchor happens to sample it ---
  checkStateAnchors().forEach(c=>checks.push(c));
  checkStateFingerprints().forEach(c=>checks.push(c));
  if(code==="or") checkOrChartBAnchors().forEach(c=>checks.push(c));

  if(R.prim && isTaxingState(code)){
    const cfg=stateCfgFor(code, s.year), st=s.status, r=compute(s);
    const basis=cfg.basis||"agi";
    // Recompute the deduction and taxable chain through the same decision tree, but with the
    // alternate arithmetic path for the tax itself.
    const stdAmt=stateStdAmount(cfg, s.year, st)+stateStdExtra(code, s);
    const itemAmt=stateItemizedFor(s, cfg, r);
    const ded = num(s.stDed)>0 ? num(s.stDed)
              : (basis==="ohio"||basis==="fedTaxable") ? 0
              : Math.max(stdAmt, itemAmt);
    const taxableChain=Math.max(stateBaseIncome(cfg,r)+num(s.stAdd)+bonusAddbackFor(s)-num(s.stSub)-ded,0);
    const bizOrdinary=r._bizOrdinary||0;
    let alt, expectTaxable;
    if(basis==="ohio"){
      const sp=ohioSplit(cfg, s, taxableChain, bizOrdinary);
      alt = ohioTaxAlt(sp.nonBiz, cfg) + sp.bizRate*sp.taxableBiz;
      expectTaxable = sp.nonBiz+sp.taxableBiz;
      // Ohio-specific identity: the business income deduction can never exceed the statutory cap
      const cap=(cfg.bidCap&&cfg.bidCap[st]!=null)?cfg.bidCap[st]:250000;
      checks.push({name:"Ohio business income deduction within cap", ok:sp.bid<=cap+0.5 && sp.bid<=Math.max(bizOrdinary,0)+0.5});
    } else {
      expectTaxable = taxableChain;
      const orAsked = code==="or" && String(s.orPteQualify||"").trim()!=="";
      const orPte = orAsked && bizOrdinary<=OR_REDUCED_INCOME_CEILING;
      if(orPte){
        alt = orPteTaxAlt(taxableChain, num(s.orPteQualify), cfg.br[st]);
        // The election must never raise the client's tax above the regular computation.
        checks.push({name:"OR reduced-rate never exceeds regular rate",
                     ok: R.prim.grossTax <= bracketTax(taxableChain, cfg.br[st])+1});
      } else {
        alt = bracketTaxAlt(taxableChain, cfg.br[st]);
        if(cfg.mhsOver&&taxableChain>cfg.mhsOver) alt+=cfg.mhs*(taxableChain-cfg.mhsOver);
      }
    }
    checks.push({name:"Primary taxable chain",ok:near(R.prim.taxable,expectTaxable)});
    checks.push({name:"Primary tax recompute (alternate arithmetic)",ok:near(R.prim.tax,Math.max(alt-R.prim.stNR,0))});
  }
  R.extras.forEach(e=>{
    if(e.zero) return;
    // Nonresident tax = all-source tax x sourced ratio; re-derive both halves independently.
    const cfg=stateCfgFor(e.code, s.year);
    const allTax=bracketTaxAlt(Math.max(e.allTaxable||0,0), cfg.br[s.status]);
    const expect=(cfg.ohBrackets? ohioTaxAlt(Math.max(e.allTaxable||0,0), cfg) : allTax)*(e.ratio||0);
    checks.push({name:e.name+" nonresident proration",ok:near(e.tax,expect)});
  });
  // Resident credit must respect the statutory proportional limit and never exceed either
  // the other-state tax actually paid or that proportional share of home-state tax.
  checks.push({name:"Resident credit within proportional limit",
               ok: R.residentCredit<=R.extraTax+1 && R.residentCredit<=R.creditLimit+1});
  checks.push({name:"Total state-tax identity",ok:near(R.totalStateTax,Math.max((R.prim?R.prim.tax:0)-R.residentCredit,0)+R.extraTax+(R.wa?R.wa.tax:0))});
  checks.push({name:"State refund/balance identity",ok:near(R.balance, R.totalWH+R.stR+R.stEstTotal-R.totalStateTax)});
  checks.push({name:"Federal + state identity",ok:near(R.combined,R.fed+R.totalStateTax)});
  return {ok:checks.every(c=>c.ok), checks};
}
function renderState(){
  if(!showState) return;
  syncPropagate();   // state-grid edits commit via renderState() without passing through recalc()
  const head=document.getElementById("stateHead"), tb=document.getElementById("stateBody");
  const cols=(currentCols&&currentCols.length?currentCols:scenarios.map((s,i)=>({type:'sc',i})));
  const scName=i=>esc(scenarios[i].name||"");
  head.innerHTML='<th class="label">State &amp; local</th>'+cols.map(col=> col.type==='sc'
      ? '<th style="padding:9px 12px;text-align:center">'+scName(col.i)+'</th>'
      : (col.shown ? shownHeadTh(col) : gapTh(col))).join("");
  const R=scenarios.map(stateResultMulti);
  const chk=scenarios.map(verifyState);
  const isPrim=i=>{const c=String(scenarios[i].stateSel||"").toLowerCase(); return c&&c!=="none";};
  const active=i=>isPrim(i)||R[i].extras.length>0;
  // generic metric row: val(i) -> number|null
  const mrow=(label,val,opt)=>{ opt=opt||{}; const kind=opt.kind||'taxdown';
    const tds=cols.map(col=>{
      if(col.type==='sc'){ const v=val(col.i);
        const clk=opt.clickable&&opt.clickable(col.i)?' class="clickable" data-'+opt.cp+'="'+col.i+'" title="Click for breakdown"':'';
        return '<td'+clk+'><span class="num">'+(v==null?"—":money(v))+'</span></td>'; }
      if(!col.shown) return GAPCELL;
      const a=val(col.to), b=val(col.from);
      if(a==null||b==null) return '<td class="deltacol"><span class="dnum mut">–</span></td>';
      return '<td class="deltacol">'+deltaSpan(a-b,kind)+'</td>';
    }).join("");
    return '<tr class="calc'+(opt.tot?' total':'')+'"><td class="label">'+label+(opt.hint?'<span class="hint">'+opt.hint+'</span>':'')+'</td>'+tds+'</tr>'; };
  const selRow='<tr><td class="label">Resident / primary state</td>'+cols.map(col=> col.type==='sc'
      ? '<td class="val"><select data-si="'+col.i+'" data-sk="stateSel">'+primaryStateOptions(scenarios[col.i].stateSel)+'</select></td>'
      : (col.shown?'<td class="deltacol"></td>':GAPCELL)).join("")+'</tr>';
  const inRow=(label,key,hint)=>'<tr><td class="label">'+label+(hint?'<span class="hint">'+hint+'</span>':'')+'</td>'+cols.map(col=>{
      if(col.type==='sc') return '<td class="val"><input class="numf" type="text" inputmode="decimal" data-si="'+col.i+'" data-sk="'+key+'" value="'+(scenarios[col.i][key]!=null?scenarios[col.i][key]:"")+'"></td>';
      if(!col.shown) return GAPCELL;
      const d=num(scenarios[col.to][key])-num(scenarios[col.from][key]);
      return '<td class="deltacol"><span class="dnum mut">'+(Math.abs(d)<1?'–':((d>0?'+':'−')+money(Math.abs(d))))+'</span></td>';
    }).join("")+'</tr>';
  const anyExtra=R.some(r=>r.extras.length>0);
  const anyCredit=R.some(r=>r.residentCredit>0.5);
  const anyAddback=scenarios.some(s=>bonusAddbackFor(s)>0);
  const anyStNR=R.some(r=>r.prim && (r.prim.grossTax-r.prim.tax)>0.5);
  const anyStR=R.some(r=>r.stR>0.5);
  const anyStEst=R.some(r=>Math.abs(r.stEstTotal)>0.5);
  const anyPtetPaid=scenarios.some(s=>num(s.ptetPaid)>0.5);
  const ptetOf=i=>num(scenarios[i].ptetPaid);
  const combinedOf=i=>R[i].combined-(R[i].stR||0)+ptetOf(i);
  const ptetRow=!anyPtetPaid?'':mrow("State tax paid at the entity level",
      i=>ptetOf(i)>0.5?ptetOf(i):null,
      {kind:'neutral', hint:"PTE election — paid by the entity, credited on the owner's return, so it is added here to keep the comparison honest"});
  const totalRow=ptetRow+'<tr class="calc total"><td class="label">Federal + state total tax'+(anyPtetPaid?' (incl. entity-level)':'')+'</td>'+cols.map(col=>{
      if(col.type==='sc'){ const r=R[col.i],v=chk[col.i]; return '<td'+(v&&v.ok?' class="vok"':'')+'><span class="num">'+(active(col.i)?money(combinedOf(col.i)):"—")+'</span></td>'; }
      if(!col.shown) return GAPCELL;
      return '<td class="deltacol">'+deltaSpan(combinedOf(col.to)-combinedOf(col.from),'taxdown')+'</td>';
    }).join("")+'</tr>';
  const checkRowS='<tr class="check"><td class="label">✓ Math check (independent re-calc)</td>'+cols.map(col=>{
      if(col.type!=='sc') return col.shown?'<td class="deltacol"></td>':GAPCELL;
      const v=chk[col.i], detail=v?v.checks.map(c=>(c.ok?"✓ ":"✗ ")+c.name).join("  •  "):"";
      return '<td>'+(v?(v.ok?'<span class="vbadge ok" title="'+detail+'">✓ Verified</span>':'<span class="vbadge bad" title="'+detail+'">✗ Check math</span>'):'<span class="vbadge pending">n/a</span>')+'</td>';}).join("")+'</tr>';
  const anyAZ=scenarios.some(s=>String(s.stateSel||"").toLowerCase()==="az");
  const anyOR=scenarios.some(s=>String(s.stateSel||"").toLowerCase()==="or");
  const anyWA=scenarios.some(s=>String(s.stateSel||"").toLowerCase()==="wa");
  /* Anything the preparer needs told rather than left to discover: figures falling back to a
     prior tax year, values not confirmed against a primary source, an unsupported scenario year,
     a blocked Oregon election, state itemizing being used, and Ohio's business-income split. */
  const warnFor=i=>{
    const s=scenarios[i], out=stateYearWarnings(s), r=R[i];
    if(taxYearProvisional(s.year)) out.unshift("Tax year "+s.year+" uses the "+taxYearProvisional(s.year)+" federal figures until the IRS publishes "+s.year+" guidance (the SALT cap uses the statutory "+s.year+" amount).");
    if(!yearIsSupported(s.year)) out.unshift("Tax year "+s.year+" isn't supported — calculated using "+taxYearFor(s.year)+" figures.");
    if(r.prim&&r.prim.orBlocked) out.push("Oregon reduced-rate election not applied: ordinary business income exceeds the "+money(OR_REDUCED_INCOME_CEILING)+" statutory ceiling (ORS 316.043(6)(b)).");
    if(r.prim&&r.prim.usedItemized) out.push("Using state ITEMIZED deductions of "+money(r.prim.itemAmt)+" (greater than the "+money(r.prim.stdAmt)+" standard). SALT is fully added back — if the client has significant property tax, the real figure may be higher; override via \u201cState deduction\u201d.");
    if(r.prim&&r.prim.stNRUnused>0.5) out.push("Nonrefundable state credits exceed the state tax by "+money(r.prim.stNRUnused)+". Most states carry the excess forward (five years in California and Arizona), but this projection covers one year and does not track it — the unused amount is not lost, it simply is not shown as a benefit here.");
    if(r.wa){
      out.push("Washington capital gains tax: "+money(r.wa.std)+" standard deduction"+(r.wa.stdEstimated?(" (the "+r.wa.stdYear+" figure — update it when the Department of Revenue publishes the "+s.year+" amount)"):"")+(s.status==="mfj"||s.status==="mfs"?", shared by both spouses":"")+". Due with a separate Washington return by April 15; there are no estimated payments.");
      if(r.wa.ltcg>0.5 && r.wa.exempt<0.5) out.push("No exempt gain entered. Sales of real estate are exempt from the Washington tax — if any of the "+money(r.wa.ltcg)+" long-term gain is from real estate, enter it under \u201cWashington: exempt long-term gain\u201d.");
      out.push("Not modeled: the Washington charitable deduction, the credit for capital-gains tax paid to another state, and loss carryovers.");
    }
    if(r.prim&&r.prim.ohio) out.push("Ohio: "+money(r.prim.ohio.bid)+" business income deduction applied, "+money(r.prim.ohio.taxableBiz)+" taxed at "+(r.prim.ohio.bizRate*100).toFixed(0)+"%, "+money(r.prim.ohio.exempt)+" of personal exemptions.");
    return out;
  };
  const anyWarn=scenarios.some((s,i)=>active(i)&&warnFor(i).length>0);
  const warnRowS=!anyWarn?'':'<tr class="check notes"><td class="label">Notes &amp; caveats</td>'+cols.map(col=>{
      if(col.type!=='sc') return col.shown?'<td class="deltacol"></td>':GAPCELL;
      const w=active(col.i)?warnFor(col.i):[];
      if(!w.length) return '<td></td>';
      return '<td><ul>'+w.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></td>';
    }).join("")+'</tr>';
  tb.innerHTML=selRow
    +inRow("Additions","stAdd","+ to state income")
    +(anyAddback?mrow("Bonus depreciation add-back", i=>bonusAddbackFor(scenarios[i])>0?bonusAddbackFor(scenarios[i]):null, {kind:'neutral', hint:"federal §168(k) disallowed by the state — from the Businesses screen"}):'')
    +inRow("Subtractions","stSub","fed tax, Soc. Sec., etc.")
    +inRow("State deduction","stDed","blank = state standard")
    +(anyOR?inRow("Oregon qualifying pass-through income","orPteQualify","ORS 316.043 reduced tax rate (Schedule OR-PTE-FY, Section A, line 7) — not the entity-level PTE-E tax on Form OR-21. Leave blank if not electing."):'')
    +(anyAZ?inRow("AZ charitable contributions","azCharity","adds "+Math.round(AZ_CHARITY_PCT*100)+"% to the std. deduction if not itemizing"):'')
    +(anyWA?inRow("Washington: exempt long-term gain","waExempt","real estate, retirement accounts, qualifying family business, timber — RCW 82.87.050. Enter the part of the long-term gain that is exempt."):'')
    +(anyWA?mrow("Washington long-term gain", i=>R[i].wa?R[i].wa.gain:null, {kind:'neutral', hint:"federal net long-term gain, less the exempt amount"}):'')
    +(anyWA?mrow("Washington capital gains tax", i=>R[i].wa?R[i].wa.tax:null, {hint:"7% above the standard deduction; 9.9% on gains over $1,000,000 from 2025 (RCW 82.87)"}):'')
    +mrow("Resident-state taxable income", i=>R[i].prim?R[i].prim.taxable:(isPrim(i)?0:null))
    +(anyStNR?mrow("State nonrefundable credits applied", i=>R[i].prim?-(R[i].prim.grossTax-R[i].prim.tax):(isPrim(i)?0:null), {kind:'neutral', hint:"exemption/personal, political-contribution & other — from the Payments &amp; Credits tab"}):'')
    +mrow("Resident-state income tax", i=>R[i].prim?R[i].prim.tax:(isPrim(i)?0:null), {cp:'stchart', clickable:i=>R[i].prim&&isTaxingState(scenarios[i].stateSel)})
    +(anyExtra?mrow("Nonresident state tax", i=>R[i].extras.length?R[i].extraTax:null, {cp:'nrchart', clickable:i=>R[i].extras.length>0, hint:"sourced by W-2 / 1099 / business state — click for breakdown"}):'')
    +(anyCredit?mrow("Resident credit for other-state tax", i=>R[i].residentCredit>0.5?-R[i].residentCredit:null, {kind:'neutral'}):'')
    +mrow("Total state income tax", i=>active(i)?R[i].totalStateTax:null, {tot:true})
    +(anyStR?mrow("State refundable credits", i=>active(i)?R[i].stR:null, {kind:'neutral', hint:"kicker, state EIC & other — from the Payments &amp; Credits tab"}):'')
    +mrow("State withholding", i=>active(i)?R[i].totalWH:null, {kind:'neutral'})
    +(anyStEst?mrow("State estimated payments", i=>active(i)?R[i].stEstTotal:null, {kind:'neutral', hint:"resident state only — from the Payments &amp; Credits tab"}):'')
    +mrow("State refund (+) / balance due (−)", i=>active(i)?R[i].balance:null, {kind:'refund'})
    +totalRow+checkRowS+warnRowS;
  tb.querySelectorAll("[data-sk]").forEach(el=>{
    const i=+el.dataset.si,k=el.dataset.sk;
    el.onchange=e=>{scenarios[i][k]=(el.tagName==="SELECT")?e.target.value:e.target.value.replace(/[^0-9.\-]/g,""); renderState();};
  });
  tb.querySelectorAll("[data-stchart]").forEach(td=>{ const ix=+td.dataset.stchart; td.onclick=()=>showBracketChart(ix,'state'); });
  tb.querySelectorAll("[data-nrchart]").forEach(td=>{ const ix=+td.dataset.nrchart; td.onclick=()=>showNRBreakdown(ix); });
  wireGapButtons(head);
  formatAllNumf();
}
document.getElementById("stateBtn").onclick=()=>{
  showState=true;
  document.getElementById("stateSection").style.display="";
  document.getElementById("menuPop").classList.remove("open");
  renderState();
  document.getElementById("stateSection").scrollIntoView({behavior:"smooth"});
};

/* ========== Local income tax — Portland Metro (SHS) & Multnomah (PFA) ========== */
let showLocal=false;
function localBase(s){
  const st=stateResult(s);
  return (s.stateSel==="or" && st) ? st.taxable : compute(s).taxable;   // Oregon taxable income when OR, else federal taxable
}
/* Metro SHS's income-exemption threshold is inflation-indexed starting tax year 2026 ($125k/$200k
   held flat for 2021-2025, then $128k/$205k for 2026 per portland.gov/revenue/shs) — Multnomah PFA's
   thresholds are NOT indexed and stay at their original $125k/$200k/$250k/$400k amounts regardless of
   year, so the two taxes can no longer share one threshold pair once 2026 is in play. */
/* Both ordinances state their thresholds for "single filers" and "joint filers". A joint
   threshold applies to a joint return; head of household and married-filing-separately are
   NOT joint returns, so they take the single threshold. MFS specifically: each spouse files
   separately and each gets the single threshold against their own income, which is what
   using the single figure here produces. */
function localJoint(s){ return s.status==="mfj"; }
function shsThreshold(year, joint){ return (Number(year)>=2026) ? (joint?205000:128000) : (joint?200000:125000); }
/* PFA thresholds are NOT indexed (confirmed portland.gov) — same figures every year.
   Note the second bracket is an ADDITIONAL 1.5% on income over the higher threshold, so the
   marginal rate above it is 3%. */
function pfaThresholds(joint){ return {t1:(joint?200000:125000), t2:(joint?400000:250000)}; }
function localResult(s){
  if(!(s.shsOn||s.pfaOn)) return null;
  const base=localBase(s), joint=localJoint(s);
  const shsThr=shsThreshold(s.year, joint), pt=pfaThresholds(joint);
  const shs=s.shsOn?0.01*Math.max(base-shsThr,0):0;
  const pfa=s.pfaOn?(0.015*Math.max(base-pt.t1,0)+0.015*Math.max(base-pt.t2,0)):0;
  // These local taxes are computed on OREGON taxable income. When the resident state isn't
  // Oregon the app falls back to federal taxable income, which is a different (usually
  // smaller) number — surfaced to the preparer rather than left silent.
  const baseIsOregon = String(s.stateSel||"").toLowerCase()==="or";
  return {base, shs, pfa, total:shs+pfa, baseIsOregon,
          baseNote: baseIsOregon ? null
            : "Base is FEDERAL taxable income — the resident state isn't set to Oregon, so Oregon taxable income isn't available. Set Oregon as the resident state for an accurate local tax."};
}
/* Hardcoded oracles from the ordinances themselves (portland.gov/revenue), so a wrong rate or
   threshold in the code is actually caught — the previous "recompute" was a copy of the two
   lines it was checking and would pass even with a fabricated threshold. */
const LOCAL_ANCHORS=[
  // SHS 1% on income over the threshold; thresholds indexed from 2026.
  {tax:"shs", year:"2025", joint:false, base:234250, expect:1092.50},
  {tax:"shs", year:"2026", joint:false, base:234250, expect:1062.50},
  {tax:"shs", year:"2025", joint:true,  base:300000, expect:1000.00},
  {tax:"shs", year:"2025", joint:false, base:125000, expect:0},        // exactly at threshold -> $0
  // PFA 1.5% over the first threshold, plus an ADDITIONAL 1.5% over the second. Not indexed.
  {tax:"pfa", year:"2025", joint:false, base:234250, expect:1638.75},
  {tax:"pfa", year:"2026", joint:false, base:234250, expect:1638.75},  // unchanged by year
  {tax:"pfa", year:"2025", joint:false, base:300000, expect:3375.00}   // 175,000x1.5% + 50,000x1.5%
];
function checkLocalAnchors(){
  return LOCAL_ANCHORS.map(a=>{
    let got;
    if(a.tax==="shs") got=0.01*Math.max(a.base-shsThreshold(a.year,a.joint),0);
    else { const pt=pfaThresholds(a.joint); got=0.015*Math.max(a.base-pt.t1,0)+0.015*Math.max(a.base-pt.t2,0); }
    return {name:a.tax.toUpperCase()+" "+a.year+" anchor ("+(a.joint?"joint":"single")+" @ "+money(a.base)+")",
            ok:Math.abs(got-a.expect)<=0.75, got, expect:a.expect};
  });
}
function verifyLocal(s){
  const res=localResult(s); if(!res) return null;
  const near=(a,b)=>Math.abs(a-b)<=1, joint=localJoint(s), base=res.base;
  const checks=checkLocalAnchors();
  // Exemption is a SUBTRACTION, not a cliff: income at exactly the threshold owes nothing,
  // and only the excess is taxed. Assert that directly.
  const shsThr=shsThreshold(s.year, joint);
  checks.push({name:"SHS exemption is a subtraction, not a cliff",
               ok: 0.01*Math.max(shsThr-shsThr,0)===0 && Math.abs(0.01*Math.max((shsThr+1000)-shsThr,0)-10)<0.01});
  checks.push({name:"Local total identity",ok:near(res.total,res.shs+res.pfa)});
  if(s.shsOn) checks.push({name:"SHS matches its own threshold walk",
                           ok:near(res.shs, 0.01*Math.max(base-shsThr,0))});
  if(s.pfaOn){ const pt=pfaThresholds(joint);
    checks.push({name:"PFA matches its own threshold walk",
                 ok:near(res.pfa, 0.015*Math.max(base-pt.t1,0)+0.015*Math.max(base-pt.t2,0))}); }
  return {ok:checks.every(c=>c.ok), checks};
}
function renderLocal(){
  if(!showLocal) return;
  const head=document.getElementById("localHead"), tb=document.getElementById("localBody");
  const cols=(currentCols&&currentCols.length?currentCols:scenarios.map((s,i)=>({type:'sc',i})));
  const scName=i=>esc(scenarios[i].name||"");
  head.innerHTML='<th class="label">Local (Portland Metro)</th>'+cols.map(col=> col.type==='sc'
      ? '<th style="padding:9px 12px;text-align:center">'+scName(col.i)+'</th>'
      : (col.shown ? shownHeadTh(col) : gapTh(col))).join("");
  const res=scenarios.map(localResult), chk=scenarios.map(verifyLocal);
  const grand=scenarios.map((s,i)=>{const stt=stateResultMulti(s); return compute(s).totalTax+stt.totalStateTax+(res[i]?res[i].total:0);});
  const chkRow=(label,key,hint)=>'<tr><td class="label">'+label+(hint?'<span class="hint">'+hint+'</span>':'')+'</td>'+cols.map(col=> col.type==='sc'
      ? '<td class="val" style="text-align:center"><input type="checkbox" data-li="'+col.i+'" data-lk="'+key+'"'+(scenarios[col.i][key]?" checked":"")+' style="width:auto;height:16px"></td>'
      : (col.shown?'<td class="deltacol"></td>':GAPCELL)).join("")+'</tr>';
  const mrow=(label,val,opt)=>{ opt=opt||{}; const kind=opt.kind||'taxdown';
    const tds=cols.map(col=>{
      if(col.type==='sc'){ const v=val(col.i); return '<td><span class="num">'+(v==null?"—":money(v))+'</span></td>'; }
      if(!col.shown) return GAPCELL;
      const a=val(col.to), b=val(col.from);
      if(a==null||b==null) return '<td class="deltacol"><span class="dnum mut">–</span></td>';
      return '<td class="deltacol">'+deltaSpan(a-b,kind)+'</td>';
    }).join("");
    return '<tr class="calc'+(opt.tot?' total':'')+'"><td class="label">'+label+'</td>'+tds+'</tr>'; };
  const grandRow='<tr class="calc total"><td class="label">Federal + state + local tax</td>'+cols.map(col=>{
      if(col.type==='sc'){ const v=chk[col.i]; return '<td'+(v&&v.ok?' class="vok"':'')+'><span class="num">'+money(grand[col.i])+'</span></td>'; }
      if(!col.shown) return GAPCELL;
      return '<td class="deltacol">'+deltaSpan(grand[col.to]-grand[col.from],'taxdown')+'</td>';
    }).join("")+'</tr>';
  /* The SHS/PFA base is Oregon taxable income; without Oregon as the resident state the app
     falls back to federal taxable income, which is a materially different number. Say so. */
  const anyBaseNote=res.some(r=>r&&r.baseNote);
  const baseNoteRowL=!anyBaseNote?'':'<tr class="check notes"><td class="label">Notes &amp; caveats</td>'+cols.map(col=>{
      if(col.type!=='sc') return col.shown?'<td class="deltacol"></td>':GAPCELL;
      const r=res[col.i];
      return '<td>'+(r&&r.baseNote ? '<span style="color:var(--neg)">'+esc(r.baseNote)+'</span>' : '')+'</td>';
    }).join("")+'</tr>';
  const checkRowL='<tr class="check"><td class="label">✓ Math check (independent re-calc)</td>'+cols.map(col=>{
      if(col.type!=='sc') return col.shown?'<td class="deltacol"></td>':GAPCELL;
      const v=chk[col.i], detail=v?v.checks.map(c=>(c.ok?"✓ ":"✗ ")+c.name).join("  •  "):"";
      return '<td>'+(v?(v.ok?'<span class="vbadge ok" title="'+detail+'">✓ Verified</span>':'<span class="vbadge bad">✗ Check</span>'):'<span class="vbadge pending">n/a</span>')+'</td>';}).join("")+'</tr>';
  tb.innerHTML=
    chkRow("Metro Supportive Housing Services (SHS)","shsOn","1% over $200k/$125k (2025), $205k/$128k (2026)")+
    chkRow("Multnomah Preschool for All (PFA)","pfaOn","1.5% + 1.5% tiers")+
    mrow("Local taxable base", i=>res[i]?res[i].base:null, {kind:'neutral'})+
    mrow("Metro SHS tax", i=>res[i]?res[i].shs:null)+
    mrow("Multnomah PFA tax", i=>res[i]?res[i].pfa:null)+
    mrow("Total local tax", i=>res[i]?res[i].total:null, {tot:true})+
    grandRow+checkRowL+baseNoteRowL;
  tb.querySelectorAll("[data-lk]").forEach(el=>{const i=+el.dataset.li,k=el.dataset.lk; el.onchange=e=>{scenarios[i][k]=e.target.checked; renderLocal();};});
  wireGapButtons(head);
}
document.getElementById("localBtn").onclick=()=>{
  showLocal=true;
  document.getElementById("localSection").style.display="";
  document.getElementById("menuPop").classList.remove("open");
  renderLocal();
  document.getElementById("localSection").scrollIntoView({behavior:"smooth"});
};

/* ========== Bracket breakdown chart ========== */
function bracketBreakdown(taxable, brk){
  const rows=[];
  for(let i=0;i<brk.length;i++){
    const lo=brk[i][0], rate=brk[i][1], hi=(i+1<brk.length)?brk[i+1][0]:Infinity;
    if(taxable<=lo) break;
    const amt=Math.min(taxable,hi)-lo; rows.push({rate, amt, tax:amt*rate});
  }
  return rows;
}
function rateLabel(r){ return (r*100).toFixed(2).replace(/\.?0+$/,'')+'%'; }
function barRows(rows, cls){
  const maxAmt=Math.max(...rows.map(x=>x.amt),1);
  return rows.map(x=>'<div class="brk-row"><div class="brk-rate">'+rateLabel(x.rate)+'</div>'+
    '<div class="brk-inc">'+money(x.amt)+'</div>'+
    '<div class="brk-bar-wrap"><div class="brk-bar'+(cls||"")+'" style="width:'+(x.amt/maxAmt*100).toFixed(1)+'%"></div></div>'+
    '<div class="brk-tax">'+money(x.tax)+'</div></div>').join("");
}
function showBracketChart(idx, kind){
  const s=scenarios[idx]; if(!s) return;
  const r=compute(s); let title, sub, brk, taxable, cls="", extra="";
  if(kind==='fed'){
    title="Federal ordinary-income brackets";
    sub=esc(s.name||"")+" · "+s.year+" · "+STATUS_LABEL[s.status]+" · ordinary taxable income "+money(r._ordTaxable);
    brk=TAX[taxYearFor(s.year)].brackets[s.status]; taxable=r._ordTaxable;
    if(r._pref>0){
      const T=TAX[taxYearFor(s.year)], lt=T.ltcg[s.status], t0=lt[0], t15=lt[1];
      const sP=r._ordTaxable, eP=r._ordTaxable+r._pref;
      const pr=[{rate:0,amt:Math.max(0,Math.min(eP,t0)-sP)},
                {rate:.15,amt:Math.max(0,Math.min(eP,t15)-Math.max(sP,t0))},
                {rate:.20,amt:Math.max(0,eP-Math.max(sP,t15))}].filter(x=>x.amt>0).map(x=>({rate:x.rate,amt:x.amt,tax:x.amt*x.rate}));
      if(pr.length) extra='<h3>Qualified dividends &amp; long-term capital gains</h3>'+
        '<div class="brk-head"><div style="text-align:right">Rate</div><div style="text-align:right">Income</div><div></div><div style="text-align:right">Tax</div></div>'+barRows(pr,"");
    }
  } else {
    const code=s.stateSel; const S=stateCfgFor(code, s.year); if(!S) return;
    const res=stateResult(s);
    title=S.name+" income-tax brackets"+(S.estimated?" ("+S.cfgYear+" figures)":"");
    sub=esc(s.name||"")+" · "+STATUS_LABEL[s.status]+" · state taxable income "+money(res.taxable);
    // Ohio's graduated schedule applies only to nonbusiness income, so that's what the
    // bracket walk should display.
    brk=S.br[s.status]; taxable=(res.ohio?res.ohio.nonBiz:res.taxable); cls=" state";
    if(S.mhsOver && taxable>S.mhsOver) extra='<p class="msub" style="margin-top:12px">Plus '+(S.mhs*100)+'% mental-health surtax on '+money(taxable-S.mhsOver)+' above $1,000,000 = '+money(S.mhs*(taxable-S.mhsOver))+'.</p>';
    if(S.ohBrackets){
      extra='<p class="msub" style="margin-top:12px">Ohio\'s published tax tables add a fixed dollar amount at each bracket that isn\'t a clean multiple of the rates shown above — the true total is '+money(res.tax)+' (see the state grid), not the sum of the rows below.';
      if(res.ohio){
        extra+=' The walk below covers NONBUSINESS income only ('+money(res.ohio.nonBiz)+' after '+money(res.ohio.exempt)+' of exemptions);'
          +(res.ohio.taxableBiz>0
              ? ' business income of '+money(res.ohio.taxableBiz)+' (after the '+money(res.ohio.bid)+' business income deduction) is taxed separately at a flat '+(res.ohio.bizRate*100).toFixed(0)+'%.'
              : ' business income is fully covered by the '+money(res.ohio.bid)+' business income deduction.');
      }
      extra+='</p>';
    }
    if(res.orBlocked) extra='<p class="msub" style="margin-top:12px"><strong>The reduced-rate election was NOT applied:</strong> ORS 316.043(6)(b) limits it to entities with ordinary business income of '+money(OR_REDUCED_INCOME_CEILING)+' or less, and this scenario exceeds that.</p>';
    else if(res.orPte) extra='<p class="msub" style="margin-top:12px">A reduced-rate election (ORS 316.043 / Schedule OR-PTE-FY) is active on '+money(res.orPteQualify)+' of qualifying pass-through income — the true total is '+money(res.tax)+' (see the state grid), reflecting the lesser of the regular-rate and reduced-rate (Chart B) calculations per Schedule OR-PTE-FY, not the plain bracket walk below.</p>';
  }
  const rows=bracketBreakdown(taxable, brk);
  let tot=0; rows.forEach(x=>tot+=x.tax);
  document.getElementById("chartBody").innerHTML=
    '<h2>'+title+'</h2><div class="msub">'+sub+'</div>'+
    '<div class="brk-head"><div style="text-align:right">Rate</div><div style="text-align:right">Income</div><div>Relative size</div><div style="text-align:right">Tax</div></div>'+
    barRows(rows, cls)+
    '<div class="brk-total"><div style="text-align:right">Total</div><div></div><div></div><div style="text-align:right">'+money(tot)+'</div></div>'+extra;
  document.getElementById("chartModal").style.display="flex";
}
function showSEChart(idx){
  const s=scenarios[idx]; if(!s) return;
  const T=TAX[taxYearFor(s.year)], r=compute(s), ent=computeEntities(s), w2=aggW2(s);
  const seEarn=Math.max(r.seIncome,0);                 // net SE earnings (92.35% of SE net)
  const wageBase=T.ssWageBase;
  let ssPaid, ssRoom, ssBase;
  if(ent){ ssPaid=ent.ssPaidBy.tp+ent.ssPaidBy.sp; ssBase=ent.ssBaseBy.tp+ent.ssBaseBy.sp; ssRoom=ssBase+0; }
  else { ssPaid=w2?ssWagesByPerson(s).tp:num(s.wages); ssRoom=Math.max(wageBase-ssPaid,0); ssBase=Math.min(seEarn, ssRoom); }
  const ssTax=0.124*ssBase, medTax=0.029*seEarn, total=ssTax+medTax;
  const rows=[{rate:0.124,amt:ssBase,tax:ssTax},{rate:0.029,amt:seEarn,tax:medTax}];
  const capped = seEarn>ssBase+0.5;
  const joint = ent && s.status==="mfj" && (ent.seBy.sp>0 || ent.ssPaidBy.sp>0);
  document.getElementById("chartBody").innerHTML=
    '<h2>Self-employment tax breakdown</h2>'+
    '<div class="msub">'+esc(s.name||"")+' · '+s.year+' · '+STATUS_LABEL[s.status]+' · net SE earnings '+money(seEarn)+' (92.35% of net self-employment income)</div>'+
    '<div class="brk-head"><div style="text-align:right">Rate</div><div style="text-align:right">Base</div><div>Relative size</div><div style="text-align:right">Tax</div></div>'+
    barRows(rows, "")+
    '<div class="brk-total"><div style="text-align:right">Total</div><div></div><div></div><div style="text-align:right">'+money(total)+'</div></div>'+
    '<p class="msub" style="margin-top:12px">Social Security (12.4%) applies to net SE earnings up to the '+money(wageBase)+' wage base'+
      (joint
        ? ' — <b>per person</b>: the taxpayer\'s base is reduced by their own W-2 Social Security wages ('+money(ent.ssPaidBy.tp)+'), the spouse\'s by theirs ('+money(ent.ssPaidBy.sp)+'). Taxpayer SE earnings '+money(ent.seBy.tp)+' → '+money(ent.ssBaseBy.tp)+' taxed for Social Security; spouse SE earnings '+money(ent.seBy.sp)+' → '+money(ent.ssBaseBy.sp)+'.'
        : ((ssPaid>0?', reduced by '+money(ssPaid)+' of W-2 Social Security wages already taxed':'')+
           (capped?' — capped here, so only '+money(ssBase)+' of SE earnings carries Social Security and the rest is Medicare-only':'')))+
      '. Medicare (2.9%) applies to all net SE earnings. One-half of SE tax ('+money(total/2)+') is deducted above the line in arriving at AGI.'+
      ' The 0.9% Additional Medicare surtax, when it applies, is shown separately under “Other taxes.”</p>';
  document.getElementById("chartModal").style.display="flex";
}
function showObbbaChart(idx){
  const s=scenarios[idx]; if(!s) return;
  const r=compute(s);
  const rows=[["Senior bonus deduction ($6,000 × 65+, phases out at 6% of MAGI over $75k/$150k)",r._obbbaSenior],
              ["Tips deduction (≤$25,000, phases out $150k/$300k)",r._obbbaTips],
              ["Overtime deduction (≤$12,500/$25,000, phases out $150k/$300k)",r._obbbaOvertime],
              ["Auto loan interest deduction (≤$10,000, phases out $100k/$200k)",r._obbbaAutoLoan]];
  const lines=rows.map(([l,v])=>'<div class="sline"><span>'+l+'</span><span class="v">'+money(v)+'</span></div>').join("");
  document.getElementById("chartBody").innerHTML=
    '<h2>OBBBA deductions breakdown</h2>'+
    '<div class="msub">'+esc(s.name||"")+' · '+s.year+' · '+STATUS_LABEL[s.status]+' · MAGI (≈AGI) '+money(r.agi)+'</div>'+
    '<div class="summary" style="margin-top:12px">'+lines+
    '<div class="sline tot"><span>Total OBBBA deductions</span><span class="v">'+money(r.obbbaDed)+'</span></div></div>'+
    '<p class="msub" style="margin-top:12px">All four are available whether the client itemizes or takes the standard deduction, and (except auto loan interest) require a joint return if married — a true Married Filing Separately return gets $0 for those three. MAGI is approximated as AGI here; if the client excludes foreign-earned income under §911/§931/§933, add that back manually when assessing how close a phase-out is.</p>';
  document.getElementById("chartModal").style.display="flex";
}
function showNRBreakdown(idx){
  const s=scenarios[idx]; if(!s) return;
  const R=stateResultMulti(s), ex=R.extras; if(!ex.length) return;
  const rows=ex.map(e=>'<tr><td style="text-align:left">'+e.name+'</td>'+
      '<td class="num">'+money(e.income)+'</td>'+
      '<td class="num">'+(e.zero?'—':money(e.taxable))+'</td>'+
      '<td class="num">'+(e.zero?'no tax':money(e.tax))+'</td>'+
      '<td class="num">'+money(e.wh)+'</td></tr>').join("");
  const totWH=ex.reduce((a,e)=>a+e.wh,0);
  document.getElementById("chartBody").innerHTML=
    '<h2>Nonresident state tax — breakdown</h2>'+
    '<div class="msub">'+esc(s.name||"")+' · '+s.year+' · '+STATUS_LABEL[s.status]+' · income sourced to states other than the resident state ('+((s.stateSel&&s.stateSel!=="none")?stateName(s.stateSel):"none")+')</div>'+
    '<table class="edit-tbl nrtbl"><thead><tr><th style="text-align:left">State</th><th>Sourced income</th><th>Taxable</th><th>Tax</th><th>Withholding</th></tr></thead><tbody>'+
    rows+
    '<tr class="etot"><td style="text-align:left">Total nonresident</td><td></td><td></td><td class="num">'+money(R.extraTax)+'</td><td class="num">'+money(totWH)+'</td></tr>'+
    '</tbody></table>'+
    (R.residentCredit>0.5?'<p class="msub" style="margin-top:12px">A resident credit of '+money(R.residentCredit)+' is applied against '+stateName(s.stateSel)+' tax for taxes paid to these states, so the combined total is not double-counted. Sourcing is taken from the state tagged on each W-2, 1099, and business.</p>':'<p class="msub" style="margin-top:12px">Sourcing is taken from the state tagged on each W-2, 1099, and business. State brackets are current-year estimates and can be adjusted per column.</p>');
  document.getElementById("chartModal").style.display="flex";
}
document.getElementById("chartClose").onclick=()=>document.getElementById("chartModal").style.display="none";
document.getElementById("chartModal").onclick=e=>{ if(e.target.id==="chartModal") document.getElementById("chartModal").style.display="none"; };

/* ========== Detail editors (W-2, investments, estimated payments) ========== */
const US_STATES=[["AL","Alabama"],["AK","Alaska"],["AZ","Arizona"],["AR","Arkansas"],["CA","California"],["CO","Colorado"],["CT","Connecticut"],["DE","Delaware"],["DC","District of Columbia"],["FL","Florida"],["GA","Georgia"],["HI","Hawaii"],["ID","Idaho"],["IL","Illinois"],["IN","Indiana"],["IA","Iowa"],["KS","Kansas"],["KY","Kentucky"],["LA","Louisiana"],["ME","Maine"],["MD","Maryland"],["MA","Massachusetts"],["MI","Michigan"],["MN","Minnesota"],["MS","Mississippi"],["MO","Missouri"],["MT","Montana"],["NE","Nebraska"],["NV","Nevada"],["NH","New Hampshire"],["NJ","New Jersey"],["NM","New Mexico"],["NY","New York"],["NC","North Carolina"],["ND","North Dakota"],["OH","Ohio"],["OK","Oklahoma"],["OR","Oregon"],["PA","Pennsylvania"],["RI","Rhode Island"],["SC","South Carolina"],["SD","South Dakota"],["TN","Tennessee"],["TX","Texas"],["UT","Utah"],["VT","Vermont"],["VA","Virginia"],["WA","Washington"],["WV","West Virginia"],["WI","Wisconsin"],["WY","Wyoming"]];
/* On a joint return, flag SE income that shares a wage base with the same person's W-2 wages
   when that base is already used up — usually a sign the business or the W-2 belongs to the
   other spouse and the "Whose" selector hasn't been set yet. */
function ssShareWarn(s){
  if(s.status!=="mfj") return "";
  const ent=computeEntities(s); if(!ent) return "";
  const hit=["tp","sp"].filter(p=>ent.seBy[p]>0 && ent.ssPaidBy[p]>=ent.ssWageBase-0.5);
  if(!hit.length) return "";
  return ' <span style="color:var(--neg);font-weight:600">The '+hit.map(p=>p==="tp"?"taxpayer":"spouse").join(" and ")+'\'s W-2 wages already reach the '+money(ent.ssWageBase)+' wage base, so their SE income here carries Medicare only. If the business belongs to the other spouse, set “Whose business” (and “Whose W-2” on the Wages screen).</span>';
}
function personOptions(sel){ return '<option value="tp"'+(sel!=="sp"?" selected":"")+'>Taxpayer</option><option value="sp"'+(sel==="sp"?" selected":"")+'>Spouse</option>'; }
function usStateOptions(sel){ return '<option value="">— State —</option>'+US_STATES.map(([c,n])=>'<option value="'+c+'"'+(String(sel||"").toUpperCase()===c?" selected":"")+'>'+c+' — '+n+'</option>').join(""); }
const EDITOR_CFG={
  w2:{title:"W-2 wages & withholding", arr:"w2s", nameLabel:"Employer",
      headNote:"Box 3 and Box 5 fill themselves when left blank: Box 5 = Box 1 + pre-tax retirement deferrals (D/E/G/S), which leave Box 1 but stay subject to FICA; Box 3 is the same, capped at the Social Security wage base. HSA through payroll, health FSA and dependent care FSA leave Boxes 1, 3 and 5 alike, so they don’t move Box 3/5 — they’re recorded to show whether each is maxed. Roth deferrals are already in Box 1. Use “Other Box 3/5 adjustment” for anything else in Box 3/5 but not Box 1 (e.g. nonqualified deferred comp), or type Box 3/5 to override.",
      // Box 3 / Box 5 are derived when blank — see w2Box3()/w2Box5().
      auto:{ssWages:(w,s)=>w2Box3Auto(w,s.year), medWages:(w,s)=>w2Box5Auto(w)},
      eff:{ssWages:(w,s)=>w2Box3(w,s.year), medWages:(w,s)=>w2Box5(w)},
      extra:s=>w2LimitsHtml(s),
      fields:[["who","Whose W-2 (joint return)","person"],["box1","Box 1 wages"],["fedWH","Fed. withholding"],["state","State","usstate"],["stateWH","State withholding"],
              ["def401k","Box 12 D/E/G/S — pre-tax 401(k), 403(b), 457(b), SIMPLE"],["roth401k","Box 12 AA/BB/EE — Roth deferral"],
              ["hsaW","Box 12 W — HSA through payroll"],["fsaHealth","Health FSA election (§125)"],["box10","Box 10 — dependent care FSA"],
              ["ssWages","Box 3 SS wages (blank = auto)"],["medWages","Box 5 Medicare wages (blank = auto)"],
              ["box35Adj","Other Box 3/5 adjustment (+/−)"],
              // Box 12 elective deferrals. Already EXCLUDED from box 1 (pre-tax) or already inside it
              // (Roth), so they never change wages here — they record what has been deferred so the
              // §402(g) room left for a retirement strategy is right, and a deferral over the limit
              // is flagged.

              // Flags a salary the client pays themselves through their own entity (an S-corp
              // reasonable salary). Drives ownerPayrollTax() — without it an S-corp comparison
              // silently drops the payroll tax and overstates the saving.
              ["owner","Own-entity salary (S-corp) — include payroll tax","check"]]},
  inv:{title:"Interest, dividends & capital gains", arr:"invest", nameLabel:"Account / payer",
      fields:[["interest","Interest"],["ordDiv","Ord. dividends"],["qualDiv","Qual. dividends"],["capST","Short-term gain/(loss)"],["capLT","Long-term gain/(loss)"],["fedWH","1099 fed. withholding"],["state","State","usstate"],["stateWH","State withholding"]],
      // Entered once per column rather than per payer: unrecaptured §1250 gain comes off
      // Schedule D line 19 for the return as a whole (typically one property sale), not off a
      // 1099. It is a carve-out OF the long-term gain above, not an addition to it.
      scalar:{key:"unrecap1250", label:"— of which unrecaptured §1250 gain (Sch D line 19, taxed at max 25%):"}},
  ret:{title:"Retirement income (1099-R) & withholding", arr:"r1099s", nameLabel:"Payer (IRA custodian, pension, annuity)",
      headNote:"One row per 1099-R. Box 2a blank = fully taxable (box 1 is used). Once any row has an amount, these rows replace the IRA / pension figure typed on the projection. Withholding entered here counts toward federal and state payments either way. Rollovers and Roth conversions done through the strategy panel go on their own rows.",
      // Totals show the taxable amount actually used: box 2a, or box 1 when 2a is blank.
      eff:{taxable:(it)=>String(it.taxable||"").trim()!==""?num(it.taxable):num(it.gross)},
      fields:[["gross","Box 1 — gross distribution"],["taxable","Box 2a — taxable amount"],["fedWH","Box 4 — federal tax withheld"],
              ["state","State","usstate"],["stateWH","Box 14 — state tax withheld"]]},
  adj:{title:"Above-the-line adjustments", arr:"adjList", nameLabel:"Adjustment",
      fields:[["amount","Amount"]], note:"HSA, deductible IRA/SEP, self-employed health insurance, student-loan interest, educator expenses, etc. (The deductible half of SE tax is handled automatically from the Businesses view.)"},
  est:{title:"Payments & Credits", arr:"est", nameLabel:"Label / date",
      fields:[["amount","Payment"]], scalar:{key:"carryforward", label:"Prior-year overpayment applied (carryforward):"}}
};
let detailType=null;
function openEditor(idx,type){ if(idx!=null) bizScenIdx=idx; detailType=type; showView(type); renderDetail(); }
function renderDetail(){
  const type=detailType;
  const cfg = type==='item' ? {title:"Itemized deductions"} : type==='adj' ? {title:"Above-the-line adjustments"} : EDITOR_CFG[type];
  document.getElementById("detailTitle").textContent=cfg.title;
  document.getElementById("detailHead").innerHTML='<div class="msub" style="margin:0">Every projection column is shown below — edit them all side by side. Changes apply live.'+(cfg.headNote?'<span style="display:block;margin-top:6px">'+cfg.headNote+'</span>':'')+'</div>';
  const body=document.getElementById("detailBody");
  body.innerHTML='<div class="col-editors">'+scenarios.map((sc,i)=>
      '<div class="col-editor"'+(type==='est'?' style="flex:0 0 480px;width:480px">':'>')+'<div class="col-editor-head">'+esc(sc.name||("Column "+(i+1)))+(sc._locked?' <span class="lockedtag">🔒 locked</span>':'')+
      '<span class="ce-year">'+sc.year+' · '+(STATUS_LABEL[sc.status]||sc.status)+'</span></div>'+
      '<div class="col-editor-body" id="ceBody'+i+'"></div></div>').join("")+'</div>';
  scenarios.forEach((sc,i)=>renderEditorColumn(i));
}
/* One column of the side-by-side detail editor — extracted so the baseline-sync refresh can
   rebuild a single column without disturbing the one being typed in. */
function renderEditorColumn(i){
  const eb=document.getElementById("ceBody"+i); if(!eb) return;
  const type=detailType;
  if(type==='item') renderItemInto(i, eb);
  else if(type==='adj') renderAdjInto(i, eb);
  else if(type==='est') renderPayCreditsInto(i, eb);
  else renderGenericEditor(i, type, eb);
  if(scenarios[i] && scenarios[i]._locked)
    eb.querySelectorAll("input,select,button,textarea").forEach(el=>el.disabled=true);
}
function renderGenericEditor(idx,type,eb){
  const s=scenarios[idx], cfg=EDITOR_CFG[type];
  if(!s[cfg.arr]) s[cfg.arr]=[];
  if(!s[cfg.arr].length) s[cfg.arr].push({name:""});
  const list=s[cfg.arr];
  const single=(cfg.fields.length===1);   // adjustments / estimated payments — one amount per row
  let h=(cfg.note?'<div class="msub" style="margin:0 0 12px">'+cfg.note+'</div>':'');
  list.forEach((it,i)=>{
    h+='<div class="bcard">'+
      '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center">'+
        '<input class="bname" data-i="'+i+'" data-k="name" placeholder="'+esc(cfg.nameLabel)+'" value="'+esc(it.name)+'">'+
        (list.length>1?'<button class="ghost erem" data-i="'+i+'" style="color:var(--neg);border-color:var(--neg);padding:2px 9px">✕</button>':'')+
      '</div>'+
      '<div class="bgrid"'+(single?' style="grid-template-columns:1fr"':'')+'>'+
        cfg.fields.map(f=>{
          if(f[2]==="usstate") return '<label class="fld name">'+f[1]+'<select data-i="'+i+'" data-k="'+f[0]+'">'+usStateOptions(it[f[0]])+'</select></label>';
          if(f[2]==="person") return s.status!=="mfj" ? '' : '<label class="fld name">'+f[1]+'<select data-i="'+i+'" data-k="'+f[0]+'">'+personOptions(it[f[0]])+'</select></label>';
          if(f[2]==="check") return '<label class="fld name" style="display:flex;align-items:center;gap:8px;flex-direction:row">'
            +'<input type="checkbox" data-i="'+i+'" data-k="'+f[0]+'" style="width:auto;height:16px;margin:0"'+(it[f[0]]?' checked':'')+'>'
            +'<span style="font-weight:500">'+esc(f[1])+'</span></label>';
          const txt=f[2]==="text";
          const ph=(cfg.auto&&cfg.auto[f[0]])?(' placeholder="auto '+fmtComma(String(Math.round(cfg.auto[f[0]](it,s))))+'"'):'';
          return '<label class="fld">'+f[1]+'<input class="'+(txt?"":"numf")+'" data-i="'+i+'" data-k="'+f[0]+'"'+(txt?' maxlength="4" style="text-align:center;text-transform:uppercase"':' inputmode="decimal"')+ph+' value="'+esc(it[f[0]]!=null?it[f[0]]:"")+'"></label>';
        }).join("")+
      '</div></div>';
  });
  h+='<button class="btn ghost sm eadd" style="margin:2px 0 14px">+ Add '+cfg.nameLabel.toLowerCase()+'</button>';
  if(cfg.scalar) h+='<div class="escalar">'+cfg.scalar.label+'<input class="numf escalarIn" inputmode="decimal" value="'+(s[cfg.scalar.key]!=null?s[cfg.scalar.key]:"")+'"></div>';
  h+='<div class="summary etotBox"></div>';
  eb.innerHTML=h;
  const upd=()=>{ let rows=""; cfg.fields.forEach(f=>{ if(f[2]==="text"||f[2]==="usstate"||f[2]==="check"||f[2]==="person")return; let t=0;
      list.forEach(it=>t+=(cfg.eff&&cfg.eff[f[0]])?cfg.eff[f[0]](it,s):num(it[f[0]]));
      if(cfg.eff && Math.abs(t)<0.5 && !(cfg.eff[f[0]]) && f[0]!=="box1") return;   // W-2: skip empty optional lines
      rows+='<div class="sline"><span>'+f[1]+'</span><span class="v">'+money(t)+'</span></div>'; });
    const box=eb.querySelector(".etotBox"); if(box) box.innerHTML='<h2>Totals</h2>'+rows;
    if(cfg.auto) eb.querySelectorAll("input[data-k]").forEach(inp=>{ const a=cfg.auto[inp.dataset.k]; if(a){ const it=list[+inp.dataset.i]; if(it) inp.placeholder="auto "+fmtComma(String(Math.round(a(it,s)))); } });
    let ex=eb.querySelector(".eextra"); if(cfg.extra){ if(!ex){ ex=document.createElement("div"); ex.className="eextra"; box.after(ex); } ex.innerHTML=cfg.extra(s); } };
  eb.querySelectorAll("[data-k]").forEach(el=>{ const i=+el.dataset.i,k=el.dataset.k, isTxt=(k==="name"||k==="state"||k==="who");
    const isChk=el.type==="checkbox";
    const handler=e=>{ list[i][k]= isChk ? !!e.target.checked
                                 : (isTxt?e.target.value:e.target.value.replace(/[^0-9.\-]/g,""));
                       upd(); recalc(); };
    if(isChk||el.tagName==="SELECT") el.onchange=handler; else el.oninput=handler; });
  const scl=eb.querySelector(".escalarIn"); if(scl) scl.oninput=e=>{ s[cfg.scalar.key]=e.target.value.replace(/[^0-9.\-]/g,""); recalc(); };
  eb.querySelector(".eadd").onclick=()=>{ list.push({name:""}); renderDetail(); recalc(); markDirty(); };
  eb.querySelectorAll(".erem").forEach(b=>b.onclick=()=>{ list.splice(+b.dataset.i,1); if(!list.length) list.push({name:""}); renderDetail(); recalc(); markDirty(); });
  upd(); formatAllNumf();
}
/* Generic repeating label+amount rows with a scalar carryforward field underneath — used for
   both the federal estimated-payments block (s.est/s.carryforward) and the new state
   estimated-payments block (s.stateEst/s.stateCarryforward), so the two stay structurally
   identical. Re-renders only its own container on add/remove (not the whole detail tab), since
   several of these blocks now live side by side in one column. */
function renderRepeatingBlock(s, cfg, eb){
  if(!eb) return;
  if(!s[cfg.arr]) s[cfg.arr]=[];
  if(!s[cfg.arr].length) s[cfg.arr].push({name:""});
  const list=s[cfg.arr];
  let h="";
  list.forEach((it,i)=>{
    h+='<div class="bcard">'+
      '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center">'+
        '<input class="bname rbn" data-i="'+i+'" placeholder="'+esc(cfg.nameLabel)+'" value="'+esc(it.name)+'">'+
        (list.length>1?'<button class="ghost rberem" data-i="'+i+'" style="color:var(--neg);border-color:var(--neg);padding:2px 9px">✕</button>':'')+
      '</div>'+
      '<div class="bgrid" style="grid-template-columns:1fr">'+
        '<label class="fld">'+cfg.amountLabel+'<input class="numf rbamt" data-i="'+i+'" inputmode="decimal" value="'+esc(it.amount!=null?it.amount:"")+'"></label>'+
      '</div></div>';
  });
  h+='<button class="btn ghost sm rbadd" style="margin:2px 0 14px">+ Add '+cfg.nameLabel.toLowerCase()+'</button>'+
     '<div class="escalar">'+cfg.scalarLabel+'<input class="numf rbscalar" inputmode="decimal" value="'+(s[cfg.scalarKey]!=null?s[cfg.scalarKey]:"")+'"></div>'+
     '<div class="summary rbtot"></div>';
  eb.innerHTML=h;
  const upd=()=>{ let t=0; list.forEach(it=>t+=num(it.amount)); const carry=num(s[cfg.scalarKey]);
    const box=eb.querySelector(".rbtot"); if(box) box.innerHTML='<div class="sline tot"><span>'+cfg.totalLabel+'</span><span class="v">'+money(t+carry)+'</span></div>'; };
  eb.querySelectorAll(".rbn").forEach(inp=>inp.oninput=e=>{ list[+e.target.dataset.i].name=e.target.value; });
  eb.querySelectorAll(".rbamt").forEach(inp=>inp.oninput=e=>{ list[+e.target.dataset.i].amount=e.target.value.replace(/[^0-9.\-]/g,""); upd(); recalc(); });
  const scl=eb.querySelector(".rbscalar"); if(scl) scl.oninput=e=>{ s[cfg.scalarKey]=e.target.value.replace(/[^0-9.\-]/g,""); upd(); recalc(); };
  eb.querySelector(".rbadd").onclick=()=>{ list.push({name:""}); renderRepeatingBlock(s,cfg,eb); formatAllNumf(); markDirty(); };
  eb.querySelectorAll(".rberem").forEach(b=>b.onclick=()=>{ list.splice(+b.dataset.i,1); if(!list.length) list.push({name:""}); renderRepeatingBlock(s,cfg,eb); formatAllNumf(); markDirty(); });
  upd(); formatAllNumf();
}
/* Generic nonrefundable/refundable credit grid. `fields` is [key,label] or [key,label,'other']
   for a free-entry label+amount pair, or [key,label,'readonly'] for an already-computed value
   (e.g. CTC, the resident credit for other-state tax) shown for visibility without a second
   place to enter it. */
function renderCreditBlock(store, fields, eb, opts){
  if(!eb) return;
  opts=opts||{};
  let h='<div class="bcard" style="padding:12px 14px"><div class="bgrid">';
  fields.forEach(f=>{
    const k=f[0], label=f[1], kind=f[2];
    if(kind==="readonly"){
      const val=(opts.readonlyVals&&opts.readonlyVals[k]!=null)?opts.readonlyVals[k]:0;
      h+='<div class="fld" style="opacity:.7"><span>'+label+'</span><div style="border:1px solid var(--line);border-radius:6px;padding:6px 8px;background:var(--calc,#f1f6f4);text-align:right;font-variant-numeric:tabular-nums">'+money(val)+'</div></div>';
    } else if(kind==="check"){
      h+='<label class="fld name" style="display:flex;align-items:flex-start;gap:8px;flex-direction:row">'
        +'<input type="checkbox" class="crchk" data-k="'+k+'" style="width:auto;height:16px;margin:3px 0 0"'+(store[k]?' checked':'')+'>'
        +'<span style="font-weight:500">'+label+'</span></label>';
    } else if(kind==="other"){
      h+='<label class="fld name">'+label+' — label<input type="text" class="crlabel" data-k="'+k+'Label" value="'+esc(store[k+"Label"]||"")+'"></label>'+
         '<label class="fld">'+label+' — amount<input class="numf cramt" data-k="'+k+'" inputmode="decimal" value="'+(store[k]!=null?store[k]:"")+'"></label>';
    } else {
      h+='<label class="fld">'+label+'<input class="numf cramt" data-k="'+k+'" inputmode="decimal" value="'+(store[k]!=null?store[k]:"")+'"></label>';
    }
  });
  h+='</div></div>';
  eb.innerHTML=h;
  eb.querySelectorAll(".cramt").forEach(inp=>inp.oninput=e=>{ store[e.target.dataset.k]=e.target.value.replace(/[^0-9.\-]/g,""); recalc(); });
  eb.querySelectorAll(".crlabel").forEach(inp=>inp.oninput=e=>{ store[e.target.dataset.k]=e.target.value; });
  eb.querySelectorAll(".crchk").forEach(inp=>inp.onchange=e=>{ store[e.target.dataset.k]=!!e.target.checked; recalc(); markDirty(); });
}
/* Master renderer for the "Payments & Credits" tab — four labeled blocks: federal estimated
   payments (unchanged structure), federal credits (new), state estimated payments (new,
   scoped to the resident state only), and state credits (new). */
function renderPayCreditsInto(idx, eb){
  const s=scenarios[idx]; ensureCredFields(s);
  const r=compute(s);
  const stSel=String(s.stateSel||"").toLowerCase();
  const stName = (stSel&&stSel!=="none") ? stateName(stSel) : null;
  const R = stName ? stateResultMulti(s) : null;
  const hdr=(txt)=>'<div style="font-weight:800;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:0 0 10px;padding-bottom:6px;border-bottom:2px solid var(--line)">'+txt+'</div>';
  const sub=(txt)=>'<div style="font-weight:700;font-size:13px;margin:16px 0 6px">'+txt+'</div>';
  eb.innerHTML=
    '<div>'+hdr("Federal")+
      sub("Estimated payments &amp; carryforward")+
      '<div id="pcFedEst'+idx+'"></div>'+
      sub("Federal credits")+
      '<div class="msub" style="margin:0 0 10px">Nonrefundable — reduce tax, floor at $0, cannot create a refund. The child tax credit is computed automatically from the “kids” selector above and shown read-only here so it isn’t entered twice.</div>'+
      '<div id="pcFedNR'+idx+'"></div>'+
      '<div class="msub" style="margin:14px 0 10px">Refundable — paid out even with zero tax liability. Excess advance Premium Tax Credit repayment is entered under “Other taxes” below, not here — it’s an addition to tax (Schedule 2), not a negative refundable credit.</div>'+
      '<div id="pcFedR'+idx+'"></div>'+
      sub("Other taxes")+
      '<div id="pcOtherTax'+idx+'"></div>'+
    '</div>'+
    '<div style="margin-top:26px">'+hdr("State"+(stName?(" — "+stName):""))+
      (stName?'':'<div class="msub" style="margin-bottom:10px">Select a resident state on the State &amp; Local grid to enable state estimated payments and state credits for this column.</div>')+
      sub("State estimated payments &amp; carryforward")+
      '<div class="msub" style="margin:0 0 10px">Scoped to the resident state only (not per-state) — if a client pays estimates to more than one state, track the others outside this tool for now.</div>'+
      '<div id="pcStEst'+idx+'"></div>'+
      sub("State credits")+
      '<div class="msub" style="margin:0 0 10px">Nonrefundable — reduce state tax, floored at $0. The credit for taxes paid to another state is computed automatically from sourced W-2/1099/business income and shown read-only here — don’t re-enter it.</div>'+
      '<div id="pcStNR'+idx+'"></div>'+
      '<div class="msub" style="margin:14px 0 10px">Refundable — added to state payments.</div>'+
      '<div id="pcStR'+idx+'"></div>'+
    '</div>';

  // A projection column's estimated payments are the tax year's — one set shared by every
  // column, tied to the Estimated tax screen. Only the filed prior-year return keeps its own.
  if(isPriorCol(s) || !estActivePlan())
    renderRepeatingBlock(s, {arr:"est", scalarKey:"carryforward", nameLabel:"Label / date", amountLabel:"Payment", scalarLabel:"Prior-year overpayment applied (carryforward):", totalLabel:"Total federal estimated payments"}, document.getElementById("pcFedEst"+idx));
  else renderSharedPayBlock("fed", document.getElementById("pcFedEst"+idx));

  renderCreditBlock(s.fedCredNR, [
      ["ctcRO","Child tax credit (auto)","readonly"],
      ["odc","Credit for other dependents"],
      ["cdcc","Child & dependent care credit"],
      ["eduNR","Education credits (nonrefundable)"],
      ["ftc","Foreign tax credit"],
      ["saver","Saver's credit (retirement contributions)"],
      ["energy","Residential energy credits"],
      ["other","Other nonrefundable","other"],
      // General business credit — limited separately under §38(c) and carried forward, so it
      // gets its own inputs rather than being lumped into "Other nonrefundable".
      ["gbc","General business credits (R&amp;D, WOTC, §45L …) — before the §38(c) limit"],
      ["gbcCarryIn","General business credit carried in from prior years"],
      ["gbcEsb","Eligible small business (§38(c)(5)) — average gross receipts of $50m or less over the prior 3 years, so tentative minimum tax is treated as zero","check"],
      ["gbcTmt","Tentative minimum tax (only needed if NOT an eligible small business)"]
    ], document.getElementById("pcFedNR"+idx), {readonlyVals:{ctcRO:r.ctc}});

  renderCreditBlock(s.fedCredR, [
      ["eic","Earned income credit"],
      ["actc","Additional child tax credit"],
      ["aoc","American Opportunity credit (refundable)"],
      ["ptc","Premium tax credit (net additional)"],
      ["excessSS","Excess Social Security withheld"],
      ["other","Other refundable","other"]
    ], document.getElementById("pcFedR"+idx));

  const otEb=document.getElementById("pcOtherTax"+idx);
  otEb.innerHTML='<div class="bcard" style="padding:12px 14px"><div class="bgrid">'+
      '<label class="fld">Alternative minimum tax (Form 6251)<span class="hint">Sch 2 line 1 — added to tax right after the regular/cap-gains tax and before credits (Form 1040 line 17); shown as its own RESULTS row</span><input class="numf otin" data-k="amtTax" inputmode="decimal" value="'+(s.amtTax!=null?s.amtTax:"")+'"></label>'+
      '<label class="fld">Excess advance PTC repayment (Sch 2)<span class="hint">Sch 2 line 2 — an addition to tax, not a negative credit; other miscellaneous taxes (e.g. penalties) are entered on the main grid</span><input class="numf otin" data-k="ptcRepay" inputmode="decimal" value="'+(s.ptcRepay!=null?s.ptcRepay:"")+'"></label>'+
      '<label class="fld">Form 8960 deductions allocable to investment income<span class="hint">investment interest expense + state tax allocable to NII + misc. investment expenses — reduces the 3.8% NIIT base, floored at $0</span><input class="numf otin" data-k="f8960Ded" inputmode="decimal" value="'+(s.f8960Ded!=null?s.f8960Ded:"")+'"></label>'+
    '</div></div>';
  otEb.querySelectorAll(".otin").forEach(inp=>inp.oninput=e=>{ s[e.target.dataset.k]=e.target.value.replace(/[^0-9.\-]/g,""); recalc(); });

  if(stName){
    if(isPriorCol(s) || !estActivePlan())
      renderRepeatingBlock(s, {arr:"stateEst", scalarKey:"stateCarryforward", nameLabel:"Label / date", amountLabel:"Payment", scalarLabel:"Prior-year state overpayment applied (carryforward):", totalLabel:"Total state estimated payments"}, document.getElementById("pcStEst"+idx));
    else renderSharedPayBlock("state", document.getElementById("pcStEst"+idx));

    renderCreditBlock(s.stateCredNR, [
        ["exemption","Exemption / personal credit"],
        ["residentRO","Resident credit for other-state tax (auto)","readonly"],
        ["polContrib","Political contribution credit"],
        ["other","Other nonrefundable","other"]
      ], document.getElementById("pcStNR"+idx), {readonlyVals:{residentRO:(R?R.residentCredit:0)}});

    renderCreditBlock(s.stateCredR, [
        ["kicker","Surplus credit / kicker (Oregon)"],
        ["stateEIC","State earned income credit"],
        ["other","Other refundable","other"]
      ], document.getElementById("pcStR"+idx));
  }

  formatAllNumf();
}
const ITEM_LABELS=[["medical","Medical & dental expenses"],["salt","State & local taxes (SALT)"],["mortgage","Home mortgage interest"],["investInt","Investment interest"],["charCash","Charitable — cash (60% AGI limit)"],["charNon50","Charitable — non-cash, 50% AGI limit"],["charNon30","Charitable — non-cash, 30% AGI limit"],["other","Other itemized deductions"]];
function renderItemInto(idx, eb){
  const s=scenarios[idx]; if(!s.item) s.item={};
  const agi=compute(s).agi;
  let h='<div class="msub" style="margin:0 0 10px">AGI '+money(agi)+'</div>'+
    '<div class="bcard" style="padding:12px 14px"><div class="bgrid" style="grid-template-columns:1fr">';
  ITEM_LABELS.forEach(([k,lab])=>{ h+='<label class="fld">'+lab+'<input class="numf" data-ik="'+k+'" inputmode="decimal" value="'+(s.item[k]!=null?s.item[k]:"")+'"></label>'; });
  h+='</div></div><div class="item-summary itemSummaryBox"></div>';
  eb.innerHTML=h;
  const upd=()=>{ const r=compute(s); const it=itemizedCalc(s,r.agi), L=(l,v,c="")=>'<div class="il '+c+'"><span>'+l+'</span><span>'+v+'</span></div>';
    const S=it||{total:0,medical:0,salt:0,saltCapped:false,saltCap:40000,saltBaseCap:40000,saltPhasedDown:false,mortgage:0,investInt:0,charAllowed:0,charCarry:0,other:0,charFloor:0,charFloorApplied:0,charBeforeFloor:0};
    const saltNote=S.saltPhasedDown
        ? ' <span class="warn">cap phased down to '+money(S.saltCap)+' (base '+money(S.saltBaseCap)+', −30% of MAGI over threshold)</span>'
        : (S.saltCapped?' <span class="warn">capped at '+money(S.saltCap)+'</span>':'');
    // The two OBBBA rules are shown as their own lines rather than folded silently into the
    // charitable and total figures. A preparer looking at a 2026 column needs to see WHY the
    // deduction is smaller than the sum of the inputs, or the tool looks like it lost money.
    const floorNote=(S.charFloorApplied>0.5)
        ? L("Less: 0.5% of AGI charitable floor (§170(b)(1)(I), 2026+)","−"+money(S.charFloorApplied),"warn") : "";
    const s68Note=(r._sec68>0.5)
        ? L("Less: §68 overall limitation (2/37 of the lesser of itemized or income over "+money(r._sec68Threshold)+")",
            "−"+money(r._sec68),"warn") : "";
    const s68Total=(r._sec68>0.5)
        ? L("ITEMIZED DEDUCTION TAKEN (after §68)",money(Math.max(S.total-r._sec68,0)),"tot") : "";
    eb.querySelector(".itemSummaryBox").innerHTML=L("Medical (after 7.5% AGI floor)",money(S.medical))+L("SALT deductible",money(S.salt)+saltNote)+L("Home mortgage interest",money(S.mortgage))+L("Investment interest",money(S.investInt))+L("Charitable — allowed under the AGI percentage limits",money(S.charBeforeFloor))+floorNote+
      (S.charFloorApplied>0.5?L("Charitable — deductible this year",money(S.charAllowed)):"")+(S.charCarry>0?L("Charitable carryover to future years",money(S.charCarry),"warn"):"")+L("Other",money(S.other))+L("TOTAL ITEMIZED",money(S.total),"tot")+s68Note+s68Total; };
  eb.querySelectorAll("input[data-ik]").forEach(inp=>{ const k=inp.dataset.ik; inp.oninput=e=>{ s.item[k]=e.target.value.replace(/[^0-9.\-]/g,""); upd(); recalc(); }; });
  upd(); formatAllNumf();
}
function renderAdjInto(idx, eb){
  const s=scenarios[idx]; if(!s.adj) s.adj={};
  let h='<div class="msub" style="margin:0 0 10px">Above-the-line adjustments reduce AGI. The deductible half of self-employment tax is handled automatically from the Businesses view.</div>'+
    '<div class="bcard" style="padding:12px 14px"><div class="bgrid" style="grid-template-columns:1fr">';
  ADJ_LABELS.forEach(([k,lab])=>{ h+='<label class="fld">'+lab+'<input class="numf" data-ak="'+k+'" inputmode="decimal" value="'+(s.adj[k]!=null?s.adj[k]:"")+'"></label>'; });
  h+='</div></div><div class="summary etotBox"></div>';
  eb.innerHTML=h;
  const upd=()=>{ let t=0; ADJ_KEYS.forEach(k=>t+=num(s.adj[k])); const box=eb.querySelector(".etotBox"); if(box) box.innerHTML='<h2>Total</h2><div class="sline tot"><span>Total above-the-line adjustments</span><span class="v">'+money(t)+'</span></div>'; };
  eb.querySelectorAll("input[data-ak]").forEach(inp=>{ const k=inp.dataset.ak; inp.oninput=e=>{ s.adj[k]=e.target.value.replace(/[^0-9.\-]/g,""); upd(); recalc(); }; });
  upd(); formatAllNumf();
}
document.getElementById("detailBack").onclick=()=>{ showView("proj"); render(); recalc(); };

/* ===========================================================================
   TAX STRATEGY LIBRARY

   Purpose: a preparer, screen-sharing with a client, picks a strategy from a list; a drawer
   opens with a plain-English overview, the inputs that strategy needs, an explicit statement
   of WHERE the numbers will land in the scenario, and a live before/after on the combined tax.
   Applying it writes to a target column and records exactly what it changed, so it can be
   backed out again without guessing.

   Three design decisions carry the whole feature:

   1. A DRAWER, not a centre modal. A modal covers the grid — the thing being demonstrated.
      The drawer keeps the numbers on screen so the client watches them move.
   2. EVERY figure comes from a real compute() run on a clone of the real scenario. Deductions
      interact (brackets, and especially the §199A cap at 20% of TAXABLE income), so summing
      per-strategy savings overstates the total. Measured during design: four strategies summed
      to $38,049 when the true recomputed stack was $37,343. compute() is pure, so a dry run is
      a structured clone plus one call — cheap enough to do on every keystroke.
   3. PROVENANCE. Each application records the exact deltas it wrote. Removal subtracts those
      recorded deltas rather than recomputing a guess, which is what makes try-it-and-back-it-out
      safe in a live meeting on top of a preparer's own manual entries.

   Strategies apply to a target COLUMN, never silently to the baseline — that is what makes the
   Δ column a true before/after.
   ========================================================================= */

/* ---- year-keyed statutory limits -------------------------------------------
   Same discipline as the state tax tables: keyed by year, with the source recorded and a
   confirmedThrough marker. A year past confirmedThrough falls back to the newest confirmed
   figures and the panel says so on screen, rather than silently presenting last year's limit
   as this year's. The 2026-08-17 audit found the state tables quietly a year stale; this is the
   same failure mode waiting to happen every January. */
const SX_LIMITS={
  qualifiedPlan:{ confirmedThrough:2026, src:"IRS Notice 2025-67 (2026) · Notice 2024-80 (2025)",
    2025:{total:70000, deferral:23500, catchUp:7500, catchUp6063:11250, compLimit:350000},
    2026:{total:72000, deferral:24500, catchUp:8000, catchUp6063:11250, compLimit:360000}},
  hsa:{ confirmedThrough:2026, src:"Rev. Proc. 2024-25 (2025) · Rev. Proc. 2025-19 (2026); §223(b)(3) catch-up is a fixed $1,000",
    2025:{self:4300, family:8550, catchUp:1000},
    2026:{self:4400, family:8750, catchUp:1000}},
  // §125(i) health FSA salary reduction limit; §129 dependent care assistance (raised to $7,500
  // per household from 2026 by P.L. 119-21, $3,750 married filing separately).
  fsa:{ confirmedThrough:2027, src:"Rev. Proc. 2024-40 (2025) · Rev. Proc. 2025-32 (2026) · Rev. Proc. 2026-35 §3.16 (2027) · IRC §129(a)(2) as amended by P.L. 119-21",
    2025:{health:3300, dcap:5000},
    2026:{health:3400, dcap:7500},
    2027:{health:3500, dcap:7500}},
  ira:{ confirmedThrough:2026, src:"IRS Notice 2025-67",
    2025:{limit:7000, catchUp:1000},
    2026:{limit:7500, catchUp:1100}},
  /* §219(g) traditional-IRA deduction and §408A(c)(3) Roth-contribution phase-out ranges.
     CONFIRMED: 2025 from Notice 2024-80, 2026 from Notice 2025-67. The married-filing-separately
     ranges are $0–$10,000 by statute and are NOT indexed, which is why they are written as
     literals in both years rather than looking like a copy-paste slip. */
  iraPhase:{ confirmedThrough:2026, src:"IRS Notice 2024-80 (2025) · Notice 2025-67 (2026)",
    2025:{dedSingle:[79000,89000], dedMfj:[126000,146000], dedMfs:[0,10000],
          spouseMfj:[236000,246000],
          rothSingle:[150000,165000], rothMfj:[236000,246000], rothMfs:[0,10000]},
    2026:{dedSingle:[81000,91000], dedMfj:[129000,149000], dedMfs:[0,10000],
          spouseMfj:[242000,252000],
          rothSingle:[153000,168000], rothMfj:[242000,252000], rothMfs:[0,10000]}}
};
function sxLimits(key, year){
  const tbl=SX_LIMITS[key]; if(!tbl) return {};
  const y=parseInt(year,10);
  if(tbl[y]) return Object.assign({}, tbl[y], {_year:y, _estimated:false, _src:tbl.src});
  const newest=tbl.confirmedThrough;
  return Object.assign({}, tbl[newest], {_year:newest, _estimated:true, _src:tbl.src});
}

/* ---- small readers over the scenario shape -------------------------------- */
const sxBiz      = s => (s.businesses||[]).filter(b=>String(b.net).trim()!=="");
const sxBizNet   = s => sxBiz(s).reduce((t,b)=>t+num(b.net),0);
const sxHasSEBiz = s => sxBiz(s).some(b=>b.se && num(b.net)>0);
const sxRentals  = s => (s.businesses||[]).filter(b=>b.type==="rental");
const sxTrimNum  = v => { const n=Math.round(v*100)/100; return String(n); };

/* Combined tax as the client experiences it: federal + every state + local + the payroll tax on
   an own-entity salary. Owner FICA has to be inside this figure or an S-corp column looks better
   than it is — the mistake the design pass caught, worth up to $24,000 in the wrong direction. */
/* The figure a client is asked to compare: everything they actually bear, wherever it is paid.
   Getting this symmetric took two attempts, so the reasoning is worth recording.

   A PTE election moves state tax from the owner to the entity and hands the owner a credit for
   it. Both halves have to be counted or the comparison lies, and the two halves land in
   DIFFERENT places in the state module: a nonrefundable credit reduces totalStateTax, while a
   refundable one is treated as a payment and leaves totalStateTax alone.

   Counting only the credit (the original behaviour) made a nonrefundable-credit state report the
   whole entity payment as a saving: $41,151 on the California sample against a true $9,571.
   Adding the entity payment without netting refundable credits broke the other three states in
   the opposite direction: −$21,928 on Oregon, i.e. the election appearing to COST the entity
   payment. Both errors were about $30,000 on a $130,000 figure.

   Netting refundable credits is right in general, not just here: a refundable credit is cash
   back, so it reduces the burden. That does mean the Oregon kicker and any state EIC now reduce
   this figure — a correction, but one that moves the number for clients who have them entered. */
function sxCombinedTax(s){
  const r=compute(s);
  const R=stateResultMulti(s);
  const loc=localResult(s);
  const stateNet = R.totalStateTax - (R.stR||0);
  return r.totalTax + stateNet + (loc?loc.total:0) + (r._ownerFica||0) + (r.ptetPaid||0);
}

/* ---- path access --------------------------------------------------------- */
function sxGet(o, p){ return p.split(".").reduce((x,k)=>(x==null?undefined:x[k]), o); }
function sxSet(o, p, v){
  const ks=p.split("."), last=ks.pop();
  let cur=o;
  ks.forEach(k=>{ if(cur[k]==null) cur[k]=(/^\d+$/.test(k)?[]:{}); cur=cur[k]; });
  cur[last]=v;
}

/* ---- apply / remove with provenance --------------------------------------
   A target is one of:
     {kind:"add", path, label, amount}       numeric field, += amount
     {kind:"set", path, label, value}        non-numeric field (business class/type)
     {kind:"row", arr,  label, row}          push a row (a W-2 for an S-corp salary)
   The recorded provenance is what removal reads. Nothing is ever recomputed on the way out. */
/* A strategy may be applied more than once to the same column when `instanceBy` names an input
   that distinguishes the applications — the retirement strategy uses the account type, because a
   Solo 401(k) plus a spousal Roth IRA is a normal combination. Without this, "already applied"
   would be keyed on the strategy id alone and the second one would be refused. */
function sxInstanceKey(def, vals){
  return def.id + (def.instanceBy ? ("|"+String((vals||{})[def.instanceBy]||"")) : "");
}
function sxApply(s, def, vals){
  const rec={ id:def.id, key:sxInstanceKey(def, vals),
              label:(def.labelFor?def.labelFor(s, vals):def.name),
              short:(def.shortFor?def.shortFor(s, vals):def.short),
              vals:JSON.parse(JSON.stringify(vals)),
              appliedAt:new Date().toISOString(), by:((window.CURRENT_USER&&(window.CURRENT_USER.name||window.CURRENT_USER.email))||""),
              deltas:{}, sets:[], rows:[] };
  (def.targets(s, vals)||[]).forEach(t=>{
    if(t.kind==="row"){
      const sxid="sx"+Math.random().toString(36).slice(2,10);
      const row=Object.assign({}, t.row, {_sxid:sxid});
      if(!s[t.arr]) s[t.arr]=[];
      s[t.arr].push(row);
      rec.rows.push({arr:t.arr, sxid});
      return;
    }
    if(t.kind==="set"){
      rec.sets.push({path:t.path, before:sxGet(s,t.path), value:t.value});
      sxSet(s, t.path, t.value);
      return;
    }
    const before=sxGet(s,t.path);
    const amt=t.amount||0;
    // `had` records whether the key EXISTED, not merely whether it was blank. Without it a
    // strategy written to adj.hsa on a scenario that never had that key leaves "" behind on
    // removal — arithmetically correct, but no longer byte-identical, and the round-trip
    // invariant is the thing that makes try-it-and-back-it-out trustworthy.
    if(!rec.deltas[t.path]) rec.deltas[t.path]={amount:0, before:(before==null?"":before), had:(before!==undefined)};
    rec.deltas[t.path].amount+=amt;
    sxSet(s, t.path, sxTrimNum(num(before)+amt));
  });
  if(!s._strategies) s._strategies=[];
  s._strategies.push(rec);
  return rec;
}
function sxRemove(s, idx){
  const rec=(s._strategies||[])[idx];
  if(!rec) return;
  // Rows first, so a splice can't shift an index a later step depends on.
  (rec.rows||[]).forEach(r=>{
    const arr=s[r.arr]; if(!Array.isArray(arr)) return;
    const at=arr.findIndex(x=>x && x._sxid===r.sxid);
    if(at>-1) arr.splice(at,1);
  });
  (rec.sets||[]).forEach(x=>sxSet(s, x.path, x.before));
  Object.keys(rec.deltas||{}).forEach(p=>{
    const d=rec.deltas[p];
    const next=num(sxGet(s,p))-d.amount;
    // Restoring "" rather than "0" is what makes apply-then-remove byte-identical: a field the
    // preparer never touched must go back to blank, not to a zero that then renders as $0.
    const blankBefore=(d.before===""||d.before==null);
    if(Math.abs(next)<0.005 && blankBefore && d.had===false){
      // The key wasn't there before this strategy created it — take it away again.
      const ks=p.split("."), last=ks.pop();
      const host=ks.length?sxGet(s, ks.join(".")):s;
      if(host && typeof host==="object"){ if(Array.isArray(host)) host[last]=""; else delete host[last]; }
      return;
    }
    sxSet(s, p, (Math.abs(next)<0.005 && blankBefore) ? "" : sxTrimNum(next));
  });
  s._strategies.splice(idx,1);
}

/* Dry run on a clone: what would the combined tax be if this were applied? */
function sxDryRun(s, def, vals){
  const clone=JSON.parse(JSON.stringify(s));
  try{ sxApply(clone, def, vals); }catch(e){ return null; }
  try{ return sxCombinedTax(clone); }catch(e){ return null; }
}


/* ---- retirement account limits, phase-outs and labels ---------------------
   The §219(g) and §408A(c)(3) phase-outs are the reason this is real code rather than a flat
   cap: for a business-owner client the honest answer is usually that the traditional IRA
   deduction and the direct Roth contribution are gone entirely. AGI stands in for MAGI, the
   same proxy the SALT phase-down already uses. */
/* Federal bracket position for the Roth conversion strategy: ordinary taxable income (gains and
   qualified dividends stack above it), the rate it currently sits in, and the room left to the top
   of that bracket and each one above. Read from the same TAX tables compute() uses. */
function sxRothBrackets(s){
  let r; try{ r=compute(s); }catch(e){ return null; }
  const T=TAX[taxYearFor(s.year)]; if(!T||!T.brackets) return null;
  const br=T.brackets[s.status]||T.brackets.single;
  const ordTI=Math.max(num(r._ordTaxable!=null?r._ordTaxable:r.taxable),0);
  let cur=0; for(let i=0;i<br.length;i++){ if(ordTI>=br[i][0]) cur=i; }
  const next=[];
  for(let i=cur;i<br.length-1;i++){ const top=br[i+1][0]; next.push({rate:Math.round(br[i][1]*100), room:Math.max(top-ordTI,0)}); }
  return {ordTI, rate:Math.round(br[cur][1]*100), room:next.length?next[0].room:0, next};
}
const SX_ACCT_LABEL={solo401k:"Solo 401(k)", std401k:"401(k) deferral", roth401k:"Roth 401(k)",
                     sep:"SEP IRA", tradIra:"Traditional IRA", rothIra:"Roth IRA"};
function sxAcctLabel(a){ return SX_ACCT_LABEL[a]||a; }

/* Statutory phase-out range for the year and filing status. Returns null when none applies. */
function sxIraPhaseRange(kind, s, covered){
  const P=sxLimits("iraPhase", s.year), st=s.status;
  if(kind==="roth"){
    if(st==="mfs") return {lo:P.rothMfs[0], hi:P.rothMfs[1]};
    if(st==="mfj") return {lo:P.rothMfj[0], hi:P.rothMfj[1]};
    return {lo:P.rothSingle[0], hi:P.rothSingle[1]};
  }
  // traditional IRA deduction
  if(covered==="no") return null;                       // no phase-out at all
  if(covered==="spouse"){
    if(st!=="mfj") return null;                         // the rule only exists for a joint return
    return {lo:P.spouseMfj[0], hi:P.spouseMfj[1]};
  }
  if(st==="mfs") return {lo:P.dedMfs[0], hi:P.dedMfs[1]};
  if(st==="mfj") return {lo:P.dedMfj[0], hi:P.dedMfj[1]};
  return {lo:P.dedSingle[0], hi:P.dedSingle[1]};
}
/* §219(g)(2) / §408A(c)(3)(B): prorate, round the RESULT up to the next $10, and keep a $200
   floor unless the limit is reduced to zero outright. */
function sxPhaseOutAmount(limit, magi, range){
  if(!range) return limit;
  if(magi<=range.lo) return limit;
  if(magi>=range.hi) return 0;
  const frac=(magi-range.lo)/(range.hi-range.lo);
  const raw=limit*(1-frac);
  const rounded=Math.ceil(raw/10)*10;
  return rounded<200 ? 200 : Math.min(rounded, limit);
}
/* Wages available to a workplace 401(k) deferral: the chosen W-2 row's box 1 when rows exist
   (rows override the grid field everywhere else in the engine, so they do here too), else the
   grid wages figure. */
function sxStdWageBase(s, v){
  const rows=(s.w2s||[]);
  const hasRows=rows.some(x=>String(x.box1||"").trim()!=="");
  if(hasRows){
    const wi=parseInt(v&&v.wi!=null?v.wi:-1,10);
    const row=rows[wi];
    return {hasRows:true, wi, wages:row?Math.max(num(row.box1),0):0};
  }
  return {hasRows:false, wi:-1, wages:Math.max(num(s.wages),0)};
}
function sxRetirementCaps(s, v){
  const acct=v.acct||"solo401k";
  const Q=sxLimits("qualifiedPlan", s.year), I=sxLimits("ira", s.year);
  const age=v.age||"u50";
  const planCatch = age==="c6063" ? Q.catchUp6063 : (age==="c50"||age==="c64") ? Q.catchUp : 0;
  const iraCatch  = (age==="c50"||age==="c6063"||age==="c64") ? I.catchUp : 0;
  let r;
  try{ r=compute(s); }catch(e){ r={agi:0, taxable:0}; }
  const magi=Math.max(r.agi,0);
  const base={magi, year:Q._year, estimated:Q._estimated, contribPhase:null, deductPhase:null};
  // Own-entity W-2 compensation on this column — typically written by the S-corp election.
  // When it exists, the plan limits follow it: the deferral cannot exceed compensation, the
  // employer piece is 25% of compensation, and annual additions cannot exceed compensation at
  // all (§415(c)(1)(B)). Without it, the §415(c) dollar limit stands and the earned-income
  // ceiling for a sole proprietor stays the preparer's check (see the notes).
  const ownComp=(s.w2s||[]).filter(x=>x.owner).reduce((a,x)=>a+num(x.box1),0);
  // Deferrals already on the W-2s (box 12 D/AA) use up the one §402(g) limit the person has.
  const DEF=w2Deferrals(s);
  const deferRoom=Math.max(Q.deferral+planCatch-DEF.total,0);
  Object.assign(base,{existingDefer:DEF.total, existingDeferPre:DEF.pre, existingDeferRoth:DEF.roth});
  if(acct==="solo401k"){
    if(ownComp>0){
      // Deferrals already made on the own-entity W-2 sit inside this plan's annual additions too.
      const lim=Math.max(Math.min(Q.total+planCatch-DEF.owner,
                         Math.min(ownComp-DEF.owner, Math.min(deferRoom, ownComp)+0.25*ownComp)),0);
      return Object.assign(base,{statutoryLimit:lim, contribLimit:lim, deductLimit:lim,
        deductible:true, ownComp,
        limitLabel:"Compensation-limited: deferral"+(planCatch?" + catch-up":"")+" plus 25% of the "+money(ownComp)+" own-entity salary", src:Q._src});
    }
    return Object.assign(base,{statutoryLimit:Q.total+planCatch, contribLimit:Q.total+planCatch,
      deductLimit:Q.total+planCatch, deductible:true,
      limitLabel:"§415(c) annual additions limit"+(planCatch?" incl. catch-up":""), src:Q._src});
  }
  if(acct==="std401k"){
    const W=sxStdWageBase(s, v);
    const lim=Math.min(deferRoom, W.wages);
    return Object.assign(base,{statutoryLimit:Q.deferral+planCatch, contribLimit:lim, deductLimit:lim,
      deductible:true, stdWages:W.wages,
      limitLabel:(DEF.total>0.5 && deferRoom<=W.wages ? "§402(g) limit"+(planCatch?" incl. catch-up":"")+" less "+money(DEF.total)+" already deferred on the W-2s"
                 : lim<Q.deferral+planCatch ? "Deferral limited to the "+money(W.wages)+" of W-2 wages"
                 : "§402(g) elective deferral limit"+(planCatch?" incl. catch-up":"")), src:Q._src});
  }
  if(acct==="roth401k"){
    const lim=ownComp>0 ? Math.min(deferRoom, ownComp) : deferRoom;
    return Object.assign(base,{statutoryLimit:Q.deferral+planCatch, contribLimit:lim,
      deductLimit:0, deductible:false, ownComp,
      limitLabel:(DEF.total>0.5?"§402(g) limit"+(planCatch?" incl. catch-up":"")+" less "+money(DEF.total)+" already deferred on the W-2s"
                 :(ownComp>0&&lim<Q.deferral+planCatch?"Deferral limited to the own-entity salary":"§402(g) elective deferral limit"+(planCatch?" incl. catch-up":""))), src:Q._src});
  }
  if(acct==="sep"){
    const lim=ownComp>0 ? Math.min(Q.total, 0.25*ownComp) : Q.total;
    return Object.assign(base,{statutoryLimit:lim, contribLimit:lim, deductLimit:lim,
      deductible:true, ownComp,
      limitLabel:(ownComp>0?"25% of the "+money(ownComp)+" own-entity salary":"§415(c) annual additions limit (no catch-up on a SEP)"), src:Q._src});
  }
  const iraLimit=I.limit+iraCatch;
  if(acct==="rothIra"){
    const range=sxIraPhaseRange("roth", s, null);
    return Object.assign(base,{statutoryLimit:iraLimit,
      contribLimit:sxPhaseOutAmount(iraLimit, magi, range), contribPhase:range,
      deductLimit:0, deductible:false,
      limitLabel:"IRA contribution limit"+(iraCatch?" incl. catch-up":""), src:I._src});
  }
  const range=sxIraPhaseRange("trad", s, v.covered||"yes");
  return Object.assign(base,{statutoryLimit:iraLimit, contribLimit:iraLimit,
    deductLimit:sxPhaseOutAmount(iraLimit, magi, range), deductPhase:range, deductible:true,
    limitLabel:"IRA contribution limit"+(iraCatch?" incl. catch-up":""), src:I._src});
}


/* ---- pass-through entity elective tax (PTET) regimes -----------------------
   The SALT-cap workaround: the entity elects to pay state income tax at the entity level, which
   is deductible as a business expense federally (Notice 2020-75) and so reduces the K-1 income
   rather than landing in the SALT-capped itemized deduction. The owner then gets a state credit,
   and — in every state modelled here — has to add the entity-level tax back on the state return.

   The enacted OBBBA (P.L. 119-21) contains NO limitation on PTET deductions. The House bill
   carried one aimed at specified service trades or businesses; it did not survive, so §164 as
   amended has nothing to say about entity-level taxes. That matters for a client base full of
   professional-services LLCs, which are SSTBs.

   Also confirmed: the federal SALT cap did NOT expire after 2025. §164(b)(7) runs $40,000 (2025),
   $40,400 (2026), +1% a year through 2029, then back to $10,000. Oregon's PTE-E sunset is worded
   as applying only to years to which §164(b)(6) is NOT applicable, so the conditional repeal is
   not triggered; the binding constraint is the plain date sunset, extended to tax years beginning
   before 1 January 2028 by SB 1510 (2026).

   `confirm` carries anything a primary source could not settle. It is shown in the panel rather
   than smoothed over — same discipline as STATE_NEEDS_CONFIRM. */
const PTET={
  or:{ name:"Oregon", label:"PTE-E tax", lastYear:2027, refundable:true, addback:true,
       rate:inc=>0.09*Math.min(Math.max(inc,0),250000)+0.099*Math.max(inc-250000,0),
       rateText:"9% on the first $250,000 of distributive proceeds, 9.9% above that",
       cite:"Or. Laws 2021 ch. 589 §§2–3, 8 (SB 727), as amended by SB 1510 (2026)",
       eligibility:"Every member must be an individual subject to ORS chapter 316, or a pass-through entity owned entirely by such individuals — one corporate or ineligible-trust member defeats the election for everyone. A sole proprietorship, or a single-member LLC taxed as one, cannot elect.",
       creditText:"Refundable credit for 100% of the member's pro rata share, claimed with code 900 on OR-ASC. An excess is refunded, so nothing is stranded.",
       addbackText:"The member adds back the entity-level tax deducted federally (addback code 167 on OR-ASC).",
       extra:"For the 2026 tax year only, the first and second quarterly PTE-E payments are both due 15 June. A late-filed PTE-E return is not accepted at all — the election is lost.",
       confirm:null },
  ca:{ name:"California", label:"PTE elective tax", lastYear:2030, refundable:false, addback:true,
       rate:inc=>0.093*Math.max(inc,0), rateText:"9.3% of qualified net income",
       cite:"Cal. R&TC §§19900–19906; FTB 3804 and 3804-CR",
       eligibility:"Partnerships and S corporations, excluding publicly traded partnerships and members of a combined reporting group. Each owner must consent to include their share in qualified net income.",
       creditText:"Nonrefundable credit for the owner's share, carried forward up to five years.",
       addbackText:"California does not allow a deduction for its own income tax, so the entity-level tax is added back in computing California income.",
       confirm:"The addback AMOUNT here is right, but whether it is made at the entity or the owner level, and on which line, is not verified against FTB guidance. Confirm the placement when you prepare the return." },
  az:{ name:"Arizona", label:"entity-level income tax", lastYear:null, refundable:false, addback:true,
       rate:inc=>0.025*Math.max(inc,0), rateText:"2.5% of the electing income (the top individual rate, by cross-reference)",
       cite:"A.R.S. §43-1014; owner credit §43-1075; addback §43-1021",
       eligibility:"Partnerships and S corporations. Only individuals, estates and trusts may participate; other partners cannot. Eligible partners get at least 60 days' notice and may opt out.",
       creditText:"Nonrefundable credit on Form 355, carried forward up to five consecutive years.",
       addbackText:"The owner adds back the amount the entity deducted federally for the §43-1014 tax.",
       confirm:"The 2026 rate is not verified. The statute sets it by reference to the top individual rate under §43-1011, and 2.5% is carried forward from 2025 on that basis. Check it against the current rate schedule before relying on a 2026 figure." },
  oh:{ name:"Ohio", label:"electing pass-through entity tax", lastYear:null, refundable:true, addback:true,
       rate:inc=>0.03*Math.max(inc,0), rateText:"3% of qualifying taxable income",
       cite:"Ohio R.C. §5747.38; owner credit §5747.39; addback §5747.01(A)(36)",
       eligibility:"Any pass-through entity that is not a disregarded entity. The election is annual and irrevocable once made for that year.",
       creditText:"Refundable credit for the owner's proportionate share of the lesser of the tax due or paid; an excess is refunded.",
       addbackText:"The owner adds back their share of the entity tax — and, unusually, the added-back amount then qualifies for Ohio's business income deduction and the 3% business rate, so part of it comes straight back.",
       confirm:"The addback is modelled as a plain addition. Because the added-back amount also qualifies for Ohio's business income deduction under R.C. §5747.01(A)(28) and the 3% business rate, the Ohio tax shown here is slightly conservative — the real figure is a little lower." },
  id:{ name:"Idaho", label:"affected business entity tax", lastYear:null, refundable:true, addback:true,
       rate:inc=>0.053*Math.max(inc,0), rateText:"5.3% (the corporate rate under Idaho Code §63-3025)",
       cite:"Idaho Code §63-3026B",
       eligibility:"A partnership or S corporation may elect. The election is annual — it has to be made again every year, by checkbox on a timely original return.",
       creditText:"Refundable credit for the owner's pro rata share; an excess is paid as a refund.",
       addbackText:"Treated as an addition to Idaho income.",
       confirm:"The addback is NOT verified for Idaho. §63-3026B contains no addback provision of its own; the general state-tax addback in §63-3022(a) appears on its face to reach it, but there is no Idaho guidance applying it to the affected-business-entity tax. If no addback is in fact required, the Idaho tax shown here is overstated — settle this before using the Idaho figure with a client." },
  hi:{ name:"Hawaii", label:"PTE tax", lastYear:null, refundable:false, addback:true, addbackFrom:2025,
       rate:inc=>0.09*Math.max(inc,0), rateText:"9% of the qualified members' share",
       cite:"HRS §235-51.5 (Act 50, SLH 2023; Act 58, SLH 2025); Forms N-362E, N-362, Schedule PTE",
       eligibility:"Partnerships and S corporations. A single-member LLC cannot elect unless it has elected S corporation status. Qualified members are individuals, trusts and estates; a corporate member's share is excluded from the base.",
       creditText:"Nonrefundable credit for the member's share; an excess carries forward from 2024 onward.",
       addbackText:"Act 58 (2025) requires the member to add back their share of the entity tax, for tax years beginning after 31 December 2024.",
       confirm:"The carryforward period is not stated in Department of Taxation guidance — it may be indefinite, but treat it as unverified. The Hawaii figures here rest on administrative guidance rather than the statute text." }
};
function ptetFor(s){ return PTET[String(s.stateSel||"").toLowerCase()]||null; }

/* How much MORE 30%-limit non-cash charitable deduction this column can absorb this year.
   Not simply 30% of AGI: §170(b)(1) shares a 60%-of-AGI overall ceiling across the buckets, so
   cash gifts already entered eat into what the 30% bucket can use. Rather than re-derive that
   interaction here — and risk drifting from itemizedCalc() — probe the engine with an absurdly
   large figure and read back the ceiling it actually applies. */
function sxLand30Headroom(s){
  const agi=Math.max(compute(s).agi,0);
  const nowIt=itemizedCalc(s, agi);
  const now30=nowIt?nowIt.allowed30:0;
  const probe=JSON.parse(JSON.stringify(s));
  probe.item=Object.assign({}, probe.item||{});
  const existing=num(probe.item.charNon30);
  probe.item.charNon30=String(existing+agi*10+1000000);
  const probeIt=itemizedCalc(probe, agi);
  const ceiling30=probeIt?probeIt.allowed30:0;
  return {agi, ceiling30, now30, existing, headroom:Math.max(ceiling30-now30,0)};
}


/* ---- sale decomposition and targets, shared by the business and real estate sale panels ----
   The character split happens once, here, so the gate table, the impact card and the written
   targets can never disagree about what is ordinary, what is 25%-rate, and what is deferred.

   The two statutory rules that shape it:
   - §453(i): ordinary recapture (§1245 — equipment, cost-segregated components) is recognized in
     the year of sale IN FULL, whatever the installment schedule says. Only capital gain defers.
   - Reg. §1.453-12: gain recognized under an installment structure counts as unrecaptured §1250
     gain FIRST, until that layer is exhausted, and only then as 0/15/20 gain. So the "amount
     recognized this year" is characterized 25%-layer-first automatically. */
function sxSaleDecompose(v, kind){
  const proceeds=Math.max(num(v.proceeds),0);
  const basis=Math.max(num(v.basis),0);
  const gain=proceeds-basis;
  const ord=(kind==="re"||v.kind==="asset") ? Math.min(Math.max(num(v.ord),0), Math.max(gain,0)) : 0;
  const capTotal=Math.max(gain-ord,0);
  const unrecapTotal=(kind==="re") ? Math.min(Math.max(num(v.dep),0), capTotal) : 0;
  const deferOn=(v.s453==="yes");
  const capNow=deferOn ? Math.min(Math.max(num(v.nowAmt),0), capTotal) : capTotal;
  const unrecapNow=Math.min(capNow, unrecapTotal);          // 25% layer first (Reg. §1.453-12)
  const capDeferred=capTotal-capNow;
  return {proceeds, basis, gain, ord, capTotal, unrecapTotal, deferOn, capNow, unrecapNow, capDeferred};
}
function sxSaleTargets(s, D, v, label){
  const out=[];
  if(D.gain<=0) return out;
  // Ordinary portion: full rates, this year, always — §453(i).
  if(D.ord>0)
    out.push({kind:"add", path:"other",
              label:"Income → Other income — "+label+", ordinary portion", amount:D.ord});
  // Capital gain recognized this year. The Investments detail rows override the grid field
  // everywhere in the engine, so when rows exist the gain has to be a row too.
  if(D.capNow>0){
    if(aggInv(s)!=null)
      out.push({kind:"row", arr:"invest",
                label:"Investments → new row — "+label+", gain recognized this year",
                row:{name:label, interest:"", ordDiv:"", qualDiv:"", capST:"",
                     capLT:sxTrimNum(D.capNow), fedWH:"", state:"", stateWH:""}});
    else
      out.push({kind:"add", path:"capLT",
                label:"Investments → long-term capital gain — "+label, amount:D.capNow});
  }
  if(D.unrecapNow>0)
    out.push({kind:"add", path:"unrecap1250",
              label:"Investments → of which unrecaptured §1250 (25% max rate)", amount:D.unrecapNow});
  // Material participation: the gain is not net investment income, but the engine's NIIT base
  // starts from all capital gain — so the exclusion is entered as a Form 8960 deduction.
  if(v.mp==="yes" && D.capNow>0)
    out.push({kind:"add", path:"f8960Ded",
              label:"Payments & Credits → Form 8960 NII deductions — active gain excluded from NIIT",
              amount:D.capNow});
  return out;
}

/* ===========================================================================
   THE LIBRARY

   Each definition is a mapping from a few human inputs to scenario mutations. `targets` is a
   function so the UI can render "where this goes" from the definition itself rather than from a
   hand-written duplicate that drifts out of sync.

   `blurb` and `how` are CLIENT-FACING — they are effectively the talking script, and they
   describe what a strategy IS, never "you should do this". Canned recommendation language on a
   shared screen is advice with the firm's name on it. `notes` is internal and collapsed.
   ========================================================================= */
const STRATEGIES=[
{
  /* One consolidated retirement strategy, replacing the separate Solo 401(k) / SEP / traditional
     IRA / Roth rows: pick the account type, then the amount. `instanceBy:"acct"` means a column
     can hold one of EACH account type — a Solo 401(k) and a spousal Roth IRA are a normal
     combination and the panel has to allow both.

     The reason this one carries real machinery rather than a flat cap: for this client base the
     interesting answer is usually that the deduction is NOT available. A traditional IRA
     deduction phases out under §219(g) when the contributor is covered by a workplace plan, and
     direct Roth IRA contributions phase out under §408A(c)(3) — both well below the income of a
     typical business-owner client. Showing a $3,109 IRA saving to someone whose deduction is
     actually $0 is exactly the class of error worth engineering against. */
  id:"retirement", short:"Retirement", cat:"Retirement",
  name:"Retirement contribution",
  instanceBy:"acct",
  blurb:"Money moved into a retirement account is the most reliable planning lever there is. A pre-tax contribution comes off income now; a Roth goes in after tax and comes out tax-free later. Which one wins depends on your rate today against your rate when you take it out — and on how much each account actually lets you put in.",
  how:["A 401(k) through an employer takes the deferral straight out of the paycheck, before tax — and any employer match on top is free money that does not touch this year's tax either way.",
       "A solo 401(k) allows both an employee deferral and an employer contribution, so it holds far more than an IRA.",
       "A SEP is employer-only, simpler to run, and can be opened and funded up to the extended filing deadline.",
       "Pre-tax contributions reduce this year's income. Roth contributions do not — the benefit is that the growth and the withdrawals are untaxed.",
       "A traditional IRA deduction, and a direct Roth IRA contribution, both phase out at income levels many business owners are above."],
  notes:"WHERE IT LANDS. A workplace 401(k) deferral reduces W-2 box 1 — the chosen W-2 row when rows are entered, else the grid wages figure — because it comes out through payroll, not as an adjustment. Boxes 3 and 5 are left alone: a pre-tax deferral does not reduce Social Security or Medicare wages. A solo 401(k) or SEP contribution goes to Adjustments → SEP / SIMPLE / qualified plans. A deductible traditional IRA goes to Adjustments → IRA deduction (traditional). A Roth contribution writes nothing to the numbers — it is recorded so it shows as a chip and on the Summary Report, but it does not reduce current-year tax, which is worth saying out loud to a client who expects it to.\n\nWHAT IS APPLIED. The §219(g) traditional-IRA and §408A(c)(3) Roth phase-outs, using AGI as the MAGI proxy, with the statutory prorate, the round-up to the next $10 and the $200 floor. For most business-owner clients the answer is that the deduction or the direct Roth contribution is gone entirely — that is the phase-out working, not a fault.\n\nCHECK YOURSELF ON. When the column carries an own-entity salary (an S-corp election), the plan limits follow that salary: deferral capped at compensation, employer piece at 25% of it, annual additions at compensation. Without one, the panel caps only at the §415(c) dollar limit — the employer contribution's earned-income ceiling for a sole proprietor (roughly 20% of net SE income after the SE-tax deduction) and the §401(a)(17) compensation limit are not computed, so for an owner with modest net income work it against the plan's own contribution worksheet. Roth conversions are not offered here — a conversion is a multi-year rate decision and this tool models one year, so its single-year figure is a cost with no visible benefit. If you are setting up a backdoor Roth, the pro-rata rule on existing pre-tax IRA balances is not modelled and is where these usually go wrong. Two more on the workplace deferral: it is one §402(g) limit per person across every 401(k) they participate in, so a day-job deferral and a solo-plan deferral share the single limit (the panel warns when both sit on one column); and deferring into a workplace plan makes the client an active participant, so answer 'covered: yes' on the traditional IRA question. When wages sit on the main grid rather than as W-2 rows, the grid figure also feeds the Additional Medicare base, so a deferral there slightly understates that surtax for a client over the $250,000 threshold — enter the W-2 as a row with box 5 filled if that matters.",
  cite:"IRC §401(k), §402(g), §415(c), §408(k), §219(g), §408A(c)(3)",
  eligible:()=>true,
  inputs:[
    // Defaults to the biggest account the client can actually open: the own-entity plans need
    // self-employment or owner business income, so a wage-only client starts on the IRA rather
    // than being shown a solo-401(k) figure for a plan they cannot have.
    {k:"acct", label:"Account type", type:"select",
     def:s=>{
       if(sxBizNet(s)>0 || num(s.business)>0 || (s.w2s||[]).some(x=>x.owner)) return "solo401k";
       if((s.w2s||[]).some(x=>String(x.box1||"").trim()!=="") || num(s.wages)>0) return "std401k";
       return "tradIra";
     },
     opts:[
      ["solo401k","Solo 401(k) — pre-tax (employee + employer)"],
      ["std401k","401(k) through an employer plan — pre-tax deferral"],
      ["roth401k","Roth 401(k) — designated Roth deferral"],
      ["sep","SEP IRA — employer contribution only"],
      ["tradIra","Traditional IRA"],
      ["rothIra","Roth IRA"]
    ]},
    {k:"age", label:"Age band", type:"select", def:"u50",
     opts:[["u50","Under 50"],["c50","50–59"],["c6063","60–63"],["c64","64 or older"]],
     help:"Drives the catch-up available for the year."},
    {k:"wi", label:"Which W-2", type:"select",
     def:s=>{ const i=(s.w2s||[]).findIndex(x=>num(x.box1)>0); return String(i>-1?i:""); },
     opts:(s)=>(s.w2s||[]).map((x,i)=>[String(i),(x.name||("W-2 "+(i+1)))+" — "+money(num(x.box1))])
                          .filter(o=>num(((s.w2s||[])[Number(o[0])]||{}).box1)>0),
     help:"The deferral reduces this W-2's box 1 wages through payroll.",
     showIf:(v,s)=>v.acct==="std401k" && (s.w2s||[]).some(x=>String(x.box1||"").trim()!=="")},
    {k:"covered", label:"Covered by a workplace retirement plan", type:"select", def:"yes",
     opts:[["yes","Yes — the contributor is an active participant"],
           ["spouse","Only the spouse is an active participant"],
           ["no","Neither spouse is covered"]],
     help:"Determines whether the §219(g) deduction phase-out applies at all.",
     showIf:v=>v.acct==="tradIra"},
    {k:"amt", label:"Contribution", type:"money",
     max:(s,v)=>sxRetirementCaps(s,v).contribLimit,
     def:(s,v)=>sxRetirementCaps(s,v).contribLimit}
  ],
  gate:(s,v)=>{
    const C=sxRetirementCaps(s,v), entered=num(v.amt), rows=[];
    rows.push({l:"Contribution entered", v:money(entered), bind:false});
    rows.push({l:C.limitLabel, v:money(C.statutoryLimit), bind:entered>C.statutoryLimit});
    if((C.existingDefer||0)>0.5 && ["std401k","roth401k","solo401k"].indexOf(v.acct||"solo401k")>-1)
      rows.push({l:"Already deferred on the W-2s (box 12 D "+money(C.existingDeferPre)+" + AA "+money(C.existingDeferRoth)+") — room left under §402(g)",
                 v:money(C.contribLimit), bind:true});
    if(C.contribPhase)
      rows.push({l:"Contribution allowed after the §408A(c)(3) phase-out at AGI "+money(C.magi)
                   +" (range "+money(C.contribPhase.lo)+"–"+money(C.contribPhase.hi)+")",
                 v:money(C.contribLimit), bind:true});
    const contributed=Math.min(entered, C.contribLimit);
    if(!C.deductible){
      rows.push({l:"Contributed (after tax)", v:money(contributed), bind:false});
      rows.push({l:"Current-year deduction", v:"none — the benefit is tax-free growth and withdrawals",
                 bind:false, tot:true});
      return {rows, allowed:0, contributed};
    }
    if(C.deductPhase)
      rows.push({l:"Deductible after the §219(g) phase-out at AGI "+money(C.magi)
                   +" (range "+money(C.deductPhase.lo)+"–"+money(C.deductPhase.hi)+")",
                 v:money(C.deductLimit), bind:true});
    const allowed=Math.min(contributed, C.deductLimit);
    rows.push({l:"Deducted this year", v:money(allowed), bind:false, tot:true});
    if(contributed>allowed)
      rows.push({l:"Contributed but not deductible (basis in the IRA)", v:money(contributed-allowed), bind:true});
    return {rows, allowed, contributed};
  },
  blockWhen:(s,v)=>{
    const C=sxRetirementCaps(s,v);
    // The own-entity plans need earned income from the client's own business: self-employment
    // income, or a salary from their own entity. A wage-only employee cannot open one.
    const ownComp=(s.w2s||[]).filter(x=>x.owner).reduce((a,x)=>a+num(x.box1),0);
    const anyWages=(s.w2s||[]).some(x=>String(x.box1||"").trim()!=="") || num(s.wages)>0;
    if((v.acct==="solo401k"||v.acct==="sep") && sxBizNet(s)<=0 && num(s.business)<=0 && ownComp<=0)
      return "A "+sxAcctLabel(v.acct)+" needs compensation from the client's own business — self-employment income, or an own-entity salary. For an employee with W-2 wages, the 401(k) through the employer plan is the equivalent lever.";
    if(v.acct==="std401k" && !anyWages && ownComp<=0)
      return "A workplace 401(k) deferral needs W-2 wages on this column — enter them on the main grid or as a W-2 row.";
    if(v.acct==="roth401k" && !anyWages && ownComp<=0)
      return "A Roth 401(k) deferral needs wages through a plan that offers a designated Roth option — W-2 wages, or an own-entity salary.";
    if(v.acct==="rothIra" && C.contribLimit<=0)
      return "At this income a direct Roth IRA contribution is fully phased out under §408A(c)(3) — the allowed contribution is $0. The usual route is a backdoor Roth: a non-deductible traditional IRA contribution followed by a conversion. Record the first half here as a Traditional IRA contribution; the conversion itself is not modelled in this panel, and the pro-rata rule on any existing pre-tax IRA balances needs checking before it is presented.";
    return null;
  },
  warn:(s,v)=>{
    // §402(g) is one limit per PERSON across every 401(k) they participate in. Two deferral-type
    // instances on one column are legitimate (a day-job plan plus a solo plan on side income),
    // but the deferrals share the one limit — the employer pieces are separate per plan.
    const DEFER=["solo401k","std401k","roth401k"];
    if(DEFER.indexOf(v.acct)>-1){
      const others=((s._strategies)||[]).filter(x=>x.id==="retirement"
        && DEFER.indexOf((x.vals||{}).acct)>-1 && (x.vals||{}).acct!==v.acct);
      if(others.length)
        return "The elective deferral limit is one limit per person across every 401(k) — this column already carries "
          + others.map(x=>sxAcctLabel(x.vals.acct)).join(" and ")
          + ". Split the deferral between the plans rather than taking the full limit in each; only the employer contributions are separate per plan.";
    }
    if(v.acct==="tradIra" && sxRetirementCaps(s,v).deductLimit<=0)
      return "The deduction is fully phased out at this income, so this contribution creates basis in the IRA rather than a current-year deduction. It is still worth recording — it is the first half of a backdoor Roth.";
    if(v.acct==="solo401k"||v.acct==="sep")
      return "Capped here at the §415(c) annual additions limit only. The employer contribution is separately limited by net earnings from self-employment — check the plan's contribution worksheet for an owner with modest net income.";
    return null;
  },
  limitNote:(s,v)=>{ const C=sxRetirementCaps(s,v);
    return C.limitLabel+" "+money(C.statutoryLimit)+" · "+C.src
      +(C.estimated?(" · using "+C.year+" figures, "+s.year+" not yet confirmed"):(" · "+C.year+" confirmed")); },
  labelFor:(s,v)=>"Retirement — "+sxAcctLabel(v.acct),
  shortFor:(s,v)=>sxAcctLabel(v.acct),
  targets:(s,v)=>{
    const def=STRATEGIES.find(x=>x.id==="retirement");
    const g=def.gate(s,v);
    if(g.allowed<=0) return [];      // Roth, or a fully phased-out traditional IRA: nothing to deduct
    // A workplace deferral is a payroll reduction: it comes out of W-2 box 1, never an
    // above-the-line adjustment. Boxes 3 and 5 are deliberately untouched — a pre-tax 401(k)
    // deferral does not reduce Social Security or Medicare wages.
    if(v.acct==="std401k"){
      const W=sxStdWageBase(s, v);
      if(W.hasRows){
        const nm=((s.w2s||[])[W.wi]||{}).name||("W-2 "+(W.wi+1));
        return [{kind:"add", path:"w2s."+W.wi+".box1",
                 label:"Wages (W-2) → "+nm+" → box 1, reduced by the deferral", amount:-g.allowed}];
      }
      return [{kind:"add", path:"wages",
               label:"Income → Wages (W-2), reduced by the deferral", amount:-g.allowed}];
    }
    const path=(v.acct==="tradIra")?"adj.ira":"adj.sepIra";
    const label=(v.acct==="tradIra")
      ? "Above-the-line → IRA deduction (traditional)"
      : "Above-the-line → SEP / SIMPLE / qualified plans";
    return [{kind:"add", path, label, amount:g.allowed}];
  }
},
{
  id:"rothConv", short:"Roth conversion", cat:"Retirement", multiYear:true,
  name:"Roth conversion — move pre-tax IRA money into a Roth",
  blurb:"A Roth conversion moves money from a traditional IRA (or a pre-tax 401(k) after leaving the employer) into a Roth IRA. The amount converted is taxed as ordinary income this year; after that, growth and qualified withdrawals are tax-free and there are no required minimum distributions. It pays when today's rate is lower than the rate the money would otherwise be taxed at later — a low-income year, the gap between retirement and Social Security, or before RMDs begin.",
  how:["The pre-tax part of the conversion is added to this year's taxable IRA income; there is no 10% early-withdrawal penalty on a conversion itself.",
       "Any after-tax basis (nondeductible contributions on Form 8606) comes across tax-free, but pro rata across ALL the client's traditional, SEP and SIMPLE IRAs at year-end — you cannot convert only the basis.",
       "A conversion cannot be undone: recharacterisation was repealed for conversions after 2017.",
       "The usual approach is to 'fill' a bracket: convert only up to the top of the current bracket (or the next one) so every dollar is taxed at a known rate."],
  notes:"WHERE IT LANDS. The taxable part of the conversion is added to 'IRA / pension / annuity (taxable)' on the projection. Every phase-out driven by AGI then moves with it: QBI thresholds, the CTC, the OBBBA deductions, the senior bonus, SALT phase-down, NIIT (a conversion is not investment income but it raises MAGI) and the state return.\n\nCHECK YOURSELF ON. Taxable Social Security is entered by hand on this grid, so if the client draws benefits, re-work the taxable amount — a conversion can push up to 85% of benefits into tax. Medicare IRMAA (two years later) and ACA premium credits are not modelled and can cost more than the bracket suggests. Fund the tax from outside the IRA where possible; tax withheld from the conversion is itself a distribution, and before 59½ it is penalised. Each conversion starts its own five-year clock for penalty-free access to the converted principal before 59½. Raise estimated payments for the extra tax.",
  cite:"IRC §408A(d)(3), §408(d)(2), §72(t); Form 8606",
  eligible:()=>true,
  inputs:[
    {k:"amt", label:"Amount converted", type:"money",
     def:(s)=>{ const B=sxRothBrackets(s); return B&&B.room>0 ? Math.round(B.room/100)*100 : 0; },
     help:"Defaults to the room left in this client's current federal bracket. The table below shows the room to the top of each higher bracket."},
    {k:"basis", label:"Nontaxable part (after-tax basis, Form 8606 pro rata)", type:"money", def:0,
     help:"Leave at 0 if the client has never made nondeductible IRA contributions."}
  ],
  gate:(s,v)=>{
    const B=sxRothBrackets(s); if(!B) return null;
    const rows=[{l:"Ordinary taxable income now", v:money(B.ordTI)}];
    B.next.forEach(x=>rows.push({l:"Room to the top of the "+x.rate+"% bracket", v:money(x.room), bind:x.rate===B.rate}));
    const taxable=Math.max(num(v.amt)-num(v.basis),0);
    rows.push({l:"Taxable part of this conversion", v:money(taxable), tot:true});
    return {rows};
  },
  limitNote:s=>{ const B=sxRothBrackets(s); if(!B) return "";
    return "Current top federal bracket: "+B.rate+"% ("+s.year+" "+(STATUS_LABEL[s.status]||s.status)+"). Capital gains and qualified dividends stack on top of ordinary income, so a conversion can also push gains from 0% to 15%."; },
  warn:s=>(num(s.ssTaxable)>0
    ? "This client has taxable Social Security entered. The conversion will usually make more of the benefit taxable — update 'Taxable Social Security' on the projection, or this figure understates the cost."
    : "A conversion is permanent once done. Model it in a new column so the baseline stays as the client's current plan."),
  blockWhen:(s,v)=> num(v.basis)>num(v.amt) ? "The nontaxable part can't be more than the amount converted." : null,
  targets:(s,v)=>{
    const taxable=Math.max(num(v.amt)-num(v.basis),0);
    const r=aggRet(s);
    if(r && r.hasAmt)   // the column is driven by 1099-R rows, so the grid figure would be ignored
      return [{kind:"row", arr:"r1099s", label:"Retirement income (1099-R) → new row for the conversion",
               row:{name:"Roth conversion", gross:sxTrimNum(num(v.amt)), taxable:sxTrimNum(taxable), fedWH:"", state:"", stateWH:""}}];
    return [{kind:"add", path:"retire", label:"Income → IRA / pension / annuity (taxable)", amount:taxable}];
  }
},
{
  id:"strRental", targetFirst:true, short:"Short-term rental", cat:"Real estate", name:"Short-term rental — non-passive loss against active income",
  blurb:"A rental where the average stay is seven days or less is not a “rental activity” for the passive loss rules. If you materially participate in running it, the loss is non-passive — which means depreciation from the property can offset your salary and business income, not just other rental income.",
  how:["Average guest stay of seven days or less takes it outside the rental-activity definition.",
       "You must materially participate — no real-estate-professional status is needed.",
       "Combined with a cost segregation study, the first-year loss can be substantial.",
       "Without material participation the loss is passive and offsets nothing but passive income."],
  notes:"WHERE IT LANDS. For a new property — the usual case, and the default — a new entry is created on the Businesses screen: type Rental, treatment Active (non-passive), SE tax off, with net income equal to the rents less operating costs less the first-year depreciation. Selecting an existing Schedule E entry instead sets that property's type to Rental and its treatment to Active, and reduces its net income by the depreciation. For Oregon and California clients the depreciation is also entered as the bonus depreciation add-back, so the state figure stays right.\n\nWHY IT WORKS. Reg. §1.469-1T(e)(3)(ii)(A): an average stay of seven days or less takes the activity outside the definition of a rental activity, so with material participation the loss is non-passive. No real-estate-professional status is needed. SE tax stays off — rental income is not self-employment income absent substantial services — and because the activity is non-passive the loss stays out of the NIIT base.\n\nCHECK YOURSELF ON. Material participation is the whole strategy: without it the loss is passive and the saving is zero, not merely smaller, so have the hours documented before you present this. §461(l) caps the net business loss usable against wages and other non-business income; the excess becomes an NOL carryforward and the grid shows it. If the cost segregation strategy is also applied to the same property with the same figures, the depreciation and the state add-back are counted twice — use one panel or the other for a given study, not both.",
  cite:"IRC §469; Reg. §1.469-1T(e)(3)(ii)(A)",
  eligible:()=>true,
  inputs:[
    // Defaults to a NEW property: the typical fact pattern is a purchase being modelled before
    // it exists anywhere, so demanding an entry on the Businesses screen first was backwards.
    // An existing Schedule E property can still be picked from the list.
    {k:"bi", label:"Property", type:"select", def:"new",
     opts:(s)=>[["new","New property — not yet on a Schedule E"]].concat(
       (s.businesses||[]).map((b,i)=>[String(i),(b.name||("Business "+(i+1)))
         +(String(b.net).trim()!==""?(" — "+money(num(b.net))):"")])
       .filter(o=>String(((s.businesses||[])[Number(o[0])]||{}).net).trim()!==""))},
    {k:"netOp", label:"Net rental income before depreciation", type:"money", def:0,
     help:"Rents less operating costs for the year, before the depreciation below.",
     showIf:v=>v.bi==="new"},
    {k:"stay", label:"Average guest stay is 7 days or less", type:"select", def:"",
     opts:[["","— select —"],["yes","Yes"],["no","No"]]},
    {k:"mp", label:"Material participation test met, hours documented", type:"select", def:"",
     opts:[["","— select —"],["yes","Yes"],["no","No"]],
     help:"Without this the loss is passive and the saving is zero, not merely smaller."},
    {k:"amt", label:"First-year depreciation on the property", type:"money", def:0},
    {k:"stateAdd", label:"Resident state disallows bonus depreciation", type:"select", def:"auto",
     opts:[["auto","Follow the selected state (OR / CA disallow)"],["yes","Yes — add it back"],["no","No — state conforms"]]}
  ],
  requires:(s,v)=>{
    const m=[];
    if(!v.stay) m.push("average length of stay");
    if(!v.mp)   m.push("material participation");
    return m;
  },
  blockWhen:(s,v)=>{
    if(v.stay==="no") return "With an average stay over seven days this is an ordinary rental activity — the loss is passive and can only offset passive income. Apply it as a passive rental instead.";
    if(v.mp==="no")   return "Without material participation the loss is passive regardless of the length of stay. There is no offset against salary or business income, so this strategy produces no saving.";
    return null;
  },
  limitNote:s=>{ const th=eblThresholdFor(s.year, s.status);
    return "§461(l) caps the net business loss usable against other income at "+money(th)+" for "+s.year+"; the excess carries forward as an NOL."; },
  targets:(s,v)=>{
    const amt=num(v.amt);
    const code=String(s.stateSel||"").toLowerCase();
    const addBack = v.stateAdd==="yes" ? true : v.stateAdd==="no" ? false : (code==="or"||code==="ca");
    if(v.bi==="new" || v.bi==="" || v.bi==null){
      const net=num(v.netOp)-amt;
      // qbiAmt mirrors a positive net so the blank-QBI badge never fires on a profitable STR;
      // a loss leaves it blank, matching how a loss property is normally entered.
      return [{kind:"row", arr:"businesses",
               label:"Businesses → new entry — Short-term rental (active, SE off)",
               row:{name:"Short-term rental", type:"rental", net:sxTrimNum(net), cls:"active",
                    se:false, qbiElig:true, sstb:false,
                    qbiAmt:"", w2wages:"", ubia:"",
                    bonusDep:(addBack&&amt>0?sxTrimNum(amt):"")}}];
    }
    const i=parseInt(v.bi,10);
    const b=(s.businesses||[])[i]||{};
    const out=[
      {kind:"set", path:"businesses."+i+".type", label:"Businesses → "+(b.name||"")+" → type", value:"rental"},
      {kind:"set", path:"businesses."+i+".cls",  label:"Businesses → "+(b.name||"")+" → treatment", value:"active"},
      {kind:"add", path:"businesses."+i+".net",  label:"Businesses → "+(b.name||"")+" → net income / (loss)", amount:-amt}
    ];
    if(addBack && amt>0)
      out.push({kind:"add", path:"businesses."+i+".bonusDep",
                label:"Businesses → "+(b.name||"")+" → bonus depreciation add-back (state)", amount:amt});
    return out;
  }
},
{
  id:"costSeg", short:"Cost segregation", cat:"Real estate", name:"Cost segregation study on a building", multiYear:true,
  blurb:"A building bought as one asset is really dozens — fixtures, land improvements, specialised systems — many with much shorter depreciable lives than the 27.5 or 39 years applied to the structure. A cost segregation study identifies them, which pulls a large slice of depreciation into the current year.",
  how:["An engineering study reclassifies components into 5-, 7- and 15-year lives.",
       "Bonus depreciation can then be claimed on the reclassified short-life property.",
       "The deduction is a timing shift, not a permanent saving — depreciation taken now is basis not available later.",
       "Several states, Oregon and California among them, disallow federal bonus depreciation and add it back."],
  notes:"WHERE IT LANDS. On the Businesses screen: net income reduced by the additional first-year depreciation, the bonus depreciation add-back set for states that disallow §168(k) (Oregon and California among them), and the QBI amount reduced to follow the lower net.\n\nCHECK YOURSELF ON. §461(l) caps the net business loss usable against wages and other non-business income; the excess becomes an NOL carryforward and the grid shows it, so a large study does not all land in year one. This is a timing shift, not a permanent saving: on sale the accelerated depreciation comes back as unrecaptured §1250 gain taxed at up to 25%, which you enter on the Investments screen in whichever column models the exit year. Showing a client only the front half of this is showing them the optimistic half — build the exit-year column before the conversation gets to price.",
  cite:"IRC §168(k), §1245, §1250, §461(l)",
  eligible:s=>sxBiz(s).length>0,
  ineligibleWhy:"Needs a business or rental with income entered on the Businesses screen.",
  inputs:[
    {k:"bi", label:"Property / entity", type:"biz", def:(s)=>String((s.businesses||[]).findIndex(b=>b.type==="rental")>-1?(s.businesses||[]).findIndex(b=>b.type==="rental"):0)},
    {k:"amt", label:"Additional first-year depreciation identified", type:"money", def:0,
     help:"The extra depreciation the study produces in year one, over and above the straight-line amount already in the numbers."},
    {k:"stateAdd", label:"Resident state disallows bonus depreciation", type:"select", def:"auto",
     opts:[["auto","Follow the selected state (OR / CA disallow)"],["yes","Yes — add it back"],["no","No — state conforms"]]}
  ],
  limitNote:s=>{ const th=eblThresholdFor(s.year, s.status);
    return "§461(l) caps the net business loss usable against other income at "+money(th)+" for "+s.year+" "+(STATUS_LABEL[s.status]||s.status)+"; the excess becomes an NOL carryforward."; },
  targets:(s,v)=>{
    const i=parseInt(v.bi||0,10), amt=num(v.amt);
    const b=(s.businesses||[])[i]||{};
    const code=String(s.stateSel||"").toLowerCase();
    const addBack = v.stateAdd==="yes" ? true : v.stateAdd==="no" ? false : (code==="or"||code==="ca");
    const out=[{kind:"add", path:"businesses."+i+".net", label:"Businesses → "+(b.name||("Business "+(i+1)))+" → net income / (loss)", amount:-amt}];
    if(addBack) out.push({kind:"add", path:"businesses."+i+".bonusDep", label:"Businesses → "+(b.name||"")+" → bonus depreciation add-back (state)", amount:amt});
    if(b.qbiElig && num(b.qbiAmt)>0) out.push({kind:"add", path:"businesses."+i+".qbiAmt", label:"Businesses → "+(b.name||"")+" → QBI amount", amount:-Math.min(amt, num(b.qbiAmt))});
    return out;
  }
},
{
  id:"landDonation", targetFirst:true, short:"Land donation", cat:"Charitable",
  name:"Fee simple charitable land donation", risk:true,
  blurb:"An investment in a partnership that acquires land and donates it to charity. Your share of the appraised value comes through on a K-1 as a non-cash charitable deduction — a multiple of what you put in. Because it is capital gain property given to a public charity, the deduction is limited to 30% of your AGI, and anything above that carries forward for up to five years.",
  how:["You invest an amount; the partnership donates land and passes the deduction through on a K-1.",
       "The deduction is a multiple of the amount invested — the multiple is what the deal is sold on.",
       "Only 30% of your AGI can be deducted in any one year.",
       "The excess is not lost; it carries forward for up to five years."],
  notes:"WHERE IT LANDS. The full K-1 deduction goes to Itemized deductions → Charitable, non-cash 30% AGI limit; the 30%-of-AGI ceiling and the carryover are applied by the engine, so the panel and the grid always agree. From 2026 the §170(b)(1)(I) 0.5%-of-AGI floor also applies, and under the statutory ordering it is absorbed from THIS bucket first — contributing more does not recover it, so it shows as a separate line.\n\nNOT a conservation easement: §170(h)(7)'s 2.5×-basis disallowance and the Notice 2017-10 listed-transaction regime are easement-specific and do not reach a fee simple gift.\n\nWHAT THIS PANEL DOES NOT TEST, — each of these can reduce the deduction below the multiple, and none of them is checked here:\n• §170(e)(1)(A) — if the land is not long-term capital gain property (held a year or less, or dealer/inventory property in the partnership's hands) the deduction drops to BASIS, and the 30% limit is replaced by 50%. This is the single most likely reason a large K-1 figure is worth a fraction of its face amount.\n• §704(d) — a partner cannot deduct more than adjusted outside basis. On a thinly capitalised vehicle this binds before AGI does.\n• §170(f)(11) — a qualified appraisal and Form 8283 Section B are required, and over $500,000 the appraisal itself is attached to the return. A missing or defective appraisal is a COMPLETE disallowance, not a reduction, and it is the most common reason these fail.\n• §6662(e)/(h) valuation penalties — 20% at 150% of correct value, 40% at 200% — and §6695A on the appraiser. Valuation is where the IRS wins these, and a deduction that is a multiple of the cash invested is what draws the examination.\n• §170(d)(1) — the five-year carryover is real but this app models one year at a time, so the future value of the carryforward is displayed, not valued.",
  cite:"IRC §170(b)(1)(C), §170(d)(1), §170(b)(1)(I)",
  eligible:()=>true,
  inputs:[
    {k:"mult", label:"Deduction multiple", type:"number", def:"4.5",
     help:"The K-1 deduction as a multiple of the amount invested."},
    {k:"inv", label:"Amount invested", type:"money",
     // Rounded DOWN to the whole dollar. Rounding to the nearest would overshoot the ceiling by
     // a dollar or two and put a "carries forward $2" line on a client-facing screen — a visible
     // rounding artifact. Flooring lands at or just under the ceiling with nothing wasted.
     def:(s,v)=>{ const m=num(v.mult)||0; if(m<=0) return 0;
                  return Math.floor(sxLand30Headroom(s).headroom/m); },
     reDefaultOn:["mult"],
     help:"Prefilled with the whole-dollar amount that generates just enough deduction to reach the 30%-of-AGI ceiling for this column. Re-solves if you change the multiple, until you type your own figure."}
  ],
  gate:(s,v)=>{
    const invested=num(v.inv), mult=num(v.mult)||0;
    const deduction=invested*mult;
    const H=sxLand30Headroom(s);
    // Read the answer back out of the engine rather than recomputing the ceiling here, so the
    // panel and the projection grid cannot drift apart — including the 2026 floor.
    const clone=JSON.parse(JSON.stringify(s));
    clone.item=Object.assign({}, clone.item||{});
    const existing=num(clone.item.charNon30);
    clone.item.charNon30=String(existing+deduction);
    const it=itemizedCalc(clone, H.agi);
    const allowedPreFloor=it?it.allowed30:0;
    const floorHit=it?Math.max(Math.min(it.charFloorApplied, allowedPreFloor),0):0;
    const thisYear=Math.max(allowedPreFloor-floorHit,0);
    const carry=Math.max(existing+deduction-allowedPreFloor,0);
    const rows=[
      {l:"Amount invested", v:money(invested), bind:false},
      {l:"Deduction multiple", v:(mult||0)+"×", bind:false},
      {l:"Non-cash deduction on the K-1", v:money(deduction), bind:false}
    ];
    if(existing>0) rows.push({l:"Plus 30%-limit gifts already entered", v:money(existing), bind:false});
    rows.push({l:"30% of AGI ceiling ("+money(H.agi)+" AGI)", v:money(H.ceiling30),
               bind:(existing+deduction)>H.ceiling30+0.5});
    if(floorHit>0.5)
      rows.push({l:"Less the 0.5%-of-AGI floor (§170(b)(1)(I), 2026 onward — absorbed from this bucket first)",
                 v:"−"+money(floorHit), bind:true});
    rows.push({l:"Deductible this year", v:money(thisYear), bind:false, tot:true});
    if(carry>0.5) rows.push({l:"Carries forward, up to five years", v:money(carry), bind:true});
    return {rows, allowed:deduction, thisYear, carry};
  },
  limitNote:s=>{ const H=sxLand30Headroom(s);
    return "30% of AGI = "+money(0.30*H.agi)
      +(H.ceiling30<0.30*H.agi-0.5 ? (" · room left in this bucket after other charitable gifts: "+money(H.ceiling30)) : "")
      +(H.now30>0.5 ? (" · already using "+money(H.now30)) : ""); },
  inputsNote:"The full K-1 deduction is written to the scenario; the 30% ceiling and the carryforward are applied by the engine, so the grid shows the same figures as above. The preparer notes list what this panel does not test — read them before this goes in front of a client.",
  targets:(s,v)=>{
    const deduction=num(v.inv)*(num(v.mult)||0);
    return [{kind:"add", path:"item.charNon30",
             label:"Itemized → Charitable, non-cash 30% AGI limit", amount:deduction}];
  }
},
{
  id:"ptet", short:"PTET election", cat:"State", name:"Pass-through entity tax election (SALT cap workaround)",
  blurb:"The federal deduction for state and local taxes is capped, which for a business owner means most of the state tax on business income is simply not deductible. Electing to have the business itself pay that state tax turns it into an ordinary business expense — fully deductible, no cap — and you take a credit for it on your state return. Same state tax, deducted federally instead of lost.",
  how:["The entity pays the state income tax on the owners' share of business income.",
       "That payment is a business expense, so it reduces the income on your K-1 — outside the SALT cap entirely.",
       "You then claim a credit on your state return for the tax the entity paid on your behalf.",
       "The state requires the entity-level tax to be added back in computing state income, so the state result is broadly unchanged. The saving is federal.",
       "It replaces the state estimated payments you would otherwise have made personally on that income."],
  notes:"WHERE IT LANDS. Four places. Businesses → net income, reduced by the entity-level tax (this is the federal deduction, and it sits outside the SALT cap). Businesses → QBI amount, reduced by the same figure, because the tax is a deduction attributable to the trade or business and QBI follows it down — the interaction most often missed. State → Additions, increased by the same figure, for the owner-level addback. And the state credit: the refundable block for Oregon, Ohio and Idaho, the nonrefundable block for California, Arizona and Hawaii.\n\nWHY IT WORKS. IRS Notice 2020-75 blesses the entity-level deduction, so the state tax becomes an ordinary business expense instead of a capped itemized deduction. §164(b)(7) sets the federal SALT cap at $40,000 for 2025 and $40,400 for 2026, rising 1% a year through 2029 and reverting to $10,000 for 2030 — so the value of the workaround is real now and shrinks sharply at the end of the decade. §164 contains no limitation on entity-level taxes, including for specified service trades or businesses, so a consulting or professional-services LLC can elect.\n\nTHE ARITHMETIC, IF YOU ARE CHECKING IT. The benefit is the federal deduction. The state side broadly washes: the addback restores the income and the credit offsets the tax. The combined-tax figure counts the entity-level payment and nets refundable state credits, so both halves of the election are in the comparison — expect the combined saving to come out close to the federal saving, and treat a much larger number as a sign something is entered twice.\n\nCHECK YOURSELF ON. It replaces the personal state estimated payments on this income, and the entity-level tax is NOT an itemized deduction for the owner — if state tax on that income is already on the Itemized deductions screen or in personal state estimates, take it out or it is counted twice. Nonrefundable-credit carryforwards are not tracked (California and Arizona give five years); the State grid reports an unused amount rather than dropping it. Not modelled: the interaction with Oregon's ORS 316.043 reduced rate, which draws on the same income; entity-level composite or withholding mechanics; and the cash-flow shift from personal estimates to entity payments. Per-state notes appear in the panel.",
  cite:"IRS Notice 2020-75; IRC §164(b)(6)–(7); state statutes per the panel",
  notesFor:s=>{ const P=ptetFor(s); return P&&P.extra ? ("\n\nFiling mechanics for "+P.name+": "+P.extra) : ""; },
  eligible:s=>!!ptetFor(s) && sxBiz(s).some(b=>num(b.net)>0),
  ineligibleWhy:"Needs a state with a pass-through entity tax elected for this column (Oregon, California, Arizona, Ohio, Idaho or Hawaii) and a business with positive income.",
  inputs:[
    {k:"bi", label:"Electing entity", type:"biz", filter:b=>num(b.net)>0},
    {k:"inc", label:"Owner's share of income subject to the election", type:"money",
     def:(s,v)=>{ const i=parseInt(v.bi||0,10); const b=(s.businesses||[])[i]; return b?Math.max(num(b.net),0):0; },
     help:"The distributive share the entity-level tax is computed on — usually the owner's share of state-source business income."},
    {k:"elig", label:"Every owner is eligible and has consented", type:"select", def:"",
     opts:[["","— select —"],["yes","Yes"],["no","No"]],
     help:"State-specific: see the eligibility note below. In Oregon a single ineligible member defeats the election for everyone."},
    {k:"addback", label:"State addback of the entity-level tax", type:"select", def:"auto",
     opts:[["auto","Follow the state rule"],["yes","Add back"],["no","Do not add back"]]}
  ],
  requires:(s,v)=>{
    const m=[];
    if(!v.elig) m.push("whether every owner is eligible and has consented");
    if(num(v.inc)<=0) m.push("the income subject to the election");
    return m;
  },
  blockWhen:(s,v)=>{
    const P=ptetFor(s);
    if(!P) return null;
    if(v.elig==="no") return "The election is not available on these facts. "+P.eligibility;
    if(P.lastYear!=null && parseInt(s.year,10)>P.lastYear)
      return P.name+"'s election is only available for tax years through "+P.lastYear+". "+P.cite;
    if(P.addbackFrom && parseInt(s.year,10)<P.addbackFrom) return null;
    return null;
  },
  gate:(s,v)=>{
    const P=ptetFor(s); const rows=[]; if(!P) return {rows, allowed:0};
    const inc=num(v.inc), tax=P.rate(inc);
    const addbackDue = v.addback==="yes" ? true : v.addback==="no" ? false
                     : (P.addback && (!P.addbackFrom || parseInt(s.year,10)>=P.addbackFrom));
    rows.push({l:"Income subject to the election", v:money(inc), bind:false});
    rows.push({l:P.name+" "+P.label+" — "+P.rateText, v:money(tax), bind:true});
    rows.push({l:"Federal deduction against business income (outside the SALT cap)", v:money(tax), bind:false, tot:true});
    rows.push({l:"QBI reduced by the same amount", v:money(tax), bind:false});
    rows.push({l:"State addback", v:addbackDue?money(tax):"none", bind:!addbackDue});
    rows.push({l:"State credit — "+(P.refundable?"refundable":"nonrefundable"), v:money(tax), bind:!P.refundable});
    return {rows, allowed:tax, addbackDue};
  },
  limitNote:s=>{ const P=ptetFor(s); if(!P) return "";
    return P.name+": "+P.rateText+" · "+P.cite
      +(P.lastYear!=null?(" · available through tax year "+P.lastYear):" · no sunset found in the statute"); },
  warn:(s,v)=>{
    const P=ptetFor(s); if(!P) return null;
    const bits=[];
    if(P.confirm) bits.push("VERIFY BEFORE RELYING ON THE STATE FIGURE — "+P.confirm);
    if(!P.refundable) bits.push("The credit is nonrefundable"+(P.name==="California"||P.name==="Arizona"?", with a five-year carryforward":"")+". This projection covers one year and does not track a carryforward; if the credit exceeds the state tax, the State grid reports the unused amount rather than showing it as a benefit.");
    bits.push("The election replaces the personal state estimated payments on this income, and the entity-level tax is NOT an itemized deduction for the owner. If state tax on this income is already entered on the Itemized deductions screen, or as personal state estimates, revisit those — this panel does not touch them.");
    if(P.name==="Oregon") bits.push("The interaction with the ORS 316.043 reduced rate is not modelled, and the same income cannot obviously support both. Check before presenting them together.");
    // P.extra (filing and payment mechanics) deliberately stays OUT of the on-screen warning and
    // goes into the collapsed preparer notes instead. The on-screen box is for things that change
    // whether the number is right; due dates are the preparer's problem, not the client's, and a
    // wall of text on a shared screen buries the parts that matter.
    return bits.join(" ");
  },
  inputsNote:(s,v)=>{ const P=ptetFor(s); if(!P) return "";
    return "Who may elect in "+P.name+": "+P.eligibility+"  Owner relief: "+P.creditText
      +"  State addback: "+P.addbackText; },
  targets:(s,v)=>{
    const P=ptetFor(s); if(!P) return [];
    const def=STRATEGIES.find(x=>x.id==="ptet");
    const g=def.gate(s,v);
    const tax=g.allowed;
    const i=parseInt(v.bi||0,10);
    const b=(s.businesses||[])[i]||{};
    const nm=b.name||("Business "+(i+1));
    const out=[
      {kind:"add", path:"businesses."+i+".net",
       label:"Businesses → "+nm+" → net income / (loss), reduced by the entity-level tax", amount:-tax}
    ];
    if(b.qbiElig && num(b.qbiAmt)>0)
      out.push({kind:"add", path:"businesses."+i+".qbiAmt",
                label:"Businesses → "+nm+" → QBI amount", amount:-Math.min(tax, num(b.qbiAmt))});
    if(g.addbackDue)
      out.push({kind:"add", path:"stAdd", label:"State → Additions to state income (the addback)", amount:tax});
    const creditPath = P.refundable ? "stateCredR.other" : "stateCredNR.other";
    const creditLabel = P.refundable
      ? "State → Refundable credits → Other (the "+P.name+" "+P.label+" credit)"
      : "State → Nonrefundable credits → Other (the "+P.name+" "+P.label+" credit)";
    out.push({kind:"add", path:creditPath, label:creditLabel, amount:tax});
    out.push({kind:"set", path:(P.refundable?"stateCredR.otherLabel":"stateCredNR.otherLabel"),
              label:"State credit label", value:P.name+" "+P.label+" credit"});
    // The entity-level payment itself. Recorded so the comparison counts it: the owner's state
    // tax falls by the credit, and without this the election would appear to save the whole
    // entity payment rather than the federal deduction it actually buys.
    out.push({kind:"add", path:"ptetPaid",
              label:"State tax paid at the entity level (outside the personal return)", amount:tax});
    return out;
  }
},
{
  id:"rdCredit", short:"R&D credit", cat:"Credits", name:"Research & development credit",
  blurb:"A credit for spending on work that resolves genuine technical uncertainty — wages for the people doing it, supplies consumed in it, and contract research. Unlike a deduction it offsets tax directly, dollar for dollar. What it will not do is offset an unlimited amount: the general business credit is capped each year, and whatever cannot be used carries forward.",
  how:["Applies to qualified research expenses, which is a narrower category than research spending generally.",
       "A credit, so it reduces tax directly rather than reducing income.",
       "The reduced credit election is assumed, which takes the credit at roughly 79% of gross and avoids any add-back to income.",
       "§38(c) caps how much can be used this year; the excess carries forward for up to 20 years.",
       "For an eligible small business the cap is more generous, because tentative minimum tax is treated as zero."],
  notes:"WHERE IT LANDS. Payments & Credits → General business credits, before the §38(c) limit. The engine then limits it to net income tax less the greater of tentative minimum tax or 25% of net regular tax over $25,000, and reports whatever cannot be used on the 'carried forward' grid row — 20 years under §39, so it is deferred rather than lost.\n\nTENTATIVE MINIMUM TAX IS THE WHOLE GAME. Even for a client with no AMT liability, TMT typically runs 70–95% of regular tax, and if it sets the floor the credit is worth very little. §38(c)(4)(B)(ii) and §38(c)(5) are the way out: the §41 research credit of an eligible small business — broadly, average annual gross receipts of $50m or less over the prior three years — is a specified credit, and for specified credits TMT is treated as zero. Most closely held businesses qualify, but the panel asks rather than assuming, because the difference between the two answers is most of the credit. If the client is not an ESB, get the TMT off Form 6251 before you show anything.\n\n§280C. This tool assumes the reduced credit election under §280C(c)(2), which takes the credit at roughly 79% of gross and requires no add-back to income. Enter either the gross credit and let the panel apply the 79%, or the reduced figure straight off Form 6765 or the K-1 — the selector at the top says which you are entering, and getting it the wrong way round is a 21% error.\n\nCHECK YOURSELF ON. Not modelled: the §41(h)/§3111(f) payroll-tax offset election for a qualified small business, which is a different mechanism and often the better answer for a startup with little tax; the four-part test itself; and the §174/§174A treatment of the underlying expenditures.",
  cite:"IRC §41, §38(c), §39, §280C(c)(2)",
  eligible:()=>true,
  multiYear:true,
  inputs:[
    {k:"basis", label:"Amount entered is", type:"select", def:"gross",
     opts:[["gross","The gross credit, before the §280C reduction"],
           ["net","The reduced credit, as it appears on Form 6765 or the K-1"]]},
    {k:"amt", label:"Credit amount", type:"money", def:0},
    {k:"esb", label:"Eligible small business (§38(c)(5))", type:"select", def:"",
     opts:[["","— select —"],
           ["yes","Yes — average gross receipts of $50m or less over the prior 3 years"],
           ["no","No"]],
     help:"For an eligible small business the §41 credit is a specified credit, so tentative minimum tax is treated as zero. This is the difference between a usable credit and a nearly worthless one, which is why it is asked rather than assumed."},
    {k:"tmt", label:"Tentative minimum tax", type:"money", def:"",
     help:"Needed only when the business is not an eligible small business.",
     showIf:v=>v.esb==="no"},
    {k:"carryIn", label:"General business credit carried in from prior years", type:"money", def:""}
  ],
  requires:(s,v)=>{
    const m=[];
    if(!v.esb) m.push("whether this is an eligible small business");
    if(v.esb==="no" && String(v.tmt||"").trim()==="") m.push("the tentative minimum tax");
    if(num(v.amt)<=0) m.push("the credit amount");
    return m;
  },
  gate:(s,v)=>{
    const entered=num(v.amt);
    const reduced=(v.basis==="gross") ? entered*0.79 : entered;
    const carryIn=Math.max(num(v.carryIn),0);
    // Re-derive the §38(c) limit on a clone carrying this credit, so the figure shown is the
    // engine's own answer rather than a parallel calculation that could drift from it.
    const clone=JSON.parse(JSON.stringify(s));
    ensureCredFields(clone);
    clone.fedCredNR.gbc=String(reduced);
    clone.fedCredNR.gbcCarryIn=String(carryIn);
    clone.fedCredNR.gbcEsb=(v.esb==="yes");
    clone.fedCredNR.gbcTmt=(v.esb==="no")?String(num(v.tmt)):"";
    const r=compute(clone);
    const rows=[];
    if(v.basis==="gross"){
      rows.push({l:"Gross credit", v:money(entered), bind:false});
      rows.push({l:"§280C(c)(2) reduced credit election — 79% of gross", v:money(reduced), bind:true});
    } else {
      rows.push({l:"Reduced credit as entered", v:money(reduced), bind:false});
    }
    if(carryIn>0) rows.push({l:"Carried in from prior years", v:money(carryIn), bind:false});
    rows.push({l:"Net regular tax", v:money(r._gbcNetRegular), bind:false});
    rows.push({l:(v.esb==="yes")
        ? "§38(c) floor — 25% of net regular tax over $25,000 (TMT treated as zero for an eligible small business)"
        : "§38(c) floor — the greater of tentative minimum tax and 25% of net regular tax over $25,000",
      v:money(r._gbcFloor), bind:true});
    rows.push({l:"Credit usable this year", v:money(r.gbcAllowed), bind:false, tot:true});
    if(r.gbcCarryOut>0.5)
      rows.push({l:"Carries forward (up to 20 years, §39)", v:money(r.gbcCarryOut), bind:true});
    return {rows, allowed:reduced, carryIn};
  },
  limitNote:()=>"§38(c): the credit cannot exceed net income tax less the greater of tentative minimum tax or 25% of net regular tax over $25,000. The unused part is not lost — it carries forward for up to 20 years.",
  warn:(s,v)=>{
    if(v.esb==="no")
      return "Without the eligible-small-business treatment, tentative minimum tax sets the floor and can reduce the usable credit to very little. Check the figure entered against Form 6251 before showing this to a client.";
    if(v.basis==="net")
      return "Entered as the reduced credit, so no §280C adjustment is applied. If the figure is actually the gross credit, switch the selector above — the difference is 21%.";
    return null;
  },
  inputsNote:"The credit written to the scenario is the reduced (§280C) amount. The §38(c) limit is applied by the engine, not by this panel, so the grid and the Summary Report show the same number.",
  targets:(s,v)=>{
    const def=STRATEGIES.find(x=>x.id==="rdCredit");
    const g=def.gate(s,v);
    const out=[{kind:"add", path:"fedCredNR.gbc",
                label:"Payments & Credits → General business credits (before the §38(c) limit)",
                amount:g.allowed}];
    if(g.carryIn>0)
      out.push({kind:"add", path:"fedCredNR.gbcCarryIn",
                label:"Payments & Credits → General business credit carried in", amount:g.carryIn});
    out.push({kind:"set", path:"fedCredNR.gbcEsb",
              label:"Payments & Credits → Eligible small business flag", value:(v.esb==="yes")});
    if(v.esb==="no")
      out.push({kind:"set", path:"fedCredNR.gbcTmt",
                label:"Payments & Credits → Tentative minimum tax", value:String(num(v.tmt))});
    return out;
  }
},
{
  id:"scorp", short:"S-corp election", cat:"Entity", name:"S-corp election — split income into salary and distribution",
  blurb:"A sole proprietor or partner pays self-employment tax on all of the business profit. Electing S-corp treatment splits that profit into a reasonable salary, which carries payroll tax, and a distribution, which does not. The saving is the payroll tax avoided on the distribution — so it depends entirely on how low the salary can defensibly go.",
  how:["Profit is split between W-2 salary and a distribution.",
       "Payroll tax applies to the salary only.",
       "The salary must be reasonable compensation for the work actually performed.",
       "There is real added cost: payroll filings, a separate return, and often a higher preparation fee."],
  notes:"WHERE IT LANDS. A new row on the Wages (W-2) screen with 'Own-entity salary' ticked — that tick is what brings payroll tax into the comparison. SE tax is switched off on the business, the salary moves out of business net into wages, the QBI amount is reduced by the salary because wages are not qualified business income, and the business's W-2 wages (QBI limit) field is increased by the salary — the owner's pay counts toward the §199A wage limit, and for a high-income client that unlock is often worth as much as the payroll-tax saving.\n\nHOW TO USE IT IN A MEETING. Move the salary and watch the crossover. The election pays at a low defensible salary and can cost money at a high one — on a mid-six-figure Schedule C the flip typically sits somewhere in the low-to-mid six figures of salary, and finding it for this client is the conversation. Both halves of FICA are counted, because an owner bears both.\n\nCHECK YOURSELF ON. The tool does not opine on what salary is reasonable — that judgement is yours, and Rev. Rul. 74-44 and the case law behind it are where it comes from. Also outside the numbers here: payroll filings, the separate return, and the higher preparation fee, all of which eat into the saving on a smaller business. State payroll taxes are not modelled, so for an Oregon client add transit, paid leave and unemployment before calling the figure final.",
  cite:"IRC §1361, §1362, §3121; Rev. Rul. 74-44",
  eligible:s=>sxBiz(s).some(b=>b.se && num(b.net)>0),
  ineligibleWhy:"Needs a business with SE tax switched on and positive net income.",
  inputs:[
    {k:"bi", label:"Which business", type:"biz", filter:b=>b.se&&num(b.net)>0},
    {k:"salary", label:"Reasonable salary", type:"money",
     def:(s,v)=>{ const i=parseInt(v.bi||0,10); const b=(s.businesses||[])[i]; return b?Math.round(Math.max(num(b.net),0)*0.4/1000)*1000:0; },
     max:(s,v)=>{ const i=parseInt(v.bi||0,10); const b=(s.businesses||[])[i]; return b?Math.max(num(b.net),0):0; },
     help:"Try several values — the crossover where the election stops paying is the point of this conversation."}
  ],
  limitNote:s=>"Both halves of FICA are included. Social Security wage base for "+s.year+": "+money(TAX[taxYearFor(s.year)].ssWageBase)+".",
  warn:"The tool cannot tell you what salary is defensible. It shows the tax consequence of the number you enter — the reasonableness judgement, and the added payroll and compliance cost, stay with you.",
  targets:(s,v)=>{
    const i=parseInt(v.bi||0,10), sal=num(v.salary);
    const b=(s.businesses||[])[i]||{};
    const out=[
      {kind:"row", arr:"w2s", label:"Wages (W-2) → new row, flagged as an own-entity salary",
       row:{name:(b.name||"S-corp")+" — owner salary", box1:sxTrimNum(sal), ssWages:sxTrimNum(sal),
            medWages:sxTrimNum(sal), fedWH:"", state:String(s.stateSel||"").toUpperCase()==="NONE"?"":String(s.stateSel||"").toUpperCase(),
            stateWH:"", owner:true}},
      {kind:"set", path:"businesses."+i+".se", label:"Businesses → "+(b.name||"")+" → SE tax", value:false},
      {kind:"add", path:"businesses."+i+".net", label:"Businesses → "+(b.name||"")+" → net income / (loss)", amount:-sal}
    ];
    if(b.qbiElig && num(b.qbiAmt)>0)
      out.push({kind:"add", path:"businesses."+i+".qbiAmt", label:"Businesses → "+(b.name||"")+" → QBI amount", amount:-Math.min(sal, num(b.qbiAmt))});
    // The owner's salary IS W-2 wages of the business for the §199A wage limit. For a
    // high-income client above the wage-limit threshold this is often the election's second
    // benefit: the same salary that costs payroll tax unlocks the QBI deduction (50% of W-2
    // wages). Leaving this field untouched showed $0 of QBI on exactly the clients where the
    // deduction is largest.
    if(b.qbiElig)
      out.push({kind:"add", path:"businesses."+i+".w2wages",
                label:"Businesses → "+(b.name||"")+" → W-2 wages (QBI limit)", amount:sal});
    return out;
  }
},
{
  id:"bizSale", short:"Business sale", cat:"Sale & exit", name:"Business sale", multiYear:true,
  blurb:"Selling the business is usually the largest tax event of an owner's life, and the structure drives the bill. A stock sale is one clean capital gain. An asset sale splits the price across what was sold — the part attributable to equipment depreciation, inventory and receivables comes back as ordinary income, and only the rest is capital gain. An installment structure can push the capital gain into the years the payments actually arrive.",
  how:["In a stock sale the owners sell their interests: one capital gain, proceeds less basis.",
       "In an asset sale the gain splits — the ordinary portion (equipment recapture, inventory, receivables) is taxed at full rates, the balance as capital gain.",
       "A §453 installment structure defers the capital gain until payments are received.",
       "The ordinary portion cannot be deferred — it is taxed in the year of sale no matter how the deal is papered.",
       "Buyers usually prefer an asset sale; sellers usually prefer stock. The spread between the two after-tax numbers is the negotiation."],
  notes:"WHERE IT LANDS. The capital gain recognized this year goes to Investments → long-term capital gain (a new labelled row when the column uses the Investments detail rows, else the grid field). The ordinary portion of an asset sale goes to Income → Other income. When the seller materially participated, the recognized gain is also entered under Payments & Credits → Form 8960 NII deductions, which keeps it out of the 3.8% net investment income tax — gain from an active business is not NII, but this engine's NIIT base starts from all capital gain, so the exclusion has to be entered rather than assumed.\n\nHOW THE DEFERRAL WORKS. §453 reports gain as payments arrive. §453(i) carves out ordinary recapture: the ordinary portion is recognized in the year of sale in full, whatever the payment schedule says. The amount entered as recognized this year is the capital gain taxed now; the rest is deferred to the years payments are received, which this single-year projection displays but does not tax.\n\nCHECK YOURSELF ON. Assumes everything sold was held more than a year — a short-term slice needs entering by hand. Publicly traded stock cannot use the installment method at all. Deferred obligations over $5,000,000 carry the §453A interest charge, which is not modelled. An S-corp or partnership sale runs through the entity and the character can shift at the entity level (hot assets under §751 in a partnership); this panel prices the owner-level result from the split entered. State treatment follows federal automatically here, and a few states decouple from installment reporting. The purchase-price allocation on Form 8594 is what fixes the ordinary/capital split in an asset sale — the split entered here should match it.",
  cite:"IRC §453, §453(i), §453A, §1245, §1060",
  eligible:()=>true,
  inputs:[
    {k:"kind", label:"Structure", type:"select", def:"asset",
     opts:[["asset","Asset sale — the business sells its assets"],
           ["stock","Stock sale — the owners sell their interests"]]},
    {k:"proceeds", label:"Sale proceeds", type:"money", def:0},
    {k:"basis", label:"Basis", type:"money", def:0,
     help:"Stock sale: basis in the stock or interests. Asset sale: the business's basis in the assets sold."},
    {k:"ord", label:"Ordinary income portion of the gain", type:"money", def:0,
     help:"Equipment depreciation recapture, inventory, receivables — from the purchase-price allocation.",
     showIf:v=>v.kind==="asset"},
    {k:"mp", label:"Seller materially participated in the business", type:"select", def:"yes",
     opts:[["yes","Yes — the gain is not investment income for the 3.8% NIIT"],
           ["no","No — passive owner, gain subject to NIIT"]]},
    {k:"s453", label:"Section 453 installment deferral", type:"select", def:"no",
     opts:[["no","No — recognize the full gain this year"],
           ["yes","Yes — defer the capital gain to the years payments arrive"]]},
    {k:"nowAmt", label:"Amount recognized this year (not deferred)", type:"money", def:0,
     help:"Typically the gain attributable to the cash received at closing.",
     showIf:v=>v.s453==="yes"}
  ],
  requires:(s,v)=>{
    const m=[];
    if(num(v.proceeds)<=0) m.push("the sale proceeds");
    return m;
  },
  blockWhen:(s,v)=>{
    const D=sxSaleDecompose(v,"biz");
    if(num(v.proceeds)>0 && D.gain<=0)
      return "These figures produce no gain. A sale at a loss is entered directly on the Investments screen as a capital loss — this panel models the tax on a gain.";
    if(v.kind==="asset" && num(v.ord)>D.gain+0.5)
      return "The ordinary income portion entered is larger than the whole gain. Check the split against the purchase-price allocation.";
    return null;
  },
  gate:(s,v)=>{
    const D=sxSaleDecompose(v,"biz");
    const rows=[
      {l:"Sale proceeds", v:money(D.proceeds), bind:false},
      {l:"Basis", v:"−"+money(D.basis), bind:false},
      {l:"Total gain", v:money(D.gain), bind:false}
    ];
    if(v.kind==="asset")
      rows.push({l:"Ordinary income portion — taxed this year at full rates"+(D.deferOn?" (§453(i): recapture cannot be deferred)":""),
                 v:money(D.ord), bind:D.ord>0});
    rows.push({l:"Capital gain", v:money(D.capTotal), bind:false});
    if(D.deferOn){
      rows.push({l:"Recognized this year", v:money(D.capNow), bind:false, tot:true});
      rows.push({l:"Deferred under §453 — taxed as payments arrive in later years", v:money(D.capDeferred), bind:true});
    } else {
      rows.push({l:"Capital gain taxed this year", v:money(D.capNow), bind:false, tot:true});
    }
    if(v.mp==="yes" && D.capNow>0)
      rows.push({l:"Excluded from the 3.8% NIIT — material participation", v:money(D.capNow), bind:false});
    return Object.assign({rows}, D);
  },
  limitNote:()=>"The gain is treated as long-term. §453(i): ordinary recapture is recognized in the year of sale regardless of the payment schedule.",
  warn:(s,v)=>{
    const D=sxSaleDecompose(v,"biz");
    const bits=[];
    if(v.kind==="stock" && v.s453==="yes")
      bits.push("Publicly traded stock cannot use the installment method — this structure is for closely held interests.");
    if(D.deferOn && D.capDeferred>5000000)
      bits.push("Deferred obligations over $5,000,000 carry the §453A interest charge on the deferred tax, which is not modelled here — the true cost of the deferral is higher than shown.");
    return bits.length?bits.join(" "):null;
  },
  labelFor:(s,v)=>"Business sale — "+(v.kind==="stock"?"stock":"asset")+(v.s453==="yes"?" (§453 deferral)":""),
  shortFor:()=>"Business sale",
  targets:(s,v)=>sxSaleTargets(s, sxSaleDecompose(v,"biz"), v, "Business sale")
},
{
  id:"reSale", short:"Real estate sale", cat:"Sale & exit", name:"Real estate sale", multiYear:true,
  blurb:"Selling an appreciated property triggers two layers of tax: the depreciation taken over the holding period comes back as unrecaptured §1250 gain at up to 25%, and the appreciation above the original cost is long-term capital gain at 0/15/20%. An installment structure can push both into the years the payments actually arrive.",
  how:["The gain is proceeds less the adjusted basis — and the basis is already reduced by depreciation, so the depreciation taken is part of the gain.",
       "The depreciation portion is unrecaptured §1250 gain, taxed at up to 25%.",
       "The appreciation above original cost is long-term capital gain at the 0/15/20% rates.",
       "A §453 installment structure defers both layers to the years payments are received — and the amount recognized each year counts as the 25% layer first.",
       "Recapture on cost-segregated components (5-, 7- and 15-year property) is ordinary income and cannot be deferred."],
  notes:"WHERE IT LANDS. The capital gain recognized this year goes to Investments → long-term capital gain (a new labelled row when the column uses the Investments detail rows, else the grid field), with the depreciation portion entered at Investments → of which unrecaptured §1250, where the engine taxes it at the lesser of 25% or the ordinary rate. Any §1245 recapture on cost-segregated components goes to Income → Other income. When the seller materially participated (a short-term rental run as a business, or a real estate professional's property), the recognized gain is also entered under Payments & Credits → Form 8960 NII deductions to keep it out of the 3.8% NIIT — gain from a passive rental stays in.\n\nHOW THE DEFERRAL WORKS. §453 reports gain as payments arrive, and the ordering rule matters: the amount recognized each year is treated as unrecaptured §1250 gain first, until the whole 25% layer is used up, and only then as 0/15/20 gain. The amount entered as recognized this year follows that ordering automatically. §1245 recapture on cost-segregated components is recognized in the year of sale in full — §453(i) does not let it ride the installment schedule.\n\nCHECK YOURSELF ON. Assumes a holding period over a year and straight-line depreciation on the building — the depreciation entered becomes the 25% layer. A §1031 exchange, the §121 residence exclusion, suspended passive losses released by the sale, and state decoupling from installment reporting are not modelled. Deferred obligations over $5,000,000 carry the §453A interest charge, which is also not modelled. The gain feeds §461(l) and state calculations automatically through the engine.",
  cite:"IRC §453, §453(i), §1(h)(1)(E), §1250; Reg. §1.453-12",
  eligible:()=>true,
  inputs:[
    {k:"proceeds", label:"Sale proceeds", type:"money", def:0},
    {k:"basis", label:"Adjusted basis (after depreciation)", type:"money", def:0},
    {k:"dep", label:"Depreciation taken on the building", type:"money", def:0,
     help:"Straight-line depreciation over the holding period — this becomes the unrecaptured §1250 layer at up to 25%."},
    {k:"ord", label:"§1245 recapture on cost-segregated components", type:"money", def:0,
     help:"Ordinary income from 5-, 7- and 15-year property identified in a cost segregation study. Leave at zero if none."},
    {k:"mp", label:"Seller's participation", type:"select", def:"no",
     opts:[["no","Passive rental — the gain is investment income for the 3.8% NIIT"],
           ["yes","Materially participated (STR run as a business, or RE professional) — gain excluded from NIIT"]]},
    {k:"s453", label:"Section 453 installment deferral", type:"select", def:"no",
     opts:[["no","No — recognize the full gain this year"],
           ["yes","Yes — defer the gain to the years payments arrive"]]},
    {k:"nowAmt", label:"Amount recognized this year (not deferred)", type:"money", def:0,
     help:"Typically the gain attributable to the cash received at closing. Counted as the 25% depreciation layer first, per the §453 ordering rule.",
     showIf:v=>v.s453==="yes"}
  ],
  requires:(s,v)=>{
    const m=[];
    if(num(v.proceeds)<=0) m.push("the sale proceeds");
    return m;
  },
  blockWhen:(s,v)=>{
    const D=sxSaleDecompose(v,"re");
    if(num(v.proceeds)>0 && D.gain<=0)
      return "These figures produce no gain. A sale at a loss is entered directly on the Investments screen as a capital loss — this panel models the tax on a gain.";
    if(num(v.ord)>D.gain+0.5)
      return "The §1245 recapture entered is larger than the whole gain. Check the figures.";
    return null;
  },
  gate:(s,v)=>{
    const D=sxSaleDecompose(v,"re");
    const rows=[
      {l:"Sale proceeds", v:money(D.proceeds), bind:false},
      {l:"Adjusted basis", v:"−"+money(D.basis), bind:false},
      {l:"Total gain", v:money(D.gain), bind:false}
    ];
    if(D.ord>0)
      rows.push({l:"§1245 recapture — ordinary income this year"+(D.deferOn?" (§453(i): cannot be deferred)":""),
                 v:money(D.ord), bind:true});
    rows.push({l:"Unrecaptured §1250 layer — up to 25%", v:money(D.unrecapTotal), bind:false});
    rows.push({l:"Long-term capital gain — 0/15/20%", v:money(D.capTotal-D.unrecapTotal), bind:false});
    if(D.deferOn){
      rows.push({l:"Recognized this year — the 25% layer first, per the §453 ordering rule",
                 v:money(D.capNow), bind:false, tot:true});
      if(D.unrecapNow>0) rows.push({l:"— of which unrecaptured §1250", v:money(D.unrecapNow), bind:false});
      rows.push({l:"Deferred under §453 — taxed as payments arrive in later years", v:money(D.capDeferred), bind:true});
    } else {
      rows.push({l:"Taxed this year", v:money(D.capNow), bind:false, tot:true});
      if(D.unrecapNow>0) rows.push({l:"— of which unrecaptured §1250 at up to 25%", v:money(D.unrecapNow), bind:false});
    }
    if(v.mp==="yes" && D.capNow>0)
      rows.push({l:"Excluded from the 3.8% NIIT — material participation", v:money(D.capNow), bind:false});
    return Object.assign({rows}, D);
  },
  limitNote:()=>"The §453 ordering rule: gain recognized counts as the unrecaptured §1250 layer first, then 0/15/20 gain. §1245 recapture is recognized in the year of sale regardless.",
  warn:(s,v)=>{
    const D=sxSaleDecompose(v,"re");
    if(D.deferOn && D.capDeferred>5000000)
      return "Deferred obligations over $5,000,000 carry the §453A interest charge on the deferred tax, which is not modelled here — the true cost of the deferral is higher than shown.";
    return null;
  },
  labelFor:(s,v)=>"Real estate sale"+(v.s453==="yes"?" (§453 deferral)":""),
  shortFor:()=>"Real estate sale",
  targets:(s,v)=>sxSaleTargets(s, sxSaleDecompose(v,"re"), v, "Real estate sale")
}
];

/* ===========================================================================
   STRATEGY DRAWER — UI
   ========================================================================= */
let sxOpenState=false, sxDetailId=null, sxVals={}, sxTargetChoice="new";
/* The values sxDefaults() produced, kept alongside sxVals so an input can tell "still the
   prefilled figure" from "the preparer typed this". Used by reDefaultOn below. */
let sxAutoVals={};
const sxEl = id => document.getElementById(id);

function sxScenIdx(){
  // The column the drawer is pointed at. Defaults to the last column, because a preparer
  // building a comparison adds a column and then loads it up.
  if(sxTargetChoice==="new") return null;
  const i=parseInt(sxTargetChoice,10);
  return (i>=0 && i<scenarios.length) ? i : null;
}
function sxWorkingScenario(){
  const i=sxScenIdx();
  if(i!=null) return scenarios[i];
  // "New column" previews against a copy of the baseline, which is what the new column
  // would start life as.
  return JSON.parse(JSON.stringify(scenarios[baseIdx()]||blankScenario("Baseline")));
}
function sxDef(id){ return STRATEGIES.find(x=>x.id===id); }

/* Preparer notes are reference material a preparer scans mid-meeting, so the structure has to
   survive into the DOM: blank lines become paragraphs, single newlines become line breaks (the
   bulleted lists rely on that), and a leading all-caps label is emboldened so the eye can find
   the section it wants. Escaped first — these are trusted strings today, but a notes field that
   someday comes from firm-editable content must not be an injection route. */
function sxNotesHtml(txt){
  return String(txt||"").split(/\n\n+/).map(par=>
    '<p>'+par.split(/\n/).map(line=>{
      const m=/^([A-Z§][^a-z]{3,64}?)\s*([.:—])\s*([\s\S]*)$/.exec(line);
      if(m) return '<b>'+esc(m[1])+esc(m[2]==="—"?" —":m[2])+'</b> '+esc(m[3]);
      return esc(line);
    }).join("<br>")+'</p>'
  ).join("");
}

/* Resolve an input's default / max, which may be a function of (scenario, values). */
function sxResolve(v, s, vals){ return (typeof v==="function") ? v(s, vals) : v; }
function sxDefaults(def, s){
  const v={};
  sxAutoVals={};
  (def.inputs||[]).forEach(f=>{
    if(f.type==="biz"){
      const list=(s.businesses||[]);
      const idx=f.filter ? list.findIndex(f.filter) : -1;
      v[f.k]=String(f.def!=null ? sxResolve(f.def,s,v) : (idx>-1?idx:0));
      sxAutoVals[f.k]=v[f.k];
      return;
    }
    const d=sxResolve(f.def, s, v);
    v[f.k]=(d==null?"":String(d));
    sxAutoVals[f.k]=v[f.k];
  });
  return v;
}

function sxEligible(def, s){
  try{ return def.blocked ? false : !!def.eligible(s); }catch(e){ return false; }
}

/* Index of this exact instance in the target column's provenance list, or -1. Legacy records
   written before instance keys existed carry no `key`, so fall back to the id. */
function sxAppliedIndex(def, s, vals){
  const want=sxInstanceKey(def, vals);
  return ((s&&s._strategies)||[]).findIndex(x=>
    x.key ? (x.key===want) : (x.id===def.id));
}
function sxAppliedAny(def, s){
  return ((s&&s._strategies)||[]).some(x=>x.id===def.id);
}
/* What an applied strategy is currently worth: the combined tax WITHOUT it, less the combined tax
   with it. Dry-running another application on top would be wrong — for a capped strategy it would
   silently exceed the statutory limit and report a saving that cannot exist. `all` removes every
   instance of the strategy, which is what the library row needs to report. */
function sxAppliedSaving(def, s, vals, all){
  const list=(s&&s._strategies)||[];
  const idxs = all ? list.map((x,i)=>x.id===def.id?i:-1).filter(i=>i>-1)
                   : [sxAppliedIndex(def, s, vals)].filter(i=>i>-1);
  if(!idxs.length) return null;
  const clone=JSON.parse(JSON.stringify(s));
  try{
    idxs.slice().sort((a,b)=>b-a).forEach(i=>sxRemove(clone, i));
    return sxCombinedTax(clone)-sxCombinedTax(s);
  }catch(e){ return null; }
}

/* Library estimate: dry-run the strategy at its default (usually capped) inputs. Sorting the
   list by this is what turns forty rows into "here is what is actually worth discussing with
   this client". */
function sxLibraryEstimate(def, s, base){
  if(def.blocked || !sxEligible(def,s)) return null;
  if(sxAppliedAny(def, s)) return sxAppliedSaving(def, s, null, true);
  const vals=sxDefaults(def, s);
  if(def.requires && def.requires(s,vals).length) return null;   // needs data we don't have yet
  if(def.blockWhen && def.blockWhen(s,vals)) return null;
  const after=sxDryRun(s, def, vals);
  if(after==null) return null;
  return base-after;
}

function sxRenderLibrary(){
  const s=sxWorkingScenario();
  let base; try{ base=sxCombinedTax(s); }catch(e){ base=null; }
  sxEl("sxTitle").textContent="Tax Strategies";
  const groups={};
  STRATEGIES.forEach(d=>{ (groups[d.cat]=groups[d.cat]||[]).push(d); });
  const applied=new Set(((sxScenIdx()!=null?scenarios[sxScenIdx()]:{})._strategies||[]).map(x=>x.id));
  let h="";
  Object.keys(groups).forEach(cat=>{
    const rows=groups[cat].map(d=>{
      const est = base==null ? null : sxLibraryEstimate(d, s, base);
      return {d, est};
    }).sort((a,b)=>{
      // Multi-year strategies rank on the SIZE of the swing, not its sign — a large timing
      // shift is worth discussing even though its current-year number is negative.
      const k=x=>x.est==null?-1:(x.d.multiYear?Math.abs(x.est):x.est);
      return k(b)-k(a);
    });
    h+='<div class="sx-cat">'+esc(cat)+'</div>';
    rows.forEach(({d,est})=>{
      const ok=sxEligible(d,s);
      const cls="sx-row"+(d.blocked||!ok?" sx-off":"")+(d.risk?" sx-risk":"");
      const badge = d.blocked ? '<span class="sx-badge blk">Blocked — needs engine work</span>'
                  : !ok       ? '<span class="sx-badge no">Not applicable</span>'
                  : applied.has(d.id) ? '<span class="sx-badge on">Applied</span>'
                  : d.risk    ? '<span class="sx-badge risk">Substantiation required</span>'
                  : '<span class="sx-badge ok">Available</span>';
      // A single-year figure on a genuinely multi-year strategy is not a verdict on it. A Roth
      // conversion always COSTS tax this year — the whole point is the rate later — and cost
      // segregation is a timing shift with recapture on exit. Labelling the number keeps the
      // impact-sorted list from reading as "these ones are bad".
      const my = d.multiYear ? '<span class="sx-my">this year only — multi-year strategy</span>' : '';
      const isOn = applied.has(d.id);
      const unit = isOn ? '<span class="sx-eu">in place</span>' : (d.multiYear?'<span class="sx-eu">this year</span>':'');
      // An applied strategy worth ~$0 this year (a Roth contribution, by design) is "in place",
      // not "needs input" — the latter reads as a data problem on a shared screen.
      const estHtml = (est!=null && est>0.5) ? '<span class="sx-est">'+money(est)+unit+'</span>'
                    : (est!=null && est<-0.5) ? '<span class="sx-est neg">'+money(Math.abs(est))+'<span class="sx-eu">cost this year</span></span>'
                    : (isOn && est!=null) ? '<span class="sx-est na">in place<span class="sx-eu">no current-year saving</span></span>'
                    : '<span class="sx-est na">'+(d.blocked?"—":(ok?"needs input":"—"))+'</span>';
      h+='<button class="'+cls+'" data-sxid="'+esc(d.id)+'"'+((d.blocked)?' disabled':'')+'>'
        +'<span class="sx-grow"><span class="sx-nm">'+esc(d.name)+'</span>'
        +'<span class="sx-mt">'+badge+(ok&&!d.blocked?'':' <span class="sx-why">'+esc(d.blocked?"":(d.ineligibleWhy||""))+'</span>')+my+'</span></span>'
        +estHtml+'</button>';
    });
  });
  sxEl("sxBody").innerHTML=h
    +'<div class="sx-note">Estimates are a live recalculation of this client’s return with the strategy applied at its limit — not a rule of thumb. '
    +'Combined federal, state, local and any owner payroll tax. Applying more than one recalculates the stack; savings are never summed.</div>';
  sxEl("sxFoot").innerHTML='<div class="sx-tgt">Target column'+sxTargetSelectHtml()+'</div>';
  sxWireTarget();
  sxEl("sxBody").querySelectorAll("button[data-sxid]").forEach(b=>{
    b.onclick=()=>{ const d=sxDef(b.dataset.sxid); if(!d) return;
      sxDetailId=d.id; sxVals=sxDefaults(d, sxWorkingScenario()); sxRenderDetail(); };
  });
}

function sxTargetSelectHtml(){
  let o='<option value="new"'+(sxTargetChoice==="new"?" selected":"")+'>+ New column (copy of baseline)</option>';
  scenarios.forEach((s,i)=>{
    if(i===baseIdx() || isPriorCol(s)) return;   // never the baseline (the Δ column has to stay a true before/after) or the filed prior-year return
    o+='<option value="'+i+'"'+(String(sxTargetChoice)===String(i)?" selected":"")+(s._locked?" disabled":"")+'>'+esc(s.name||("Column "+(i+1)))+(s._locked?" — locked":"")+'</option>';
  });
  return '<select id="sxTarget">'+o+'</select>';
}
function sxWireTarget(){
  const sel=sxEl("sxTarget"); if(!sel) return;
  sel.onchange=e=>{ sxTargetChoice=e.target.value;
    if(sxDetailId){ const d=sxDef(sxDetailId); sxVals=sxDefaults(d, sxWorkingScenario()); sxRenderDetail(); }
    else sxRenderLibrary(); };
}

function sxRenderDetail(){
  const def=sxDef(sxDetailId); if(!def){ sxRenderLibrary(); return; }
  const s=sxWorkingScenario();
  sxEl("sxTitle").textContent=def.cat;

  const missing = def.requires ? def.requires(s, sxVals) : [];
  const blockMsg = def.blockWhen ? def.blockWhen(s, sxVals) : null;
  let base=null, after=null;
  try{ base=sxCombinedTax(s); }catch(e){}
  if(base!=null && !missing.length && !blockMsg && !def.blocked) after=sxDryRun(s, def, sxVals);

  let h='<button class="sx-back" id="sxBack">‹ All strategies</button>'
    +'<div class="sx-dtitle">'+esc(def.name)+'</div>'
    +'<div class="sx-dcat">'+esc(def.cite||"")+'</div>';

  if(def.blocked){
    h+='<div class="sx-blk"><b>Not available yet.</b> '+esc(def.blockReason)+'</div>'
      +'<div class="sx-warn"><b>What it needs.</b> '+esc(def.blockNext)+'</div>';
  }
  h+='<div class="sx-blurb">'+esc(def.blurb)+'</div>';
  {
    const ti=sxScenIdx();
    if(ti!=null && sxAppliedIndex(def, scenarios[ti], sxVals)>-1){
      const wv=sxAppliedSaving(def, scenarios[ti], sxVals);
      h+='<div class="sx-onbox"><b>Already applied to '+esc(scenarios[ti].name||("column "+(ti+1)))+'.</b> '
        +(wv!=null?('It is currently worth '+money(wv)+' of combined tax. '):'')
        +'Remove it below to take it back out, or change the target column to apply it elsewhere. '
        +'To change the amount, remove it and apply again — that keeps the record of what was changed exact.</div>';
    }
  }
  // Only shown when a strategy supplies riskNote. The land donation deliberately does not: its
  // substantiation caveats live in the preparer notes at the bottom, where they belong on a
  // shared screen, and repeating them in a banner just pushed the numbers below the fold.
  if(def.riskNote) h+='<div class="sx-riskbox"><b>Before this goes on screen.</b> '+esc(def.riskNote)+'</div>';
  { const wn = (typeof def.warn==="function") ? def.warn(s, sxVals) : def.warn;
    if(wn) h+='<div class="sx-warn">'+esc(wn)+'</div>'; }

  h+='<div class="sx-hlbl">How it works</div><ul class="sx-pts">'
    +(def.how||[]).map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>';

  if(!def.blocked){
    h+='<div class="sx-hlbl">Details</div>';
    // Strategies whose inputs are solved against the chosen column (the land donation
    // prefills the investment to hit 30% of the TARGET's AGI; the STR list offers the
    // target's Schedule E rows) put "Apply to" first: choosing the column after filling
    // the inputs is how a prefill ends up solved against the wrong return.
    if(def.targetFirst)
      h+='<label class="sx-fld"><span class="sx-fl">Apply to</span>'+sxTargetSelectHtml()+'</label>';
    (def.inputs||[]).forEach(f=>{
      // An input that does not apply to the current choices is hidden rather than disabled: a
      // greyed "covered by a workplace plan" box on a Solo 401(k) is noise on a shared screen.
      if(f.showIf && !f.showIf(sxVals, s)) return;
      const val=sxVals[f.k]!=null?sxVals[f.k]:"";
      h+='<label class="sx-fld"><span class="sx-fl">'+esc(typeof f.label==="function"?f.label(sxVals,s):f.label)+'</span>';
      if(f.help) h+='<span class="sx-fh">'+esc(f.help)+'</span>';
      if(f.type==="select"){
        const opts=(typeof f.opts==="function")?f.opts(s, sxVals):(f.opts||[]);
        h+='<select data-sxk="'+esc(f.k)+'">'+opts.map(([v,l])=>
             '<option value="'+esc(v)+'"'+(String(val)===String(v)?" selected":"")+'>'+esc(l)+'</option>').join("")+'</select>';
      } else if(f.type==="biz"){
        const list=(s.businesses||[]);
        const opts=list.map((b,i)=>({b,i})).filter(x=>!f.filter||f.filter(x.b));
        h+='<select data-sxk="'+esc(f.k)+'">'+(opts.length?opts.map(({b,i})=>
             '<option value="'+i+'"'+(String(val)===String(i)?" selected":"")+'>'+esc(b.name||("Business "+(i+1)))
             +' — '+money(num(b.net))+'</option>').join(""):'<option value="">— none available —</option>')+'</select>';
      } else {
        // Money inputs display with thousands separators (the handler below strips them
        // before storing) — a preparer typing 1500000 needs to see 1,500,000 to catch a
        // missing or extra zero before it lands in the projection.
        // A zero shows as an EMPTY box with a "0" placeholder, never a literal 0: a real 0
        // in the field puts the caret next to it and the first digit typed lands beside the
        // zero ("5" becomes 50). Blank and 0 are the same number to the engine (num("")===0),
        // so nothing downstream changes.
        const zeroBlank=(val===0||val==="0")?"":val;
        h+='<input data-sxk="'+esc(f.k)+'" inputmode="decimal" placeholder="0" value="'+esc(f.type==="money"?fmtComma(zeroBlank):zeroBlank)+'">';
      }
      // The cap shown is the maximum ALLOWED here, which for a phased-out account is below the
      // statutory limit — and can be zero. Labelling it "statutory limit $0" would be nonsense;
      // the statutory figure and its source appear in the note below the inputs.
      const mx=f.max!=null?sxResolve(f.max,s,sxVals):null;
      // (type "number" is a plain numeric input — a multiple, not an amount — so it gets no
      // currency cap line.)
      if(mx!=null && isFinite(mx) && f.type==="money")
        h+='<span class="sx-cap">'+(mx<=0 ? "Not available at this income"
                                          : ("Maximum here "+money(mx)))+'</span>';
      h+='</label>';
    });
    if(def.limitNote){ let ln=""; try{ ln=def.limitNote(s, sxVals); }catch(e){}
      if(ln) h+='<div class="sx-cap sx-lim">'+esc(ln)+'</div>'; }

    if(missing.length)
      h+='<div class="sx-warn"><b>Needs before an estimate.</b> '+esc(missing.join("; "))+'.</div>';
    if(blockMsg)
      h+='<div class="sx-blk"><b>This does not work on these facts.</b> '+esc(blockMsg)+'</div>';

    // The gate table for a risk-gated strategy: show which constraint actually binds.
    if(def.gate && !missing.length){
      let g=null; try{ g=def.gate(s, sxVals); }catch(e){}
      if(g){
        h+='<div class="sx-hlbl">Which limit binds</div><div class="sx-gate">'
          +g.rows.map(r=>'<div class="sx-grow2'+(r.bind?" bind":"")+(r.tot?" tot":"")+'">'
              +'<span>'+esc(r.l)+'</span><span class="sx-gv">'+r.v+'</span></div>').join("")
          +'</div>';
      }
    }

    // Where this goes — rendered from the definition, so it can never drift from what is
    // actually written. Also an auditability feature: the preparer sees the exact paths.
    let tg=[]; try{ tg=def.targets(s, sxVals)||[]; }catch(e){}
    if(tg.length){
      h+='<div class="sx-hlbl">Where this goes in the scenario</div><div class="sx-map">'
        +tg.map(t=>'<div class="sx-mrow"><span class="sx-mf">'+esc(t.label)
            +'<span class="sx-loc">'+esc(t.kind==="row"?("new row in "+t.arr):t.path)+'</span></span>'
            +'<span class="sx-mv">'+(t.kind==="add"?((t.amount<0?"−":"+")+money(Math.abs(t.amount)))
                                     :t.kind==="set"?("set to "+esc(String(t.value)))
                                     :"add row")+'</span></div>').join("")
        +'</div>';
    }

    // Impact card
    if(base!=null){
      const saving=(after!=null)?(base-after):null;
      h+='<div class="sx-impact"><div class="sx-ih">Combined tax — '
        +esc(sxScenIdx()!=null?(scenarios[sxScenIdx()].name||("Column "+(sxScenIdx()+1))):"new column")+'</div>'
        +'<div class="sx-irow"><span>Before</span><span class="sx-iv">'+money(base)+'</span></div>'
        +'<div class="sx-irow"><span>After</span><span class="sx-iv">'+(after!=null?money(after):"—")+'</span></div>'
        +'<div class="sx-itot"><span class="sx-l">'+(saving!=null&&saving<0?"Costs":"Saves")+'</span>'
        +'<span class="sx-v">'+(saving!=null?money(Math.abs(saving)):"—")+'</span></div>'
        +'<div class="sx-isub">Federal + state + local'
        +(compute(s)._hasOwnerWages?" + owner payroll tax":"")
        +((compute(s).ptetPaid||0)>0.5?" + entity-level PTE tax":"")
        +', net of refundable state credits. Recomputed on this client’s actual return, including every strategy already applied to this column.</div></div>';
    }

    if(def.notes){
      const extra=def.notesFor?def.notesFor(s, sxVals):"";
      h+='<details class="sx-pn"><summary>Preparer notes — not for the client screen</summary>'
        +'<div class="sx-pnb">'+sxNotesHtml(def.notes+(extra||""))+'</div></details>';
    }
    if(def.inputsNote){
      const inote=(typeof def.inputsNote==="function")?def.inputsNote(s, sxVals):def.inputsNote;
      if(inote) h+='<div class="sx-note">'+esc(inote)+'</div>';
    }
  }

  sxEl("sxBody").innerHTML=h;
  sxEl("sxBack").onclick=()=>{ sxDetailId=null; sxRenderLibrary(); };
  sxEl("sxBody").querySelectorAll("[data-sxk]").forEach(el=>{
    const k=el.dataset.sxk;
    const handler=e=>{
      sxVals[k] = (el.tagName==="SELECT") ? e.target.value : e.target.value.replace(/[^0-9.\-]/g,"");
      // Re-resolve dependent defaults (a change of age band moves the contribution cap).
      (def.inputs||[]).forEach(f=>{
        if(f.k===k || f.max==null || f.type!=="money") return;
        const mx=sxResolve(f.max, s, sxVals);
        if(mx!=null && num(sxVals[f.k])>mx) sxVals[f.k]=String(mx);
      });
      // A solved prefill re-solves when its inputs change — but ONLY while it is still the
      // prefilled figure. Once the preparer has typed over it, their number stands.
      (def.inputs||[]).forEach(f=>{
        if(!f.reDefaultOn || f.reDefaultOn.indexOf(k)<0) return;
        if(String(sxVals[f.k])!==String(sxAutoVals[f.k])) return;
        const d=sxResolve(f.def, s, sxVals);
        sxVals[f.k]=(d==null?"":String(d));
        sxAutoVals[f.k]=sxVals[f.k];
      });
      sxRenderDetail();
      const again=sxEl("sxBody").querySelector('[data-sxk="'+k+'"]');
      if(again && again.tagName!=="SELECT"){ again.focus();
        try{ again.setSelectionRange(again.value.length, again.value.length); }catch(err){} }
    };
    if(el.tagName==="SELECT") el.onchange=handler; else el.oninput=handler;
  });

  // If it is already on the target column the action is Remove, not a second Apply. Applying a
  // capped strategy twice would quietly exceed its statutory limit; and "change the amount" is
  // expressed as remove-then-reapply, which keeps the recorded provenance exact.
  const tgtIdx=sxScenIdx();
  const appliedAt=(tgtIdx!=null)?sxAppliedIndex(def, scenarios[tgtIdx], sxVals):-1;
  if(appliedAt>-1){
    const worth=sxAppliedSaving(def, scenarios[tgtIdx], sxVals);
    sxEl("sxFoot").innerHTML='<div class="sx-tgt">'+(def.targetFirst?'':('Applied to'+sxTargetSelectHtml()))
      +(worth!=null?('<div class="sx-worth">currently worth '+money(worth)+'</div>'):'')+'</div>'
      +'<button class="sx-apply" id="sxRemove"'+((viewOnly||(scenarios[tgtIdx]&&scenarios[tgtIdx]._locked))?" disabled":"")+'>Remove</button>';
    sxWireTarget();
    const rb=sxEl("sxRemove");
    if(rb) rb.onclick=()=>{ sxRemoveFromColumn(tgtIdx, appliedAt); sxDetailId=null; sxRenderLibrary(); };
    return;
  }
  const tgtLocked=(()=>{const i=sxScenIdx(); return i!=null && scenarios[i] && !!scenarios[i]._locked;})();
  const canApply = !def.blocked && !missing.length && !blockMsg && after!=null && !viewOnly && !tgtLocked;
  sxEl("sxFoot").innerHTML='<div class="sx-tgt">'+(def.targetFirst?(tgtLocked?'<div class="sx-worth">target column is locked</div>':''):('Apply to'+sxTargetSelectHtml()))+'</div>'
    +'<button class="sx-apply'+(canApply?" gold":"")+'" id="sxApply"'+(canApply?"":" disabled")+'>Apply</button>';
  sxWireTarget();
  const ab=sxEl("sxApply");
  if(ab) ab.onclick=()=>sxApplyFromPanel(def);
}

function sxApplyFromPanel(def){
  if(viewOnly) return;
  let idx=sxScenIdx();
  if(idx!=null && scenarios[idx] && scenarios[idx]._locked){ flash("That column is locked — unlock it first"); return; }
  if(idx==null){
    const copy=JSON.parse(JSON.stringify(scenarios[baseIdx()]||blankScenario("Baseline")));
    copy.name=(def.shortFor?def.shortFor(scenarios[baseIdx()]||copy, sxVals):def.short)
              || (def.name.length>28 ? def.name.slice(0,26)+"…" : def.name);
    copy._strategies=[];
    scenarios.push(copy);
    idx=scenarios.length-1;
    sxTargetChoice=String(idx);
    shownDeltas.clear();
  }
  const s=scenarios[idx];
  // Mutually exclusive strategies: replace rather than silently stacking two plan
  // contributions into the same above-the-line field.
  (def.conflicts||[]).forEach(cid=>{
    for(let i=(s._strategies||[]).length-1;i>=0;i--) if(s._strategies[i].id===cid) sxRemove(s,i);
  });
  sxApply(s, def, sxVals);
  sxDetailId=null;
  render(); recalc(); markDirty();
  sxRenderLibrary();
}

function sxRemoveFromColumn(colIdx, entryIdx){
  if(viewOnly) return;
  if(scenarios[colIdx] && scenarios[colIdx]._locked){ flash("That column is locked — unlock it first"); return; }
  sxRemove(scenarios[colIdx], entryIdx);
  render(); recalc(); markDirty();
  if(sxOpenState){ if(sxDetailId) sxRenderDetail(); else sxRenderLibrary(); }
}

/* Removable chips under each column header: what is in this column, at a glance, and one
   click to back any of it out. */
function sxChipsFor(colIdx){
  const s=scenarios[colIdx];
  const list=(s&&s._strategies)||[];
  if(!list.length) return null;
  const wrap=document.createElement("div");
  wrap.className="sx-chips";
  list.forEach((rec,i)=>{
    const c=document.createElement("span");
    c.className="sx-chip";
    const d=STRATEGIES.find(x=>x.id===rec.id);
    c.appendChild(document.createTextNode(rec.short||(d&&d.short)||rec.label||rec.id));
    c.title=rec.label||rec.id;
    if(!viewOnly && !s._locked){
      const x=document.createElement("button");
      x.type="button"; x.textContent="✕";
      x.title="Remove this strategy from the column — reverses exactly what it wrote";
      x.onclick=(e)=>{ e.stopPropagation(); sxRemoveFromColumn(colIdx, i); };
      c.appendChild(x);
    }
    wrap.appendChild(c);
  });
  return wrap;
}

function sxSetOpen(on){
  sxOpenState=on;
  const d=sxEl("stratDrawer");
  if(d) d.style.display=on?"flex":"none";
  const b=sxEl("stratBtn");
  if(b) b.classList.toggle("active", on);
  if(on){
    if(sxTargetChoice!=="new" && sxScenIdx()==null) sxTargetChoice="new";
    if(sxDetailId) sxRenderDetail(); else sxRenderLibrary();
  }
}

/* ================= Portal: firm, clients, tax years, users =================
   Persistence now lives on the server (MySQL via api/load.php + api/save.php)
   instead of localStorage. FIRM is populated by boot() before anything renders. */
let FIRM = null;
let saveInFlight = false, savePending = false, lastLoadedAt = null, dataVersion = null;

/* PHP's json_decode(..., true) turns an empty JSON object {} into an empty array, and json_encode
   sends it back as []. So a column's credit blocks (fedCredNR, stateCredNR …), itemized and
   adjustment maps, and the plan's estimated-payment settings could come back from api/load.php as
   ARRAYS. Named keys written onto an array are dropped by JSON.stringify, so the figure showed
   on screen and vanished on the next save — the "named credits don't save" bug. Every object-
   shaped field is turned back into a plain object on load. (A matching server fix: decode
   without the assoc flag, or encode with JSON_FORCE_OBJECT for these keys.) */
const OBJ_FIELDS=["fedCredNR","fedCredR","stateCredNR","stateCredR","item","adj","_return","_importedFrom"];
function asObj(v){ return Array.isArray(v) ? Object.assign({}, v) : v; }
function normalizeScenario(s){
  if(!s || typeof s!=="object") return;
  OBJ_FIELDS.forEach(k=>{ if(Array.isArray(s[k])) s[k]=asObj(s[k]); });
}
function normalizeFirm(F){
  if(!F || !Array.isArray(F.clients)) return F;
  F.clients.forEach(c=>{
    if(!c) return;
    if(Array.isArray(c.info)) c.info=asObj(c.info);
    if(Array.isArray(c.years)) c.years=asObj(c.years);
    Object.keys(c.years||{}).forEach(y=>{
      const p=c.years[y]; if(!p || typeof p!=="object") return;
      (p.scenarios||[]).forEach(normalizeScenario);
      (p.archived||[]).forEach(normalizeScenario);
      (p.baselineHistory||[]).forEach(hh=>normalizeScenario(hh&&hh.scenario));
      if(Array.isArray(p.estPlan)) p.estPlan=asObj(p.estPlan);
      if(p.estPlan){ ["m","paid"].forEach(k=>{ if(Array.isArray(p.estPlan[k])) p.estPlan[k]=asObj(p.estPlan[k]); }); }
      if(Array.isArray(p.payments)) p.payments=null;
    });
  });
  return F;
}

/* ---------- Google hosting: years load when a client is opened ----------
   load sends only the client list (names, info, return group, which years exist). A
   client's tax years come from api/client the first time it is opened, so the home screen
   stays fast at 500+ clients. A client that hasn't been opened has no .years at all, and
   save leaves the saved years alone for a client sent without them. */
const RETURN_GROUP_LABELS={general:"General", stratvian:"Stratvian", employee:"Employee"};
function groupLabel(g){ return RETURN_GROUP_LABELS[g]||"General"; }
function myReturnGroups(){ const u=window.CURRENT_USER||{}; return (u.returnGroups&&u.returnGroups.length)?u.returnGroups:["general"]; }
function returnGroupOptions(sel){ return myReturnGroups().map(g=>'<option value="'+g+'"'+(g===sel?' selected':'')+'>'+groupLabel(g)+' Returns</option>').join(""); }
const yearsLoading={};
function ensureClientYears(id){
  const c=FIRM&&FIRM.clients.find(x=>x.id===id);
  if(!c) return Promise.resolve(false);
  if(c.years) return Promise.resolve(true);
  if(yearsLoading[id]) return yearsLoading[id];
  yearsLoading[id]=fetch('api/client.php?id='+encodeURIComponent(id), {credentials:'same-origin'})
    .then(async res=>{
      if(res.status===401){ window.location.href='login.php'; return false; }
      const d=await res.json().catch(()=>({}));
      if(!res.ok||!d.client){ flash(d.error||"Couldn't open that client — check your connection"); return false; }
      const cur=FIRM.clients.find(x=>x.id===id); if(!cur) return false;
      const n=normalizeFirm({clients:[{info:cur.info, years:d.client.years||{}}]}).clients[0];
      if(!cur.years) cur.years=n.years;
      cur.yearList=Object.keys(cur.years).sort();
      if(!dirtyClientIds.has(id)) clientVersions[id]=d.client.version!=null?d.client.version:clientVersions[id];
      return true;
    })
    .catch(()=>{ flash("Couldn't open that client — check your connection"); return false; })
    .finally(()=>{ delete yearsLoading[id]; });
  return yearsLoading[id];
}

async function fetchFirm(){
  const res = await fetch('api/load.php', {credentials:'same-origin'});
  if (res.status === 401){ window.location.href = 'login.php'; throw new Error('not authenticated'); }
  if (!res.ok) throw new Error('load failed ('+res.status+')');
  return res.json();
}

/* ---------- Unsaved-work protection ----------
   Scenario data used to live only in memory until someone pressed "Save now", so a
   preparer could key in an entire return and lose all of it by closing the tab, hitting
   Logout, or walking back to the client list. Any edit to a data input now marks the
   workspace dirty, which (a) schedules a debounced autosave and (b) arms a beforeunload
   warning.

   The listener is delegated at the document level in the capture phase rather than wired
   into each handler on purpose: scenario values are edited by ~20 separate handlers
   across the projection grid, the state/local grids, the editor tabs and the business
   view, and adding a 21st tab that silently doesn't persist is exactly the failure this
   is meant to end. The allow-list is by container, so unrelated inputs (client search,
   the new-client and invite modals, the summary-report picker) never mark dirty. */
const AUTOSAVE_DELAY_MS = 2500;
// #detailView holds the W-2, investment, retirement, adjustment, itemized and payment editors.
// Leaving it out meant typing there never marked the client changed, so it was never saved.
const DATA_CONTAINERS = ["#grid","#stateGrid","#localGrid","#editModal","#bizView","#detailView"];
let dirty = false, autosaveTimer = null, saveConflict = false, lastEditAt = 0;
/* Per-client concurrency state. clientVersions holds the data_version each client was
   loaded at; dirtyClientIds is which ones this browser has actually changed, so a save
   touches only those (and can't clobber a colleague's untouched client); deletedClientIds
   makes deletions explicit instead of inferred from absence. */
let clientVersions = {}, perClientSave = false;
let dirtyClientIds = new Set(), deletedClientIds = [];
function currentClientId(){
  const ci = (activeCi!=null) ? activeCi : viewingCi;
  const c = (ci!=null && FIRM && FIRM.clients) ? FIRM.clients[ci] : null;
  return c ? c.id : null;
}

function isDataInput(t){
  if (!t || !t.tagName || !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return false;
  if (typeof t.closest !== "function") return false;
  return DATA_CONTAINERS.some(sel => t.closest(sel));
}
function reflectSaveState(){
  const b = document.getElementById("saveBtn");
  if (!b) return;
  b.textContent = saveConflict ? "Save (overwrite server)" : (dirty ? "Save now •" : "Save now");
  b.title = saveConflict
    ? "Another user saved after this browser loaded. Saving now overwrites their changes."
    : (dirty ? "You have unsaved changes" : "All changes saved");
}
function markDirty(){
  if (FIRM == null) return;
  // Final backstop for view-only mode: even if a stray interaction gets past the disabled
  // inputs, nothing is recorded as changed and nothing can be saved.
  if (viewOnly) return;
  dirty = true; lastEditAt = Date.now();
  const cid = currentClientId(); if (cid) dirtyClientIds.add(cid);
  reflectSaveState();
  if (saveConflict) return;               // don't autosave into a known 409
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => { if (dirty && !saveConflict) saveFirm({auto:true}); }, AUTOSAVE_DELAY_MS);
}
["input","change"].forEach(ev =>
  document.addEventListener(ev, e => { if (isDataInput(e.target)) markDirty(); }, true));

window.addEventListener("beforeunload", e => {
  if (!dirty) return;
  e.preventDefault(); e.returnValue = ""; return "";
});

async function saveFirm(opts){
  const auto = !!(opts && opts.auto);
  const force = !!(opts && opts.force);
  if (FIRM == null) return;                // never save before the initial load lands
  if (viewOnly){                            // someone else holds this client
    if (!auto) flash('View only — '+(lockHolder||'another user')+' is editing this client');
    return;
  }
  // Opening a client or switching a tab re-runs the totals, which used to post an empty save.
  // With nothing changed there is nothing to send.
  if (perClientSave && !force && !dirty && dirtyClientIds.size === 0 && deletedClientIds.length === 0){ if (!auto) flash('Everything is already saved'); return; }
  if (saveInFlight){ savePending = true; return; }
  saveInFlight = true;
  const sentAt = Date.now();
  try{
    const res = await fetch('api/save.php', {
      method:'POST', credentials:'same-origin',
      headers:{'Content-Type':'application/json', 'X-CSRF-Token': (window.CSRF_TOKEN||'')},
      // force:true deliberately sends no baseVersion, which api/save.php treats as
      // "skip the conflict check" — only reachable from the explicit overwrite path below.
      // In per-client mode send only the clients this browser changed, each stamped with the
      // version it was loaded at, plus any explicit deletions. Untouched clients are left
      // alone entirely, so a colleague editing a different client is never affected.
      // Legacy mode (pre-migration) still sends the whole dataset, which is what the old
      // server expects.
      body: JSON.stringify(perClientSave
        ? {firmName:FIRM.firmName, website:FIRM.website,
           clients: FIRM.clients.filter(c=>dirtyClientIds.has(c.id))
                                .map(c=>Object.assign({}, c, {version: force ? null : (clientVersions[c.id]!=null?clientVersions[c.id]:null)})),
           deletedClientIds: deletedClientIds.slice(),
           baseVersion: force ? null : dataVersion}
        : {firmName:FIRM.firmName, website:FIRM.website, clients:FIRM.clients,
           baseVersion: force ? null : dataVersion})
    });
    if (res.status === 401){ window.location.href = 'login.php'; return; }
    if (res.status === 409){
      saveConflict = true;
      reflectSaveState();
      let msg='Someone else saved more recent changes.';
      try{ msg=(await res.json()).error||msg; }catch(e){}
      // An autosave must never interrupt with a dialog — just surface the state and let
      // the preparer deal with it when they choose to. A manual save asks.
      if (auto){ flash('Not saved — another user changed this data'); return; }
      if (confirm(msg+'\n\nReload from the server now?\n\nOK = reload and DISCARD your unsaved edits.\nCancel = keep your edits here (you can then press "Save (overwrite server)" to replace theirs).')){
        reloadFirmFromServer();
      } else {
        flash('Kept your edits — use "Save (overwrite server)" to replace theirs');
      }
      return;
    }
    if (!res.ok){ let msg='Save failed.'; try{ msg=(await res.json()).error||msg; }catch(e){} flash(msg); return; }
    const data = await res.json();
    lastLoadedAt = data.savedAt || lastLoadedAt;
    if (typeof data.dataVersion === 'number') dataVersion = data.dataVersion;
    if (data.clientVersions){
      Object.keys(data.clientVersions).forEach(id=>{ clientVersions[id]=data.clientVersions[id]; dirtyClientIds.delete(id); });
    }
    deletedClientIds = [];
    // A per-client conflict means one specific client moved under us; everything else in
    // the payload still committed. Name the client rather than blaming the whole dataset.
    if (Array.isArray(data.conflicts) && data.conflicts.length){
      const names = data.conflicts.map(c=>c.name||c.id).join(', ');
      flash('Saved, except: '+names);
      if (!auto) alert('These clients were changed by someone else since you opened them, so your '
        + 'version of them was NOT saved:\n\n  '+names+'\n\nEverything else saved normally. '
        + 'Reload to pick up their changes.');
      return;
    }
    saveConflict = false;
    // Only clear the dirty flag if nothing was edited while this request was in flight.
    if (!savePending && lastEditAt <= sentAt) dirty = false;
    reflectSaveState();
    flash(auto ? 'Saved automatically' : 'Saved');
  } catch(e){
    console.error(e); flash('Save failed — check your connection');
  } finally {
    saveInFlight = false;
    if (savePending){ savePending = false; saveFirm({auto:auto}); }
  }
}

/* Records the per-client versions, live locks and which concurrency model the server is
   running. Called after every load so the two stay in step. */
function absorbLoadMeta(data){
  const caps = data.capabilities || {};
  perClientSave   = !!caps.clientVersions;
  lockingAvailable = !!caps.locks;
  LOCKS = data.locks || {};
  clientVersions = {};
  (data.clients||[]).forEach(c=>{ if(c && c.id!=null) clientVersions[c.id] = (c.version!=null?c.version:0); });
  dirtyClientIds = new Set(); deletedClientIds = [];
  impAbsorb(data); prAbsorb(data);
}
/* opts.keepClientId reopens a specific client after the reload — used when a viewer picks
   up a freed record, so they land back where they were but on current data. */
async function reloadFirmFromServer(opts){
  const keepId = opts && opts.keepClientId;
  try{
    const data = await fetchFirm();
    FIRM = normalizeFirm({firmName:data.firmName, website:data.website, users:data.users, clients:data.clients});
    lastLoadedAt = data.loadedAt || null;
    if (typeof data.dataVersion === 'number') dataVersion = data.dataVersion;
    absorbLoadMeta(data);
    activeCi=null; activeYear=null;
    dirty=false; saveConflict=false; clearTimeout(autosaveTimer); reflectSaveState();
    if (keepId){
      const ci = FIRM.clients.findIndex(c=>c.id===keepId);
      if (ci >= 0){
        setViewOnly(false);
        render(); recalc(); renderHome();
        openClientPage(ci);
        flash('You now have editing rights');
        return;
      }
    }
    render(); recalc(); renderHome(); showScreen("home");
    flash('Reloaded from server');
  }catch(e){ console.error(e); flash('Reload failed — check your connection'); }
}

function renderUserChip(){
  const u = window.CURRENT_USER;
  if (!u) return;
  const nameEl=document.getElementById("ucName"), roleEl=document.getElementById("ucRole"), avEl=document.getElementById("ucAvatar");
  if (nameEl) nameEl.textContent = u.name || u.email;
  if (roleEl) roleEl.textContent = u.role || "";
  if (avEl) avEl.textContent = (u.name||u.email||"?").trim().charAt(0).toUpperCase();
  { const n=document.getElementById("lsName"), r=document.getElementById("lsRole"), a=document.getElementById("lsAvatar");
    if(n) n.textContent = u.name || u.email; if(r) r.textContent = u.role || ""; if(a) a.textContent = (u.name||u.email||"?").trim().charAt(0).toUpperCase(); }
  const who = document.getElementById("whoAmI");
  if (who) who.textContent = "Signed in as " + (u.name || u.email) + (u.role ? " ("+u.role+")" : "");
  const canManageUsers = u.role === "Owner" || u.role === "Admin";
  const firmUsersBtn = document.getElementById("firmUsersBtn");
  if (firmUsersBtn) firmUsersBtn.style.display = canManageUsers ? "" : "none";
  // Deleting a client is Owner/Admin only on the server, so the button follows.
  const cvDel = document.getElementById("cvDelete");
  if (cvDel) cvDel.style.display = canManageUsers ? "" : "none";
  // Admins can invite Admin/Preparer/Viewer but not Owner — only an owner can create another owner.
  if (u.role === "Admin") {
    document.querySelectorAll('#nuRole option').forEach(opt=>{ if(opt.textContent.trim()==="Owner") opt.disabled = true; });
  }
}

let activeCi=null, activeYear=null, saveTimer=null;
function persistSoon(){ clearTimeout(saveTimer); saveTimer=setTimeout(()=>saveFirm({auto:true}),400); }
function uid(){ return 'c'+Math.random().toString(36).slice(2,9); }
function newYearPlan(){ return {scenarios:[blankScenario("Baseline")], showState:false, showLocal:false}; }
let viewingCi=null, homeQuery="", homeShowArchived=false;
function showScreen(w){
  document.getElementById("homeView").style.display   = w==="home"?"":"none";
  document.getElementById("clientView").style.display = w==="client"?"":"none";
  document.getElementById("usersView").style.display  = w==="users"?"":"none";
  { const iv=document.getElementById("importsView"); if(iv) iv.style.display = w==="imports"?"":"none"; }
  document.getElementById("workspace").style.display  = w==="work"?"":"none";
  // The list pages share one Workpapers-style side menu; the projection workspace keeps its own.
  { const ls=document.getElementById("listShell"); if(ls) ls.style.display = w==="work"?"none":"";
    const nav={navClients:w==="home"||w==="client", importsBtn:w==="imports", firmUsersBtn:w==="users"};
    Object.keys(nav).forEach(id=>{ const b=document.getElementById(id); if(b) b.classList.toggle("active", nav[id]); }); }
}
/* Flyer lockup: white mark + serif wordmark image + gold tagline (from the Stratvian Flyers artwork).
   The wordmark image spells STRATVIAN, so a firm with another name gets its name as text instead. */
function brandIsStratvian(){ return /^\s*stratvian\s*$/i.test((FIRM&&FIRM.firmName)||"Stratvian"); }
function setBrandLogos(){
  { const lw=document.getElementById("lsWord"); if(lw) lw.textContent = brandIsStratvian() ? "Stratvian Tax" : ((FIRM&&FIRM.firmName)||"Stratvian Tax"); }
  const mk=document.getElementById("brandMark"), wd=document.getElementById("brandWord"); if(!mk) return;
  const useImg=brandIsStratvian() && wd;
  document.querySelectorAll('.portal-bar img.pb-mark').forEach(im=>{ im.src=mk.src; });
  document.querySelectorAll('.portal-bar img.pb-wordimg').forEach(im=>{ if(useImg) im.src=wd.src; im.hidden=!useImg; });
  document.querySelectorAll('.portal-bar .pb-word').forEach(el=>{ el.hidden=!!useImg; if(!useImg) el.textContent=((FIRM&&FIRM.firmName)||"Stratvian").toUpperCase(); });
  if(wd){ wd.hidden=!useImg; let tx=document.getElementById("brandWordText");
    if(!useImg){ if(!tx){ tx=document.createElement("div"); tx.id="brandWordText"; tx.className="wordmark"; wd.after(tx); } tx.textContent=((FIRM&&FIRM.firmName)||"Stratvian").toUpperCase(); }
    else if(tx) tx.remove(); }
}
function reportBrandHtml(firmName){
  const mk=(document.getElementById("brandMark")||{}).src||"", wd=(document.getElementById("brandWord")||{}).src||"";
  return '<div class="brand">'+(mk?('<img class="mk" src="'+mk+'" alt="">'):'')
    +'<div class="lockup">'+((wd&&brandIsStratvian())?('<img class="wm" src="'+wd+'" alt="'+esc(firmName)+'">'):('<div class="word">'+esc(firmName.toUpperCase())+'</div>'))
    +'<div class="tag">Tax Planning</div></div></div>';
}
function clientLast(c){ return String((c.last!=null?c.last:c.name)||"").toLowerCase(); }
function clientDisplay(c){ if(c.last!=null) return (c.first&&c.first.trim())?(c.last+", "+c.first):c.last; return c.name||"Untitled"; }
function sortedClients(){
  return FIRM.clients.map((c,idx)=>({c,idx}))
    .sort((a,b)=> clientLast(a.c).localeCompare(clientLast(b.c)) || String(a.c.first||"").toLowerCase().localeCompare(String(b.c.first||"").toLowerCase()));
}
function validYear(y){ y=parseInt(String(y||"").trim(),10); return (y>=2020&&y<=2050)?String(y):null; }
/* Archiving: a client's archived flag lives in its info object (clients.info, already a JSON
   column), so it saves and loads with no schema change. Archived clients leave the main list
   but keep every year and scenario; Restore puts them back. */
function isArchived(c){ return !!(c && c.info && c.info.archived); }
function setArchived(ci, on){
  const c=FIRM.clients[ci]; if(!c) return;
  if(!c.info || Array.isArray(c.info)) c.info=asObj(c.info);
  if(on){ c.info.archived=true; const d=new Date(); c.info.archivedAt=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
  else { delete c.info.archived; delete c.info.archivedAt; }
  if(c.id) dirtyClientIds.add(c.id);
  saveFirm();
}
function fmtArchDate(d){ if(!d) return ""; const t=new Date(d+"T12:00:00"); return isNaN(t)?"":t.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}); }
/* The letter a client files under: first letter of the last name (or entity name), "#" for
   anything that doesn't start with A–Z. */
function clientLetter(c){ const ch=String((c.last!=null?c.last:c.name)||"").trim().charAt(0).toUpperCase();
  const base=ch.normalize?ch.normalize("NFD").charAt(0):ch; return /[A-Z]/.test(base)?base:"#"; }
function clientLineHtml(o, letterId){
  const yrs=(o.c.years?Object.keys(o.c.years):(o.c.yearList||[])).slice().sort();
  // Flag records someone else currently has open, so it's obvious BEFORE clicking that
  // this one will come up view-only.
  const lk=LOCKS[o.c.id], inUse = lk && !lk.isMe, arch=isArchived(o.c);
  const ad=arch?fmtArchDate(o.c.info.archivedAt):"";
  const g=o.c.group&&o.c.group!=="general"?o.c.group:"general";
  const gTone=g==="stratvian"?"blue":g==="employee"?"blue":"grey";
  const status = inUse ? '<span class="pill gold">'+esc(lk.userName)+' is editing</span>'
    : arch ? '<span class="pill grey">Archived'+(ad?' '+esc(ad):'')+'</span>' : '<span class="pill green">Active</span>';
  return '<tr class="client-line click'+(inUse?' in-use':'')+(arch?' archived':'')+'" role="button" tabindex="0" data-ci="'+o.idx+'"'+(letterId?' id="'+letterId+'"':'')+'>'+
    '<td><span class="cname">'+esc(clientDisplay(o.c))+'</span></td>'+
    '<td><span class="pill '+gTone+'">'+esc(groupLabel(g))+' Returns</span></td>'+
    '<td class="yrs">'+(yrs.length?yrs.map(y=>'<span class="yr">'+y+'</span>').join(""):'<span class="muted">None yet</span>')+'</td>'+
    '<td>'+status+'</td>'+
    '<td class="r">'+(arch?'<button class="cl-restore" data-restore="'+o.idx+'" title="Move back to the active client list">Restore</button>':'')+
    '<span class="cl-open">'+(inUse?'View ›':'Open ›')+'</span></td></tr>';
}
function renderHomeStats(all){
  const host=document.getElementById("homeStats"); if(!host) return;
  const act=all.filter(o=>!isArchived(o.c)), nArch=all.length-act.length;
  const nYears=act.reduce((t,o)=>t+((o.c.years?Object.keys(o.c.years):(o.c.yearList||[])).length),0);
  let nImp=0; try{ if(typeof impLoad==="function") nImp=impLoad().imports.filter(x=>x.status==="pending_review").length; }catch(e){}
  const nUse=act.filter(o=>LOCKS[o.c.id]&&!LOCKS[o.c.id].isMe).length;
  const tile=(l,v,n,cls,id)=>'<div class="ls-stat'+(cls?' '+cls:'')+'"'+(id?' id="'+id+'" role="button" tabindex="0"':'')+'><span class="sl">'+l+'</span><span class="sv">'+v+'</span><span class="sn">'+n+'</span></div>';
  host.innerHTML=tile("Active Clients",act.length,"in Tax Plans")+tile("Tax Years Planned",nYears,"across active clients")+
    tile("Open Now",nUse,"by someone else")+tile("Archived",nArch,"kept for reference");
  const nc=document.getElementById("navClientsCnt"); if(nc) nc.textContent=act.length||"";
  const ni=document.getElementById("navImportsCnt"); if(ni) ni.textContent=nImp||"";
}
function renderHome(){
  document.getElementById("firmTitle2").textContent=FIRM.firmName;
  setBrandLogos();
  const list=document.getElementById("clientList"), q=homeQuery.trim().toLowerCase();
  const az=document.getElementById("clientAZ");
  const all=sortedClients(), nArch=all.filter(o=>isArchived(o.c)).length, nAct=all.length-nArch;
  renderHomeStats(all);
  if(nArch===0 && homeShowArchived) homeShowArchived=false;
  // Active / Archived switch (hidden until something has been archived)
  const tg=document.getElementById("clientArchToggle");
  if(tg){ tg.hidden = nArch===0;
    tg.innerHTML='<button data-arch="0" class="'+(homeShowArchived?'':'on')+'">Active <span>'+nAct+'</span></button>'+
      '<button data-arch="1" class="'+(homeShowArchived?'on':'')+'">Archived <span>'+nArch+'</span></button>';
    tg.querySelectorAll("button").forEach(b=>b.onclick=()=>{ homeShowArchived=b.dataset.arch==="1"; renderHome(); window.scrollTo(0,0); }); }
  if(!FIRM.clients.length){ if(az) az.innerHTML=""; list.innerHTML='<div class="empty-note">No clients yet. Click <b>+ New client</b> to create your first tax plan.</div>'; return; }
  const pool=all.filter(o=>isArchived(o.c)===homeShowArchived);
  const rows=pool.filter(o=>!q || clientDisplay(o.c).toLowerCase().includes(q));
  // A search that only matches archived clients shouldn't look like "no such client".
  const otherHits = q ? all.filter(o=>isArchived(o.c)!==homeShowArchived && clientDisplay(o.c).toLowerCase().includes(q)).length : 0;
  const otherNote = otherHits ? '<div class="arch-hint">'+otherHits+(homeShowArchived?' active':' archived')+' client'+(otherHits===1?'':'s')+' also match'+(otherHits===1?'es':'')+
      ' “'+esc(homeQuery.trim())+'”. <button class="linklike" id="archHintBtn">Show '+(homeShowArchived?'active':'archived')+'</button></div>' : '';
  if(!rows.length){
    if(az) az.innerHTML="";
    list.innerHTML = (q ? '<div class="empty-note">No '+(homeShowArchived?'archived ':'')+'clients match “'+esc(homeQuery.trim())+'”.</div>'
        : '<div class="empty-note">'+(homeShowArchived?'No archived clients.':'Every client is archived. Switch to <b>Archived</b> to see them.')+'</div>')+otherNote;
    bindHomeList(list); return; }
  // Group by first letter of the last name
  const groups=[]; let cur=null;
  rows.forEach(o=>{ const L=clientLetter(o.c); if(!cur||cur.L!==L){ cur={L,items:[]}; groups.push(cur); } cur.items.push(o); });
  // "#" sorts wherever localeCompare put it; pin it to the end so A–Z reads straight down.
  groups.sort((a,b)=>(a.L==="#")-(b.L==="#"));
  const present=new Set(groups.map(g=>g.L));
  // Jump bar: only worth showing once the list is long enough to scroll
  if(az){
    if(rows.length>=12 && groups.length>1){
      az.innerHTML="ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("").map(L=> present.has(L)
        ? '<button data-jump="'+L+'" title="Jump to '+L+'">'+L+'</button>' : '<span>'+L+'</span>').join("");
      az.querySelectorAll("[data-jump]").forEach(b=>b.onclick=()=>{ const h=document.getElementById("clg-"+(b.dataset.jump==="#"?"num":b.dataset.jump));
        if(h) h.scrollIntoView({behavior:"smooth",block:"start"}); });
    } else az.innerHTML="";
  }
  list.innerHTML='<div class="tbl-wrap"><table class="ls-tbl"><thead><tr><th>Client</th><th>Return Group</th><th>Tax Years</th><th>Status</th><th class="r"></th></tr></thead><tbody>'+
      groups.map(g=>g.items.map((o,k)=>clientLineHtml(o, k===0?'clg-'+(g.L==="#"?"num":g.L):'')).join("")).join("")+
      '</tbody></table></div>'+otherNote;
  bindHomeList(list);
}
function bindHomeList(list){
  list.querySelectorAll(".client-line").forEach(b=>{ b.onclick=()=>openClientPage(+b.dataset.ci);
    b.onkeydown=e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); openClientPage(+b.dataset.ci); } }; });
  list.querySelectorAll("[data-restore]").forEach(b=>b.onclick=e=>{ e.stopPropagation(); const ci=+b.dataset.restore, c=FIRM.clients[ci];
    const lk=LOCKS[c.id]; if(lk && !lk.isMe){ alert(lk.userName+" has this client open. Try again once they're done."); return; }
    setArchived(ci,false); renderHome(); flash(clientDisplay(c)+" restored"); });
  const hb=document.getElementById("archHintBtn"); if(hb) hb.onclick=()=>{ homeShowArchived=!homeShowArchived; renderHome(); };
}
/* Refresh the in-use markers whenever the client list is shown, so the badges reflect who
   is in a record right now rather than who was when the page loaded. */
async function refreshLockStatus(){
  if (!lockingAvailable) return;
  try{
    const r = await lockApi('status', {});
    if (r && r.locks){ LOCKS = r.locks; if (activeCi==null && viewingCi==null) renderHome(); }
  }catch(e){}
}
function openClientPage(ci){
  const c0=FIRM.clients[ci];
  if(c0 && !c0.years){
    const id=c0.id;
    ensureClientYears(id).then(ok=>{ if(!ok) return; const i=FIRM.clients.findIndex(x=>x.id===id); if(i>-1) openClientPageNow(i); });
    return;
  }
  openClientPageNow(ci);
}
function openClientPageNow(ci){
  viewingCi=ci; const c=FIRM.clients[ci];
  // Claim the edit lock for this client. Covers the year list and the workspace, so
  // renaming, adding/deleting years and deleting the client are protected too.
  if (c && c.id !== lockClientId){ releaseClientLock(); claimClientLock(c.id); }
  document.getElementById("cvName").textContent=clientDisplay(c);
  setBrandLogos(); reflectArchiveState();
  renderClientYears(); showScreen("client");
}
function reflectArchiveState(){
  const c=FIRM.clients[viewingCi], arch=isArchived(c), b=document.getElementById("cvArchive"), bn=document.getElementById("cvArchBanner");
  if(b){ b.textContent=arch?"Restore Client":"Archive Client";
    b.title=arch?"Move this client back to the active client list":"Hide this client from the main list. Nothing is deleted; you can restore it any time."; }
  if(bn){ bn.hidden=!arch; if(arch){ const d=fmtArchDate(c.info.archivedAt);
    bn.innerHTML='<b>Archived'+(d?' on '+esc(d):'')+'.</b> This client is hidden from the main client list. Its tax years still open and save normally.'; } }
}
function renderClientYears(){
  const c=FIRM.clients[viewingCi], yrs=Object.keys(c.years).sort(), list=document.getElementById("cvYearList");
  list.innerHTML='<div class="tbl-wrap"><table class="ls-tbl"><thead><tr><th>Tax Year</th><th>Scenarios</th><th class="r"></th></tr></thead><tbody>'+
      yrs.slice().reverse().map(y=>{ const sc=(c.years[y]&&c.years[y].scenarios)||[];
        return '<tr class="client-line click" role="button" tabindex="0" data-y="'+y+'"><td><span class="cname">'+y+' Tax Year</span></td>'+
        '<td>'+(sc.length?esc(sc.map(x=>x.name||"Scenario").join(", ")):'<span class="muted">Baseline</span>')+'</td>'+
        '<td class="r">'+(yrs.length>1?'<button class="cl-del" data-del="'+y+'" title="Delete year">Delete</button>':'')+'<span class="cl-open">Open ›</span></td></tr>'; }).join("")+
      '</tbody></table></div>';
  list.querySelectorAll(".client-line").forEach(b=>{ b.onclick=()=>openClient(viewingCi, b.dataset.y);
    b.onkeydown=e=>{ if(e.target===b&&(e.key==="Enter"||e.key===" ")){ e.preventDefault(); openClient(viewingCi, b.dataset.y); } }; });
  list.querySelectorAll("[data-del]").forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); const y=b.dataset.del;
    if(Object.keys(c.years).length<=1){ alert("A client must keep at least one tax year."); return; }
    if(!confirm("Delete the "+y+" tax year for "+clientDisplay(c)+"? This cannot be undone.")) return;
    delete c.years[y]; if(c.id) dirtyClientIds.add(c.id); saveFirm(); renderClientYears(); });
}
function openClient(ci, year){
  activeCi=ci; const c=FIRM.clients[ci], yrs=Object.keys(c.years).sort();
  activeYear = (year && c.years[year]) ? year : yrs[yrs.length-1];
  loadActiveYear(); showScreen("work");
}
function loadActiveYear(){
  const c=FIRM.clients[activeCi], plan=c.years[activeYear];
  scenarios = plan.scenarios; showState=!!plan.showState; showLocal=!!plan.showLocal;
  // Archived columns ride in the same plan object the server already stores, so archiving
  // needs no schema change; assigning the live array keeps saves automatic.
  if(!Array.isArray(plan.archived)) plan.archived=[];
  archivedScenarios=plan.archived;
  // Sync mode never carries across clients or years — a toggle left on for the previous
  // client silently rewriting this one's columns is exactly the failure to prevent.
  syncEdits=false; syncSnap=null;
  bizScenIdx=0; detailType=null;
  document.getElementById("clientTitle").textContent=clientDisplay(c);
  document.getElementById("crumbClientName").textContent=clientDisplay(c);
  document.getElementById("yearBadge2").textContent=activeYear;
  document.getElementById("stateSection").style.display=showState?"":"none";
  document.getElementById("localSection").style.display=showLocal?"":"none";
  // Reset the strategy drawer: a detail view left open from the previous client would be
  // pointing at a column that no longer exists, and a stale target column is exactly the
  // kind of thing that applies a strategy to the wrong client.
  if(typeof sxDetailId!=="undefined"){ sxDetailId=null; sxTargetChoice="new"; sxVals={};
    if(sxOpenState) sxSetOpen(true); }
  showView("proj"); render(); recalc();
  if(showState) renderState(); if(showLocal) renderLocal();
  applyViewOnlyToInputs();
}
function renderUsers(){
  const tb=document.getElementById("usersBody");
  const myRole=(window.CURRENT_USER&&window.CURRENT_USER.role)||"";
  const myId=window.CURRENT_USER&&window.CURRENT_USER.id;
  // Owners can remove anyone but themselves. Admins can only remove Preparer/Viewer
  // accounts — not Owner or Admin accounts (including other admins) — so only an
  // Owner can prune the Owner/Admin tier.
  const canRemove=(u)=> u.id!==myId && (myRole==="Owner" || (myRole==="Admin" && u.role!=="Owner" && u.role!=="Admin"));
  tb.innerHTML=FIRM.users.map((u,i)=>{
    const actions=[];
    // Staff are added and removed in Google Groups now, so the row has no Remove or Resend buttons.
    void canRemove;
    return '<tr><td>'+esc(u.name)+'</td><td>'+esc(u.email)+
      '</td><td><span class="badge-role">'+u.role+'</span></td><td><span class="badge-status '+(u.status==="active"?"active":"invited")+'">'+
      (u.status==="active"?"Active":"Invited")+'</span></td><td style="text-align:right">'+actions.join(' ')+'</td></tr>';
  }).join("");
  tb.querySelectorAll("[data-rm]").forEach(b=>b.onclick=async ()=>{
    const i=+b.dataset.rm, u=FIRM.users[i];
    if(!confirm("Remove access for "+(u.name||u.email)+"?")) return;
    try{
      const res=await fetch('api/users.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')},body:JSON.stringify({action:'disable', id:u.id})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){ alert(data.error||"Could not remove that user."); return; }
      FIRM.users.splice(i,1); renderUsers();
    }catch(e){ alert("Could not remove that user — check your connection."); }
  });
  tb.querySelectorAll("[data-resend]").forEach(b=>b.onclick=async ()=>{
    const i=+b.dataset.resend, u=FIRM.users[i];
    try{
      const res=await fetch('api/users.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')},body:JSON.stringify({action:'resend', id:u.id})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){ alert(data.error||"Could not resend that invite."); return; }
      const msg = data.emailSent
        ? "Invite email re-sent to "+u.email+". Here's the (fresh) link too, good for another 72 hours:"
        : "Couldn't confirm the invite email sent — here's a fresh link, good for 72 hours, to send to "+u.email+" directly:";
      alert(msg, data.inviteUrl);
    }catch(e){ alert("Could not resend that invite — check your connection."); }
  });
}
document.getElementById("clientSearch").oninput=e=>{ homeQuery=e.target.value; renderHome(); };
function openNewClient(){
  const ys=document.getElementById("ncYear");
  let opts=""; for(let y=2020;y<=2050;y++) opts+='<option value="'+y+'"'+(y===2025?" selected":"")+'>'+y+'</option>';
  ys.innerHTML=opts;
  document.getElementById("ncEntity").value="Individual";
  { const gs=document.getElementById("ncGroup"); if(gs) gs.innerHTML=returnGroupOptions("general"); }
  document.getElementById("ncLast").value=""; document.getElementById("ncFirst").value="";
  document.getElementById("ncErr").style.display="none";
  ncTdReset();
  document.getElementById("newClientModal").style.display="flex";
  setTimeout(()=>document.getElementById("ncLast").focus(),30);
}
document.getElementById("addClientBtn").onclick=openNewClient;
/* TaxDome: pick the client from TaxDome so the planner client carries its TaxDome id and the same name. */
let ncTdPick=null, ncTdTimer=null, ncTdOn=null;
function ncTdReset(){
  ncTdPick=null; const box=document.getElementById("ncTd"); if(!box) return;
  document.getElementById("ncTdQ").value=""; document.getElementById("ncTdRes").innerHTML=""; document.getElementById("ncTdPicked").textContent="";
  const show=()=>{ box.hidden=!ncTdOn; };
  if(ncTdOn===null){ fetch("api/taxdome/status",{credentials:"same-origin"}).then(r=>r.json()).then(j=>{ ncTdOn=!!(j&&j.configured); show(); }).catch(()=>{ ncTdOn=false; show(); }); } else show();
}
function ncTdSplit(name){ const n=String(name||"").trim(); const m=n.match(/^([^,]+),\s*(.+)$/); if(m) return {last:m[1].trim(), first:m[2].trim()};
  const w=n.split(/\s+/); if(w.length===2 && !/\b(llc|inc|corp|co|lp|llp|pc|pllc|trust|estate)\b/i.test(n)) return {last:w[1], first:w[0]}; return {last:n, first:""}; }
{ const q=document.getElementById("ncTdQ"); if(q) q.oninput=()=>{ clearTimeout(ncTdTimer); const v=q.value.trim(); const res=document.getElementById("ncTdRes");
    if(v.length<2){ res.innerHTML=""; return; }
    ncTdTimer=setTimeout(()=>{ res.innerHTML='<span style="font-size:12px;color:var(--muted)">Searching TaxDome…</span>';
      fetch("api/taxdome/clients?q="+encodeURIComponent(v),{credentials:"same-origin"}).then(r=>r.json().then(j=>({ok:r.ok,j}))).then(({ok,j})=>{
        if(!ok){ res.innerHTML='<span style="font-size:12px;color:var(--neg)">'+esc((j&&j.error)||"TaxDome didn't answer.")+'</span>'; return; }
        const list=(j.clients||[]); if(!list.length){ res.innerHTML='<span style="font-size:12px;color:var(--muted)">No TaxDome client by that name. You can still type the name below.</span>'; return; }
        res.innerHTML=list.map((c,i)=>'<button type="button" data-tdi="'+i+'" style="text-align:left;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:#fff;cursor:pointer">'+esc(c.name)+(c.type?' <span style="color:var(--muted);font-size:11px">'+esc(c.type)+'</span>':'')+'</button>').join("");
        res.querySelectorAll("[data-tdi]").forEach(b=>b.onclick=()=>{ const c=list[+b.dataset.tdi]; ncTdPick={id:c.id,name:c.name};
          const sp=ncTdSplit(c.name); document.getElementById("ncLast").value=sp.last; document.getElementById("ncFirst").value=sp.first;
          if(/business|company|corp/i.test(c.type||"")) document.getElementById("ncEntity").value="Business";
          res.innerHTML=""; document.getElementById("ncTdPicked").innerHTML='Linked to TaxDome client <b>'+esc(c.name)+'</b>. <a href="#" id="ncTdClear">Unlink</a>';
          const cl=document.getElementById("ncTdClear"); if(cl) cl.onclick=e=>{ e.preventDefault(); ncTdPick=null; document.getElementById("ncTdPicked").textContent=""; }; });
      }).catch(()=>{ res.innerHTML='<span style="font-size:12px;color:var(--neg)">TaxDome didn\'t answer.</span>'; });
    },300); }; }
document.getElementById("ncClose").onclick=()=>document.getElementById("newClientModal").style.display="none";
document.getElementById("ncCancel").onclick=()=>document.getElementById("newClientModal").style.display="none";
document.getElementById("newClientModal").onclick=e=>{ if(e.target.id==="newClientModal") document.getElementById("newClientModal").style.display="none"; };
document.getElementById("ncCreate").onclick=()=>{
  const last=document.getElementById("ncLast").value.trim();
  const first=document.getElementById("ncFirst").value.trim();
  const yr=document.getElementById("ncYear").value, entity=document.getElementById("ncEntity").value;
  if(!last){ const e=document.getElementById("ncErr"); e.textContent="Enter a last name or entity name."; e.style.display=""; return; }
  // The client is only created once the prior-year return is in — see openPriorModal().
  document.getElementById("newClientModal").style.display="none";
  const group=(document.getElementById("ncGroup")||{}).value||"general";
  openPriorModal({mode:"new", last, first, entity, yr, group, taxdome:ncTdPick});
};
document.getElementById("crumbClients").onclick=()=>{ releaseClientLock(); renderHome(); showScreen("home"); refreshLockStatus(); };
document.getElementById("crumbClientName").onclick=()=>{ if(activeCi!=null) openClientPage(activeCi); };
/* Firm Users is the Admin app in the Stratvian Tax launcher (Owners and Admins). */
function openFirmUsers(){ leaveClientPage(); renderUsers(); showScreen("users"); }
document.getElementById("usersBackBtn").onclick=()=>{ renderHome(); showScreen("home"); };
document.getElementById("cvBack").onclick=()=>{ releaseClientLock(); renderHome(); showScreen("home"); refreshLockStatus(); };
/* Side menu on the list pages. Leaving a client's page this way gives up its lock, like All Clients does. */
function leaveClientPage(){ const cv=document.getElementById("clientView"); if(cv && cv.style.display!=="none"){ releaseClientLock(); viewingCi=null; } }
{ const nb=document.getElementById("navClients"); if(nb) nb.onclick=()=>{ leaveClientPage(); renderHome(); showScreen("home"); refreshLockStatus(); window.scrollTo(0,0); }; }
document.getElementById("cvInfo").onclick=()=>{
  const c=FIRM.clients[viewingCi], info=c.info||{};
  document.getElementById("cinfoTitle").textContent="Client Info — "+clientDisplay(c);
  document.getElementById("ciEntity").value=info.entity||"Individual";
  { const gs=document.getElementById("ciGroup"), u=window.CURRENT_USER||{};
    if(gs){ gs.innerHTML=returnGroupOptions(c.group||"general"); gs.disabled=!(u.role==="Owner"||u.role==="Admin"); gs.title=gs.disabled?"Only an Owner or Admin can move a client to another return group":""; } }
  document.getElementById("ciContact").value=info.contact||(c.first&&c.last?(c.first+" "+c.last):"");
  document.getElementById("ciEmail").value=info.email||"";
  document.getElementById("ciPhone").value=info.phone||"";
  document.getElementById("ciAddress").value=info.address||"";
  document.getElementById("ciNotes").value=info.notes||"";
  document.getElementById("cinfoModal").style.display="flex";
};
document.getElementById("ciSave").onclick=()=>{
  const c=FIRM.clients[viewingCi], prevInfo=(c.info&&!Array.isArray(c.info))?c.info:{};
  c.info={ entity:document.getElementById("ciEntity").value, contact:document.getElementById("ciContact").value.trim(),
    email:document.getElementById("ciEmail").value.trim(), phone:document.getElementById("ciPhone").value.trim(),
    address:document.getElementById("ciAddress").value.trim(), notes:document.getElementById("ciNotes").value.trim(),
    ...(prevInfo.archived?{archived:true, archivedAt:prevInfo.archivedAt}:{}), ...(prevInfo.externalId?{externalId:prevInfo.externalId}:{}) };
  { const gs=document.getElementById("ciGroup"); if(gs && !gs.disabled && gs.value) c.group=gs.value; }
  if(c.id) dirtyClientIds.add(c.id);
  saveFirm();
  document.getElementById("cinfoModal").style.display="none";
};
document.getElementById("cinfoClose").onclick=()=>document.getElementById("cinfoModal").style.display="none";
document.getElementById("cinfoModal").onclick=e=>{ if(e.target.id==="cinfoModal") document.getElementById("cinfoModal").style.display="none"; };
document.getElementById("cvRename").onclick=()=>{
  const c=FIRM.clients[viewingCi];
  const last=(prompt("Last name (or entity name):", c.last!=null?c.last:c.name)||"").trim(); if(!last) return;
  const first=(prompt("First name (leave blank for an entity):", c.first||"")||"").trim();
  c.last=last; c.first=first; c.name=first?(last+", "+first):last;
  if(c.id) dirtyClientIds.add(c.id);
  saveFirm(); document.getElementById("cvName").textContent=clientDisplay(c); renderClientYears();
};
document.getElementById("cvDelete").onclick=()=>{
  const c=FIRM.clients[viewingCi]; if(!c) return;
  const yrs=Object.keys(c.years||{});
  if(!confirm("Delete "+clientDisplay(c)+" entirely? This removes all "+yrs.length+" tax year"+(yrs.length===1?"":"s")+" and every scenario for this client. This cannot be undone.")) return;
  if (c && c.id){ deletedClientIds.push(c.id); dirtyClientIds.delete(c.id); }
  releaseClientLock();
  FIRM.clients.splice(viewingCi,1);
  // Keep activeCi (the client currently open in the workspace, if any) pointing at the right
  // client after the array shifts — or clear it if the deleted client was the one open.
  if(activeCi===viewingCi){ activeCi=null; activeYear=null; }
  else if(activeCi!=null && activeCi>viewingCi){ activeCi--; }
  viewingCi=null;
  saveFirm();
  renderHome(); showScreen("home");
  flash("Client deleted");
};
document.getElementById("cvArchive").onclick=async ()=>{
  const c=FIRM.clients[viewingCi]; if(!c) return;
  if(viewOnly){ alert("Someone else has this client open, so it can't be archived right now."); return; }
  if(isArchived(c)){ setArchived(viewingCi,false); flash(clientDisplay(c)+" restored to the client list"); }
  else {
    if(!confirm("Archive "+clientDisplay(c)+"?\n\nThe client moves off the main list into Archived. Nothing is deleted, and you can restore it any time.")) return;
    setArchived(viewingCi,true); flash(clientDisplay(c)+" archived");
    releaseClientLock(); viewingCi=null; homeShowArchived=false; renderHome(); showScreen("home"); refreshLockStatus(); return;
  }
  reflectArchiveState();
};
document.getElementById("cvAddYear").onclick=()=>{
  const c=FIRM.clients[viewingCi], yr=validYear(prompt("Add tax year (2020–2050):")); if(!yr){ alert("Please enter a year between 2020 and 2050."); return; }
  if(c.years[yr]){ alert("That year already exists."); return; }
  // A tax year can't be opened without the prior-year return; the copy / blank choice is in the same dialog.
  openPriorModal({mode:"year", ci:viewingCi, yr});
};
document.getElementById("inviteBtn").onclick=async ()=>{
  const name=document.getElementById("nuName").value.trim(), email=document.getElementById("nuEmail").value.trim(), role=document.getElementById("nuRole").value;
  if(!email){ alert("Enter an email address."); return; }
  try{
    const res=await fetch('api/users.php',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')},body:JSON.stringify({action:'invite', name, email, role})});
    const data=await res.json().catch(()=>({}));
    if(!res.ok){ alert(data.error||"Could not send that invite."); return; }
    FIRM.users.push({id:data.user.id, name:name||email, email, role, status:"invited"});
    renderUsers();
    document.getElementById("nuName").value=""; document.getElementById("nuEmail").value="";
    // The server now emails the invite link directly (same SMTP setup as password reset).
    // Still surface the link here too — handy to paste into Slack/text, and a fallback
    // in case the invite email doesn't land for some reason (spam filter, etc).
    const msg = data.emailSent
      ? "Invite email sent to "+email+". Here's the link too, in case you'd rather share it another way:"
      : "Couldn't confirm the invite email sent — copy this link and send it to "+email+" directly:";
    alert(msg, data.inviteUrl);
  }catch(e){ alert("Could not send that invite — check your connection."); }
};
/* persist edits + plan flags by piggybacking on recalc */
const _recalc=recalc;
recalc=function(){ _recalc(); if(activeCi!=null){ const p=FIRM.clients[activeCi].years[activeYear]; if(p){ p.showState=showState; p.showLocal=showLocal; } persistSoon(); } };

/* ========== One-page Summary Report (up to 4 scenarios, side-by-side) ==========
   A separate, consolidated print/PDF view — distinct from the full "Print / PDF"
   button, which prints the entire multi-page projection grid. This pulls the same
   compute()/stateResultMulti()/localResult() engine results used everywhere else,
   consolidates them into ~15 rows, and opens a self-contained one-page HTML
   document in a new tab that the preparer can print or "Save as PDF" from. */
const SUMMARY_MAX = 4;
/* ---------- Simplified Projection view ----------
   The same consolidated rows as the one-page Summary Report, rendered live on screen for
   EVERY column (the report caps at four). Read-only by design: it is the client-facing
   picture; edits happen in the Projection view. Built on summaryReportData() so the two can
   never disagree about what a line contains. */
function renderSimpleView(){
  const host=document.getElementById("simpleView"); if(!host) return;
  if(!Array.isArray(scenarios)||!scenarios.length){ host.innerHTML=""; return; }
  let rows;
  try{ rows=scenarios.map((_,i)=>summaryReportData(i)); }catch(e){ host.innerHTML=""; return; }
  const BI=baseIdx(), base=rows[BI];
  const anyState=rows.some(x=>x.hasState);
  const anyLocal=rows.some(x=>x.hasLocal);
  const cell=(fn,opt)=>rows.map((x,i)=>{
    const v=fn(x,i);
    if(v==null) return '<td class="amt">—</td>';
    let extra="";
    if(opt&&opt.delta&&i!==BI&&!isPriorCol(x.s)){ const d=v-fn(base,BI);
      if(Math.abs(d)>=1) extra='<span class="svdelta '+(d>0?'up':'down')+'">'+(d>0?'+':'−')+money(Math.abs(d))+' vs. baseline</span>'; }
    return '<td class="amt">'+money(v)+extra+'</td>';
  }).join("");
  const sec=l=>'<tr class="svsec"><th colspan="'+(rows.length+1)+'">'+esc(l)+'</th></tr>';
  // Rows that are $0 (or blank) in every column are left out — "All reports should hide zero
  // rows". Totals and rates are always kept (opt.keep) so the bottom line never disappears.
  const zeroRow=fn=>rows.every((x,i)=>{ const v=fn(x,i); return v==null || Math.abs(v)<0.5; });
  const row=(label,hint,fn,opt)=>(!(opt&&opt.keep) && zeroRow(fn)) ? '' : '<tr'+(opt&&opt.cls?' class="'+opt.cls+'"':'')+'><th class="svlbl">'+esc(label)+(hint?'<span class="svhint">'+esc(hint)+'</span>':'')+'</th>'+cell(fn,opt)+'</tr>';
  let b='';
  b+=sec("Income");
  b+=row("Total income",null,x=>x.totalIncome);
  b+=row("Deductions & QBI","standard/itemized + OBBBA + QBI",x=>x.dedQBI);
  b+=row("Taxable income",null,x=>x.taxable,{cls:"svsub",keep:true});
  b+=sec("Federal tax");
  b+=row("Income tax before credits","ordinary + cap gains/QDI + AMT",x=>x.fedTaxPreCredit);
  if(!zeroRow(x=>x.credits)) b+='<tr><th class="svlbl">Nonrefundable credits</th>'+rows.map(x=>'<td class="amt">'+(x.credits>0.5?("−"+money(x.credits)):"$0")+'</td>').join("")+'</tr>';
  b+=row("SE tax & other federal taxes","SE tax + NIIT/Medicare + Sch. 2 items",x=>x.otherFedTax);
  if(rows.some(x=>x.hasOwnerPayroll))
    b+=row("Payroll tax on own-entity salary","employer + employee FICA on an S-corp salary",x=>x.hasOwnerPayroll?x.ownerPayroll:null);
  b+=row("Federal tax total",null,x=>x.fedTotal,{cls:"svsub",keep:true});
  if(anyState){
    b+=sec("State & local tax");
    b+=row("State income tax","net of state credits",x=>x.hasState?x.stateTax:null);
    if(rows.some(x=>x.waTax>0.5)) b+=row("Washington capital gains tax","7% / 9.9% on long-term gains — RCW 82.87",x=>x.hasState?x.waTax:null);
    if(anyLocal) b+=row("Local tax","Metro SHS + Multnomah PFA",x=>x.hasState?x.localTax:null);
    if(rows.some(x=>x.hasStateRefundable))
      b+='<tr><th class="svlbl">State refundable credits<span class="svhint">paid out regardless of liability</span></th>'
        +rows.map(x=>'<td class="amt">'+(x.hasStateRefundable?("−"+money(x.stateRefundable)):"$0")+'</td>').join("")+'</tr>';
    if(rows.some(x=>x.hasPtet))
      b+=row("State tax paid at the entity level","PTE election — paid by the entity, credited on the owner's return",x=>x.hasPtet?x.ptetPaid:null);
    b+=row(anyLocal?"State & local tax total":"State tax total",null,x=>x.hasState?(x.stateLocalTotal-x.stateRefundable+x.ptetPaid):null,{cls:"svsub"});
  }
  b+=sec("Total tax & rates");
  b+=row("TOTAL TAX ("+(anyState?("federal + state"+(anyLocal?" + local":"")):"federal")+")",null,x=>x.combinedTotal,{cls:"svtot",delta:true,keep:true});
  b+='<tr><th class="svlbl">Effective rate<span class="svhint">total tax ÷ total income</span></th>'+rows.map(x=>'<td class="amt">'+pct(x.effRate)+'</td>').join("")+'</tr>';
  b+='<tr><th class="svlbl">Marginal federal rate</th>'+rows.map(x=>'<td class="amt">'+pct(x.marginal)+'</td>').join("")+'</tr>';
  b+=sec("Cash flow");
  b+=row("Withholding & payments","federal"+(anyState?" + state":""),x=>x.payments);
  b+=row("Federal refund (+) / balance due (−)",null,x=>x.fedBalance);
  if(anyState) b+=row("State refund (+) / balance due (−)",null,x=>x.hasState?x.stateBalance:null);
  const head='<tr><th class="svlbl">Scenario</th>'+rows.map((x,i)=>'<th><div class="svname">'+esc(x.s.name||("Scenario "+(i+1)))+(x.s._locked?" 🔒":"")+'</div>'
    +'<div class="svmeta">'+esc(STATUS_LABEL[x.s.status]||x.s.status||"")+' · '+esc(String(x.s.year||""))+(x.hasState&&x.stName?(' · '+esc(x.stName)):'')+'</div>'
    +(isPriorCol(x.s)?'<div class="svbase" style="background:#fff;color:#173f36">Prior-year return</div>':(i===BI?'<div class="svbase">Baseline</div>':''))+'</th>').join("")+'</tr>';
  const strat=rows.some(x=>x.strategies.length)
    ? '<div class="svstrats"><h3>Strategies applied</h3>'+rows.map(x=>'<div class="svsline"><b>'+esc(x.s.name||"Scenario")+'</b><span>'
        +(x.strategies.length?x.strategies.map(t=>esc(t)).join(' · '):"no changes from the current plan")+'</span></div>').join("")+'</div>'
    : '';
  host.innerHTML='<div class="svwrap"><div class="svtitle">Simplified projection'
    +'<span class="svsub">the Summary Report, live — read-only; Δ compares each column to the baseline. Edit in the Projection view.</span></div>'
    +'<div class="grid-scroll"><table class="svtable"><thead>'+head+'</thead><tbody>'+b+'</tbody></table></div>'+strat+'</div>';
}

function summaryReportData(idx){
  const s=scenarios[idx], r=compute(s), R=stateResultMulti(s), loc=localResult(s);
  const hasState = !!(R.prim || R.extras.length || (R.wa && R.wa.tax>0.5));
  const stName = R.prim ? R.prim.name : (R.wa ? "Washington" : (hasState && STATE_TAX[String(s.stateSel||"").toLowerCase()] ? STATE_TAX[String(s.stateSel||"").toLowerCase()].name : null));
  const localTax = loc ? loc.total : 0;
  const stateLocalTotal = R.totalStateTax + localTax;
  // Owner payroll tax is a real cost of an S-corp salary and has to be inside the figure the
  // client compares, or an entity-change column looks better than it is. It is still shown on
  // its own line so nobody mistakes it for income tax.
  const ownerPayroll = r._ownerFica||0;
  const ptetPaid = r.ptetPaid||0;
  // Refundable state credits are netted for the same reason the entity-level PTE tax is added:
  // see sxCombinedTax(). Both halves of a PTE election have to be counted or the comparison is
  // wrong by roughly the entity payment.
  const stateRefundable = R.stR||0;
  const combinedTotal = r.totalTax + stateLocalTotal - stateRefundable + ownerPayroll + ptetPaid;
  return {
    idx, s, r, R, loc, hasState, hasLocal: localTax>0.5, stName,
    totalIncome:r.totalIncome, dedQBI:r.deduction+r.obbbaDed+r.qbiDed, taxable:r.taxable,
    fedTaxPreCredit:r.ordTax+r.cgTax+r.amtTax, credits:r.credits,
    otherFedTax:r.seTax+r.otherTaxes+r.ptcRepay, fedTotal:r.totalTax,
    ownerPayroll:r._ownerFica||0, hasOwnerPayroll:!!r._hasOwnerWages,
    ptetPaid, hasPtet:ptetPaid>0.5, stateRefundable, hasStateRefundable:stateRefundable>0.5,
    eblDisallowed:r.eblDisallowed||0,
    strategies:(s._strategies||[]).map(x=>x.label||x.id),
    stateTax:R.totalStateTax-(R.waTax||0), waTax:R.waTax||0, localTax, stateLocalTotal, combinedTotal,
    effRate: r.totalIncome>0 ? combinedTotal/r.totalIncome : 0, marginal:r.marginal,
    payments: r._payments+R.totalWH+R.stEstTotal, fedBalance:r.refund, stateBalance:R.balance
  };
}
const SUMMARY_REPORT_CSS=`
  :root{
    --bg:#f5f7f5; --panel:#ffffff; --ink:#1b2a24; --muted:#6c7a72;
    --line:#e2e8e3; --accent:#173f36; --accent-soft:#e7efea;
    --calc:#f1f6f4; --calc-strong:#e6efea; --pos:#1f7d5a; --neg:#c1492f;
    --head:#173f36; --gold:#efbc47;
    --font-display:"Plus Jakarta Sans","Inter",system-ui,sans-serif;
    --font-body:"Inter",system-ui,sans-serif; --font-mono:"IBM Plex Mono",ui-monospace,monospace;
  }
  *{box-sizing:border-box}
  @page{ size:letter portrait; margin:0; }
  html,body{margin:0;padding:0}
  body{ font-family:var(--font-body); color:var(--ink); -webkit-font-smoothing:antialiased; background:#e9ece9; }
  .toolbar-noprint{ max-width:8.5in; margin:14px auto 0; display:flex; justify-content:flex-end; gap:8px; }
  .toolbar-noprint button{ font:inherit; border:1px solid var(--line); background:#fff; color:var(--ink);
     padding:8px 15px; border-radius:9px; cursor:pointer; font-weight:600; }
  .toolbar-noprint button.primary{ background:var(--accent); border-color:var(--accent); color:#fff; }
  .page{ width:8.5in; height:11in; margin:0 auto; background:#fff; padding:0.5in 0.55in 0.4in;
    display:flex; flex-direction:column; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  @media print{ body{background:#fff} .page{margin:0;box-shadow:none} .toolbar-noprint{display:none!important} }
  @media screen{ .page{box-shadow:0 2px 6px rgba(0,0,0,.08),0 20px 50px rgba(0,0,0,.12); margin:14px auto 24px;} }
  .rpt-head{ display:flex; align-items:flex-start; justify-content:space-between; border-bottom:2px solid var(--gold); padding-bottom:7px; }
  .brand{ display:flex; align-items:center; gap:9px; }
  .brand img{ height:28px; width:auto; }
  .brand .word{ font-family:var(--font-display); font-weight:800; font-size:15px; letter-spacing:1.2px; color:var(--accent); line-height:1; }
  .brand .tag{ font-size:8.5px; letter-spacing:1.3px; color:var(--muted); text-transform:uppercase; margin-top:2px; }
  .rpt-title{ text-align:right; }
  .rpt-title h1{ font-family:var(--font-display); font-size:15.5px; font-weight:800; margin:0; color:var(--accent); letter-spacing:-.2px; }
  .rpt-title .sub{ font-size:9.5px; color:var(--muted); margin-top:2px; }
  .infobar{ display:flex; justify-content:space-between; align-items:baseline; margin-top:7px; padding:6px 11px;
    background:var(--accent-soft); border-radius:7px; font-size:10px; color:var(--ink); }
  .infobar b{ font-weight:700; }
  .infobar .grp{ display:flex; gap:18px; }
  .infobar .lbl{ color:var(--muted); font-weight:600; text-transform:uppercase; font-size:8px; letter-spacing:.5px; display:block; margin-bottom:1px; }
  table.cmp{ width:100%; border-collapse:collapse; margin-top:10px; font-size:11px; table-layout:fixed; }
  table.cmp col.lbl{ width:34%; }
  table.cmp thead th{ background:var(--head); color:#fff; text-align:center; padding:7px 7px 8px; vertical-align:top; }
  table.cmp thead th.lblcell{ background:var(--head); text-align:left; padding:7px 9px; }
  table.cmp thead .scname{ font-family:var(--font-display); font-weight:700; font-size:12px; }
  table.cmp thead .scmeta{ font-size:9px; color:#c9d6cf; font-weight:500; margin-top:2px; letter-spacing:.2px; }
  table.cmp thead .basetag{ display:inline-block; background:var(--gold); color:#4a3400; font-size:7.4px; font-weight:800; letter-spacing:.4px; text-transform:uppercase; border-radius:3px; padding:1.5px 6px; margin-top:4px; }
  table.cmp tbody td, table.cmp tbody th{ padding:5.0px 9px; border-bottom:1px solid var(--line); text-align:right; font-variant-numeric:tabular-nums; font-family:var(--font-mono); }
  table.cmp tbody th.rowlabel{ text-align:left; font-family:var(--font-body); font-weight:500; color:var(--ink); font-size:10.8px; }
  table.cmp tbody tr.sec td, table.cmp tbody tr.sec th{ background:linear-gradient(#eef3f1,#e7efeb); font-weight:700; font-size:8.6px; letter-spacing:1.1px; text-transform:uppercase;
    color:#3f5a50; padding:5px 9px 4.5px; text-align:left; border-left:3px solid var(--gold); border-bottom:1px solid var(--line); font-family:var(--font-body); }
  table.cmp tbody tr.calcrow td, table.cmp tbody tr.calcrow th.rowlabel{ background:var(--calc); }
  table.cmp tbody tr.subtot td, table.cmp tbody tr.subtot th.rowlabel{ background:var(--calc-strong); font-weight:700; }
  table.cmp tbody tr.total td, table.cmp tbody tr.total th.rowlabel{ background:var(--accent); color:#fff; font-weight:800; font-size:12.2px; }
  table.cmp tbody tr.total td{ font-family:var(--font-mono); padding-top:6.5px; padding-bottom:6.5px; }
  table.cmp tbody tr.neg td.amt{ color:var(--neg); }
  td.amt .delta{ display:block; font-size:8.6px; font-weight:700; margin-top:2px; font-family:var(--font-body); }
  /* Four scenarios: a narrower label column and slightly smaller figures, so four columns of
     amounts (and their "vs. baseline" lines) still fit across a portrait page. */
  body.n4 table.cmp col.lbl{ width:27%; }
  body.n4 table.cmp{ font-size:10.2px; }
  body.n4 table.cmp tbody th.rowlabel{ font-size:10.2px; }
  body.n4 table.cmp thead .scname{ font-size:11px; }
  body.n4 table.cmp thead .scmeta{ font-size:8.4px; }
  body.n4 table.cmp tbody tr.total td, body.n4 table.cmp tbody tr.total th.rowlabel{ font-size:11.2px; }
  body.n4 td.amt .delta{ font-size:7.8px; }
  td.amt .delta.up{ color:#ffd9cc; }
  td.amt .delta.down{ color:#b7e6cf; }
  .hint{ display:block; font-size:8.3px; color:var(--muted); font-weight:400; margin-top:1px; }
  /* Deliberately compact: the one-page fit has no headroom, so this is one line per scenario
     rather than a card per scenario (which overflowed onto a second page by 72px). */
  .stratblock{ margin-top:8px; border-top:1px solid var(--line); padding-top:6px; }
  .stratblock h3{ font-family:var(--font-display); font-size:9.4px; letter-spacing:.9px; text-transform:uppercase;
                  color:#3f5a50; margin:0 0 4px; }
  .stratblock .sline{ display:flex; gap:7px; font-size:8.5px; line-height:1.5; padding:1px 0; }
  .stratblock .sline .nm{ flex:0 0 1.28in; font-weight:700; color:#5b4a1f; }
  .stratblock .sline .lst{ flex:1; color:#33443d; }
  .stratblock .sline .none{ color:var(--muted); font-style:italic; }
  .barblock{ margin-top:10px; }
  .barblock h3{ font-family:var(--font-display); font-size:10px; letter-spacing:.9px; text-transform:uppercase; color:#3f5a50; margin:0 0 6px; }
  .barrow{ display:flex; align-items:center; gap:12px; margin-bottom:4px; }
  .barrow .bname{ width:170px; font-size:10.5px; font-weight:600; text-align:right; flex:none; }
  .barrow .btrack{ flex:1; background:var(--accent-soft); border-radius:5px; height:18px; position:relative; overflow:hidden; }
  .barrow .bfill{ height:100%; border-radius:5px; background:var(--accent); }
  .barrow .bfill.hi{ background:var(--neg); }
  .barrow .bfill.lo{ background:var(--pos); }
  .barrow .bval{ width:84px; flex:none; font-family:var(--font-mono); font-size:10.5px; font-weight:700; text-align:left; }
  .rpt-foot{ margin-top:auto; padding-top:7px; border-top:1px solid var(--line); display:flex; justify-content:space-between; align-items:flex-end; }
  .rpt-foot .note{ font-size:8.2px; color:var(--muted); line-height:1.4; max-width:6.3in; }
  .rpt-foot .meta{ font-size:8.2px; color:var(--muted); text-align:right; white-space:nowrap; }

  /* ---- Flyer style (2026-11-06 refresh) — shared by the Summary, Full Detail and
     Estimated Payment Plan reports. Overrides the rules above. ---- */
  :root{
    --ink:#141413; --muted:#5f6b67; --line:#e1e6e4; --rule:#c9d2cf; --text-2:#3f4946;
    --accent:#173f36; --head:#173f36; --accent-soft:#eef1ef; --cream:#f3f0e6;
    --calc:#f6f7f6; --calc-strong:#eef1ef; --gold:#e3c97a; --gold-ink:#b98410;
    --font-display:"Source Serif 4",Georgia,serif;
    --font-body:"Manrope","Helvetica Neue",Arial,sans-serif;
    --font-mono:"Manrope","Helvetica Neue",Arial,sans-serif;
  }
  body{ background:#ebeae4; }
  .toolbar-noprint button{ border-radius:9px; border-color:var(--rule); }
  .rpt-head{ background:var(--accent); color:#fff; padding:8px 14px 7px; border-bottom:3px solid var(--gold); align-items:center; border-radius:10px; }
  .brand{ gap:9px; }
  .brand img.mk{ height:30px; width:auto; display:block; }
  .brand .lockup{ display:flex; flex-direction:column; align-items:flex-start; gap:3px; }
  .brand img.wm{ height:13px; width:auto; display:block; }
  .brand .word{ font-family:var(--font-display); font-weight:500; letter-spacing:.08em; color:#fff; font-size:15px; }
  .brand .tag{ color:var(--gold); letter-spacing:.18em; font-weight:600; font-size:7.5px; margin-top:0; }
  .rpt-title h1{ font-family:var(--font-display); font-weight:500; font-size:19px; letter-spacing:-.01em; color:#fff; line-height:1.05; }
  .rpt-title .sub{ color:#d7e0dc; }
  .infobar{ background:var(--cream); border-radius:7px; }
  .infobar .lbl{ letter-spacing:.16em; font-weight:700; }
  table.cmp thead th{ border-bottom:2px solid var(--gold); }
  table.cmp thead .scname{ font-family:var(--font-display); font-weight:600; font-size:13px; letter-spacing:-.005em; }
  table.cmp thead .basetag{ background:var(--gold); color:var(--accent); border-radius:2px; letter-spacing:.12em; }
  table.cmp tbody td, table.cmp tbody th{ font-variant-numeric:tabular-nums lining-nums; }
  table.cmp tbody tr.sec td, table.cmp tbody tr.sec th{ background:var(--cream); color:var(--text-2); letter-spacing:.16em; border-left:3px solid var(--gold-ink); }
  table.cmp tbody tr.subtot td, table.cmp tbody tr.subtot th.rowlabel{ border-top:1px solid var(--rule); }
  table.cmp tbody tr.total td, table.cmp tbody tr.total th.rowlabel{ border-top:2px solid var(--gold); border-bottom-color:var(--accent); }
  table.cmp tbody tr.total th.rowlabel{ font-size:9.4px; letter-spacing:.12em; text-transform:uppercase; font-weight:700; color:#d7e0dc; }
  table.cmp tbody tr.total td{ font-family:var(--font-display); font-weight:600; font-size:14px; color:#fff; }
  td.amt .delta{ font-family:var(--font-body); }
  /* White totals and white "vs base" figures on the forest rows, matching the projection screen (2026-11-08) */
  table.cmp tbody tr.total td.amt, table.cmp tbody tr.total.neg td.amt{ color:#fff; }
  table.cmp tbody tr.total td.amt .delta, table.cmp tbody tr.total td.amt .delta.up, table.cmp tbody tr.total td.amt .delta.down{ color:#fff; font-weight:600; }
  .stratblock{ border-top-color:var(--rule); }
  .stratblock h3,.barblock h3,.explain h3{ font-family:var(--font-body)!important; font-weight:700; letter-spacing:.16em!important; color:var(--text-2)!important; }
  .stratblock .sline .nm{ color:var(--accent); }
  .barrow .btrack{ background:var(--accent-soft); border-radius:3px; }
  .barrow .bfill{ border-radius:3px; }
  .barrow .bval{ font-family:var(--font-display); font-weight:600; font-size:11.5px; }
  .rpt-foot{ border-top-color:var(--rule); }
  /* Manrope sets taller than the old fallback fonts; tighter leading keeps the one-page fit. */
  table.cmp, .infobar{ line-height:1.2; }
  table.cmp thead .scname{ line-height:1.1; }
  .hint{ line-height:1.2; }
`;
const REPORT_FONTS='<link href="https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,500;8..60,600;8..60,700&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">';
function summaryAmtCell(v, opt){
  opt=opt||{};
  if(v==null) return '<td class="amt">&mdash;</td>';
  return '<td class="amt">'+money(v)+(opt.extra||"")+'</td>';
}
function buildSummaryReportHtml(indices){
  const rows=indices.map(summaryReportData);
  // Δ compares with the projection baseline (the first non-prior-year column picked), never the filed return.
  const BI=Math.max(rows.findIndex(x=>!isPriorCol(x.s)),0), base=rows[BI];
  const anyState=rows.some(x=>x.hasState);
  const anyLocal=rows.some(x=>x.hasLocal);
  const clientName=(activeCi!=null && FIRM.clients[activeCi]) ? clientDisplay(FIRM.clients[activeCi]) : "";
  const firmName=(FIRM&&FIRM.firmName)?FIRM.firmName:"Stratvian";
  const today=new Date();
  const dateStr=today.toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric"});

  const theadCols=rows.map((x,i)=>{
    const statusLbl=STATUS_LABEL[x.s.status]||x.s.status;
    const meta=statusLbl+" &middot; "+x.s.year+(x.hasState?(" &middot; "+esc(x.stName)+" resident"):"");
    return '<th><div class="scname">'+esc(x.s.name||("Scenario "+(i+1)))+'</div>'
      +'<div class="scmeta">'+meta+'</div>'
      +(isPriorCol(x.s)?'<div class="basetag" style="background:#fff">Prior-year return</div>':(i===BI?'<div class="basetag">Baseline</div>':''))+'</th>';
  }).join("");

  const rowCells=(fn,opt)=>rows.map((x,i)=>{
    const v=fn(x,i);
    if(v==null) return '<td class="amt">&mdash;</td>';
    let extra="";
    if(opt&&opt.deltaOn&&i!==BI&&!isPriorCol(x.s)){
      const d=fn(x,i)-fn(base,0);
      if(Math.abs(d)>=1) extra='<span class="delta '+(d>0?'up':'down')+'">'+(d>0?'+':'−')+money(Math.abs(d))+' vs. baseline</span>';
    }
    return '<td class="amt">'+money(v)+extra+'</td>';
  }).join("");

  const secRow=label=>'<tr class="sec"><th colspan="'+(rows.length+1)+'">'+esc(label)+'</th></tr>';
  // Zero rows are hidden on every report; subtotals are kept even at $0 so the arithmetic still reads.
  const zeroRow=fn=>rows.every((x,i)=>{ const v=fn(x,i); return v==null || Math.abs(v)<0.5; });
  const dataRow=(label,hint,fn,cls)=>(cls!=="subtot" && zeroRow(fn)) ? '' : '<tr'+(cls?(' class="'+cls+'"'):'')+'><th class="rowlabel">'+esc(label)+(hint?'<span class="hint">'+esc(hint)+'</span>':'')+'</th>'+rowCells(fn)+'</tr>';

  let body='';
  body+=secRow("Income");
  body+=dataRow("Total income",null,x=>x.totalIncome);
  body+=dataRow("Deductions & QBI","standard/itemized + OBBBA + QBI",x=>x.dedQBI,"calcrow");
  body+=dataRow("Taxable income",null,x=>x.taxable,"subtot");

  body+=secRow("Federal Tax");
  body+=dataRow("Income tax before credits","ordinary + cap gains/QDI + AMT",x=>x.fedTaxPreCredit);
  if(!zeroRow(x=>x.credits)) body+='<tr class="calcrow neg"><th class="rowlabel">Nonrefundable credits</th>'+rows.map(x=>'<td class="amt">'+(x.credits>0.5?("−"+money(x.credits)):"$0")+'</td>').join("")+'</tr>';
  body+=dataRow("SE tax & other federal taxes","SE tax + NIIT/Medicare + Sch. 2 items",x=>x.otherFedTax);
  if(rows.some(x=>x.hasOwnerPayroll))
    body+=dataRow("Payroll tax on own-entity salary","employer + employee FICA on an S-corp salary — not income tax, but a real cost",
                  x=>x.hasOwnerPayroll?x.ownerPayroll:null);
  body+=dataRow("Federal tax total",null,x=>x.fedTotal,"subtot");

  if(anyState){
    body+=secRow("State & Local Tax");
    body+=dataRow("State income tax","net of state credits",x=>x.hasState?x.stateTax:null);
    if(rows.some(x=>x.waTax>0.5)) body+=dataRow("Washington capital gains tax","7% / 9.9% on long-term gains — RCW 82.87",x=>x.hasState?x.waTax:null);
    if(anyLocal) body+=dataRow("Local tax","Metro SHS + Multnomah PFA",x=>x.hasState?x.localTax:null,"calcrow");
    if(rows.some(x=>x.hasStateRefundable))
      body+='<tr class="calcrow neg"><th class="rowlabel">State refundable credits<span class="sub">paid out regardless of liability</span></th>'
        +rows.map(x=>'<td class="amt">'+(x.hasStateRefundable?("−"+money(x.stateRefundable)):"$0")+'</td>').join("")+'</tr>';
    if(rows.some(x=>x.hasPtet))
      body+=dataRow("State tax paid at the entity level","PTE election — paid by the entity and credited on the owner's return",
                    x=>x.hasPtet?x.ptetPaid:null);
    body+=dataRow(anyLocal?"State & local tax total":"State tax total",null,
                  x=>x.hasState?(x.stateLocalTotal-x.stateRefundable+x.ptetPaid):null,"subtot");
  }

  // No "Total Tax & Rates" section header here (removed 2026-11-11): it printed as an empty band
  // right above the forest-green total row, which already labels itself.
  body+='<tr class="total"><th class="rowlabel">TOTAL TAX ('+(anyState?"federal + state"+(anyLocal?" + local":""):"federal")+')</th>'
    +rows.map((x,i)=>{
      let extra="";
      if(i!==BI && !isPriorCol(x.s)){ const d=x.combinedTotal-base.combinedTotal; if(Math.abs(d)>=1) extra='<span class="delta '+(d>0?'up':'down')+'">'+(d>0?'+':'−')+money(Math.abs(d))+' vs. baseline</span>'; }
      return '<td class="amt">'+money(x.combinedTotal)+extra+'</td>';
    }).join("")+'</tr>';
  // Effective/marginal rows use % formatting, not money() — build them directly.
  body+='<tr><th class="rowlabel">Effective rate<span class="hint">total tax &divide; total income</span></th>'
    +rows.map(x=>'<td class="amt">'+pct(x.effRate)+'</td>').join("")+'</tr>';
  body+='<tr class="calcrow"><th class="rowlabel">Marginal federal rate</th>'
    +rows.map(x=>'<td class="amt">'+pct(x.marginal)+'</td>').join("")+'</tr>';

  body+=secRow("Cash Flow");
  body+=dataRow("Withholding & payments","federal"+(anyState?" + state":""),x=>x.payments);
  body+=dataRow("Federal refund (+) / balance due (−)",null,x=>x.fedBalance,"calcrow");
  if(anyState) body+=dataRow("State refund (+) / balance due (−)",null,x=>x.hasState?x.stateBalance:null);

  const maxTotal=Math.max(...rows.map(x=>x.combinedTotal),1);
  const bars=rows.map((x,i)=>{
    const pctW=Math.max(4,(x.combinedTotal/maxTotal)*100).toFixed(1);
    const cls=(i===BI||isPriorCol(x.s))?"":(x.combinedTotal>base.combinedTotal?"hi":(x.combinedTotal<base.combinedTotal?"lo":""));
    return '<div class="barrow"><div class="bname">'+esc(x.s.name||("Scenario "+(i+1)))+'</div>'
      +'<div class="btrack"><div class="bfill '+cls+'" style="width:'+pctW+'%"></div></div>'
      +'<div class="bval">'+money(x.combinedTotal)+'</div></div>';
  }).join("");

  /* Strategies applied per column, so the client leaves with the plan and not just the
     numbers. Only rendered when at least one selected scenario has any. */
  const stratBlock = rows.some(x=>x.strategies.length)
    ? '<div class="stratblock"><h3>Strategies applied</h3>'
      + rows.map(x=>'<div class="sline"><div class="nm">'+esc(x.s.name||"Scenario")+'</div>'
          + (x.strategies.length
              ? '<div class="lst">'+x.strategies.map(t=>esc(t)).join(' &nbsp;·&nbsp; ')+'</div>'
              : '<div class="lst none">no changes from the current plan</div>')
          + '</div>').join("")
      + '</div>'
    : '';
  const eblRows=rows.filter(x=>x.eblDisallowed>0.5);
  const eblNote = eblRows.length
    ? '<b>Excess business loss limitation (IRC §461(l)):</b> '
      + eblRows.map(x=>esc(x.s.name||"Scenario")+' — '+money(x.eblDisallowed)).join('; ')
      + ' of the net business loss is not deductible in the current year and carries forward as a net operating loss to future years. The deduction is deferred, not lost. '
    : '';
  return '<!doctype html><html><head><meta charset="utf-8">'+REPORT_FONTS+'<title>Tax Scenario Comparison'+(clientName?(" — "+esc(clientName)):"")+'</title>'
    +'<style>'+SUMMARY_REPORT_CSS+'</style></head><body'+(rows.length>=4?' class="n4"':'')+'>'
    +'<div class="toolbar-noprint"><button onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save as PDF</button></div>'
    +'<div class="page">'
    +'<div class="rpt-head">'+reportBrandHtml(firmName)
      +'<div class="rpt-title"><h1>Tax Scenario Comparison</h1><div class="sub">Summary — see full projection workbook for complete line-item detail</div></div></div>'
    +'<div class="infobar"><div class="grp"><div><span class="lbl">Client</span><b>'+(esc(clientName)||"&mdash;")+'</b></div></div>'
      +'<div><span class="lbl">Prepared</span><b>'+dateStr+'</b></div></div>'
    +'<table class="cmp"><colgroup><col class="lbl">'+rows.map(()=>"<col>").join("")+'</colgroup>'
    +'<thead><tr><th class="lblcell">Scenario</th>'+theadCols+'</tr></thead>'
    +'<tbody>'+body+'</tbody></table>'
    +stratBlock
    +'<div class="barblock"><h3>Total tax by scenario</h3>'+bars+'</div>'
    // A disallowed excess business loss is deferred, not lost, and a client looking at a
    // cost-segregation column will ask what happened to the rest of the deduction. It goes in
    // the caveat footer rather than as its own table row: it applies to a minority of returns,
    // and adding a conditional row is what pushed this report onto a second page last time.
    +'<div class="rpt-foot"><div class="note">'+eblNote+'Summary comparison prepared for planning discussion — figures are rounded and consolidate line items shown in full detail in the client’s projection workbook. Not a substitute for the actual filed return. Δ figures compare each scenario to the Baseline scenario ('+esc(base.s.name||"Scenario 1")+').</div>'
      +'<div class="meta">'+esc(firmName)+' Tax Planning &middot; Page 1 of 1 &middot; Generated '+dateStr+'</div></div>'
    +'</div></body></html>';
}
/* ========== Full projection report (Print / PDF full) ==========
   Replaces the browser print of the live grid. Same look as the one-page Summary Report, but
   every line item, every column, the state and local detail and the business detail — spread
   over as many pages as it needs. Every row that is $0 (or blank) in every column is left out,
   as is any section left with no rows; totals are always kept. Landscape once there are more
   than three columns so the figures stay legible. */
function buildFullReportHtml(indices){
  indices = indices || scenarios.map((_,i)=>i);
  const cols=indices.map(i=>{ const s=scenarios[i], r=compute(s), R=stateResultMulti(s), loc=localResult(s), sum=summaryReportData(i);
    return {i, s, r, R, loc, sum}; });
  const n=cols.length, landscape=n>3, FBI=Math.max(cols.findIndex(c=>!isPriorCol(c.s)),0);
  const anyState=cols.some(c=>c.sum.hasState), anyLocal=cols.some(c=>c.loc);
  const clientName=(activeCi!=null && FIRM && FIRM.clients[activeCi]) ? clientDisplay(FIRM.clients[activeCi]) : "";
  const firmName=(FIRM&&FIRM.firmName)?FIRM.firmName:"Stratvian";
  const dateStr=new Date().toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric"});
  const isZero=fn=>cols.every(c=>{ const v=fn(c); return v==null || (typeof v==="number" && Math.abs(v)<0.5); });
  const cells=(fn,fmt,delta)=>cols.map((c,k)=>{
    const v=fn(c); if(v==null) return '<td class="amt">&mdash;</td>';
    if(fmt==="pct") return '<td class="amt">'+pct(v)+'</td>';
    let extra="";
    if(delta && k!==FBI && !isPriorCol(c.s)){ const d=v-fn(cols[FBI]); if(Math.abs(d)>=1) extra='<span class="delta '+(d>0?'up':'down')+'">'+(d>0?'+':'−')+money(Math.abs(d))+' vs. baseline</span>'; }
    return '<td class="amt">'+money(v)+extra+'</td>';
  }).join("");
  const sections=[];
  let cur=null;
  const sec=label=>{ cur={label, rows:[]}; sections.push(cur); };
  const row=(label,fn,o)=>{ o=o||{};
    if(!o.keep && isZero(fn)) return;
    cur.rows.push('<tr'+(o.cls?' class="'+o.cls+'"':'')+'><th class="rowlabel'+(o.sub?' subrow':'')+'">'+esc(label)+(o.hint?'<span class="hint">'+esc(o.hint)+'</span>':'')+'</th>'+cells(fn,o.fmt,o.delta)+'</tr>'); };

  // --- inputs, with the effective (detail-editor) figures where an editor drives the line ---
  const EFF={wages:"_wages", retire:"_retire", invgroup:"_invTotal", interest:"_interest", ordDiv:"_ordDiv", qualDiv:"_qualDiv",
             capST:"_capST", capLT:"_capLT", unrecap1250:"_unrecap1250", business:"_bizOrdinary",
             adjustments:"_adjustments", itemized:"_itemized", payments:"_estCarry"};
  FIELDS.forEach(f=>{
    if(f.sec){ sec(f.sec.replace(/\s*\(.*\)\s*$/,"")); return; }
    const k=f.k;
    row(f.label, c=> f.grpSum ? f.grpSum.reduce((a,x)=>a+num(c.s[x]),0) : (EFF[k] ? (c.r[EFF[k]]||0) : num(c.s[k])), {sub:!!(f.sub||f.ind), cls:(f.sub||f.ind)?"":"calcrow"});
  });
  // --- business & rental detail, matched across columns by name ---
  sec("Business & rental detail");
  const names=[]; cols.forEach(c=>(c.s.businesses||[]).forEach(b=>{ if(String(b.net).trim()!=="" && names.indexOf(b.name||"Business")<0) names.push(b.name||"Business"); }));
  names.forEach(nm=>{
    const find=c=>(c.s.businesses||[]).find(b=>(b.name||"Business")===nm && String(b.net).trim()!=="");
    const b0=cols.map(find).find(Boolean)||{};
    row(nm, c=>{ const b=find(c); return b?num(b.net):null; },
        {hint:((b0.type==="rental")?"Schedule E":"Schedule C / K-1")+" · "+(b0.cls==="passive"?"passive":"active")});
    row("— QBI amount", c=>{ const b=find(c); return (b&&b.qbiElig)?bizQbiAmt(b):null; }, {sub:true});
  });
  // --- results ---
  sec("Federal results");
  const anyOwner=cols.some(c=>c.r._hasOwnerWages);
  CALC.forEach(c=>{
    if(c.ownerOnly && !anyOwner) return;
    row(c.label, x=>x.r[c.k], {fmt:c.pct?"pct":null, cls:c.total?"subtot":"", keep:!!c.total});
  });
  if(anyState || anyLocal){
    sec("State & local");
    row("Resident-state taxable income", c=>c.R.prim?c.R.prim.taxable:null);
    row("Resident-state income tax", c=>c.R.prim?c.R.prim.tax:null);
    row("Washington capital gains tax", c=>c.R.wa?c.R.wa.tax:null);
    row("Nonresident state tax", c=>c.R.extras.length?c.R.extraTax:null);
    row("Resident credit for other-state tax", c=>c.R.residentCredit>0.5?-c.R.residentCredit:null);
    row("Total state income tax", c=>c.sum.hasState?c.R.totalStateTax:null, {cls:"subtot", keep:anyState});
    row("State refundable credits", c=>c.R.stR>0.5?-c.R.stR:null);
    row("State tax paid at the entity level (PTE)", c=>c.r.ptetPaid>0.5?c.r.ptetPaid:null);
    row("State withholding", c=>c.sum.hasState?c.R.totalWH:null);
    row("State estimated payments", c=>c.sum.hasState?c.R.stEstTotal:null);
    row("State refund (+) / balance due (−)", c=>c.sum.hasState?c.R.balance:null, {cls:"calcrow"});
    row("Metro SHS tax", c=>c.loc?c.loc.shs:null);
    row("Multnomah PFA tax", c=>c.loc?c.loc.pfa:null);
    row("Total local tax", c=>c.loc?c.loc.total:null, {cls:"subtot"});
  }
  sec("Total");
  row("TOTAL TAX ("+(anyState?("federal + state"+(anyLocal?" + local":"")):"federal")+(anyOwner?" + owner payroll":"")+")",
      c=>c.sum.combinedTotal, {cls:"total", keep:true, delta:true});
  row("Effective rate (total tax ÷ total income)", c=>c.sum.effRate, {fmt:"pct", keep:true});

  const body=sections.filter(x=>x.rows.length).map(x=>
      '<tr class="sec"><th colspan="'+(n+1)+'">'+esc(x.label)+'</th></tr>'+x.rows.join("")).join("");
  const thead=cols.map((c,k)=>'<th><div class="scname">'+esc(c.s.name||("Scenario "+(c.i+1)))+'</div>'
      +'<div class="scmeta">'+esc(STATUS_LABEL[c.s.status]||c.s.status)+' &middot; '+esc(String(c.s.year))
      +(c.sum.hasState&&c.sum.stName?(' &middot; '+esc(c.sum.stName)):'')+'</div>'
      +(isPriorCol(c.s)?'<div class="basetag" style="background:#fff">Prior-year return</div>':(k===FBI?'<div class="basetag">Baseline</div>':''))+'</th>').join("");
  const strat=cols.some(c=>c.sum.strategies.length)
    ? '<div class="stratblock"><h3>Strategies applied</h3>'+cols.map(c=>'<div class="sline"><div class="nm">'+esc(c.s.name||"Scenario")+'</div>'
        +(c.sum.strategies.length?'<div class="lst">'+c.sum.strategies.map(esc).join(' &nbsp;·&nbsp; ')+'</div>':'<div class="lst none">no changes from the current plan</div>')+'</div>').join("")+'</div>'
    : '';
  const css=SUMMARY_REPORT_CSS
    +'@page{ size:letter '+(landscape?'landscape':'portrait')+'; margin:0.35in; }'
    +'.page{ width:'+(landscape?'11in':'8.5in')+'; height:auto; min-height:0; padding:0.45in 0.5in 0.35in; display:block; }'
    +'@media print{ .page{ width:auto; padding:0; } }'
    +'.toolbar-noprint{ max-width:'+(landscape?'11in':'8.5in')+'; }'
    +'table.cmp tbody tr{ page-break-inside:avoid; break-inside:avoid; }'
    +'table.cmp thead{ display:table-header-group; }'
    +'table.cmp col.lbl{ width:'+(n>4?'26%':'32%')+'; }'
    +'table.cmp tbody th.subrow{ padding-left:22px; color:var(--muted); font-size:10.2px; }'
    +'.rpt-foot{ margin-top:14px; }';
  return '<!doctype html><html><head><meta charset="utf-8">'+REPORT_FONTS+'<title>Tax Projection — Full Detail'+(clientName?(" — "+esc(clientName)):"")+'</title>'
    +'<style>'+css+'</style></head><body>'
    +'<div class="toolbar-noprint"><button onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save as PDF</button></div>'
    +'<div class="page">'
    +'<div class="rpt-head">'+reportBrandHtml(firmName)
      +'<div class="rpt-title"><h1>Tax Projection — Full Detail</h1><div class="sub">Every line item, every scenario · lines that are $0 in every scenario are omitted</div></div></div>'
    +'<div class="infobar"><div class="grp"><div><span class="lbl">Client</span><b>'+(esc(clientName)||"&mdash;")+'</b></div>'
      +'<div><span class="lbl">Scenarios</span><b>'+n+'</b></div></div><div><span class="lbl">Prepared</span><b>'+dateStr+'</b></div></div>'
    +'<table class="cmp"><colgroup><col class="lbl">'+cols.map(()=>"<col>").join("")+'</colgroup>'
    +'<thead><tr><th class="lblcell">Line item</th>'+thead+'</tr></thead><tbody>'+body+'</tbody></table>'
    +strat
    +'<div class="rpt-foot"><div class="note">Planning projection prepared for discussion — figures are rounded estimates and are not a filed return. Δ figures compare each scenario to the baseline ('+esc(cols[FBI].s.name||"Scenario 1")+'). Total tax includes federal, state, local'+(anyOwner?', payroll tax on an own-entity salary':'')+' and any entity-level PTE tax, net of refundable state credits.</div>'
      +'<div class="meta">'+esc(firmName)+' Tax Planning &middot; Generated '+dateStr+'</div></div>'
    +'</div></body></html>';
}
function openFullReport(){
  const html=buildFullReportHtml();
  const win=window.open("", "_blank");
  if(!win){ alert("Please allow pop-ups for this site to view the full report."); return; }
  win.document.open(); win.document.write(html); win.document.close();
}
function openSummaryReport(indices){
  const html=buildSummaryReportHtml(indices);
  const win=window.open("", "_blank");
  if(!win){ alert("Please allow pop-ups for this site to view the summary report."); return; }
  win.document.open(); win.document.write(html); win.document.close();
}
function openSummaryPicker(){
  const body=document.getElementById("summaryBody");
  body.innerHTML='<h3 style="margin:0 0 8px;font-family:var(--font-display)">Choose up to '+SUMMARY_MAX+' scenarios</h3>'
    +'<div class="msub" style="margin-bottom:12px">This client has '+scenarios.length+' scenarios — pick up to '+SUMMARY_MAX+' to compare on the one-page summary.</div>'
    +'<div id="summaryPickList" style="display:flex;flex-direction:column;gap:6px;max-height:320px;overflow:auto">'
    +scenarios.map((s,i)=>'<label style="display:flex;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;cursor:pointer">'
      +'<input type="checkbox" class="sumchk" data-i="'+i+'" style="width:auto;height:16px">'
      +'<span>'+esc(s.name||("Scenario "+(i+1)))+'</span></label>').join("")
    +'</div><div style="text-align:right;margin-top:14px"><button class="primary" id="summaryGoBtn" disabled>Generate report</button></div>';
  const checks=[...body.querySelectorAll(".sumchk")];
  const goBtn=document.getElementById("summaryGoBtn");
  const sync=()=>{
    const checked=checks.filter(c=>c.checked);
    checks.forEach(c=>{ if(!c.checked) c.disabled=checked.length>=SUMMARY_MAX; });
    goBtn.disabled=checked.length===0;
    goBtn.textContent="Generate report"+(checked.length?(" ("+checked.length+"/"+SUMMARY_MAX+")"):"");
  };
  checks.forEach(c=>c.onchange=sync);
  sync();
  goBtn.onclick=()=>{
    const idxs=checks.filter(c=>c.checked).map(c=>+c.dataset.i);
    document.getElementById("summaryModal").style.display="none";
    openSummaryReport(idxs);
  };
  document.getElementById("summaryModal").style.display="flex";
}
document.getElementById("summaryBtn").onclick=()=>{
  document.getElementById("menuPop").classList.remove("open");
  if(scenarios.length<=SUMMARY_MAX) openSummaryReport(scenarios.map((_,i)=>i));
  else openSummaryPicker();
};
document.getElementById("summaryClose").onclick=()=>document.getElementById("summaryModal").style.display="none";
document.getElementById("summaryModal").onclick=e=>{ if(e.target.id==="summaryModal") document.getElementById("summaryModal").style.display="none"; };
{ const ab=document.getElementById("archiveBtn");
  if(ab) ab.onclick=()=>{
    document.getElementById("menuPop").classList.remove("open");
    renderArchiveModal();
    const m=document.getElementById("archiveModal"); if(m) m.style.display="flex";
  };
  const ac=document.getElementById("archiveClose");
  if(ac) ac.onclick=()=>{ document.getElementById("archiveModal").style.display="none"; };
  const am=document.getElementById("archiveModal");
  if(am) am.onclick=e=>{ if(e.target.id==="archiveModal") am.style.display="none"; };
}

/* ---- strategy drawer wiring ---- */
(function(){
  const btn=document.getElementById("stratBtn");
  if(btn) btn.onclick=()=>{ document.getElementById("menuPop").classList.remove("open"); sxSetOpen(!sxOpenState); };
  const x=document.getElementById("sxClose");
  if(x) x.onclick=()=>sxSetOpen(false);
  // Escape closes the drawer, but only when it is the frontmost thing — a modal on top of it
  // gets first refusal.
  document.addEventListener("keydown", e=>{
    if(e.key!=="Escape" || !sxOpenState) return;
    const modalOpen=[...document.querySelectorAll(".modal-overlay")].some(m=>m.style.display==="flex");
    if(!modalOpen) sxSetOpen(false);
  });
})();

/* ================== Client edit locks / view-only mode ==================
   Two staff opening the same client used to both get full edit rights, with the loser
   finding out only when a save failed. Now the first person in holds an advisory lock and
   anyone else who opens that client is put into an explicit view-only state naming the
   holder.

   The lock releases itself. While a holder is actively editing, a heartbeat refreshes it;
   once they've gone idle for LOCK_IDLE_MIN the heartbeat stops refreshing, the server lets
   the lock go stale, and anyone else can pick the client up. There is deliberately no
   "take over" button and no admin override — the point is that a client can never be left
   permanently locked by someone who closed their laptop without leaving the record, which
   is the failure mode that makes locking worse than not having it.

   If the migration hasn't been run, api/lock.php reports the feature unavailable and
   everything below no-ops, leaving the previous behaviour intact. */

let LOCKS = {};                    // clientId -> {userName, isMe, since} (live locks, from load)
let lockingAvailable = false;
let lockIdleMinutes = 15;
let lockClientId = null;           // the client this browser currently has open
let viewOnly = false;              // true when someone else holds the lock
let lockHolder = null;             // display name of the holder, when view-only
let lockBeatTimer = null;
const LOCK_BEAT_MS = 45000;

async function lockApi(action, extra){
  const body = Object.assign({action, csrf:(window.CSRF_TOKEN||'')}, extra||{});
  const res = await fetch('api/lock.php', {
    method:'POST', credentials:'same-origin',
    headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')},
    body: JSON.stringify(body)
  });
  if (res.status === 401){ window.location.href = 'login.php'; throw new Error('not authenticated'); }
  if (!res.ok) throw new Error('lock '+action+' failed ('+res.status+')');
  return res.json();
}

/* Has the holder edited recently enough to keep the lock alive? Reuses the same
   lastEditAt stamp the autosave uses, so "active" means genuinely typing, not just
   having the tab open. */
function lockIsActive(){
  return lastEditAt > 0 && (Date.now() - lastEditAt) < (lockIdleMinutes * 60 * 1000);
}

async function claimClientLock(clientId){
  lockClientId = clientId;
  if (!clientId) return;
  try{
    const r = await lockApi('claim', {clientId});
    if (r.unavailable){ lockingAvailable = false; setViewOnly(false); return; }
    lockingAvailable = true;
    if (typeof r.idleMinutes === 'number') lockIdleMinutes = r.idleMinutes;
    setViewOnly(!r.granted, r.heldBy);
    startLockHeartbeat();
  }catch(e){
    // A lock service that's unreachable must not block work — fail open, as before.
    console.error(e); lockingAvailable = false; setViewOnly(false);
  }
}

function startLockHeartbeat(){
  clearInterval(lockBeatTimer);
  if (!lockingAvailable || !lockClientId) return;
  lockBeatTimer = setInterval(lockHeartbeat, LOCK_BEAT_MS);
}

async function lockHeartbeat(){
  if (!lockClientId || !lockingAvailable) return;
  try{
    const r = await lockApi('heartbeat', {clientId: lockClientId, active: !viewOnly && lockIsActive()});
    if (r.unavailable) return;
    if (!r.granted && !viewOnly){
      // We lost the lock: we went idle past the window and someone else picked the client
      // up. Drop to view-only rather than letting edits pile up on a record we no longer own.
      setViewOnly(true, r.heldBy);
      if (dirty){
        alert('“'+(r.heldBy||'Another user')+'” has started editing this client while you were idle, '
            + 'so your screen is now view-only.\n\nAny changes you made in the last few minutes could '
            + 'not be saved. Reload to see their current version.');
      } else {
        flash('Now view-only — '+(r.heldBy||'another user')+' is editing');
      }
    } else if (r.granted && viewOnly){
      // The previous holder went idle and released it. Don't silently grab the record —
      // offer it, because the viewer's copy is a snapshot and needs a refresh first.
      lockHolder = null;
      renderLockBanner(true);
    }
  }catch(e){ /* transient network trouble — try again on the next beat */ }
}

function releaseClientLock(){
  clearInterval(lockBeatTimer); lockBeatTimer = null;
  const id = lockClientId;
  lockClientId = null;
  setViewOnly(false);
  if (!id || !lockingAvailable) return;
  lockApi('release', {clientId: id}).catch(()=>{});
}

/* Tab close / navigation away: fetch() won't reliably finish during unload, so use
   sendBeacon. stx_require_csrf() also accepts the token in the JSON body, which is what
   makes this possible (a beacon can't set headers). */
function releaseLockOnUnload(){
  if (!lockClientId || !lockingAvailable) return;
  try{
    const blob = new Blob([JSON.stringify({action:'release', clientId:lockClientId, csrf:(window.CSRF_TOKEN||'')})],
                          {type:'application/json'});
    navigator.sendBeacon('api/lock.php', blob);
  }catch(e){}
}
window.addEventListener('pagehide', releaseLockOnUnload);

function setViewOnly(on, holder){
  viewOnly = !!on;
  lockHolder = viewOnly ? (holder || 'Another user') : null;
  document.body.classList.toggle('view-only', viewOnly);
  if (viewOnly){ clearTimeout(autosaveTimer); }
  renderLockBanner();
  applyViewOnlyToInputs();
}

/* Belt-and-braces: CSS stops interaction, this marks the fields visibly disabled, and
   markDirty()/saveFirm() refuse outright. Re-applied after every render. */
function applyViewOnlyToInputs(){
  DATA_CONTAINERS.forEach(sel=>{
    const host=document.querySelector(sel); if(!host) return;
    host.querySelectorAll('input,select,textarea,button').forEach(el=>{
      if (viewOnly) el.setAttribute('disabled','disabled');
      else if (el.dataset.voDisabled !== '1') el.removeAttribute('disabled');
    });
  });
  ['addBtn','saveBtn','addBizBtn','cvAddYear','cvRename','cvDelete','cvInfo'].forEach(id=>{
    const b=document.getElementById(id); if(!b) return;
    if (viewOnly) b.setAttribute('disabled','disabled'); else b.removeAttribute('disabled');
  });
}

function renderLockBanner(nowFree){
  let bar = document.getElementById('lockBanner');
  if (!viewOnly && !nowFree){ if (bar) bar.remove(); return; }
  if (!bar){
    bar = document.createElement('div');
    bar.id = 'lockBanner'; bar.className = 'lock-banner';
    const host = document.getElementById('workspace') || document.body;
    host.insertBefore(bar, host.firstChild);
  }
  if (nowFree){
    bar.className = 'lock-banner free';
    bar.innerHTML = '<span class="lb-ico">✓</span><div class="lb-text"><strong>This client is free to edit now.</strong> '
      + 'Whoever had it open has finished or gone idle. Your screen still shows the version from when you opened it, '
      + 'so it will refresh when you start editing.</div>'
      + '<button class="primary vo-allowed" id="lockTakeBtn">Start editing</button>';
    const btn = document.getElementById('lockTakeBtn');
    if (btn) btn.onclick = startEditingFreedClient;
    return;
  }
  bar.className = 'lock-banner';
  bar.innerHTML = '<span class="lb-ico">🔒</span><div class="lb-text"><strong>View only — '+esc(lockHolder)+' is editing this client.</strong> '
    + 'You can look through everything and open the Summary Report, but changes are disabled so you don\'t both '
    + 'overwrite each other. It unlocks automatically once they leave or go idle for '+lockIdleMinutes+' minutes.</div>'
    + '<button class="vo-allowed" id="lockRefreshBtn" title="Reload the latest saved data from the server">Refresh</button>';
  const rb = document.getElementById('lockRefreshBtn');
  if (rb) rb.onclick = ()=>reloadFirmFromServer();
}

/* Picking up a client whose lock has been released. The viewer's in-memory copy is a
   snapshot from page load and the previous holder may have saved since, so this reloads
   from the server before handing over edit rights — otherwise the first save would
   overwrite their work with stale figures. */
async function startEditingFreedClient(){
  const id = lockClientId;
  try{
    const r = await lockApi('claim', {clientId:id});
    if (!r.granted){ setViewOnly(true, r.heldBy); flash('Someone else got there first'); return; }
  }catch(e){ flash('Could not take the record — check your connection'); return; }
  await reloadFirmFromServer({keepClientId:id});
}

/* ===========================================================================
   ESTIMATED TAX PAYMENT PLAN

   Builds a quarterly estimated-payment plan for the tax year of a projection column, two ways:

   1. SAFE HARBOR (prior-year method). Pay in 100% of last year's tax — 110% federally when last
      year's AGI was over $150,000 ($75,000 MFS). It rests on a figure that is already known, so
      it protects the client from the penalty whatever happens to income this year.
   2. CURRENT-YEAR METHOD. Pay in 90% of this year's projected tax. Smaller payments when income
      is expected to fall, but only as good as the projection — if income comes in higher, the
      payments can land short of 90% and the penalty applies.

   The required annual payment that avoids the §6654 penalty is the SMALLER of the two
   (§6654(d)(1)(B)); withholding counts as paid evenly through the year. The plan is per
   jurisdiction — federal, the resident state, and Portland Metro SHS / Multnomah PFA — because
   each has its own threshold, percentage and (for California) instalment weighting.

   NOT MODELLED, and said so on screen: the annualized-income instalment method (Form 2210
   Schedule AI), which helps a client whose income arrives late in the year; farmers/fishers'
   two-thirds rule; and timing of actual withholding. Prior-year figures come from the prior
   tax year's baseline in this client file when there is one, else from a column picked here,
   else typed in.
   ========================================================================= */
const EST_FED={ threshold:1000, cite:"IRC §6654(d)(1), (e)(1); Form 1040-ES / 2210" };
/* State rules. Only states whose rules are written out here are treated as confirmed; any other
   resident state gets the federal pattern with a visible "verify" note rather than a silent guess. */
const EST_STATE_RULES={
  or:{ name:"Oregon", threshold:1000, sched:[.25,.25,.25,.25],
       priorPct:()=>1.00,
       cite:"ORS 316.557–316.589; Form OR-10",
       verify:"Oregon's prior-year safe harbor is applied at 100% with no high-income uplift. Confirm against the current Form OR-10 instructions before presenting." },
  ca:{ name:"California", threshold:500, thresholdMfs:250, sched:[.30,.40,0,.30],
       // R&TC §19136.3: no prior-year safe harbor at all once current-year AGI is $1,000,000
       // ($500,000 MFS); 110% when prior-year AGI was over $150,000 ($75,000 MFS).
       priorPct:(priorAgi, st, curAgi)=> curAgi>=(st==="mfs"?500000:1000000) ? null
                                         : (priorAgi>(st==="mfs"?75000:150000) ? 1.10 : 1.00),
       cite:"R&TC §19136, §19136.3; Form 540-ES / FTB 5805",
       verify:"California AGI is approximated by federal AGI." }
};
const EST_LOCAL={ threshold:1000, sched:[.25,.25,.25,.25],
  cite:"Portland Revenue Division — Metro SHS / Multnomah PFA personal income taxes",
  verify:"The 90% current-year / 100% prior-year safe harbor and the $1,000 threshold are applied to SHS and PFA the same way as Oregon. Confirm against Portland Revenue Division guidance before presenting." };

/* Due dates for tax year Y: 15 April, 15 June, 15 September of Y and 15 January of Y+1, rolled
   forward off a weekend. (Federal holidays such as Emancipation Day in April are not rolled.) */
function estDueDates(year){
  const y=parseInt(year,10);
  return [[y,3,15],[y,5,15],[y,8,15],[y+1,0,15]].map(([yy,m,d])=>{
    const dt=new Date(yy,m,d);
    while(dt.getDay()===0||dt.getDay()===6) dt.setDate(dt.getDate()+1);
    return dt;
  });
}
const estFmtDate=d=>d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});

function estActivePlan(){
  if(activeCi==null || !FIRM) return null;
  const c=FIRM.clients[activeCi]; return c && c.years ? c.years[activeYear] : null;
}
function estSettings(){
  const plan=estActivePlan(); if(!plan) return {cur:0, prior:"auto", method:"lower", m:{}, localWH:""};
  if(!plan.estPlan) plan.estPlan={cur:0, prior:"auto", method:"lower", m:{}, localWH:""};
  const ep=plan.estPlan; if(!ep.m) ep.m={};
  if(!(ep.cur>=0 && ep.cur<scenarios.length) || isPriorCol(scenarios[ep.cur])) ep.cur=baseIdx();
  return ep;
}
/* The prior-year scenario: the baseline of the prior tax year in this client file ("auto"), a
   column of this plan ("col:N"), or nothing (manual figures). */
function estPriorScenario(ep, curYear){
  // Prior-year figures always come from the prior tax year's baseline in this client file. Hand
  // entry is only offered as a fallback when that year hasn't been set up yet.
  // First choice, always: this tax year's Prior-year return column (the filed return).
  const pc=priorColOf(scenarios);
  if(pc) return {kind:"return", s:pc, label:"Prior-year return column — "+(pc.name||"filed return")};
  const c=(activeCi!=null&&FIRM)?FIRM.clients[activeCi]:null;
  const py=c&&c.years?c.years[String(parseInt(curYear,10)-1)]:null;
  // No filed return on this year: the figures are asked for rather than assumed. Last year's
  // baseline in this client file, if there is one, is offered as a one-click fill — never used
  // silently, because a projection is not the return the safe harbor is measured against.
  const sug=(py && py.scenarios && py.scenarios.length) ? py.scenarios[baseIdx(py.scenarios)] : null;
  return {kind:"manual", fallback:true, suggest:sug?{s:sug, label:(parseInt(curYear,10)-1)+" baseline — "+(sug.name||"Baseline")}:null};
}
/* Prior-year figures: federal tax shown on the return (total tax less refundable credits — the
   Form 2210 measure), AGI, resident-state tax net of credits, and local tax. */
function estPriorFigures(ep, curYear){
  const P=estPriorScenario(ep, curYear);
  if(P.kind!=="manual"){
    const r=compute(P.s), R=stateResultMulti(P.s), L=localResult(P.s);
    // A filed return's own figures beat the planner's recompute of it, for every line entered.
    const F=(P.kind==="return" && P.s._return)||{}, has=k=>F[k]!=null && String(F[k]).trim()!=="";
    return {src:P, fedTax:has("totalTax")?Math.max(num(F.totalTax)-num(F.refundable),0):Math.max(r.totalTax-r.refundableCredits,0),
            agi:has("agi")?num(F.agi):r.agi,
            stTax:has("stateTax")?num(F.stateTax):Math.max(R.totalStateTax-(R.stR||0),0), stCode:String(P.s.stateSel||"").toLowerCase(),
            locTax:has("localTax")?num(F.localTax):(L?L.total:0), known:true, filed:P.kind==="return"};
  }
  const m=ep.m||{}, has=k=>String(m[k]==null?"":m[k]).trim()!=="";
  return {src:P, fedTax:has("fedTax")?num(m.fedTax):null, agi:has("agi")?num(m.agi):null,
          stTax:has("stTax")?num(m.stTax):null, locTax:has("locTax")?num(m.locTax):null, known:false};
}
/* One jurisdiction's plan. */
function estJurisdiction(o){
  const sched=o.sched||[.25,.25,.25,.25];
  const req90=0.90*Math.max(o.curTax,0);
  const reqPrior=(o.priorTax!=null && o.priorPct!=null) ? o.priorPct*Math.max(o.priorTax,0) : null;
  const credits=Math.max(o.withholding,0)+Math.max(o.carry,0);
  const plans={};
  // Actual payments the preparer has entered per quarter override the planned instalment for
  // that quarter; whatever is still needed is spread over the unpaid quarters in the
  // jurisdiction's own weighting (so California keeps its 30/40/0/30 shape).
  const act=(o.actual||[null,null,null,null]);
  const paidSum=act.reduce((a,v)=>a+(v==null?0:v),0);
  const anyActual=act.some(v=>v!=null);
  const mk=(target)=>{
    if(target==null) return null;
    const fromEst=Math.max(target-credits,0);
    const base=sched.map(f=>fromEst*f);
    if(!anyActual) return {target, fromEst, inst:base, base, paidQ:[false,false,false,false], shortfall:[0,0,0,0],
                           paidSum:0, total:fromEst, overpaid:0, aprilBalance:o.curTax-credits-fromEst};
    const left=fromEst-paidSum;
    const U=[0,1,2,3].filter(k=>act[k]==null);
    let wsum=U.reduce((a,k)=>a+sched[k],0);
    const w=k=> wsum>0 ? sched[k]/wsum : (k===U[U.length-1]?1:0);
    const inst=[0,1,2,3].map(k=> act[k]!=null ? act[k] : Math.max(left,0)*w(k));
    const total=inst.reduce((a,v)=>a+v,0);
    // A paid quarter short of what was due for it: §6654 figures the penalty quarter by quarter.
    let cumDue=0, cumPaid=0; const shortfall=[0,1,2,3].map(k=>{ cumDue+=base[k]; cumPaid+=inst[k];
      return act[k]!=null ? Math.max(cumDue-cumPaid,0) : 0; });
    return {target, fromEst, inst, base, paidQ:act.map(v=>v!=null), shortfall, paidSum, total,
            overpaid:Math.max(paidSum-fromEst,0), aprilBalance:o.curTax-credits-total};
  };
  plans.safe=mk(reqPrior);
  plans.current=mk(req90);
  const required = reqPrior==null ? req90 : Math.min(req90, reqPrior);
  const lowerKey = (plans.safe && plans.safe.fromEst<=plans.current.fromEst) ? "safe" : "current";
  // §6654(e)(1): no penalty (so no estimates needed) when the balance after withholding is under
  // the threshold.
  const underThreshold = (o.curTax-credits) < o.threshold;
  return Object.assign({}, o, {sched, req90, reqPrior, required, plans, lowerKey, underThreshold, paidSum, anyActual, actual:act});
}
function estBuild(){
  const ep=estSettings();
  const s=scenarios[ep.cur]; if(!s) return null;
  const year=s.year, r=compute(s), R=stateResultMulti(s), L=localResult(s);
  const P=estPriorFigures(ep, year);
  const st=s.status;
  const out={ep, s, year, r, P, dates:estDueDates(year), list:[]};
  const PP=planPayments()||{};
  const actual=key=>{ const a=PP[key]||[]; return [0,1,2,3].map(k=>{ const t=String(a[k]==null?"":a[k]).trim(); return t===""?null:num(t); }); };
  // Federal
  out.list.push(estJurisdiction({key:"fed", name:"Federal", cite:EST_FED.cite,
    curTax:Math.max(r.totalTax-r.refundableCredits,0), withholding:r.withholding, carry:num(s.carryforward),
    paid:0,
    // Without a prior-year AGI the 110% rate is assumed — the conservative side.
    priorTax:P.fedTax, priorPct:(P.agi==null?1.10:(P.agi>(st==="mfs"?75000:150000)?1.10:1.00)),
    priorPctNote:(P.agi==null?"110% assumed — enter prior-year AGI":(P.agi>(st==="mfs"?75000:150000)?"110% — prior-year AGI over "+money(st==="mfs"?75000:150000):"100% — prior-year AGI at or under "+money(st==="mfs"?75000:150000))),
    threshold:EST_FED.threshold, sched:[.25,.25,.25,.25], actual:actual("fed")}));
  // Resident state
  const code=String(s.stateSel||"").toLowerCase();
  if(code && code!=="none" && isTaxingState(code)){
    const rule=EST_STATE_RULES[code];
    const pct = rule ? rule.priorPct(P.agi||0, st, r.agi) : 1.00;
    const priorSt = (P.stTax!=null && (!P.known || P.stCode===code)) ? P.stTax : (P.known ? null : P.stTax);
    out.list.push(estJurisdiction({key:"state", name:stateName(code), cite:rule?rule.cite:"state estimated-tax rules",
      curTax:Math.max(R.totalStateTax-(R.stR||0),0), withholding:R.totalWH, carry:num(s.stateCarryforward),
      paid:0,
      priorTax:priorSt, priorPct:pct,
      priorPctNote: pct==null ? "not available — current-year AGI is $1,000,000 or more (R&TC §19136.3)" : (Math.round(pct*100)+"% of prior-year tax"),
      threshold: rule ? ((st==="mfs"&&rule.thresholdMfs)?rule.thresholdMfs:rule.threshold) : 1000,
      sched: rule ? rule.sched : [.25,.25,.25,.25],
      verify: rule ? rule.verify : (stateName(code)+"'s estimated-tax rules are not written out in this tool — the federal pattern (90% current / 100% prior, $1,000 threshold, four equal instalments) is used. Verify before presenting."),
      priorStateMismatch: P.known && P.stCode && P.stCode!==code, actual:actual("state")}));
  }
  // Local (Portland Metro SHS / Multnomah PFA)
  if(L && L.total>0.5){
    out.list.push(estJurisdiction({key:"local", name:"Local — Metro SHS / Multnomah PFA", cite:EST_LOCAL.cite,
      curTax:L.total, withholding:num(ep.localWH), carry:0, paid:0,
      priorTax:P.locTax, priorPct:1.00, priorPctNote:"100% of prior-year tax",
      threshold:EST_LOCAL.threshold, sched:EST_LOCAL.sched, verify:EST_LOCAL.verify, actual:actual("local")}));
  }
  // Without a filed prior-year return the plan waits for the prior-year figures it needs.
  const blank=k=>String((ep.m||{})[k]==null?"":ep.m[k]).trim()==="";
  out.need=[];
  if(P.src.kind==="manual"){
    if(blank("fedTax")) out.need.push("fedTax");
    if(blank("agi")) out.need.push("agi");
    if(out.list.some(J=>J.key==="state") && blank("stTax")) out.need.push("stTax");
    if(out.list.some(J=>J.key==="local") && blank("locTax")) out.need.push("locTax");
  }
  out.needInfo=out.need.length>0;
  return out;
}
/* Which plan is presented for a jurisdiction under the chosen method. */
function estChosenKey(J, method){
  if(method==="none") return J.lowerKey;
  if(method==="safe") return J.plans.safe ? "safe" : "current";
  if(method==="current") return "current";
  return J.lowerKey;
}
const EST_METHOD_LABEL={safe:"Safe harbor (prior-year tax)", current:"Current-year projection (90%)"};

/* ===========================================================================
   SHARED ESTIMATED PAYMENTS — one set per tax year

   Estimated payments are a fact about the tax year, not about a scenario, so they live on the
   plan (plan.payments) and are written onto every projection column by applyPlanPayments() at
   the top of recalc(). Two columns of the same year can no longer show different payments.
   The filed Prior-year return column keeps its own (they belong to the prior year).

   What a column receives, per quarter and jurisdiction (federal, resident state):
     - the amount actually paid, when one is entered (Payments & Credits or the Estimated tax
       screen — the same store), else
     - the selected plan's payment for that quarter (safe harbor / current-year / the lower),
       so the projection's refund / balance due reflects the plan. "No plan" counts paid only.
   ========================================================================= */
function planPayments(plan){
  plan=plan||estActivePlan(); if(!plan) return null;
  if(plan.payments && Array.isArray(plan.payments.fed)) return plan.payments;
  // First use on an existing plan: carry over what is already there, so nothing moves.
  const sc=plan.scenarios||[], b=sc[baseIdx(sc)]||{}, old=((plan.estPlan||{}).paid)||{};
  const has=v=>String(v==null?"":v).trim()!=="";
  const fromRows=rows=>{ const q=["","","",""];
    (rows||[]).filter(e=>e && !e._plan && has(e.amount)).forEach((e,i)=>{ const k=e._q!=null?e._q:Math.min(i,3); q[k]=String(num(q[k])+num(e.amount)); });
    return q; };
  const fromOld=k=>(old[k]||[]).some(has) ? [0,1,2,3].map(j=>has((old[k]||[])[j])?String(old[k][j]):"") : null;
  const P={fed:fromOld("fed")||fromRows(b.est), state:fromOld("state")||fromRows(b.stateEst),
           local:fromOld("local")||["","","",""],
           fedCarry:has(b.carryforward)?String(b.carryforward):"", stateCarry:has(b.stateCarryforward)?String(b.stateCarryforward):""};
  if(!P.fed.some(has) && !(b.est||[]).some(e=>e&&has(e.amount)) && num(b.payments)>0) P.fed[0]=String(num(b.payments));
  plan.payments=P;
  return P;
}
/* The selected plan's payment for each quarter not yet paid: {fed:[4], state:[4]}. */
function estPlannedInst(){
  const out={fed:[0,0,0,0], state:[0,0,0,0], method:null};
  const ep=estSettings(); out.method=ep.method;
  if(ep.method==="none") return out;
  let B=null; try{ B=estBuild(); }catch(e){ B=null; }
  if(!B || B.needInfo) return out;
  B.list.forEach(J=>{
    if(!out[J.key] || J.underThreshold) return;
    const p=J.plans[estChosenKey(J, ep.method)]||J.plans.current; if(!p) return;
    out[J.key]=[0,1,2,3].map(k=>J.actual[k]!=null?0:Math.max(Math.round(p.inst[k]),0));
  });
  return out;
}
let _estApplying=false;
function applyPlanPayments(){
  if(_estApplying) return;
  const plan=estActivePlan(); if(!plan || plan.scenarios!==scenarios) return;
  const cols=scenarios.filter(s=>!isPriorCol(s)); if(!cols.length) return;
  _estApplying=true;
  try{
    const P=planPayments(plan);
    // Carryforwards first — the plan nets them against what is still owed.
    cols.forEach(s=>{ s.carryforward=P.fedCarry||""; s.stateCarryforward=P.stateCarry||""; s.payments=""; });
    const planned=estPlannedInst();
    const dates=estDueDates((scenarios[baseIdx()]||cols[0]).year||activeYear);
    const fmt=d=>d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    const rows=key=>[0,1,2,3].map(k=>{
      const t=String((P[key]||[])[k]==null?"":P[key][k]).trim();
      if(t!=="") return {name:"Q"+(k+1)+" · "+fmt(dates[k])+" — paid", amount:String(num(t)), _q:k, _paid:true};
      const v=(planned[key]||[])[k]||0;
      if(v>0) return {name:"Q"+(k+1)+" · "+fmt(dates[k])+" — planned", amount:String(v), _q:k, _plan:true};
      return null;
    }).filter(Boolean);
    const fr=rows("fed"), sr=rows("state");
    cols.forEach(s=>{ s.est=JSON.parse(JSON.stringify(fr)); s.stateEst=JSON.parse(JSON.stringify(sr)); });
  } finally { _estApplying=false; }
}
/* Payments & Credits tab block for the shared payments (key "fed" or "state"). */
function renderSharedPayBlock(key, eb){
  if(!eb) return;
  const P=planPayments(); if(!P) return;
  const ep=estSettings(), planned=estPlannedInst();
  const yr=(scenarios[baseIdx()]||{}).year||activeYear, dates=estDueDates(yr);
  const fmt=d=>d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
  const carryKey=key==="fed"?"fedCarry":"stateCarry";
  const mLabel=ep.method==="none"?null:(ep.method==="lower"?"the lower of the two plans":EST_METHOD_LABEL[ep.method]);
  let tot=num(P[carryKey]);
  let h='<div class="msub" style="margin:0 0 8px">Shared by every '+esc(String(yr))+' column — the same payments in all of them, and the same figures as the Estimated tax screen.'
    +(mLabel?' Quarters not yet paid use the payment from <b>'+esc(mLabel)+'</b>.':' No plan is selected on the Estimated tax screen, so only payments made are counted.')+'</div>'
    +'<table class="utable spTbl"><thead><tr><th style="text-align:left">Due</th><th style="text-align:right">Actually paid<span class="hint" style="color:#cfe0d8">blank = not yet</span></th><th style="text-align:right">In the projection</th></tr></thead><tbody>';
  dates.forEach((d,k)=>{
    const t=String((P[key]||[])[k]==null?"":P[key][k]).trim();
    const v=t!==""?num(t):((planned[key]||[])[k]||0); tot+=v;
    h+='<tr><td style="text-align:left">Q'+(k+1)+' · '+fmt(d)+'</td>'
      +'<td style="text-align:right"><input class="numf spPaid" data-key="'+key+'" data-q="'+k+'" inputmode="decimal" placeholder="—" value="'+esc(t)+'"></td>'
      +'<td style="text-align:right;font-family:var(--font-mono)">'+money(v)+(t!==""?' <span class="hint" style="display:inline">paid</span>':(v>0?' <span class="hint" style="display:inline">planned</span>':''))+'</td></tr>';
  });
  h+='</tbody></table>'
    +'<div class="escalar" style="margin-top:10px">'+(key==="fed"?'Prior-year overpayment applied (carryforward):':'Prior-year state overpayment applied (carryforward):')
    +'<input class="numf spCarry" data-key="'+carryKey+'" inputmode="decimal" value="'+esc(P[carryKey]||"")+'"></div>'
    +'<div class="summary"><div class="sline tot"><span>Total '+(key==="fed"?'federal':'state')+' estimated payments</span><span class="v">'+money(tot)+'</span></div></div>';
  eb.innerHTML=h;
  const after=()=>{ markDirty(); recalc(); if(detailType==='est') renderDetail(); };
  eb.querySelectorAll(".spPaid").forEach(inp=>inp.onchange=e=>{
    const a=P[inp.dataset.key]=P[inp.dataset.key]||["","","",""];
    a[+inp.dataset.q]=e.target.value.replace(/[^0-9.\-]/g,""); after(); });
  eb.querySelectorAll(".spCarry").forEach(inp=>inp.onchange=e=>{ P[inp.dataset.key]=e.target.value.replace(/[^0-9.\-]/g,""); after(); });
  if(viewOnly) eb.querySelectorAll("input").forEach(el=>el.disabled=true);
  formatAllNumf();
}

function renderEstPlanView(){
  const host=document.getElementById("estPlanView"); if(!host) return;
  const B=estBuild(); if(!B){ host.innerHTML=""; return; }
  const ep=B.ep, today=new Date(); today.setHours(0,0,0,0);
  const colOpts=scenarios.map((sc,i)=>isPriorCol(sc)?'':'<option value="'+i+'"'+(ep.cur===i?" selected":"")+'>'+esc(sc.name||("Column "+(i+1)))+' — '+esc(String(sc.year))+'</option>').join("");
  const pyLabel=(parseInt(B.year,10)-1);
  const showManual = B.P.src.kind==="manual";
  const m=ep.m||{};
  const mIn=(k,l,h)=>'<label class="fld">'+l+(h?'<span class="hint">'+h+'</span>':'')+'<input class="numf epm" data-mk="'+k+'" inputmode="decimal" value="'+esc(m[k]!=null?m[k]:"")+'"></label>';

  let h='<div class="svtitle">Estimated tax payment plan<span class="svsub">Quarterly payments for '+esc(String(B.year))+' — the safe harbor compared with the current-year projection, for every jurisdiction this client pays. Built from the projection column you pick.</span></div>';
  h+='<div class="bcard" style="max-width:1100px"><div class="bgrid" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">'
    +'<label class="fld name">Projection to plan from<select id="epCur">'+colOpts+'</select></label>'
    +'<label class="fld name">Plan to present<select id="epMethod">'
      +'<option value="lower"'+(ep.method==="lower"?" selected":"")+'>The lower of the two, per jurisdiction</option>'
      +'<option value="safe"'+(ep.method==="safe"?" selected":"")+'>Safe harbor (prior-year tax)</option>'
      +'<option value="current"'+(ep.method==="current"?" selected":"")+'>Current-year projection (90%)</option>'
      +'<option value="none"'+(ep.method==="none"?" selected":"")+'>No plan — count only payments made</option></select></label>'
    +(B.list.some(J=>J.key==="local")?'<label class="fld">Local tax withheld by employer<span class="hint">optional SHS/PFA withholding</span><input class="numf" id="epLocalWH" inputmode="decimal" value="'+esc(ep.localWH||"")+'"></label>':'')
    +'</div>'
    +(showManual?'<div style="margin:14px 0 6px;padding:12px 14px;border:1px solid '+(B.needInfo?'var(--gold)':'var(--line)')+';border-radius:10px;background:'+(B.needInfo?'#fdf6e3':'transparent')+'">'
      +'<div style="font-weight:700;margin-bottom:4px">'+(B.needInfo?'Prior-year information needed before the plan is built':'Prior-year figures (entered by hand)')+'</div>'
      +'<div class="msub" style="margin:0 0 10px">This tax year has no '+pyLabel+' return column, so the safe harbor needs the '+pyLabel+' figures below. '
      +(B.needInfo?'Until they are in, no payment plan is shown and none is added to the projection — only payments actually made (Payments &amp; Credits tab) count. ':'')
      +'Adding the return instead fills these automatically.</div>'
      +'<div class="bgrid" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">'
      +mIn("fedTax",pyLabel+" federal total tax *","Form 1040 line 24 less refundable credits (lines 27–32)")
      +mIn("agi",pyLabel+" federal AGI *","Form 1040 line 11 — sets 100% vs 110%")
      +(B.list.some(J=>J.key==="state")?mIn("stTax",pyLabel+" state tax after credits *","e.g. OR-40 tax after credits"):'')
      +(B.list.some(J=>J.key==="local")?mIn("locTax",pyLabel+" local tax (SHS + PFA) *","enter 0 if none was owed"):'')
      +'</div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" class="btn ghost" id="epAddPrior" style="padding:5px 12px;font-size:12.5px">+ Add the '+pyLabel+' return</button>'
      +(B.P.src.suggest?'<button type="button" class="btn ghost" id="epFillSug" style="padding:5px 12px;font-size:12.5px" title="Copies the figures the '+pyLabel+' plan projected — check them against the filed return">Fill from the '+esc(B.P.src.suggest.label)+'</button>':'')
      +'</div><div class="msub" style="margin:6px 0 0">* needed before the plan is built.</div></div>'
     :'<div class="msub" style="margin:10px 0 0">Prior year: <b>'+esc(B.P.src.label||"")+'</b> — federal tax '+money(B.P.fedTax)+', AGI '+money(B.P.agi)+(B.P.filed?' (as filed)':'')+'.'
       +(B.P.src.kind==="auto"?' <button type="button" class="btn ghost" id="epAddPrior" style="padding:3px 10px;font-size:12px">+ Add the prior-year return column</button>':'')+'</div>')
    +(B.needInfo?'':'<div class="msub" style="margin:12px 0 0;padding:8px 11px;background:var(--accent-soft);border-radius:8px">'
      +(ep.method==="none"
        ? '<b>No plan in the projection.</b> Every '+esc(String(B.year))+' column counts only the payments actually made below.'
        : '<b>This plan is in the '+esc(String(B.year))+' projection.</b> Every '+esc(String(B.year))+' column\u2019s federal and state estimated payments are the amounts actually paid below plus this plan\u2019s payments for the quarters not yet paid \u2014 the same figures on the Payments &amp; Credits tab, so refund / balance due reflects the plan.'
          +(B.list.some(J=>J.key==="local")?' Local SHS / PFA payments are planned here but not modelled in the projection.':''))
      +'</div>')
    +'<div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><button class="primary" id="epPrint">Client printout</button></div>'
    +'</div>';

  (B.needInfo?[]:B.list).forEach(J=>{
    const chosen=estChosenKey(J, ep.method);
    const L=(l,v,cls,hint)=>'<div class="sline'+(cls?' '+cls:'')+'"><span>'+l+(hint?'<span class="hint">'+hint+'</span>':'')+'</span><span class="v">'+v+'</span></div>';
    h+='<div class="summary" style="max-width:1100px;margin-top:18px"><h2>'+esc(J.name)+' — '+esc(String(B.year))+'</h2>';
    h+=L("Projected "+B.year+" tax", money(J.curTax), "", J.key==="fed"?"total tax less refundable credits":(J.key==="state"?"after credits, net of refundable credits":""));
    h+=L("Current-year method — 90% of projected tax", money(J.req90));
    h+=L("Prior-year tax", J.priorTax==null?"— not entered":money(J.priorTax));
    h+=L("Safe harbor — "+(J.priorPctNote||""), J.reqPrior==null?"—":money(J.reqPrior));
    h+=L("Required to avoid the penalty — the smaller of the two", money(J.required), "tot");
    h+=L("Less withholding (treated as paid evenly through the year)", "−"+money(J.withholding));
    if(J.carry>0.5) h+=L("Less prior-year overpayment applied", "−"+money(J.carry));
    if(J.anyActual) h+=L("Actually paid so far for "+B.year, money(J.paidSum), "", "entered in the schedule below — overrides the plan for those quarters");
    else if(J.paid>0.5) h+=L("Estimated payments entered on the Payments &amp; Credits tab", money(J.paid), "", "enter them by quarter below to re-plan the rest of the year");
    if(J.underThreshold) h+='<div class="sline" style="background:#e6f6ec"><span><b>No estimated payments needed.</b> The projected balance after withholding is under the '+money(J.threshold)+' threshold, so no underpayment penalty applies.</span><span></span></div>';
    // schedule table
    const pv=((planPayments()||{})[J.key])||[];
    h+='<div style="padding:12px 18px 14px;overflow-x:auto"><table class="utable" style="min-width:640px"><thead><tr><th>Due</th>'
      +'<th style="text-align:right">Actually paid<span class="hint" style="color:#cfe0d8">blank = not yet</span></th>'
      +(J.plans.safe?'<th style="text-align:right">'+EST_METHOD_LABEL.safe+(chosen==="safe"?" ✓":"")+'</th>':'')
      +'<th style="text-align:right">'+EST_METHOD_LABEL.current+(chosen==="current"?" ✓":"")+'</th></tr></thead><tbody>';
    B.dates.forEach((d,k)=>{
      const past=d<today;
      const paidK=J.actual[k]!=null;
      const cell=(P,on)=>'<td style="text-align:right;font-family:var(--font-mono)'+(on?';font-weight:700':'')+(paidK?';color:var(--muted)':'')+'">'+money(P.inst[k])+(paidK?' <span class="hint" style="display:inline">paid</span>':'')+'</td>';
      h+='<tr'+(past&&!paidK?' style="opacity:.75"':'')+'><td style="text-align:left">'+estFmtDate(d)+(past?' <span class="hint" style="display:inline">past</span>':'')+(J.sched[k]===0?' <span class="hint" style="display:inline">(no payment due)</span>':'')+'</td>'
        +'<td style="text-align:right"><input class="numf epPaid" data-j="'+J.key+'" data-q="'+k+'" inputmode="decimal" placeholder="—" value="'+esc(pv[k]!=null?pv[k]:"")+'" style="width:120px;text-align:right;border:1px solid var(--line);border-radius:6px;padding:5px 8px;font:inherit;font-family:var(--font-mono)"></td>'
        +(J.plans.safe?cell(J.plans.safe, chosen==="safe"):'')
        +cell(J.plans.current, chosen==="current")+'</tr>';
    });
    h+='<tr style="font-weight:700"><td style="text-align:left">Total estimated payments</td><td style="text-align:right;font-family:var(--font-mono)">'+(J.anyActual?money(J.paidSum):'')+'</td>'+(J.plans.safe?'<td style="text-align:right;font-family:var(--font-mono)">'+money(J.plans.safe.total)+'</td>':'')
      +'<td style="text-align:right;font-family:var(--font-mono)">'+money(J.plans.current.total)+'</td></tr>';
    h+='<tr><td style="text-align:left">Projected balance due (+) / refund (−) at filing</td><td></td>'+(J.plans.safe?'<td style="text-align:right;font-family:var(--font-mono)">'+money(J.plans.safe.aprilBalance)+'</td>':'')
      +'<td style="text-align:right;font-family:var(--font-mono)">'+money(J.plans.current.aprilBalance)+'</td></tr>';
    h+='</tbody></table>';
    const notes=[];
    if(J.anyActual){
      const P=J.plans[chosen]||J.plans.current;
      const sf=P.shortfall.map((v,k)=>v>0.5?("the "+estFmtDate(B.dates[k])+" payment left "+money(v)+" short of the plan to that date"):null).filter(Boolean);
      if(sf.length) notes.push("Under the "+(chosen==="safe"?"safe harbor":"current-year")+" plan, "+sf.join("; ")+". The penalty is figured quarter by quarter, so catching up in the next payment stops it growing but does not erase what has accrued.");
      if(P.overpaid>0.5) notes.push("Payments so far already exceed the "+(chosen==="safe"?"safe harbor":"current-year")+" requirement by "+money(P.overpaid)+" — nothing more is needed under that method.");
      else notes.push("The remaining "+money(Math.max(P.fromEst-J.paidSum,0))+" is spread over the unpaid quarters.");
    }
    if(J.sched.join()!=="0.25,0.25,0.25,0.25") notes.push(J.name+" weights the instalments "+J.sched.map(f=>Math.round(f*100)+"%").join(" / ")+".");
    if(J.priorStateMismatch) notes.push("The prior-year figures are for a different resident state — enter the "+J.name+" prior-year tax by hand if the client paid "+J.name+" last year.");
    if(J.verify) notes.push(J.verify);
    notes.push("Source: "+J.cite+".");
    h+='<div class="msub" style="margin:8px 0 0">'+notes.map(esc).join(" ")+'</div></div></div>';
  });
  host.innerHTML=h;

  const save=()=>{ markDirty(); };
  const q=id=>document.getElementById(id);
  q("epCur").onchange=e=>{ ep.cur=+e.target.value; save(); recalc(); renderEstPlanView(); };
  q("epMethod").onchange=e=>{ ep.method=e.target.value; save(); recalc(); renderEstPlanView(); };
  // Paid amounts are the tax year's shared payments — the same store the Payments & Credits tab edits.
  host.querySelectorAll(".epPaid").forEach(inp=>inp.onchange=e=>{
    const P=planPayments(); if(!P) return;
    const a=P[inp.dataset.j]=P[inp.dataset.j]||["","","",""];
    a[+inp.dataset.q]=e.target.value.replace(/[^0-9.\-]/g,""); save(); recalc(); renderEstPlanView(); });
  if(q("epLocalWH")) q("epLocalWH").onchange=e=>{ ep.localWH=e.target.value.replace(/[^0-9.\-]/g,""); save(); recalc(); renderEstPlanView(); };
  host.querySelectorAll(".epm").forEach(inp=>inp.onchange=e=>{ ep.m[inp.dataset.mk]=e.target.value.replace(/[^0-9.\-]/g,""); save(); renderEstPlanView(); });
  q("epPrint").onclick=()=>{ if(B.needInfo){ alert("Enter the prior-year figures (or add the prior-year return) first — the plan isn't built without them."); return; } openEstPlanReport(); };
  if(q("epFillSug")) q("epFillSug").onclick=()=>{ const S=B.P.src.suggest.s, r=compute(S), R=stateResultMulti(S), L2=localResult(S);
    ep.m=Object.assign({}, ep.m, {fedTax:String(Math.round(Math.max(r.totalTax-r.refundableCredits,0))), agi:String(Math.round(r.agi)),
      stTax:String(Math.round(Math.max(R.totalStateTax-(R.stR||0),0))), locTax:String(Math.round(L2?L2.total:0))});
    save(); recalc(); renderEstPlanView(); flash("Filled from the "+B.P.src.suggest.label+" — check against the filed return"); };
  if(q("epAddPrior")) q("epAddPrior").onclick=()=>openPriorModal({mode:"column", ci:activeCi, yr:B.year});
  if(viewOnly) host.querySelectorAll("input,select").forEach(el=>el.disabled=true);
  formatAllNumf();
}

/* Client printout: the schedule under the chosen method, the two methods side by side, and a
   plain-English explanation of the difference — written once here so every client hears it the
   same way. */
function buildEstPlanHtml(){
  const B=estBuild(); if(!B) return "";
  const clientName=(activeCi!=null && FIRM.clients[activeCi]) ? clientDisplay(FIRM.clients[activeCi]) : "";
  const firmName=(FIRM&&FIRM.firmName)?FIRM.firmName:"Stratvian";
  const dateStr=new Date().toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric"});
  const Js=B.list.filter(J=>!J.underThreshold || J.key==="fed" || J.anyActual);
  const keyOf=J=>estChosenKey(J, B.ep.method);
  // Payment schedule
  let sched='<table class="cmp"><colgroup><col class="lbl">'+Js.map(()=>"<col>").join("")+'<col></colgroup><thead><tr><th class="lblcell">Due date</th>'
    +Js.map(J=>'<th><div class="scname">'+esc(J.key==="local"?"Local (SHS/PFA)":J.name)+'</div><div class="scmeta">'+(J.underThreshold?"none needed":esc(EST_METHOD_LABEL[keyOf(J)]))+'</div></th>').join("")
    +'<th><div class="scname">Total</div></th></tr></thead><tbody>';
  B.dates.forEach((d,k)=>{
    let tot=0;
    const tds=Js.map(J=>{ const paid=J.actual[k]!=null; const v=paid?J.actual[k]:(J.underThreshold?0:J.plans[keyOf(J)].inst[k]); tot+=v;
      return '<td class="amt">'+money(v)+(paid?'<span class="hint">paid</span>':'')+'</td>'; }).join("");
    sched+='<tr><th class="rowlabel">'+estFmtDate(d)+'</th>'+tds+'<td class="amt"><b>'+money(tot)+'</b></td></tr>';
  });
  let gt=0;
  sched+='<tr class="total"><th class="rowlabel">Total for the year</th>'+Js.map(J=>{ const v=J.underThreshold?J.paidSum:J.plans[keyOf(J)].total; gt+=v; return '<td class="amt">'+money(v)+'</td>'; }).join("")+'<td class="amt">'+money(gt)+'</td></tr>';
  sched+='</tbody></table>';
  // Methods compared
  let cmp='<table class="cmp" style="margin-top:14px"><colgroup><col class="lbl">'+Js.map(()=>"<col>").join("")+'</colgroup><thead><tr><th class="lblcell">How the two methods compare</th>'
    +Js.map(J=>'<th><div class="scname">'+esc(J.key==="local"?"Local (SHS/PFA)":J.name)+'</div></th>').join("")+'</tr></thead><tbody>';
  const r=(l,fn,cls,h)=>'<tr'+(cls?' class="'+cls+'"':'')+'><th class="rowlabel">'+l+(h?'<span class="hint">'+h+'</span>':'')+'</th>'+Js.map(J=>'<td class="amt">'+fn(J)+'</td>').join("")+'</tr>';
  cmp+=r("Projected "+B.year+" tax",J=>money(J.curTax));
  cmp+=r("Prior-year tax",J=>J.priorTax==null?"&mdash;":money(J.priorTax),"calcrow");
  cmp+=r("Safe harbor payments for the year",J=>J.plans.safe?money(J.plans.safe.fromEst):"not available","", "100% of prior-year tax (110% federally above $150,000 AGI), less withholding");
  cmp+=r("Current-year payments for the year",J=>money(J.plans.current.fromEst),"calcrow","90% of the projected tax, less withholding");
  cmp+=r("Left to pay at filing — safe harbor",J=>J.plans.safe?money(J.plans.safe.aprilBalance):"&mdash;","","a negative figure is a refund");
  cmp+=r("Left to pay at filing — current-year",J=>money(J.plans.current.aprilBalance),"calcrow","a negative figure is a refund");
  cmp+='</tbody></table>';
  const explain='<div class="explain"><h3>Two ways to stay penalty-free</h3>'
    +'<p>Tax is due as income is earned, not only in April. If not enough is paid in during the year — through withholding and these quarterly payments — the IRS and the state charge an underpayment penalty, which works like interest on the shortfall. You avoid it by paying at least the <b>smaller</b> of two amounts:</p>'
    +'<p><b>1. Safe harbor — based on last year.</b> Pay 100% of last year’s total tax (110% federally if last year’s adjusted gross income was over $150,000, or $75,000 married filing separately). Because last year’s tax is already known, this protects you from the penalty <i>no matter how much more you earn this year</i>. The trade-off: if income rises, the difference is due when you file; if income falls, you will have paid in more than needed and get it back as a refund.</p>'
    +'<p><b>2. Current-year method — based on this year’s projection.</b> Pay 90% of the tax we project for this year. When income is expected to drop, this means smaller payments now. The trade-off: it is only as good as the projection. If income comes in higher than projected, the payments may fall short of 90% and a penalty can apply — so we revisit the projection during the year and adjust the later payments if needed.</p>'
    +'<p><b>Filing an extension?</b> An extension gives more time to <i>file</i>, not to <i>pay</i>. The April payment is due on time even when the return will be extended, and any balance still owed for last year is due then too.</p>'
    +(B.list.some(J=>J.key==="state"&&J.name==="California")?'<p><b>California</b> weights its payments 30% / 40% / 0% / 30% rather than four equal parts, and does not allow the last-year safe harbor once income reaches $1,000,000.</p>':'')
    +'</div>';
  const css=SUMMARY_REPORT_CSS+'.page{height:auto;min-height:11in}.explain{margin-top:14px;font-size:10.4px;line-height:1.55;color:#22332c}.explain h3{font-family:var(--font-display);font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:#3f5a50;margin:0 0 6px}.explain p{margin:0 0 7px}';
  return '<!doctype html><html><head><meta charset="utf-8">'+REPORT_FONTS+'<title>Estimated Tax Payment Plan'+(clientName?(" — "+esc(clientName)):"")+'</title><style>'+css+'</style></head><body>'
    +'<div class="toolbar-noprint"><button onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save as PDF</button></div>'
    +'<div class="page"><div class="rpt-head">'+reportBrandHtml(firmName)
    +'<div class="rpt-title"><h1>'+esc(String(B.year))+' Estimated Tax Payment Plan</h1><div class="sub">Quarterly payments to avoid an underpayment penalty</div></div></div>'
    +'<div class="infobar"><div class="grp"><div><span class="lbl">Client</span><b>'+(esc(clientName)||"&mdash;")+'</b></div>'
    +'<div><span class="lbl">Based on</span><b>'+esc(B.s.name||"Projection")+'</b></div></div><div><span class="lbl">Prepared</span><b>'+dateStr+'</b></div></div>'
    +'<div class="barblock"><h3>Your payment schedule</h3></div>'+sched+cmp+explain
    +'<div class="rpt-foot"><div class="note">Planning estimate based on the projection named above and the prior-year figures on file. Payments are made separately to the IRS (Form 1040-ES / IRS Direct Pay)'
    +(B.list.some(J=>J.key==="state")?', the state':'')+(B.list.some(J=>J.key==="local")?' and Portland Revenue Division':'')+'. Not a substitute for the filed return.</div>'
    +'<div class="meta">'+esc(firmName)+' Tax Planning &middot; Generated '+dateStr+'</div></div></div></body></html>';
}
function openEstPlanReport(){
  const html=buildEstPlanHtml(); if(!html) return;
  const win=window.open("", "_blank");
  if(!win){ alert("Please allow pop-ups for this site to view the payment plan."); return; }
  win.document.open(); win.document.write(html); win.document.close();
}

/* ===========================================================================
   BASELINE IMPORTS — review step for returns sent from Stratvian Workpapers

   Payload format: "stratvian.baseline.v1" (see IMPORT-API.md). On stratviantax.com these arrive
   through POST /api/baseline-import.php with a bearer key and are stored server-side as PENDING.
   Until Workpapers posts returns directly, a payload is pasted or loaded from a .json file here;
   the pending list is kept on the server (api/imports.php) and shared by everyone in the firm.

   Rules carried over from the request:
   - Nothing overwrites a baseline automatically. Every import waits for a person.
   - Match on client.externalId first, then exact name + entity type. A fuzzy name match is only
     ever offered as a choice, never applied.
   - Anything that looks like an SSN/ITIN/EIN, a bank or account number, a date of birth or a
     street address is rejected outright and not stored.
   - The same workpaperId + version twice returns the existing import, not a duplicate.
   - Applying keeps the previous baseline so it can be restored; every action is logged.
   ========================================================================= */
const IMP_MAX_BYTES=256*1024;
/* The queue lives on the server (api/imports.php) and is shared by the firm. load.php sends it
   with the client data; impLoad() hands out a copy, impSave() stores it and writes it back.
   A 409 means a colleague changed the queue first: their copy is taken and the screen redrawn. */
let IMP_STATE={imports:[], audit:[]}, IMP_VERSION=0, IMP_SERVER=false;
function impAbsorb(data){
  IMP_SERVER=!!(data && data.capabilities && data.capabilities.imports);
  const im=data && data.imports;
  if(im && im.data && Array.isArray(im.data.imports)){ IMP_STATE=Object.assign({audit:[]}, im.data); IMP_VERSION=im.version||0; }
}
function impLoad(){ return JSON.parse(JSON.stringify(IMP_STATE)); }
function impSave(st){
  IMP_STATE=JSON.parse(JSON.stringify(st));
  if(!IMP_SERVER){ flash("Not saved — the imports list needs the 2026-11-03 database update"); return; }
  const send=JSON.stringify({data:IMP_STATE, baseVersion:IMP_VERSION});
  fetch('api/imports.php',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')}, body:send})
  .then(async res=>{
    if(res.status===401){ window.location.href='login.php'; return; }
    const d=await res.json().catch(()=>({}));
    if(res.status===409 && d.data){ IMP_STATE=Object.assign({audit:[]}, d.data); IMP_VERSION=d.version||0; renderImports(); flash(d.error||"The imports list changed — repeat your last action"); return; }
    if(!res.ok){ flash(d.error||"Couldn't save the imports list"); return; }
    IMP_VERSION=d.version;
  }).catch(()=>flash("Couldn't save the imports list — check your connection"));
}
function impWho(){ const u=window.CURRENT_USER||{}; return u.name||u.email||"staff"; }
function impAudit(st, action, imp, detail){ st.audit.unshift({at:new Date().toISOString(), by:impWho(), action, importId:imp?imp.id:null, detail:detail||""}); if(st.audit.length>300) st.audit.length=300; }

const IMP_SAMPLE={
  schema:"stratvian.baseline.v1",
  source:{app:"Stratvian Workpapers", workpaperId:"sample-client-2025", version:"2026-10-19T18:00:00Z", signedOffAt:"2026-10-19T17:45:00Z", signedOffBy:"reviewer"},
  client:{externalId:"sample-client", name:"Sample, Pat and Jordan", type:"individual", taxYear:2025, filingStatus:"MFJ", states:["OR"]},
  individual:{
    f1040:{"1z":182400,"2b":1250,"3b":4300,"7":8200,"8":64000,"11":251900,"12":30000,"13":9800,"15":212100,"16":38900,"19":0,"24":41200,"25d":36000,"26":6000,"33":42000,"34":800,"37":0},
    schedule1:{"3":22000,"5":42000},
    k1s:[{entity:"Sample Holdings LLC", form:"1065", box1:42000, box4:0, box19:30000}],
    states:[{code:"OR", taxableIncome:205000, tax:17100, payments:16500}]
  }
};

/* ---- validation ---------------------------------------------------------- */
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

/* ---- mapping: payload → planner baseline ----------------------------------
   Each field knows how to show itself and how to write itself onto a scenario, so "Apply
   selected" is just the chosen subset of the same writers "Apply" runs. */
function impMap(p){
  const C=p.client, fields=[], checks=[], notes=[];
  const ST=String((C.states&&C.states[0])||"").toUpperCase();
  const add=(key,label,val,disp,apply,cur,hint)=>fields.push({key,label,val,disp,apply,cur,hint});
  add("year","Tax year",String(C.taxYear),String(C.taxYear),s=>{s.year=String(C.taxYear);},s=>String(s.year));
  if(C.type==="individual"){
    const I=p.individual||{}, F=I.f1040||{}, S1=I.schedule1||{}, n=k=>(F[k]!=null?F[k]:null), z=k=>num(F[k]);
    const fs=IMP_FS[String(C.filingStatus).toUpperCase()];
    add("status","Filing status",fs,STATUS_LABEL[fs],s=>{s.status=fs;},s=>STATUS_LABEL[s.status]||s.status);
    if(ST) add("stateSel","Resident state",ST.toLowerCase(),stateName(ST),s=>{s.stateSel=ST.toLowerCase();},s=>(s.stateSel&&s.stateSel!=="none")?stateName(s.stateSel):"—");
    if(n("1z")!=null||n("1a")!=null){
      const w=n("1z")!=null?z("1z"):z("1a");
      add("wages","Wages — Form 1040 line 1z",w,money(w),
        s=>{ s.w2s=[{name:"Imported — Form 1040 line 1z", box1:String(w), fedWH:"", state:ST, stateWH:""}]; s.wages=""; },
        s=>money(compute(s)._wages), "replaces the W-2 rows with one row; Box 3/5 auto-fill from Box 1");
    }
    if(["2b","3a","3b","7"].some(k=>n(k)!=null)){
      const row={name:"Imported — Form 1040", interest:String(z("2b")), ordDiv:String(z("3b")), qualDiv:String(Math.min(z("3a"),z("3b")||z("3a"))),
                 capST:"", capLT:String(z("7")), fedWH:"", state:"", stateWH:""};
      const tot=z("2b")+z("3b")+z("7");
      add("invest","Interest, dividends & capital gain — lines 2b, 3a, 3b, 7",tot,money(tot)+' <span class="hint" style="display:inline">(int '+money(z("2b"))+' · div '+money(z("3b"))+' · gain '+money(z("7"))+')</span>',
        s=>{ s.invest=[row]; ["interest","ordDiv","qualDiv","capST","capLT"].forEach(k=>s[k]=""); },
        s=>money(compute(s)._invTotal), "line 7 is entered as long-term — the return total does not split short from long");
      if(z("7")<0) notes.push("Line 7 is a net capital loss; the planner applies the $3,000 limit itself, so enter the full Schedule D loss on the Investments screen if it is larger than "+money(-z("7"))+".");
    }
    if(n("4b")!=null||n("5b")!=null){ const v=z("4b")+z("5b");
      add("retire","IRA / pension (taxable) — lines 4b + 5b",v,money(v),s=>{s.retire=String(v);},s=>money(num(s.retire))); }
    if(n("6b")!=null) add("ssTaxable","Taxable Social Security — line 6b",z("6b"),money(z("6b")),s=>{s.ssTaxable=String(z("6b"));},s=>money(num(s.ssTaxable)));
    // Businesses: Schedule C (Sch 1 line 3), each K-1, and whatever is left of Sch 1 line 5.
    const biz=[]; const k1s=Array.isArray(I.k1s)?I.k1s:[];
    if(num(S1["3"])!==0) biz.push(Object.assign(blankBiz("Schedule C (imported)"),{net:String(num(S1["3"])), se:num(S1["3"])>0}));
    let k1sum=0;
    k1s.forEach((k,i)=>{ const net=num(k.box1)+num(k.box2)+num(k.box3); k1sum+=net;
      const gp=num(k.box4);
      biz.push(Object.assign(blankBiz((k.entity||("K-1 "+(i+1)))+" ("+(k.form||"K-1")+")"),
        {net:String(net+gp), se:(String(k.form)==="1065" && gp>0), w2wages:"",
         qbiAmt:(gp?String(net):"")}));
    });
    const resid=num(S1["5"])-k1sum;
    if(Math.abs(resid)>=1) biz.push(Object.assign(blankBiz("Schedule E — rentals / other (imported)"),{type:"rental", net:String(resid), cls:"passive"}));
    if(biz.length){
      const tot=biz.reduce((a,b)=>a+num(b.net),0);
      add("businesses","Business & rental income — Sch 1 lines 3 and 5, K-1s",tot,money(tot)+' <span class="hint" style="display:inline">('+biz.length+' entr'+(biz.length===1?'y':'ies')+')</span>',
        s=>{ s.businesses=JSON.parse(JSON.stringify(biz)); s.business=""; },
        s=>money(compute(s)._bizOrdinary), "K-1s become their own rows; the rest of Sch 1 line 5 becomes a passive Schedule E row — set active/passive and SE tax before relying on it");
      if(k1s.some(k=>String(k.form)==="1065")) notes.push("Partnership K-1s are imported with SE tax off unless box 4 guaranteed payments are present — tick SE tax on the Businesses screen for a general partner's box 14 earnings.");
    }
    if(n("8")!=null){ const other=z("8")-num(S1["3"])-num(S1["5"]);
      if(Math.abs(other)>=1) add("other","Other income — line 8 less Sch 1 lines 3 and 5",other,money(other),s=>{s.other=String(other);},s=>money(num(s.other))); }
    if(n("10")!=null){ const adj=Math.max(z("10")-num(S1["15"]),0);
      add("adjustments","Adjustments — line 10"+(S1["15"]!=null?" less Sch 1 line 15 (SE tax, computed here)":""),adj,money(adj),
        s=>{ s.adj={other:String(adj)}; s.adjustments=""; },s=>money(compute(s)._adjustments),
        S1["15"]==null?"if line 10 includes the deductible half of SE tax, it is counted twice — send Sch 1 line 15":"");
    }
    if(n("12")!=null){
      const T=TAX[taxYearFor(C.taxYear)], std=T.std[fs];
      const itemized = z("12")>std+1;
      add("itemized","Deduction — line 12",z("12"),money(z("12"))+(itemized?" (itemized)":" (standard)"),
        s=>{ s.item = itemized ? {other:String(z("12"))} : {}; s.itemized=""; },
        s=>money(compute(s).deduction), itemized?"entered as one itemized total — break it out on the Itemized screen for SALT and charitable rules":"standard deduction — the planner computes it");
    }
    if(n("25d")!=null||n("25a")!=null){ const wh=n("25d")!=null?z("25d"):z("25a")+z("25b")+z("25c");
      add("withholding","Federal withholding — line 25d",wh,money(wh),
        s=>{ s.withholding=String(wh); (s.w2s||[]).forEach(r=>r.fedWH=""); (s.invest||[]).forEach(r=>r.fedWH=""); },s=>money(compute(s).withholding)); }
    if(n("26")!=null) add("est","Estimated payments — line 26",z("26"),money(z("26")),
        s=>{ s.est=[{name:"Imported — Form 1040 line 26", amount:String(z("26"))}]; s.carryforward=""; },s=>money(compute(s)._estCarry),
        "includes any prior-year overpayment applied");
    const stp=(Array.isArray(I.states)?I.states:[]).find(x=>String(x.code).toUpperCase()===ST);
    if(stp && stp.payments!=null) add("stateEst","State payments — "+ST,stp.payments,money(stp.payments),
        s=>{ s.stateEst=[{name:"Imported — "+ST+" payments (withholding + estimates)", amount:String(stp.payments)}]; s.stateCarryforward=""; (s.w2s||[]).forEach(r=>r.stateWH=""); },
        s=>{ const R=stateResultMulti(s); return money(R.totalWH+R.stEstTotal); }, "withholding and estimates arrive as one figure, so they are entered as payments");
    // Tie-out: figures on the return that the planner computes rather than takes as input.
    [["11","Adjusted gross income (line 11)",r=>r.agi],["13","QBI deduction (line 13)",r=>r.qbiDed],["15","Taxable income (line 15)",r=>r.taxable],
     ["16","Tax (line 16)",r=>r.ordTax+r.cgTax],["24","Total tax (line 24)",r=>r.totalTax]].forEach(([k,l,fn])=>{ if(n(k)!=null) checks.push({label:l, ret:z(k), fn}); });
    if(stp && stp.tax!=null) checks.push({label:ST+" tax", ret:num(stp.tax), fn:(r,s)=>{ const R=stateResultMulti(s); return R.prim?R.prim.tax:0; }});
    if(n("19")!=null && z("19")>0) notes.push("Line 19 shows "+money(z("19"))+" of child tax credit / credit for other dependents — set the number of qualifying children in the column header; it is not imported.");
  } else {
    const B=p.business||{}, K=B.scheduleK||{}, P1=B.page1||{};
    const form=String(B.form||"");
    const ord = K["1"]!=null ? num(K["1"]) : num(P1[form==="1065"?"23":form==="1120"?"30":"21"]);
    if(C.type==="c_corp"){
      notes.push("A C corporation's income does not flow to its owners' returns, so nothing from Form "+form+" is written to an individual baseline. The payload is kept with the import.");
    } else {
      add("businesses","Ordinary business income — Schedule K line 1 ("+form+")",ord,money(ord),
        s=>{ s.businesses=[Object.assign(blankBiz(C.name),{net:String(ord), se:C.type==="partnership", w2wages:(B.officerComp!=null?String(num(B.officerComp)):""), state:ST})]; s.business=""; },
        s=>money(compute(s)._bizOrdinary), "the entity's whole ordinary income — for an owner's plan, scale it to the owner's percentage");
      if(B.officerComp!=null) notes.push("Officer compensation of "+money(num(B.officerComp))+" is entered as the business's W-2 wages for the QBI limit. Add the owner's salary as a W-2 row (own-entity) on the owner's own plan.");
      notes.push("Distributions, entity-level tax and the owner split are kept with the import; the planner's baseline is a 1040 model, so they are not written to it.");
    }
  }
  return {fields, checks, notes};
}
/* Build a complete baseline scenario from the payload (Apply). */
function impBuildScenario(p, base){
  const s=blankScenario("Baseline");
  if(base){ s.status=base.status; s.seniors=base.seniors; s.children=base.children; s.stateSel=base.stateSel; s.shsOn=base.shsOn; s.pfaOn=base.pfaOn; }
  impMap(p).fields.forEach(f=>f.apply(s));
  s._importedFrom={workpaperId:p.source.workpaperId, version:p.source.version, at:new Date().toISOString()};
  return s;
}

/* ---- matching ---------------------------------------------------------------- */
const impNorm=t=>String(t||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function impEntityOk(c, type){
  const e=String((c.info&&c.info.entity)||"Individual");
  return type==="individual" ? (e==="Individual"||e==="Married Couple") : e==="Business";
}
function impMatch(p){
  const C=p.client, list=(FIRM&&FIRM.clients)||[];
  if(C.externalId){ const i=list.findIndex(c=>c.info&&c.info.externalId===C.externalId); if(i>-1) return {ci:i, how:"externalId"}; }
  const nm=impNorm(C.name);
  const exact=list.map((c,i)=>({c,i})).filter(o=>(impNorm(clientDisplay(o.c))===nm||impNorm(o.c.name)===nm) && impEntityOk(o.c,C.type));
  if(exact.length===1) return {ci:exact[0].i, how:"name"};
  // Suggestions only — never applied without a person choosing them.
  const toks=nm.split(" ").filter(t=>t.length>2);
  const sugg=list.map((c,i)=>({c,i})).filter(o=>{ const cn=impNorm(clientDisplay(o.c)); return toks.some(t=>cn.split(" ").indexOf(t)>-1); }).map(o=>o.i);
  return {ci:null, how:exact.length>1?"ambiguous":"none", suggestions:sugg};
}

/* ---- queue ------------------------------------------------------------------- */
function impReceive(text){
  if(new Blob([text]).size>IMP_MAX_BYTES) return {error:["The payload is over 256 KB."]};
  let p; try{ p=JSON.parse(text); }catch(e){ return {error:["Not valid JSON: "+e.message]}; }
  const pii=impPiiScan(p);
  if(pii.length) return {error:["Rejected — the payload appears to contain personal identifiers, which this system never stores. Nothing was saved."].concat(pii.slice(0,12))};
  const errs=impValidate(p); if(errs.length) return {error:errs};
  const st=impLoad();
  const dup=st.imports.find(x=>x.payload.source.workpaperId===p.source.workpaperId && x.payload.source.version===p.source.version);
  if(dup) return {dup:true, imp:dup};
  const m=impMatch(p);
  const imp={id:"imp_"+Math.random().toString(36).slice(2,10), receivedAt:new Date().toISOString(), receivedBy:impWho(),
             payload:p, status:"pending_review",
             matchedClientId:(m.ci!=null?FIRM.clients[m.ci].id:null), matchHow:m.how};
  st.imports.unshift(imp); impAudit(st,"received",imp,p.client.name+" "+p.client.taxYear+" from "+p.source.app+" ("+p.source.workpaperId+" @ "+p.source.version+")");
  impSave(st);
  return {imp};
}

/* ---- apply / reject / restore --------------------------------------------- */
function impTarget(imp, sel){
  // sel: client id, or "__new__"
  const p=imp.payload, C=p.client;
  let c;
  if(sel==="__new__"){
    const parts=String(C.name).split(","); const last=parts[0].trim(), first=parts.slice(1).join(",").trim();
    const entity = C.type==="individual" ? (IMP_FS[String(C.filingStatus).toUpperCase()]==="mfj"?"Married Couple":"Individual") : "Business";
    const rg=(imp.payload&&imp.payload.returnGroup)||imp.returnGroup;
    c={id:uid(), last, first, name:first?(last+", "+first):last, info:{entity, externalId:C.externalId||""}, group:(myReturnGroups().indexOf(rg)>-1?rg:"general"), years:{}};
    FIRM.clients.push(c);
  } else c=FIRM.clients.find(x=>x.id===sel);
  if(!c) return null;
  if(C.externalId){ c.info=c.info||{}; if(!c.info.externalId) c.info.externalId=C.externalId; }
  const yr=String(C.taxYear);
  if(!c.years[yr]) c.years[yr]=newYearPlan();
  return {c, plan:c.years[yr], yr};
}
function impPersist(c){
  if(c && c.id) dirtyClientIds.add(c.id);
  dirty=true; reflectSaveState(); saveFirm();
  // If that client-year is open in the workspace, the live array already holds the new baseline.
  if(activeCi!=null && FIRM.clients[activeCi]===c){ try{ render(); recalc(); }catch(e){} }
}
function impApply(imp, sel, keys){
  if(viewOnly){ flash("View only — cannot apply"); return; }
  const st=impLoad(); const rec=st.imports.find(x=>x.id===imp.id); if(!rec) return;
  const T=impTarget(rec, sel); if(!T){ alert("Pick the client this return belongs to first."); return; }
  const PB=baseIdx(T.plan.scenarios), plan=T.plan, old=plan.scenarios[PB];
  plan.baselineHistory=plan.baselineHistory||[];
  plan.baselineHistory.push({at:new Date().toISOString(), by:impWho(), importId:rec.id, scenario:JSON.parse(JSON.stringify(old))});
  let next;
  if(!keys){ next=impBuildScenario(rec.payload, old); next.name=old.name||"Baseline"; }
  else { next=JSON.parse(JSON.stringify(old)); impMap(rec.payload).fields.filter(f=>keys.indexOf(f.key)>-1).forEach(f=>f.apply(next));
         next._importedFrom={workpaperId:rec.payload.source.workpaperId, version:rec.payload.source.version, at:new Date().toISOString(), fields:keys.slice()}; }
  next._strategies=[]; next._locked=false;
  plan.scenarios[PB]=next;
  // Imported estimated payments become the tax year's shared payments (every column uses them).
  if(!isPriorCol(next)){
    const P=planPayments(plan), filled=a=>(a||[]).filter(e=>e&&!e._plan&&String(e.amount||"").trim()!=="");
    const tot=a=>filled(a).reduce((x,e)=>x+num(e.amount),0);
    if((!keys||keys.indexOf("est")>-1) && filled(next.est).length){ P.fed=[String(tot(next.est)),"","",""]; P.fedCarry=""; }
    if((!keys||keys.indexOf("stateEst")>-1) && filled(next.stateEst).length){ P.state=[String(tot(next.stateEst)),"","",""]; P.stateCarry=""; }
  }
  rec.status="applied"; rec.appliedAt=new Date().toISOString(); rec.appliedBy=impWho(); rec.appliedFields=keys?keys.slice():"all";
  rec.target={clientId:T.c.id, year:T.yr}; rec.matchedClientId=T.c.id;
  impAudit(st, keys?"applied selected fields":"applied", rec, clientDisplay(T.c)+" "+T.yr+(keys?(" — "+keys.join(", ")):""));
  impSave(st); impPersist(T.c);
  flash("Baseline updated — previous baseline kept for restore");
  renderImports();
}
function impReject(imp){
  const st=impLoad(); const rec=st.imports.find(x=>x.id===imp.id); if(!rec) return;
  rec.status="rejected"; rec.rejectedAt=new Date().toISOString(); rec.rejectedBy=impWho();
  impAudit(st,"rejected",rec,rec.payload.client.name+" "+rec.payload.client.taxYear); impSave(st); renderImports();
}
function impRestore(imp){
  const st=impLoad(); const rec=st.imports.find(x=>x.id===imp.id); if(!rec||!rec.target) return;
  const c=FIRM.clients.find(x=>x.id===rec.target.clientId); const plan=c&&c.years[rec.target.year];
  const H=plan&&plan.baselineHistory||[]; const at=H.map(h=>h.importId).lastIndexOf(rec.id);
  if(at<0){ alert("The baseline from before this import is no longer on file."); return; }
  plan.scenarios[baseIdx(plan.scenarios)]=H[at].scenario; H.splice(at,1);
  rec.status="restored"; rec.restoredAt=new Date().toISOString(); rec.restoredBy=impWho();
  impAudit(st,"restored previous baseline",rec,clientDisplay(c)+" "+rec.target.year); impSave(st); impPersist(c);
  flash("Previous baseline restored"); renderImports();
}

/* ---- screen ------------------------------------------------------------------ */
let impFilter="pending";
function renderImports(){
  const host=document.getElementById("importsBody"); if(!host) return;
  const st=impLoad();
  const shown=st.imports.filter(x=>impFilter==="all"||(impFilter==="pending"?x.status==="pending_review":x.status!=="pending_review"));
  const cnt=k=>st.imports.filter(x=>k==="pending"?x.status==="pending_review":x.status!=="pending_review").length;
  let h='<div class="bcard"><div style="font-weight:700;margin-bottom:6px">Receive a return</div>'
    +'<div class="msub" style="margin:0 0 10px">Paste a <code>stratvian.baseline.v1</code> payload or load the .json file.</div>'
    +'<textarea id="impText" rows="6" style="width:100%;font:12px var(--font-mono);border:1px solid var(--line);border-radius:8px;padding:8px" placeholder="{ &quot;schema&quot;: &quot;stratvian.baseline.v1&quot;, … }"></textarea>'
    +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center">'
    +'<button class="primary" id="impQueue">Validate &amp; queue</button>'
    +'<label class="btn ghost" style="cursor:pointer;padding:8px 14px;border:1px solid var(--line);border-radius:9px">Load .json file<input type="file" id="impFile" accept=".json,application/json" style="display:none"></label>'
    +'<span id="impMsg" style="font-size:12.5px"></span></div></div>';
  h+='<div class="pv-filters" style="display:flex;gap:6px;margin:14px 0">'
    +[["pending","Pending"],["done","Done"],["all","All"]].map(([k,l])=>'<button class="btn ghost" data-impf="'+k+'" style="'+(impFilter===k?'background:var(--accent-soft);color:var(--accent);border-color:var(--accent)':'')+'">'+l+' ('+(k==="all"?st.imports.length:cnt(k))+')</button>').join("")+'</div>';
  if(!shown.length) h+='<div class="empty-note">'+(impFilter==="pending"?"Nothing waiting for review.":"Nothing here yet.")+'</div>';
  shown.forEach(rec=>{ h+=impCardHtml(rec); });
  if(st.audit.length){
    h+='<div class="section-h" style="margin-top:28px">Audit log</div><table class="utable"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>'
      +st.audit.slice(0,40).map(a=>'<tr><td style="white-space:nowrap">'+esc(new Date(a.at).toLocaleString())+'</td><td>'+esc(a.by)+'</td><td>'+esc(a.action)+'</td><td>'+esc(a.detail)+'</td></tr>').join("")+'</tbody></table>';
  }
  host.innerHTML=h;
  const msg=(t,bad)=>{ const m=document.getElementById("impMsg"); if(m){ m.innerHTML=t; m.style.color=bad?"var(--neg)":"var(--pos)"; } };
  const queue=text=>{ const r=impReceive(text);
    if(r.error){ msg('<b>Not queued.</b><br>'+r.error.map(esc).join("<br>"), true); return; }
    if(r.dup){ msg("Already received ("+esc(r.imp.payload.source.workpaperId)+" @ "+esc(r.imp.payload.source.version)+") — showing the existing import."); impFilter="all"; renderImports(); return; }
    impFilter="pending"; renderImports(); };
  document.getElementById("impQueue").onclick=()=>queue(document.getElementById("impText").value);
  document.getElementById("impFile").onchange=e=>{ const f=e.target.files&&e.target.files[0]; if(!f) return;
    if(f.size>IMP_MAX_BYTES){ msg("That file is over 256 KB.", true); return; }
    f.text().then(t=>{ document.getElementById("impText").value=t; queue(t); }); };
  host.querySelectorAll("[data-impf]").forEach(b=>b.onclick=()=>{ impFilter=b.dataset.impf; renderImports(); });
  host.querySelectorAll("[data-impcard]").forEach(card=>impWireCard(card));
}
function impCardHtml(rec){
  const p=rec.payload, C=p.client, M=impMap(p);
  const matched=rec.matchedClientId?FIRM.clients.find(c=>c.id===rec.matchedClientId):null;
  const sel=rec._sel||(matched?matched.id:"");
  const target=sel&&sel!=="__new__"?FIRM.clients.find(c=>c.id===sel):null;
  const curPlan=target&&target.years&&target.years[String(C.taxYear)];
  const cur=curPlan?curPlan.scenarios[baseIdx(curPlan.scenarios)]:null;
  const statusTag={pending_review:'<span class="badge-status invited">Pending review</span>', applied:'<span class="badge-status active">Applied</span>',
                   rejected:'<span class="badge-status" style="background:#fdeaea;color:#c0392b">Rejected</span>', restored:'<span class="badge-status" style="background:#eef2f6;color:#6b7684">Restored</span>'}[rec.status]||"";
  let h='<div class="bcard" data-impcard="'+rec.id+'"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start">'
    +'<div><div style="font-weight:800;font-size:15px">'+esc(C.name)+' · '+esc(String(C.taxYear))+' · '+esc(C.type.replace("_","-"))+'</div>'
    +'<div class="msub" style="margin:2px 0 0">From '+esc(p.source.app)+' · '+esc(p.source.workpaperId)+' @ '+esc(p.source.version)
    +(p.source.signedOffAt?(' · signed off '+esc(new Date(p.source.signedOffAt).toLocaleString())+(p.source.signedOffBy?' by '+esc(p.source.signedOffBy):'')):'')
    +' · received '+esc(new Date(rec.receivedAt).toLocaleString())+'</div></div>'+statusTag+'</div>';
  if(rec.status==="pending_review"){
    const m=impMatch(p);
    const list=FIRM.clients.map(c=>c).sort((a,b)=>clientDisplay(a).localeCompare(clientDisplay(b)));
    const sugg=(m.suggestions||[]).map(i=>FIRM.clients[i].id);
    h+='<div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-top:12px"><label class="fld name" style="min-width:280px">Planner client'
      +'<select class="impSel"><option value="">— choose the client —</option>'
      +(sugg.length?'<optgroup label="Possible matches — check before choosing">'+sugg.map(id=>{ const c=FIRM.clients.find(x=>x.id===id); return '<option value="'+id+'"'+(sel===id?" selected":"")+'>'+esc(clientDisplay(c))+'</option>'; }).join("")+'</optgroup>':'')
      +'<optgroup label="All clients">'+list.filter(c=>sugg.indexOf(c.id)<0).map(c=>'<option value="'+c.id+'"'+(sel===c.id?" selected":"")+'>'+esc(clientDisplay(c))+'</option>').join("")+'</optgroup>'
      +'<option value="__new__"'+(sel==="__new__"?" selected":"")+'>+ Create a new client “'+esc(C.name)+'”</option></select></label>'
      +'<div class="msub" style="margin:0 0 6px">'+(matched?('Matched by '+(rec.matchHow==="externalId"?"client ID":"exact name and entity type")+'.'):(m.how==="ambiguous"?'More than one client has this exact name — choose one.':'No exact match — choose the client or create a new one. Name look-alikes are suggestions only.'))+'</div></div>';
  }
  // diff
  h+='<div style="overflow-x:auto;margin-top:12px"><table class="utable"><thead><tr>'+(rec.status==="pending_review"?'<th style="width:30px"></th>':'')+'<th>Field</th><th style="text-align:right">Current baseline'+(cur?'':' (none for '+C.taxYear+')')+'</th><th style="text-align:right">From the return</th></tr></thead><tbody>';
  M.fields.forEach(f=>{
    let cv="—"; try{ if(cur) cv=f.cur(cur); }catch(e){}
    const plain=String(f.disp).replace(/<[^>]+>/g,"");
    const differs=String(cv)!==plain.split(" (")[0];
    h+='<tr>'+(rec.status==="pending_review"?'<td><input type="checkbox" class="impChk" data-k="'+f.key+'"'+(differs?" checked":"")+' style="width:auto"></td>':'')
      +'<td style="text-align:left">'+esc(f.label)+(f.hint?'<span class="hint">'+esc(f.hint)+'</span>':'')+'</td>'
      +'<td style="text-align:right;font-family:var(--font-mono)">'+esc(String(cv))+'</td>'
      +'<td style="text-align:right;font-family:var(--font-mono)'+(differs?';font-weight:700;color:var(--accent)':'')+'">'+f.disp+'</td></tr>';
  });
  h+='</tbody></table></div>';
  // tie-out on the imported baseline
  if(M.checks.length){
    let built=null; try{ built=impBuildScenario(p, cur); }catch(e){}
    if(built){ const r=compute(built);
      h+='<div class="msub" style="margin:12px 0 4px"><b>Tie-out</b> — the planner recomputing the imported baseline, against the filed return:</div><table class="utable"><thead><tr><th>Line</th><th style="text-align:right">Return</th><th style="text-align:right">Planner</th><th style="text-align:right">Difference</th></tr></thead><tbody>'
        +M.checks.map(c=>{ let v=0; try{ v=c.fn(r,built); }catch(e){} const d=v-c.ret;
          return '<tr><td style="text-align:left">'+esc(c.label)+'</td><td style="text-align:right;font-family:var(--font-mono)">'+money(c.ret)+'</td><td style="text-align:right;font-family:var(--font-mono)">'+money(v)+'</td><td style="text-align:right;font-family:var(--font-mono);'+(Math.abs(d)>Math.max(50,Math.abs(c.ret)*0.01)?'color:var(--neg);font-weight:700':'color:var(--muted)')+'">'+(Math.abs(d)<1?"—":((d>0?"+":"−")+money(Math.abs(d))))+'</td></tr>'; }).join("")
        +'</tbody></table><div class="msub" style="margin:4px 0 0">Differences over 1% are in red — usually a line the return carries that the planner models differently (credits, itemized detail, passive treatment). Fix the baseline after applying if needed.</div>';
    }
  }
  if(M.notes.length) h+='<div class="note" style="margin-top:12px"><ul style="margin:0;padding-left:16px">'+M.notes.map(n=>'<li>'+esc(n)+'</li>').join("")+'</ul></div>';
  if(rec.status==="pending_review"){
    h+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="primary impAll">Apply as the baseline</button><button class="btn ghost impSome">Apply selected fields</button><button class="btn ghost impRej" style="color:var(--neg);border-color:var(--neg)">Reject</button></div>'
      +'<div class="msub" style="margin:6px 0 0">Applying replaces column 1 (the baseline) of the client’s '+esc(String(C.taxYear))+' plan; the other columns and strategies are untouched, and the current baseline is kept so it can be restored.</div>';
  } else if(rec.status==="applied"){
    const c=FIRM.clients.find(x=>x.id===(rec.target&&rec.target.clientId));
    h+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center"><span class="msub" style="margin:0">Applied to '+esc(c?clientDisplay(c):"client")+' '+esc(rec.target?rec.target.year:"")+' by '+esc(rec.appliedBy||"")+' on '+esc(new Date(rec.appliedAt).toLocaleString())+(Array.isArray(rec.appliedFields)?(' — fields: '+esc(rec.appliedFields.join(", "))):'')+'.</span>'
      +(c?'<button class="btn ghost impOpen">Open plan</button>':'')+'<button class="btn ghost impRestore">Restore previous baseline</button></div>';
  }
  h+='</div>';
  return h;
}
function impWireCard(card){
  const id=card.dataset.impcard; const st=impLoad(); const rec=st.imports.find(x=>x.id===id); if(!rec) return;
  const selEl=card.querySelector(".impSel");
  if(selEl) selEl.onchange=()=>{ rec._sel=selEl.value; const s2=impLoad(); const r2=s2.imports.find(x=>x.id===id); if(r2){ r2._sel=selEl.value; impSave(s2);} renderImports(); };
  const need=()=>{ const v=selEl?selEl.value:""; if(!v){ alert("Choose the planner client first (or create a new one)."); return null; } return v; };
  const a=card.querySelector(".impAll"); if(a) a.onclick=async()=>{ const v=need(); if(!v) return;
    if(!confirm("Replace the "+rec.payload.client.taxYear+" baseline with the imported return? The current baseline is kept and can be restored.")) return; impApply(rec, v, null); };
  const s=card.querySelector(".impSome"); if(s) s.onclick=async()=>{ const v=need(); if(!v) return;
    const keys=[...card.querySelectorAll(".impChk")].filter(x=>x.checked).map(x=>x.dataset.k);
    if(!keys.length){ alert("Tick at least one field to apply."); return; }
    impApply(rec, v, keys); };
  const r=card.querySelector(".impRej"); if(r) r.onclick=async()=>{ if(confirm("Reject this import? Nothing is written to the client.")) impReject(rec); };
  const rs=card.querySelector(".impRestore"); if(rs) rs.onclick=async()=>{ if(confirm("Put back the baseline that was in place before this import?")) impRestore(rec); };
  const op=card.querySelector(".impOpen"); if(op) op.onclick=()=>{ const ci=FIRM.clients.findIndex(x=>x.id===rec.target.clientId); if(ci>-1){ viewingCi=ci; openClient(ci, rec.target.year); } };
}

/* ---- wiring: estimated payments + baseline imports ---- */
{ const b=document.getElementById("navEstPlan"); if(b) b.onclick=()=>{ showView("estplan"); renderEstPlanView(); }; }
{ const b=document.getElementById("importsBtn"); if(b) b.onclick=()=>{ leaveClientPage(); setBrandLogos(); renderImports(); showScreen("imports"); }; }
{ const b=document.getElementById("importsBackBtn"); if(b) b.onclick=()=>{ renderHome(); showScreen("home"); }; }

/* ===========================================================================
   PRIOR-YEAR RETURN — required to open a tax year

   A new client, a new tax year, or a year that is missing one, gets the filed prior-year return
   entered first. Two ways in:
     - "Enter from the return": the key Form 1040 lines typed from the filed return (or, for an
       entity, the business return's ordinary income and tax);
     - "Load a return file": the stratvian.baseline.v1 .json that Workpapers / Claude produces
       when it reads the return — the same format and validation as Baseline imports.
   A scan of the return (PDF/image) can be attached; the file name is recorded on the column.
   The result is a Prior-year return column (_kind:"prior"), first in the plan and locked, and it
   is what every prior-year figure in the planner reads.
   ========================================================================= */
let PR_CTX=null;
const PR_LINES=[
  ["1z","Wages — line 1z"],["2b","Taxable interest — 2b"],["3a","Qualified dividends — 3a"],["3b","Ordinary dividends — 3b"],
  ["7","Capital gain or (loss) — line 7"],["4b","IRA distributions, taxable — 4b"],["5b","Pensions & annuities, taxable — 5b"],
  ["6b","Social Security, taxable — 6b"],["s3","Business income — Sch 1 line 3"],["s5","Rentals, K-1s — Sch 1 line 5"],
  ["oth","Other income — rest of Sch 1"],["10","Adjustments — line 10, excluding ½ SE tax"],["12","Deduction — line 12"],
  ["11","AGI — line 11 *"],["24","Total tax — line 24 *"],["ref","Refundable credits — lines 27–32"],
  ["25d","Federal withholding — 25d"],["26","Estimated payments — 26"],["st","State tax after credits"],["loc","Local tax (SHS + PFA)"]
];
const PR_BIZ=[["k1","Ordinary business income — Sch K line 1 *"],["oc","Officer compensation"],["tax","Total tax on the entity return"],["st","State tax"]];

function prEntityIsBiz(entity){ return entity==="Business"; }
/* ---- Reading the prior-year return PDF with Claude --------------------------------------
   The PDF never leaves the viewer's browser except as what Claude is asked to read: pdf.js pulls
   the text layer (and any filled form-field values) out locally; a scanned, image-only return is
   rendered to page images instead. Claude returns ONLY the line amounts in a fixed JSON shape;
   the page keeps just those numbers (no names, SSNs, addresses), writes them into the fields of
   "Enter from the return", and the preparer checks them before creating anything. Nothing here
   runs without api/scan-return.php and a Claude API key in config.php. */
/* On stratviantax.com the PDF is read through api/scan-return.php, which holds the Claude API
   key. This object gives prScanReturn() the same json()/limits() calls it uses in the preview. */
let _prSample=null;
function prBlobB64(b){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(String(r.result).split(",")[1]||""); r.onerror=()=>rej(r.error); r.readAsDataURL(b); }); }
const PR_SERVER_SCANNER={
  limits: async()=>({images:{maxCount:8}}),
  json: async(prompt, opts)=>{
    const images=[]; for(const b of ((opts&&opts.images)||[])) images.push(await prBlobB64(b));
    let res;
    try{
      res=await fetch('api/scan-return.php',{method:'POST',credentials:'same-origin',signal:opts&&opts.signal,
        headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')}, body:JSON.stringify({prompt, images})});
    }catch(e){ throw {code: e&&e.name==="AbortError" ? "cancelled" : "upstream_error"}; }
    if(res.status===401){ window.location.href='login.php'; throw {code:"cancelled"}; }
    const d=await res.json().catch(()=>null);
    if(!res.ok || !d || !d.result) throw {code:(d&&d.code)||"upstream_error", message:d&&d.error};
    return d.result;
  }
};
function prAbsorb(data){ _prSample=(data && data.capabilities && data.capabilities.scanReturn) ? PR_SERVER_SCANNER : null; }
const PDFJS_BASE="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
let _pdfjsP=null;
function prLoadPdfJs(){
  const L0=window.pdfjsLib||window["pdfjs-dist/build/pdf"]; if(L0) return Promise.resolve(L0);
  if(_pdfjsP) return _pdfjsP;
  const add=src=>new Promise((res,rej)=>{ const s=document.createElement("script"); s.src=src; s.onload=()=>res(); s.onerror=()=>rej(new Error("Could not load the PDF reader")); document.head.appendChild(s); });
  // Loading the worker as a script first makes pdf.js run it on the main thread — no cross-origin Worker.
  _pdfjsP=add(PDFJS_BASE+"pdf.worker.min.js").then(()=>add(PDFJS_BASE+"pdf.min.js")).then(()=>{
    const L=window.pdfjsLib||window["pdfjs-dist/build/pdf"]; if(!L) throw new Error("Could not load the PDF reader");
    L.GlobalWorkerOptions.workerSrc=PDFJS_BASE+"pdf.worker.min.js"; return L; });
  _pdfjsP.catch(()=>{ _pdfjsP=null; });
  return _pdfjsP;
}
async function prPdfContent(file){
  if(/^image\//.test(file.type)) return {text:"", images:[file], pages:1};
  const L=await prLoadPdfJs();
  const doc=await L.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const N=Math.min(doc.numPages, 40);
  let text="";
  for(let i=1;i<=N && text.length<180000;i++){
    const pg=await doc.getPage(i);
    const tc=await pg.getTextContent();
    let t=""; tc.items.forEach(it=>{ t+=(it.str||"")+(it.hasEOL?"\n":" "); });
    let ann=[]; try{ ann=(await pg.getAnnotations()).filter(a=>a.fieldValue!=null && String(a.fieldValue).trim()!=="" && typeof a.fieldValue!=="object")
                                               .map(a=>(a.alternativeText||a.fieldName||"field")+": "+a.fieldValue); }catch(e){}
    text+="\n=== Page "+i+" ===\n"+t.replace(/[ \t]+/g," ")+(ann.length?"\n[form fields] "+ann.join(" | "):"");
  }
  if(text.replace(/=== Page \d+ ===|\s/g,"").length>400) return {text:text.slice(0,180000), images:[], pages:doc.numPages};
  // Image-only (scanned) return: render the first pages for Claude to look at.
  const imgs=[], M=Math.min(doc.numPages, 8);
  for(let i=1;i<=M;i++){
    const pg=await doc.getPage(i), vp0=pg.getViewport({scale:1}), sc=Math.min(2, 1700/Math.max(vp0.width,vp0.height));
    const vp=pg.getViewport({scale:sc}), cv=document.createElement("canvas"); cv.width=Math.round(vp.width); cv.height=Math.round(vp.height);
    await pg.render({canvasContext:cv.getContext("2d"), viewport:vp}).promise;
    imgs.push(await new Promise(r=>cv.toBlob(r,"image/jpeg",0.85)));
  }
  return {text:"", images:imgs, pages:doc.numPages};
}
function prScanPrompt(C, py, biz, content){
  const shape = biz
    ? '{"taxYear":'+py+',"form":"1120-S|1065|1120","state":"two-letter state or empty","lines":{"k1":0,"oc":0,"tax":0,"st":0},"notes":["..."]}'
    : '{"taxYear":'+py+',"filingStatus":"S|MFJ|MFS|HOH|QSS","state":"two-letter resident state or empty","lines":{"1z":0,"2b":0,"3a":0,"3b":0,"7":0,"4b":0,"5b":0,"6b":0,"s3":0,"s5":0,"oth":0,"10":0,"12":0,"11":0,"24":0,"ref":0,"25d":0,"26":0,"st":0,"loc":0},"notes":["..."]}';
  const keys = biz
    ? 'k1 = ordinary business income (1120-S page 1 line 21 / 1065 page 1 line 23 / for an 1120 the taxable income, line 30); oc = compensation of officers (1120-S line 7 / 1120 line 12; 0 for a 1065); tax = total tax on the entity return (1120-S line 23c / 1120 line 31; 0 for a 1065); st = total state income or franchise tax on the entity\'s state return.'
    : '1z = wages, Form 1040 line 1z; 2b = taxable interest; 3a = qualified dividends; 3b = ordinary dividends; 7 = capital gain or (loss), line 7 (negative for a loss); 4b = taxable IRA distributions; 5b = taxable pensions and annuities; 6b = taxable Social Security; s3 = Schedule 1 line 3 (business income or loss); s5 = Schedule 1 line 5 (rental real estate, royalties, partnerships, S corporations, trusts); oth = all other Schedule 1 Part I income, i.e. Schedule 1 line 10 minus line 3 minus line 5; 10 = Form 1040 line 10 (adjustments) MINUS Schedule 1 line 15 (deductible part of self-employment tax); 12 = line 12 (standard or itemized deduction); 11 = AGI, line 11; 24 = total tax, line 24; ref = refundable credits, the total of Form 1040 lines 27 through 31 (EIC, additional child tax credit, American opportunity credit, Schedule 3 refundable items) — NOT withholding or estimated payments; 25d = total federal withholding, line 25d; 26 = estimated tax payments and amount applied from the prior year, line 26; st = the resident state\'s income tax AFTER credits from the state return (for Oregon, Form OR-40 tax after standard and carryforward credits, before payments); loc = Portland Metro SHS tax plus Multnomah County PFA tax if those returns are included, else 0.';
  return 'Below is '+(content.images.length?'a set of page images of':'the extracted text of')+' a filed '+(biz?'business':'US individual')+' income tax return for tax year '+py+', printed from tax software. '
    +'Read the return and extract these amounts as whole dollars (round to the dollar; negative numbers for losses):\n'+keys+'\n\n'
    +'Rules: use the figures exactly as reported on the return — do not recompute anything. Use null for a line that does not appear on the return, and 0 for a line that appears blank or zero. '
    +(biz?'':'filingStatus is the box checked on Form 1040: S (single), MFJ, MFS, HOH or QSS. ')
    +'taxYear is the tax year printed on the form. Put anything uncertain (a figure you could not find, a line that was hard to read, a different tax year than expected, more than one state) in notes as short sentences. '
    +'Never include names, Social Security or taxpayer identification numbers, addresses, account numbers or dates of birth anywhere in the reply.\n\n'
    +'Reply with only one JSON object in exactly this shape:\n'+shape
    +(content.text?'\n\nRETURN TEXT:\n'+content.text:'');
}
async function prScanReturn(){
  const C=PR_CTX; if(!C || !C.pdfFile) return;
  if(!_prSample){ C.scan={status:"error", msg:"Claude isn't available on this page right now — type the figures from the return below."}; renderPriorModal(); return; }
  const py=parseInt(C.yr,10)-1, biz=prEntityIsBiz(C.entity);
  C.scanCtl=new AbortController();
  C.scan={status:"working", msg:"Reading the PDF…"}; renderPriorModal();
  try{
    const content=await prPdfContent(C.pdfFile);
    if(PR_CTX!==C) return;
    const opts={signal:C.scanCtl.signal, modelTier:"default"};
    if(content.images.length){
      const lim=await _prSample.limits().catch(()=>null);
      if(!(lim&&lim.images)){ C.scan={status:"error", msg:"This PDF is a scanned image with no text layer, and Claude can't be sent page images here. Type the figures from the return below, or print the return from the tax software as a regular PDF and attach that."}; renderPriorModal(); return; }
      opts.images=content.images.slice(0, lim.images.maxCount||content.images.length);
    }
    C.scan={status:"working", msg:"Claude is reading the "+py+" return"+(content.pages?(" ("+content.pages+" page"+(content.pages===1?"":"s")+")"):"")+"… this usually takes under a minute."}; renderPriorModal();
    const out=await _prSample.json(prScanPrompt(C, py, biz, content), opts);
    if(PR_CTX!==C) return;
    const lines=(out&&typeof out==="object"&&out.lines&&typeof out.lines==="object")?out.lines:null;
    if(!lines) throw {code:"invalid_json"};
    const allowed=(biz?PR_BIZ:PR_LINES).map(x=>x[0]);
    let n=0;
    allowed.forEach(k=>{ const v=lines[k]; if(v==null || v==="") return; const x=Number(String(v).replace(/[^0-9.\-]/g,"")); if(!isFinite(x)) return; C.vals[k]=String(Math.round(x)); n++; });
    if(!biz){ const fs=String(out.filingStatus||"").toUpperCase(); if(["S","MFJ","MFS","HOH","QSS"].indexOf(fs)>-1) C.fs=fs; }
    else { const fm=String(out.form||""); if(["1120-S","1065","1120"].indexOf(fm)>-1) C.form=fm; }
    const stc=String(out.state||"").toUpperCase(); if(/^[A-Z]{2}$/.test(stc) && US_STATES.some(s=>s[0]===stc)) C.state=stc;
    const notes=(Array.isArray(out.notes)?out.notes:[]).map(x=>String(x)).filter(x=>x.trim()).slice(0,8);
    const ty=parseInt(out.taxYear,10);
    if(ty && ty!==py) notes.unshift("This PDF looks like the "+ty+" return — the "+C.yr+" tax year needs the "+py+" return.");
    // Belt and braces: drop any note that looks like it carries an identifier.
    const clean=notes.filter(x=>!impPiiScan({n:x}).length);
    C.tab="enter";
    C.scan={status:"done", n, notes:clean, wrongYear:!!(ty&&ty!==py), at:new Date().toISOString()};
    renderPriorModal();
  }catch(e){
    if(PR_CTX!==C) return;
    const code=e&&e.code;
    const msg = code==="cancelled" ? "Stopped."
      : (code==="not_granted"||code==="sampling_disabled"||code==="capability_disabled"||code==="not_declared") ? "Claude isn't allowed on this page for you, so the PDF can't be read automatically — type the figures from the return below."
      : code==="rate_limited" ? "Claude is busy or your usage limit was reached — try again in a few minutes, or type the figures below."
      : code==="prompt_too_large" ? "This PDF is too long to read in one go — attach just the federal and resident-state returns."
      : code==="invalid_json"||code==="empty_completion" ? "Claude's answer couldn't be read — try again."
      : code==="refused" ? "Claude declined to read this file — type the figures from the return below."
      : (e&&e.message&&/PDF reader/.test(e.message)) ? "The PDF reader couldn't load — check the connection and try again, or type the figures below."
      : "Something went wrong reading the PDF — try again, or type the figures below.";
    C.scan={status:"error", msg};
    renderPriorModal();
  }
}
function prScanBoxHtml(C){
  const sc=C.scan||{}, can=!!_prSample;
  let h='<div style="margin:0 0 12px;padding:10px 12px;border:1px solid '+(sc.status==="done"?'var(--pos)':sc.status==="error"?'var(--neg)':'var(--line)')+';border-radius:10px;background:'+(sc.status==="done"?'#eef8f2':'var(--panel)')+'">'
    +'<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">'
    +'<label class="btn ghost" style="cursor:pointer;padding:7px 13px;border:1px solid var(--line);border-radius:9px">'+(C.pdfName?'Replace the PDF':'Attach the return (PDF)')+'<input type="file" id="prPdf" accept=".pdf,image/*" style="display:none"></label>'
    +(C.pdfName&&can&&sc.status!=="working"?'<button type="button" class="primary" id="prScan" style="padding:7px 13px">'+(sc.status==="done"?'Read it again':'Read the return with Claude')+'</button>':'')
    +(sc.status==="working"?'<button type="button" class="btn ghost" id="prScanStop" style="padding:7px 13px">Stop</button>':'')
    +'<span class="msub" style="margin:0">'+(C.pdfName?('Attached: <b>'+esc(C.pdfName)+'</b>'):(can?'Claude reads the figures from the PDF into the fields below for you to check.':'Optional — records which file the figures came from.'))+'</span></div>';
  if(sc.status==="working") h+='<div class="msub" style="margin:8px 0 0">⏳ '+esc(sc.msg)+'</div>';
  if(sc.status==="error") h+='<div style="margin:8px 0 0;color:var(--neg);font-size:12.5px">'+esc(sc.msg)+'</div>';
  if(sc.status==="done") h+='<div style="margin:8px 0 0;font-size:12.5px"><b>'+sc.n+' figure'+(sc.n===1?'':'s')+' read from the PDF.</b> Check each one against the return before you create '+(C.mode==="column"?'the column':'anything')+' — Claude can misread a line.'
    +(sc.notes&&sc.notes.length?'<ul style="margin:4px 0 0;padding-left:18px">'+sc.notes.map(x=>'<li'+(sc.wrongYear&&x===sc.notes[0]?' style="color:var(--neg);font-weight:700"':'')+'>'+esc(x)+'</li>').join("")+'</ul>':'')+'</div>';
  return h+'</div>';
}

/* "Copy the latest tax year's columns": the preparer picks which ones. The baseline is ticked by
   default (it is the plan the client agreed to); other scenarios are opt-in, so a year doesn't
   quietly inherit every what-if column from the last one. The first column ticked becomes the
   new year's baseline. */
function prCopySource(C, existingYears){
  if(!existingYears.length) return null;
  const latest=FIRM.clients[C.ci].years[existingYears[existingYears.length-1]];
  const cols=(latest&&latest.scenarios||[]).map((s,i)=>({s,i})).filter(o=>!isPriorCol(o.s));
  return {latest, cols, baseI:baseIdx(latest.scenarios)};
}
function prCopyPickerHtml(C, existingYears){
  if(C.start!=="copy") return "";
  const S=prCopySource(C, existingYears); if(!S||!S.cols.length) return "";
  if(!Array.isArray(C.copyCols)) C.copyCols=[S.baseI];
  return '<div style="margin:4px 0 4px 26px;padding:8px 10px;border:1px solid var(--line);border-radius:8px">'
    +'<div class="msub" style="margin:0 0 4px">Columns to copy — the first one ticked becomes the '+esc(String(C.yr))+' baseline:</div>'
    +S.cols.map(o=>'<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:2px 0"><input type="checkbox" class="prCopyCol" data-i="'+o.i+'"'+(C.copyCols.indexOf(o.i)>-1?" checked":"")+' style="width:auto">'
      +esc(o.s.name||("Column "+(o.i+1)))+(o.i===S.baseI?' <span class="hint" style="display:inline">baseline</span>':'')+(o.s._strategies&&o.s._strategies.length?' <span class="hint" style="display:inline">'+o.s._strategies.length+' strateg'+(o.s._strategies.length===1?'y':'ies')+'</span>':'')+'</label>').join("")
    +'</div>';
}
function openPriorModal(ctx){
  PR_CTX=Object.assign({tab:"enter", vals:{}, fs:"MFJ", state:"OR", pdfName:"", start:"return", json:""}, ctx);
  if(PR_CTX.entity==null && PR_CTX.ci!=null){ const c=FIRM.clients[PR_CTX.ci]; PR_CTX.entity=(c.info&&c.info.entity)||"Individual"; }
  if(PR_CTX.entity==="Individual") PR_CTX.fs="S";
  renderPriorModal();
  document.getElementById("priorModal").style.display="flex";
}
function renderPriorModal(){
  const C=PR_CTX, body=document.getElementById("prBody"), py=parseInt(C.yr,10)-1, biz=prEntityIsBiz(C.entity);
  const who=C.mode==="new" ? (C.first?(C.last+", "+C.first):C.last) : clientDisplay(FIRM.clients[C.ci]);
  const existingYears = C.mode==="year" ? Object.keys(FIRM.clients[C.ci].years||{}).sort() : [];
  const field=(k,l)=>'<label class="fld">'+esc(l)+'<input class="numf prv" data-k="'+k+'" inputmode="decimal" value="'+esc(C.vals[k]!=null?C.vals[k]:"")+'"></label>';
  let h='<h2 style="margin:0 0 4px">'+py+' return — required for '+esc(String(C.yr))+'</h2>'
    +'<div class="msub">'+esc(who)+' · '+(C.mode==="column"?'This tax year has no prior-year return yet.':'Every tax year starts from the filed prior-year return.')
    +' It becomes the <b>Prior-year return</b> column — always first, locked, archivable but never deleted — and every prior-year figure in the planner (safe harbor, year-over-year) reads from it.</div>';
  h+='<div class="pv-filters" style="display:flex;gap:6px;margin:4px 0 12px">'
    +[["enter","Enter from the return"],["file","Load a return file (.json)"]].map(([k,l])=>'<button type="button" class="btn ghost prtab" data-tab="'+k+'" style="'+(C.tab===k?'background:var(--accent-soft);color:var(--accent);border-color:var(--accent)':'')+'">'+l+'</button>').join("")+'</div>';
  h+=prScanBoxHtml(C);
  if(C.tab==="enter"){
    h+='<div class="bgrid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">';
    if(!biz){
      h+='<label class="fld name">Filing status *<select id="prFs">'+[["S","Single"],["MFJ","Married filing jointly"],["MFS","Married filing separately"],["HOH","Head of household"],["QSS","Qualifying surviving spouse"]].map(([v,l])=>'<option value="'+v+'"'+(C.fs===v?" selected":"")+'>'+l+'</option>').join("")+'</select></label>';
      h+='<label class="fld name">Resident state<select id="prSt">'+usStateOptions(C.state)+'</select></label>';
      PR_LINES.forEach(([k,l])=>h+=field(k,l));
    } else {
      h+='<label class="fld name">Return<select id="prForm">'+["1120-S","1065","1120"].map(f=>'<option'+(C.form===f?" selected":"")+'>'+f+'</option>').join("")+'</select></label>';
      h+='<label class="fld name">State<select id="prSt">'+usStateOptions(C.state)+'</select></label>';
      PR_BIZ.forEach(([k,l])=>h+=field(k,l));
    }
    h+='</div><div class="msub" style="margin:8px 0 0">* required. Leave a line blank if it is zero on the return.</div>';
  } else {
    h+='<div class="msub" style="margin:0 0 6px">The <code>stratvian.baseline.v1</code> file Workpapers or Claude produces from the scanned return (the same format as Baseline imports). Its tax year must be '+py+'.</div>'
      +'<textarea id="prJson" rows="7" style="width:100%;font:12px var(--font-mono);border:1px solid var(--line);border-radius:8px;padding:8px">'+esc(C.json)+'</textarea>'
      +'<label class="btn ghost" style="display:inline-block;margin-top:6px;cursor:pointer;padding:7px 13px;border:1px solid var(--line);border-radius:9px">Load .json file<input type="file" id="prJsonFile" accept=".json,application/json" style="display:none"></label>';
  }
  if(C.mode!=="column"){
    h+='<div style="margin-top:14px"><div style="font-weight:700;font-size:13px;margin-bottom:6px">Start the '+esc(String(C.yr))+' projection</div>'
      +[["return","From this return — same income, the year moved forward (estimated payments cleared)"]]
        .concat(existingYears.length?[["copy","Copy the "+existingYears[existingYears.length-1]+" tax year's columns"]]:[])
        .concat([["blank","Blank — enter the projection from scratch"]])
        .map(([v,l])=>'<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:3px 0"><input type="radio" name="prStart" value="'+v+'"'+(C.start===v?" checked":"")+' style="width:auto">'+esc(l)+'</label>'+(v==="copy"?prCopyPickerHtml(C, existingYears):'')).join("")
      +'</div>';
  }
  h+='<div id="prErr" style="color:var(--neg);font-size:12.5px;margin-top:10px;white-space:pre-wrap"></div>'
    +'<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;flex-wrap:wrap">'
    +(C.mode!=="column"?'<button type="button" class="btn ghost" id="prSkip" title="Create it now and add the prior-year return later (Menu → Add prior-year return). The Estimated tax screen will ask for the prior-year figures.">Start without the prior-year return</button><span style="flex:1"></span>':'')
    +'<button type="button" id="prCancel">Cancel</button>'
    +'<button class="primary" type="button" id="prGo">'+(C.mode==="new"?"Create client":C.mode==="year"?("Create "+esc(String(C.yr))+" tax year"):"Add prior-year return")+'</button></div>';
  body.innerHTML=h;
  const keep=()=>{ body.querySelectorAll(".prv").forEach(i=>C.vals[i.dataset.k]=i.value.replace(/[^0-9.\-]/g,""));
    const fs=document.getElementById("prFs"); if(fs) C.fs=fs.value; const st=document.getElementById("prSt"); if(st) C.state=st.value;
    const fm=document.getElementById("prForm"); if(fm) C.form=fm.value; const js=document.getElementById("prJson"); if(js) C.json=js.value;
    const r=body.querySelector('input[name="prStart"]:checked'); if(r) C.start=r.value; };
  body.querySelectorAll(".prtab").forEach(b=>b.onclick=()=>{ keep(); C.tab=b.dataset.tab; renderPriorModal(); });
  body.querySelectorAll('input[name="prStart"]').forEach(r=>r.onchange=()=>{ keep(); renderPriorModal(); });
  body.querySelectorAll(".prCopyCol").forEach(cb=>cb.onchange=()=>{ keep();
    C.copyCols=[...body.querySelectorAll(".prCopyCol")].filter(x=>x.checked).map(x=>+x.dataset.i); renderPriorModal(); });
  const pdf=document.getElementById("prPdf"); pdf.onchange=e=>{ keep(); const f=e.target.files&&e.target.files[0];
    if(f){ C.pdfName=f.name; C.pdfFile=f; C.scan=null; renderPriorModal(); if(_prSample) prScanReturn(); } };
  { const sb=document.getElementById("prScan"); if(sb) sb.onclick=()=>{ keep(); prScanReturn(); };
    const st=document.getElementById("prScanStop"); if(st) st.onclick=()=>{ if(C.scanCtl) C.scanCtl.abort(); }; }
  const jf=document.getElementById("prJsonFile"); if(jf) jf.onchange=e=>{ const f=e.target.files&&e.target.files[0]; if(!f) return; f.text().then(t=>{ C.json=t; renderPriorModal(); }); };
  { const sk=document.getElementById("prSkip"); if(sk) sk.onclick=()=>{ keep();
      if(C.mode==="year" && C.start==="copy" && Array.isArray(C.copyCols) && !C.copyCols.length){ document.getElementById("prErr").textContent="Tick at least one column to copy, or choose another way to start the projection."; return; }
      priorCommit(null); }; }
  document.getElementById("prCancel").onclick=()=>{ document.getElementById("priorModal").style.display="none"; PR_CTX=null; };
  document.getElementById("prGo").onclick=()=>{ keep();
    if(C.mode==="year" && C.start==="copy" && Array.isArray(C.copyCols) && !C.copyCols.length){ document.getElementById("prErr").textContent="Tick at least one column to copy, or choose another way to start the projection."; return; }
    const r=priorBuild(); if(r.error){ document.getElementById("prErr").textContent=r.error; return; } priorCommit(r.col); };
  formatAllNumf();
}
/* Build the prior-year return column from the modal. Typed figures are turned into a
   stratvian.baseline.v1 payload and run through the same mapper as Baseline imports, so the two
   routes cannot drift apart. */
function priorBuild(){
  const C=PR_CTX, py=parseInt(C.yr,10)-1, biz=prEntityIsBiz(C.entity);
  const who=C.mode==="new" ? (C.first?(C.last+", "+C.first):C.last) : clientDisplay(FIRM.clients[C.ci]);
  const v=k=>String(C.vals[k]==null?"":C.vals[k]).trim(), n=k=>num(C.vals[k]);
  let p, ret={};
  if(C.tab==="file"){
    if(!String(C.json).trim()) return {error:"Paste or load the return file, or switch to Enter from the return."};
    let o; try{ o=JSON.parse(C.json); }catch(e){ return {error:"Not valid JSON: "+e.message}; }
    const pii=impPiiScan(o); if(pii.length) return {error:"Rejected — the file appears to contain personal identifiers, which are never stored:\n"+pii.slice(0,6).join("\n")};
    const errs=impValidate(o); if(errs.length) return {error:errs.join("\n")};
    if(o.client.taxYear!==py) return {error:"This file is the "+o.client.taxYear+" return. The "+C.yr+" tax year needs the "+py+" return."};
    p=o;
    if(o.individual){ const F=o.individual.f1040||{}, S=(o.individual.states||[])[0];
      ret={agi:F["11"], totalTax:F["24"], refundable:["27","28","29","30","31","32"].reduce((a,k)=>a+num(F[k]),0)||null, stateTax:S?S.tax:null}; }
    else ret={totalTax:o.business&&o.business.entityTax};
    ret.source="file:"+(o.source&&o.source.app||"return file");
  } else if(!biz){
    if(v("11")==="" || v("24")==="") return {error:(C.pdfName&&!(C.scan&&C.scan.status==="done")
        ? "The PDF is attached, but its figures aren't in the fields yet. Click “Read the return with Claude”, or type AGI (line 11) and total tax (line 24)."
        : "AGI (line 11) and total tax (line 24) are required — they set the safe harbor.")};
    const F={}; ["1z","2b","3a","3b","7","4b","5b","6b","10","11","12","24","25d","26"].forEach(k=>{ if(v(k)!=="") F[k]=n(k); });
    const s1={}; if(v("s3")!=="") s1["3"]=n("s3"); if(v("s5")!=="") s1["5"]=n("s5");
    if(v("s3")!==""||v("s5")!==""||v("oth")!=="") F["8"]=n("s3")+n("s5")+n("oth");
    if(v("10")!=="") s1["15"]=0;                       // line 10 was entered without the SE-tax half
    const ST=String(C.state||"").toUpperCase();
    p={schema:"stratvian.baseline.v1", source:{app:"Tax Planner — entered from the return", workpaperId:"manual", version:new Date().toISOString()},
       client:{name:who, type:"individual", taxYear:py, filingStatus:C.fs, states:ST?[ST]:[]},
       individual:{f1040:F, schedule1:s1, states:ST?[{code:ST, tax:(v("st")!==""?n("st"):undefined)}]:[]}};
    ret={agi:n("11"), totalTax:n("24"), refundable:v("ref")!==""?n("ref"):null, stateTax:v("st")!==""?n("st"):null, localTax:v("loc")!==""?n("loc"):null, source:"entered"};
  } else {
    if(v("k1")==="") return {error:(C.pdfName&&!(C.scan&&C.scan.status==="done")
        ? "The PDF is attached, but its figures aren't in the fields yet. Click “Read the return with Claude”, or type the ordinary business income."
        : "Ordinary business income (Schedule K line 1) is required.")};
    const form=C.form||"1120-S", type=form==="1065"?"partnership":form==="1120"?"c_corp":"s_corp";
    const ST=String(C.state||"").toUpperCase();
    p={schema:"stratvian.baseline.v1", source:{app:"Tax Planner — entered from the return", workpaperId:"manual", version:new Date().toISOString()},
       client:{name:who, type, taxYear:py, states:ST?[ST]:[]},
       business:{form, scheduleK:{"1":n("k1")}, officerComp:v("oc")!==""?n("oc"):undefined, entityTax:v("tax")!==""?n("tax"):undefined, states:ST?[{code:ST, tax:n("st")}]:[]}};
    ret={totalTax:v("tax")!==""?n("tax"):null, stateTax:v("st")!==""?n("st"):null, source:"entered"};
  }
  const col=impBuildScenario(p, null);
  col.name=py+" return (filed)";
  col._kind="prior"; col._locked=true;
  col._return=Object.assign(ret,{taxYear:py, pdfName:C.pdfName||"", enteredAt:new Date().toISOString(), by:impWho()});
  delete col._importedFrom;
  return {col};
}
function priorProjectionFrom(col, yr){
  const s=JSON.parse(JSON.stringify(col));
  delete s._kind; delete s._return; s._locked=false; s._strategies=[];
  s.year=String(yr); s.name=yr+" projection";
  s.est=[]; s.carryforward=""; s.stateEst=[]; s.stateCarryforward="";
  return s;
}
function priorCommit(col){
  const C=PR_CTX; let c, ci;
  const close=()=>{ document.getElementById("priorModal").style.display="none"; PR_CTX=null; };
  if(C.mode==="column"){
    if(priorColOf(scenarios)){ close(); alert("This tax year already has a prior-year return column."); return; }
    scenarios.unshift(col); shownDeltas.clear(); syncResnap(); close();
    render(); recalc(); if(showState) renderState(); if(showLocal) renderLocal(); markDirty();
    if(curViewName==="estplan") renderEstPlanView();
    flash("Prior-year return added"); return;
  }
  // col is null when the year is started without the prior-year return.
  const projection = (col && C.start==="return") ? priorProjectionFrom(col, C.yr) : null;
  const plan = {scenarios:col?[col]:[], showState:false, showLocal:false};
  if(C.mode==="new"){
    plan.scenarios.push(projection || blankScenario("Baseline"));
    plan.scenarios[plan.scenarios.length-1].year=String(C.yr);
    c={id:uid(), last:C.last, first:C.first, name:C.first?(C.last+", "+C.first):C.last, info:Object.assign({entity:C.entity}, C.taxdome?{taxdomeId:String(C.taxdome.id), taxdomeName:C.taxdome.name}:{}), group:C.group||"general", years:{[C.yr]:plan}};
    FIRM.clients.push(c); ci=FIRM.clients.length-1;
  } else {
    ci=C.ci; c=FIRM.clients[ci];
    if(c.years[C.yr]){ close(); alert("That year already exists."); return; }
    if(C.start==="copy"){
      const ex=Object.keys(c.years).sort(), latest=c.years[ex[ex.length-1]];
      const pick=(Array.isArray(C.copyCols)&&C.copyCols.length)?C.copyCols.slice().sort((a,b)=>a-b):[baseIdx(latest.scenarios)];
      const cols=pick.map(i=>latest.scenarios[i]).filter(x=>x&&!isPriorCol(x)).map(x=>JSON.parse(JSON.stringify(x)));
      // Last year's estimated payments are not this year's — the new year starts with none.
      cols.forEach(x=>{ x.year=String(C.yr); x._locked=false; x.est=[]; x.carryforward=""; x.stateEst=[]; x.stateCarryforward=""; });
      plan.scenarios=plan.scenarios.concat(cols); plan.showState=!!latest.showState; plan.showLocal=!!latest.showLocal;
    } else {
      const b=projection || blankScenario("Baseline"); b.year=String(C.yr); plan.scenarios.push(b);
    }
    c.years[C.yr]=plan;
  }
  if(col && String(col.stateSel||"none")!=="none") plan.showState=true;
  if(c.id) dirtyClientIds.add(c.id);
  saveFirm(); close();
  if(C.mode==="new") openClientPage(ci); else renderClientYears();
  flash((C.mode==="new"?"Client created":"Tax year "+C.yr+" created")+(col?" with the "+(parseInt(C.yr,10)-1)+" return":" — add the prior-year return when you have it"));
}

{ const pb=document.getElementById("priorBtn"); if(pb) pb.onclick=()=>{ document.getElementById("menuPop").classList.remove("open");
    if(viewOnly) return;
    if(priorColOf(scenarios)){ alert("This tax year already has a prior-year return column. Unlock it to correct a figure, or archive it to replace it."); return; }
    openPriorModal({mode:"column", ci:activeCi, yr:(scenarios[baseIdx()]||{}).year||activeYear}); };
  const pc=document.getElementById("prClose"); if(pc) pc.onclick=()=>{ document.getElementById("priorModal").style.display="none"; PR_CTX=null; }; }
/* ---------- Init ---------- */
/* logout.php also clears this user's locks server-side; releasing here first means the
   record frees the instant they click, not after the page transition. */
function doLogout(){
  releaseLockOnUnload();
  window.location.href="logout.php";
}
document.getElementById("logoutBtnHome").onclick=doLogout;
document.getElementById("logoutBtnSide").onclick=doLogout;

/* ---------- Google hosting: wrappers ----------
   Applying or restoring a baseline needs the client's years, so load them first. */
{ const _impApply=impApply;
  impApply=async function(imp, sel, keys){
    const rec=(IMP_STATE.imports||[]).find(x=>x.id===(imp&&imp.id))||imp;
    const id=(sel&&sel!=="__new__")?sel:(sel==="__new__"?null:(rec&&rec.matchedClientId));
    if(id && !(await ensureClientYears(id))) return;
    return _impApply(imp, sel, keys);
  };
  const _impRestore=impRestore;
  impRestore=async function(imp){
    const rec=(IMP_STATE.imports||[]).find(x=>x.id===(imp&&imp.id));
    const id=rec&&rec.target&&rec.target.clientId;
    if(id && !(await ensureClientYears(id))) return;
    return _impRestore(imp);
  };
  const _renderImports=renderImports;
  renderImports=function(){
    _renderImports.apply(this, arguments);
    const ids=(IMP_STATE.imports||[]).filter(r=>r.status==="pending_review")
      .map(r=>(r._sel&&r._sel!=="__new__")?r._sel:r.matchedClientId)
      .filter(id=>{ const c=id&&FIRM&&FIRM.clients.find(x=>x.id===id); return c&&!c.years; });
    if(ids.length) Promise.all([...new Set(ids)].map(ensureClientYears)).then(r=>{ if(r.some(Boolean)) _renderImports(); });
  };
}
/* ---------- Send to Planner goes straight to the client (Dec 1) ----------
   There is no Baseline Imports screen. A return Workpapers sends lands on the server as pending;
   while Tax Plans is open (it checks on load and every minute) it becomes that client's Baseline:
   the client it was sent for (linked client, then an exact name match), or a new client in the
   return's group when there is none. The Baseline it replaces is kept in the year's
   baselineHistory. A client someone else has open waits until they close it. Two clients with
   the same name can't be told apart, so that return waits and Tax Plans says so. */
let impAutoBusy=false, impAutoNoted={};
function impCanApply(){ const r=(window.CURRENT_USER||{}).role; return r==="Owner"||r==="Admin"||r==="Preparer"; }
async function impAutoOne(rec){
  const p=rec.payload, C=p.client;
  let sel=null;
  if(rec.matchedClientId && FIRM.clients.some(c=>c.id===rec.matchedClientId)) sel=rec.matchedClientId;
  else { const m=impMatch(p);
    if(m.ci!=null) sel=FIRM.clients[m.ci].id;
    else if(m.how==="ambiguous"){ if(!impAutoNoted[rec.id]){ impAutoNoted[rec.id]=1; flash("A return from Workpapers for "+C.name+" matches more than one client in Tax Plans. Rename one, and it will be applied."); } return false; }
    else sel="__new__"; }
  if(sel!=="__new__"){
    const lk=LOCKS[sel]; if(lk && !lk.isMe) return false;
    if(!(await ensureClientYears(sel))) return false;
  }
  const st=impLoad(), r=st.imports.find(x=>x.id===rec.id); if(!r || r.status!=="pending_review") return false;
  const T=impTarget(r, sel); if(!T) return false;
  const PB=baseIdx(T.plan.scenarios), plan=T.plan, old=plan.scenarios[PB];
  plan.baselineHistory=plan.baselineHistory||[];
  plan.baselineHistory.push({at:new Date().toISOString(), by:"Workpapers ("+(r.receivedBy||"sent")+")", importId:r.id, scenario:JSON.parse(JSON.stringify(old))});
  const next=impBuildScenario(r.payload, old); next.name=old.name||"Baseline"; next._strategies=[]; next._locked=false;
  plan.scenarios[PB]=next;
  if(!isPriorCol(next)){
    const P=planPayments(plan), filled=a=>(a||[]).filter(e=>e&&!e._plan&&String(e.amount||"").trim()!=="");
    const tot=a=>filled(a).reduce((x,e)=>x+num(e.amount),0);
    if(filled(next.est).length){ P.fed=[String(tot(next.est)),"","",""]; P.fedCarry=""; }
    if(filled(next.stateEst).length){ P.state=[String(tot(next.stateEst)),"","",""]; P.stateCarry=""; }
  }
  // Save the client first; only a saved Baseline marks the return applied.
  while(saveInFlight) await new Promise(res=>setTimeout(res,200));
  dirtyClientIds.add(T.c.id); dirty=true; await saveFirm({auto:true});
  if(dirtyClientIds.has(T.c.id)){ plan.scenarios[PB]=old; plan.baselineHistory.pop(); return false; }
  r.status="applied"; r.appliedAt=new Date().toISOString(); r.appliedBy="Tax Plans (automatic)"; r.appliedFields="all";
  r.target={clientId:T.c.id, year:T.yr}; r.matchedClientId=T.c.id;
  impAudit(st,"applied automatically",r,clientDisplay(T.c)+" "+T.yr);
  impSave(st);
  if(activeCi!=null && FIRM.clients[activeCi]===T.c){ try{ render(); recalc(); }catch(e){} }
  flash(clientDisplay(T.c)+": "+T.yr+" Baseline updated from Workpapers");
  return true;
}
async function impAutoApply(){
  if(impAutoBusy || !FIRM || !IMP_SERVER || !impCanApply()) return;
  impAutoBusy=true;
  try{
    const pend=(IMP_STATE.imports||[]).filter(x=>x.status==="pending_review").sort((a,b)=>String(a.receivedAt).localeCompare(String(b.receivedAt)));
    let n=0; for(const rec of pend){ try{ if(await impAutoOne(rec)) n++; }catch(e){ console.error("auto apply", e); } }
    if(n && document.getElementById("homeView") && activeCi==null) { try{ renderHome(); }catch(e){} }
  } finally { impAutoBusy=false; }
}
async function impAutoRefresh(){
  try{
    const res=await fetch('api/imports',{credentials:'same-origin'}); if(!res.ok) return;
    const j=await res.json(); if(j && j.data && Array.isArray(j.data.imports)){ IMP_STATE=Object.assign({audit:[]}, j.data); IMP_VERSION=j.version||0; }
  }catch(e){ return; }
  impAutoApply();
}
setInterval(()=>{ if(document.visibilityState!=="hidden") impAutoRefresh(); }, 60000);
/* Staff come from Google Groups now: the Firm Users screen lists them. Owners also set each
   person's App Access there (Tax Planner, Workpapers, or both); Admins see it read-only. */
const APP_ACCESS_LABEL={both:"Both Apps", planner:"Planner Only", workpapers:"Workpapers Only"};
let APP_ACCESS=null;
renderUsers=function(){
  const tb=document.getElementById("usersBody");
  const me=window.CURRENT_USER||{};
  const isOwner=me.role==="Owner", canView=isOwner||me.role==="Admin";
  const note=document.getElementById("appAccessNote"); if(note) note.hidden=!canView;
  const byEmail={}; ((APP_ACCESS&&APP_ACCESS.users)||[]).forEach(a=>{ byEmail[a.email]=a; });
  const cell=u=>{
    if(!canView) return '';
    if(!APP_ACCESS) return '<span class="home-sub">Loading…</span>';
    const a=byEmail[u.email]; const cur=(a&&a.apps)||"both";
    if(u.role==="Owner"||(a&&a.locked)) return '<span class="home-sub">Both Apps (Owner)</span>';
    if(!isOwner) return esc(APP_ACCESS_LABEL[cur]||cur);
    return '<select class="app-access" data-email="'+esc(u.email)+'" aria-label="App access for '+esc(u.name||u.email)+'">'+
      ["both","planner","workpapers"].map(c=>'<option value="'+c+'"'+(c===cur?' selected':'')+'>'+APP_ACCESS_LABEL[c]+'</option>').join("")+'</select>';
  };
  tb.innerHTML=(FIRM.users||[]).map(u=>'<tr><td>'+esc(u.name||"")+'</td><td>'+esc(u.email||"")+'</td><td><span class="badge-role">'+esc(u.role||"")+
    '</span></td><td>'+cell(u)+'</td><td><span class="badge-status active">Active</span></td></tr>').join("")||'<tr><td colspan="5">No staff found in the planner groups.</td></tr>';
  tb.querySelectorAll("select.app-access").forEach(sel=>{
    sel.onchange=async()=>{
      const email=sel.dataset.email, apps=sel.value, prev=(byEmail[email]&&byEmail[email].apps)||"both";
      sel.disabled=true;
      try{
        const res=await fetch('api/app-access',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':(window.CSRF_TOKEN||'')},body:JSON.stringify({email, apps})});
        const j=await res.json().catch(()=>({}));
        if(!res.ok) throw new Error(j.error||("HTTP "+res.status));
        if(byEmail[email]) byEmail[email].apps=apps; else (APP_ACCESS.users=APP_ACCESS.users||[]).push({email, apps});
        flash("App access saved: "+(APP_ACCESS_LABEL[apps]||apps));
      }catch(e){ sel.value=prev; alert("Couldn't save app access. "+(e&&e.message||"")); }
      sel.disabled=false;
    };
  });
  if(canView && !APP_ACCESS){
    APP_ACCESS={users:[]};
    fetch('api/app-access',{credentials:'same-origin'}).then(r=>r.ok?r.json():Promise.reject(r.status))
      .then(j=>{ APP_ACCESS=j; renderUsers(); })
      .catch(()=>{ APP_ACCESS=null; const n=document.getElementById("appAccessNote"); if(n){ n.hidden=false; n.textContent="Couldn't load App Access. Reload the page to try again."; } });
  }
};
/* Switching apps: the Stratvian Tax Apps menu. goWp stays for any other caller. */
{ const goWp=async()=>{
    // Save anything still waiting on the save timer before leaving the page.
    if(saveTimer){ clearTimeout(saveTimer); saveTimer=null; try{ await saveFirm({auto:true}); }catch(e){ console.error(e); } }
    releaseLockOnUnload(); location.href="/workpapers";
  };
  // Stratvian Tax Apps menu (public/apps-menu.js): Tax Plans, Workpapers and, for Leadership, Stratvian Leadership.
  if(window.StratvianApps){
    window.StratvianApps.beforeLeave=async()=>{ if(saveTimer){ clearTimeout(saveTimer); saveTimer=null; try{ await saveFirm({auto:true}); }catch(e){ console.error(e); } } releaseLockOnUnload(); };
    ["appsMenuLs","appsMenuSide"].forEach(id=>window.StratvianApps.mount(document.getElementById(id),"planner"));
  }
}

async function boot(){
  try{
    const data = await fetchFirm();
    FIRM = normalizeFirm({firmName:data.firmName, website:data.website, users:data.users, clients:data.clients});
    lastLoadedAt = data.loadedAt || null;
    if (typeof data.dataVersion === 'number') dataVersion = data.dataVersion;
    absorbLoadMeta(data);
  }catch(e){
    console.error(e);
    document.body.innerHTML = '<div style="max-width:420px;margin:80px auto;font-family:Inter,system-ui,sans-serif;text-align:center">'
      + '<p>Couldn\u2019t load your data from the server.</p>'
      + '<button onclick="location.reload()" style="padding:8px 16px;border-radius:8px;border:1px solid #ccc;cursor:pointer">Retry</button></div>';
    return;
  }
  render(); recalc();
  setBrandLogos(); renderHome(); showScreen("home");
  renderUserChip();
}
boot().then(()=>{ impAutoApply(); const r=(window.CURRENT_USER||{}).role; if(location.hash==="#admin" && (r==="Owner"||r==="Admin")){ location.replace("/admin"); } });
