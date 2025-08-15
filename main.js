
// ===== CONFIG =====
const WEBHOOKS = {
  contracts: "YOUR_CONTRACTS_WEBHOOK_URL",
  operators: "YOUR_OPERATORS_WEBHOOK_URL",
  sales: "YOUR_SALES_WEBHOOK_URL",
  contact: "YOUR_CONTACT_WEBHOOK_URL"
};

// Base prices per mission (tune as needed)
const BASE = {
  "Escort": 900,
  "Recon": 800,
  "Raid/Sabotage": 1200,
  "Rescue/Extraction": 1400,
  "Custom": 1000
};

const RISK = { Low:1.0, Medium:1.25, High:1.5, Ultra:2.0 };

function clamp(v,min,max){ return Math.max(min, Math.min(max, v)); }

function computeTotal(mission, risk, ops, days){
  const base = BASE[mission] || 1000;
  const r = RISK[risk] || 1.0;
  ops = clamp(parseInt(ops||1,10), 1, 4);
  days = clamp(parseInt(days||1,10), 1, 3);
  const opFactor = 1 + 0.10 * (ops - 1);
  const dayFactor = 1 + 0.25 * (days - 1);
  const total = Math.round(base * r * opFactor * dayFactor);
  return { total, ops, days };
}

function splitPayout(total, hasRep, ops){
  const pat = Math.round(total * 0.20);
  const over = Math.round(total * 0.05);
  const comp = Math.round(total * 0.05);
  const rep = hasRep ? Math.round(total * 0.10) : 0;
  const pool = total - (pat + over + comp + rep);
  const perOp = Math.floor(pool / ops);
  return { pat, over, comp, rep, pool, perOp };
}

function money(n){ return `${n.toLocaleString()} caps`; }

function updateEstimator(){
  const f = document.querySelector("#contractForm");
  if(!f) return;
  const mission = f.mission.value;
  const risk = f.risk.value;
  const ops = f.operators.value;
  const days = f.days.value;
  const hasRep = (f.hasRep.value === "Yes") && f.repPsn.value.trim().length>0;

  const { total, ops:clampedOps, days:clampedDays } = computeTotal(mission, risk, ops, days);
  f.operators.value = clampedOps;
  f.days.value = clampedDays;

  const dep = Math.ceil(total * 0.5);
  const s = splitPayout(total, hasRep, clampedOps);

  const map = {
    estTotal: money(total),
    estDeposit: money(dep),
    estPat: money(s.pat),
    estOver: money(s.over),
    estComp: money(s.comp),
    estRep: money(s.rep),
    estOps: money(s.pool),
    estPerOp: money(s.perOp)
  };
  Object.entries(map).forEach(([id,val])=>{
    const el = document.getElementById(id);
    if(el) el.textContent = val;
  });

  // store on form dataset for submission payload
  f.dataset.total = total;
  f.dataset.deposit = dep;
  f.dataset.perop = s.perOp;
  f.dataset.pat = s.pat;
  f.dataset.over = s.over;
  f.dataset.comp = s.comp;
  f.dataset.rep = s.rep;
  f.dataset.pool = s.pool;
}

function bindContracts(){
  const f = document.getElementById("contractForm");
  if(!f) return;
  const repWrap = document.getElementById("repPsnWrap");
  const repSelect = document.getElementById("hasRep");
  function toggleRep(){ repWrap.style.display = (repSelect.value==="Yes") ? "block" : "none"; updateEstimator(); }
  ["change","input"].forEach(evt=>{
    f.addEventListener(evt, updateEstimator);
    repSelect.addEventListener(evt, toggleRep);
  });
  toggleRep(); updateEstimator();

  f.addEventListener("submit", async (e)=>{
    e.preventDefault();
    // Require rep PSN if rep involved
    if(repSelect.value==="Yes" && !f.repPsn.value.trim()){
      alert("Please enter the Sales Rep PSN.");
      return;
    }
    // Post to Discord
    const payload = buildContractPayload(f);
    await postWebhook(WEBHOOKS.contracts, payload);
    window.location.href = "confirm-contract.html";
  });
}

function buildContractPayload(f){
  const hasRep = (f.hasRep.value==="Yes") && f.repPsn.value.trim().length>0;
  const id = `VULT-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${Math.floor(Math.random()*900+100)}`;
  const fields = [
    field("Contract ID", id),
    field("Client PSN", f.psn.value, true),
    field("Discord", f.discord.value, true),
    field("Mission Type", f.mission.value, true),
    field("Risk", f.risk.value, true),
    field("Operators", f.operators.value, true),
    field("Duration", `${f.days.value} day(s)`, true),
    field("Sales Rep", hasRep ? f.repPsn.value : "None", true),
    field("Total Cost", money(+f.dataset.total)),
    field("Deposit (50%)", money(+f.dataset.deposit)),
    field("Payout Split (caps)",
      `Patriarch 20%: ${money(+f.dataset.pat)}\n`+
      `Overseer 5%: ${money(+f.dataset.over)}\n`+
      `Company 5%: ${money(+f.dataset.comp)}\n`+
      `Sales Rep 10%: ${money(+f.dataset.rep)}\n`+
      `Operators Pool: ${money(+f.dataset.pool)}\n`+
      `Per-Operator: ${money(+f.dataset.perop)}`
    ),
    field("Notes", f.notes.value || "(none)"),
    field("Agreed to T&C", "✅")
  ];
  return embed("Vultures Contracts", "New Contract Request", 15132160, fields, "Auto-routed to Contract Overseer → Patriarch");
}

function bindSimpleForm(id, kind){
  const f = document.getElementById(id);
  if(!f) return;
  f.addEventListener("submit", async (e)=>{
    e.preventDefault();
    const payload = buildSimplePayload(f, kind);
    const url = WEBHOOKS[kind];
    await postWebhook(url, payload);
    if(kind==="operators") window.location.href = "confirm-operator.html";
    if(kind==="sales") window.location.href = "confirm-sales.html";
    if(kind==="contact") { alert("Message sent. Thank you."); f.reset(); }
  });
}

function buildSimplePayload(f, kind){
  const title = kind==="operators" ? "New Operator Application" :
                kind==="sales" ? "New Sales Rep Application" : "New Message";
  const color = kind==="operators" ? 6711039 : kind==="sales" ? 16753920 : 4144959;
  const fields = [];
  if(kind==="contact"){
    fields.push(field("From (PSN)", f.psn.value, true));
    fields.push(field("Discord", f.discord.value, true));
    fields.push(field("Subject", f.subject.value));
    fields.push(field("Message", f.message.value));
  }else{
    fields.push(field("Applicant PSN", f.psn.value, true));
    fields.push(field("Discord", f.discord.value, true));
    fields.push(field(kind==="sales" ? "Why join sales?" : "Why join?", f.why.value || "(none)"));
    fields.push(field("18+", f.age18.value || "—", true));
    fields.push(field("Mic", f.mic.value || "—", true));
    const agreements = [];
    for(const el of f.querySelectorAll("input[type=checkbox]")){
      if(el.checked) agreements.push(el.name);
    }
    fields.push(field("Agreements", (agreements.length? "All ✅" : "Missing ❌")));
  }
  return embed(kind==="contact" ? "Vultures Contact" : "Vultures Recruiting", title, color, fields);
}

// Helpers
function field(name, value, inline=false){ return { name, value: String(value||"—"), inline }; }
function embed(username, title, color, fields, foot=""){
  return {
    username,
    embeds: [{
      title, color, fields,
      footer: foot ? { text: foot } : undefined
    }]
  };
}

async function postWebhook(url, payload){
  if(!url || url.includes("YOUR_")){
    console.warn("Webhook URL missing. Replace placeholders to enable Discord delivery.", payload);
    return;
  }
  await fetch(url, { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify(payload) });
}

// Init
document.addEventListener("DOMContentLoaded", ()=>{
  bindContracts();
  bindSimpleForm("opForm","operators");
  bindSimpleForm("salesForm","sales");
  bindSimpleForm("contactForm","contact");
  updateEstimator();
});
