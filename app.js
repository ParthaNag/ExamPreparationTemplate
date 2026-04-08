// ── Template globals — populated from config.json at runtime ─────────────────
let APP_VERSION = '1';
let CFG = null;           // full config object
let DOMAINS = [];         // [{name, weight, color}, ...]
let SC = [];              // [{n, c, num, doms, desc}, ...]  (scenarios)
let SRC = {};             // {CODE: 'Label', ...}            (source abbreviations)
let CARDS = [];           // [{d, q, a}, ...]                (flashcards, from flashcards.json)
let LS_PFX = 'study_';   // localStorage key prefix (set from config)
// SRC, SC, and CARDS are populated asynchronously by initApp() from config.json / flashcards.json

let Q = [];

// ── Quiz / UI state globals ───────────────────────────────────────────────────
let quizQs=[],quizAns={},quizDone=false,timerInt=null,timerSecs=0,quizSource='all';
let flaggedIds=new Set(); // bank question flagging


// ── Intelligence Dashboard ────────────────────────────────────────────────────
function renderIntelDashboard(){
  const el=document.getElementById('intel-body');
  if(!el)return;
  const history=lsGetHistory();
  const totalQ=Q.length;

  // ── Coverage stats (available even without quiz history) ──
  const attempted=Q.map((_,i)=>({i,s:qStats[i]})).filter(x=>x.s.c+x.s.w>0);
  const freshQs=Q.map((_,i)=>({i,s:qStats[i]})).filter(x=>x.s.c+x.s.w===0);
  const totalAttempted=attempted.length;
  const totalFresh=freshQs.length;
  const coverage=Math.round(totalAttempted/totalQ*100);

  // per-domain coverage
  const domCov=DOMAINS.map((_,di)=>{
    const total=Q.filter(q=>q.d===di).length;
    const att=Q.map((q,i)=>({q,i})).filter(({q,i})=>q.d===di&&(qStats[i].c+qStats[i].w>0)).length;
    return{total,att,fresh:total-att};
  });

  // Coverage bar HTML
  const attPct=coverage;
  const freshPct=100-coverage;
  const domCovRows=DOMAINS.map((dom,di)=>{
    const {total,att}=domCov[di];
    const p=total?Math.round(att/total*100):0;
    const fp=100-p;
    return`<div class="intel-dcov-row">
      <div class="intel-dcov-label" style="color:${dom.color}">D${di+1}</div>
      <div style="flex:1">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:2px">
          <span style="font-size:.7rem;color:var(--text)">${dom.name.split(' ')[0]}</span>
          <span style="font-family:'JetBrains Mono',monospace;font-size:.58rem;color:var(--muted)">${att}/${total}</span>
        </div>
        <div class="intel-dcov-track">
          <div class="intel-dcov-att" style="width:${p}%"></div>
          <div class="intel-dcov-fresh" style="width:${fp}%"></div>
        </div>
      </div>
      <div class="intel-dcov-pct">${p}%</div>
    </div>`;
  }).join('');

  const covBlock=`
    <div class="intel-cov-row">
      <div class="intel-cov-header">
        <div class="intel-cov-title">Question Coverage</div>
        <div class="intel-cov-nums">
          <div class="intel-cov-num">
            <div class="intel-cov-val" style="color:#16a34a">${totalAttempted}</div>
            <div class="intel-cov-lbl">Attempted</div>
          </div>
          <div class="intel-cov-num">
            <div class="intel-cov-val" style="color:#6366f1">${totalFresh}</div>
            <div class="intel-cov-lbl">Fresh / Unseen</div>
          </div>
          <div class="intel-cov-num">
            <div class="intel-cov-val" style="color:var(--text)">${totalQ}</div>
            <div class="intel-cov-lbl">Total Bank</div>
          </div>
        </div>
        ${totalFresh>0?`<button class="btnpri" style="font-size:.7rem;padding:6px 14px" onclick="launchFreshQuiz()">✨ Quiz Fresh Only</button>`:`<span style="font-family:'JetBrains Mono',monospace;font-size:.68rem;color:var(--acc3);font-weight:700">🏆 All questions attempted!</span>`}
      </div>
      <div class="intel-cov-bar-wrap">
        <div class="intel-cov-seg-att" style="width:${attPct}%"></div>
        <div class="intel-cov-seg-fresh" style="width:${freshPct}%"></div>
      </div>
      <div class="intel-cov-bar-legend">
        <div class="intel-cov-leg-item"><div class="intel-cov-leg-dot" style="background:#16a34a"></div>${coverage}% attempted (${totalAttempted} of ${totalQ})</div>
        <div class="intel-cov-leg-item"><div class="intel-cov-leg-dot" style="background:#6366f1"></div>${100-coverage}% fresh / unseen (${totalFresh})</div>
      </div>
      <div style="margin-top:.8rem">${domCovRows}</div>
    </div>`;

  // If no history yet, show coverage only
  if(!history.length){
    el.innerHTML=`
      <div class="intel-nodata" style="padding:.5rem 0 .8rem"><strong>No quiz data yet</strong>Complete your first quiz to unlock full readiness analytics.</div>
      ${covBlock}`;
    return;
  }

  // ── Readiness score ──
  const attemptedStats=Q.map((q,i)=>({...qStats[i],d:q.d})).filter(s=>s.c+s.w>0);
  const cumAcc=attemptedStats.length?Math.round(attemptedStats.reduce((a,s)=>a+s.c/(s.c+s.w),0)/attemptedStats.length*100):0;
  const recentH=history.slice(0,3);
  const recentAvg=recentH.length?Math.round(recentH.reduce((a,e)=>a+e.pct,0)/recentH.length):0;
  const rw=(CFG&&CFG.readiness&&CFG.readiness.weights)||{cumulative:0.55,recent:0.30,coverage:0.15};
  const rawReady=Math.round(cumAcc*rw.cumulative+recentAvg*rw.recent+coverage*rw.coverage);
  const readiness=Math.min(rawReady,99);

  let verdictText,verdictBg,verdictColor,readFill;
  const verdicts=(CFG&&CFG.readiness&&CFG.readiness.verdicts)||[
    {min:85,label:'EXAM READY'},{min:70,label:'NEARLY THERE'},
    {min:50,label:'IN PROGRESS'},{min:0,label:'EARLY STAGE'}
  ];
  const verdictColors=['#16a34a','#d97706','#ea580c','#dc2626'];
  const verdictBgs=['rgba(22,163,74,.12)','rgba(217,119,6,.12)','rgba(234,88,12,.12)','rgba(220,38,38,.1)'];
  const vIdx=verdicts.findIndex((v,i)=>readiness>=(v.min));
  const vi=vIdx>=0?vIdx:verdicts.length-1;
  verdictText=(vi===0?'🟢 ':vi===1?'🟡 ':vi===2?'🟠 ':'🔴 ')+verdicts[vi].label;
  verdictBg=verdictBgs[Math.min(vi,3)];verdictColor=verdictColors[Math.min(vi,3)];readFill=verdictColors[Math.min(vi,3)];

  // ── Per-domain accuracy ──
  const domStats=DOMAINS.map((_,di)=>{
    const qs=Q.map((q,i)=>({...qStats[i],d:q.d})).filter(s=>s.d===di&&s.c+s.w>0);
    const acc=qs.length?Math.round(qs.reduce((a,s)=>a+s.c/(s.c+s.w),0)/qs.length*100):null;
    const total=qs.reduce((a,s)=>a+s.c+s.w,0);
    return{acc,total,n:qs.length};
  });

  // ── Trend sparkline ──
  const spark=[...history].reverse();

  // ── Weakest questions ──
  const weakQs=Q.map((q,i)=>({q,i,c:qStats[i].c,w:qStats[i].w,d:q.d}))
    .filter(x=>x.c+x.w>=2)
    .sort((a,b)=>(a.c/(a.c+a.w))-(b.c/(b.c+b.w)))
    .slice(0,5);

  // ── Recommendations ──
  const recs=[];
  const neverDoms=DOMAINS.map((d,i)=>({d,i})).filter(({i})=>domStats[i].acc===null);
  if(neverDoms.length) recs.push({icon:'⚠️',title:`Uncharted: ${neverDoms.map(x=>'D'+(x.i+1)).join(', ')}`,sub:'No questions attempted from these domains yet.'});
  const weakDoms=DOMAINS.map((d,i)=>({d,i})).filter(({i})=>domStats[i].acc!==null&&domStats[i].acc<65).sort((a,b)=>domStats[a.i].acc-domStats[b.i].acc);
  weakDoms.forEach(({d,i})=>recs.push({icon:'🎯',title:`D${i+1} needs focus — ${domStats[i].acc}% accuracy`,sub:d.name+' · '+d.weight+' of exam'}));
  if(totalFresh>50) recs.push({icon:'✨',title:`${totalFresh} unseen questions remaining`,sub:'Use "✨ Quiz Fresh Only" to ensure full bank coverage.'});
  if(coverage<60) recs.push({icon:'📚',title:`Only ${coverage}% of the bank attempted`,sub:'Broaden coverage — diverse exposure is key to exam readiness.'});
  if(spark.length>=3){const l=[spark[spark.length-3],spark[spark.length-2],spark[spark.length-1]];if(l[2].pct<l[0].pct-8)recs.push({icon:'📉',title:`Score trending down (${l[0].pct}% → ${l[2].pct}%)`,sub:'Review recent mistakes and revisit explanations before next attempt.'});}
  if(readiness>=72&&readiness<85) recs.push({icon:'🚀',title:'You\'re passing — now aim for 90%+',sub:'Target weak domains above and retry incorrect questions to push higher.'});
  if(!recs.length) recs.push({icon:'🏆',title:'Strong performance across the board!',sub:'Keep up your practice cadence and aim for consistent 90%+ scores.'});

  // ── Render ──
  const domBars=DOMAINS.map((dom,di)=>{
    const s=domStats[di];
    const pct=s.acc!==null?s.acc:0;
    const barColor=pct>=80?'#16a34a':pct>=65?'#d97706':'#dc2626';
    return`<div class="intel-dbar-row">
      <div class="intel-dbar-name" style="color:${dom.color}">D${di+1}</div>
      <div style="flex:1">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:3px">
          <span style="font-size:.72rem;color:var(--text);font-weight:600">${dom.name.split(' ')[0]}</span>
          <span style="font-family:'JetBrains Mono',monospace;font-size:.58rem;color:var(--muted)">${dom.weight}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <div class="intel-dbar-track"><div class="intel-dbar-fill" style="width:${pct}%;background:${barColor}"></div></div>
          <span class="intel-dbar-pct" style="color:${barColor}">${s.acc!==null?pct+'%':'—'}</span>
          <span class="intel-dbar-qs">${s.n?s.total+'att':'0 att'}</span>
        </div>
      </div>
    </div>`;
  }).join('');

  const maxPct=spark.length?Math.max(...spark.map(e=>e.pct),1):100;
  const sparkBars=spark.map((e,si)=>{
    const h=Math.max(6,Math.round(e.pct/maxPct*100));
    const _ps=(CFG&&CFG.exam&&CFG.exam.pass_score)||65;
    const col=e.pct>=_ps?'#16a34a':e.pct>=(_ps*0.77)?'#d97706':'#dc2626';
    return`<div class="intel-spark-bar" style="height:${h}%;background:${col};opacity:${0.55+si/spark.length*0.45}" data-tip="${e.date}: ${e.pct}% (${e.correct}/${e.total})"></div>`;
  }).join('');
  const passLinePct=Math.round(72/maxPct*100);

  const weakList=weakQs.length
    ?weakQs.map(x=>{const pct=Math.round(x.c/(x.c+x.w)*100);const dom=DOMAINS[x.d];const short=x.q.q.length>72?x.q.q.slice(0,72)+'…':x.q.q;return`<div class="intel-weak-item"><div class="intel-weak-dot" style="background:${dom.color}"></div><div style="flex:1"><div style="font-size:.78rem;line-height:1.4">${short}</div><div style="font-family:'JetBrains Mono',monospace;font-size:.6rem;color:var(--muted);margin-top:2px">D${x.d+1} · ${x.c+x.w} attempts</div></div><div class="intel-weak-pct" style="color:${pct<50?'#dc2626':'#d97706'}">${pct}%</div></div>`;}).join('')
    :`<div style="font-size:.8rem;color:var(--muted);padding:.4rem 0">Attempt each question ≥2 times to surface weak spots.</div>`;

  const recList=recs.map(r=>`<div class="intel-rec"><div class="intel-rec-icon">${r.icon}</div><div class="intel-rec-body"><div class="intel-rec-title">${r.title}</div><div class="intel-rec-sub">${r.sub}</div></div></div>`).join('');

  el.innerHTML=`
    <div class="intel-readiness-bar">
      <div>
        <div class="intel-rb-score" style="color:${readFill}">${readiness}</div>
        <div class="intel-rb-label">Readiness Score</div>
      </div>
      <div class="intel-rb-track">
        <div class="intel-rb-wrap"><div class="intel-rb-fill" style="width:${readiness}%;background:linear-gradient(90deg,${readFill},${readFill}99)"></div></div>
        <div class="intel-rb-legend"><span>0</span><span style="color:#d97706">72 pass</span><span>85 target</span><span>100</span></div>
      </div>
      <div class="intel-rb-verdict" style="background:${verdictBg};color:${verdictColor};border:1px solid ${verdictColor}44">${verdictText}</div>
    </div>
    <div class="intel-chips">
      <span class="intel-chip">📝 ${history.length} quiz${history.length>1?'zes':''}</span>
      <span class="intel-chip">📖 ${totalAttempted}/${totalQ} Qs (${coverage}%)</span>
      <span class="intel-chip">🎯 ${cumAcc}% cumulative accuracy</span>
      <span class="intel-chip">📈 ${recentAvg}% recent avg (last ${recentH.length})</span>
    </div>
    ${covBlock}
    <div class="intel-grid">
      <div class="intel-card">
        <div class="intel-card-label">Domain Accuracy</div>
        ${domBars}
      </div>
      <div>
        <div class="intel-card" style="margin-bottom:1rem">
          <div class="intel-card-label">Score Trend — ${spark.length} attempt${spark.length!==1?'s':''}</div>
          ${spark.length>=2?`<div style="position:relative"><div class="intel-spark">${sparkBars}</div><div style="position:absolute;bottom:${passLinePct}%;left:0;right:0;height:1px;background:rgba(217,119,6,.45);pointer-events:none"><span style="position:absolute;right:0;top:-10px;font-family:'JetBrains Mono',monospace;font-size:.55rem;color:#d97706;background:var(--surface);padding:0 3px">72% pass</span></div></div><div style="display:flex;justify-content:space-between;font-family:'JetBrains Mono',monospace;font-size:.58rem;color:var(--muted);margin-top:4px"><span>oldest</span><span>most recent</span></div>`:`<div style="font-size:.78rem;color:var(--muted);padding:.3rem 0">Complete 2+ quizzes to see trend.</div>`}
        </div>
        <div class="intel-card">
          <div class="intel-card-label">⚡ Hardest Questions</div>
          ${weakList}
        </div>
      </div>
    </div>
    <div class="intel-card">
      <div class="intel-card-label">🧭 Focus Recommendations</div>
      ${recList}
    </div>`;
}

function launchFreshQuiz(){
  // Switch to the quiz setup, set domain to fresh, then auto-generate
  const qdom=document.getElementById('qdom');
  if(qdom)qdom.value='fresh';
  // Count fresh questions to set a sensible default count
  const freshCount=Q.filter((_,i)=>qStats[i].c+qStats[i].w===0).length;
  const qcount=document.getElementById('qcount');
  if(qcount)qcount.value=Math.min(30,freshCount);
  // Scroll to setup
  const setup=document.querySelector('#view-quiz .qsetup');
  if(setup)setup.scrollIntoView({behavior:'smooth',block:'start'});
  // Brief highlight to draw attention
  if(setup){setup.style.outline='2px solid #6366f1';setTimeout(()=>setup.style.outline='',1800);}
}


// ── localStorage helpers ──
// All keys are prefixed with LS_PFX (set from config.app.localStorage_prefix)
function lsKey(name){ return LS_PFX + name; }

function lsSave(){
  try{
    localStorage.setItem(lsKey('learned'),JSON.stringify([...fcState.learned]));
    localStorage.setItem(lsKey('starred'),JSON.stringify([...fcState.starred]));
  }catch(e){}
}
function lsSaveFlagged(){
  try{localStorage.setItem(lsKey('flagged'),JSON.stringify([...flaggedIds]));}catch(e){}
}
function lsLoadFlagged(){
  try{const f=localStorage.getItem(lsKey('flagged'));if(f)flaggedIds=new Set(JSON.parse(f));}catch(e){}
}
// qStats: array indexed by Q index, each entry {c:correct_count, w:wrong_count}
let qStats = [];
function lsSaveQStats(){
  try{localStorage.setItem(lsKey('qstats_'+currentBank),JSON.stringify(qStats));}catch(e){}
}
function lsLoadQStats(){
  try{
    const stored=localStorage.getItem(lsKey('qstats_'+currentBank));
    if(stored){
      const loaded=JSON.parse(stored);
      // Version check: if question count changed, warn user
      if(loaded.length!==Q.length){
        showVersionToast();
      } else {
        loaded.forEach((v,i)=>{if(i<qStats.length)qStats[i]=v;});
      }
    }
    // Check app version — show toast on first load or version change
    const savedVer=localStorage.getItem(lsKey('app_version'));
    if(!savedVer){showVersionToast(true);}
    else if(savedVer!==APP_VERSION){showVersionToast(false);}
    localStorage.setItem(lsKey('app_version'),APP_VERSION);
  }catch(e){}
}
function showVersionToast(firstLoad){
  const toast=document.createElement('div');
  toast.className='version-toast';
  const msg=firstLoad
    ?'\uD83D\uDC4B Welcome to '+(CFG&&CFG.app?CFG.app.title:'Exam Prep')+' v'+APP_VERSION+'!'
    :'📦 Updated to v'+APP_VERSION+' — question bank refreshed.';
  toast.innerHTML=msg+' <button onclick="this.parentNode.classList.add(\'hide\')" style="margin-left:10px;background:transparent;color:#aaa;border:1px solid #555;border-radius:4px;padding:3px 8px;cursor:pointer;font-family:inherit">Dismiss</button>';
  document.body.appendChild(toast);
  setTimeout(()=>toast.classList.add('hide'),6000);
}
function resetQStats(){
  qStats=Q.map(()=>({c:0,w:0}));
  lsSaveQStats();
  document.querySelectorAll('.version-toast').forEach(t=>t.remove());
  alert('Question stats have been reset.');
}
function lsLoad(){
  try{
    const l=localStorage.getItem(lsKey('learned'));
    const s=localStorage.getItem(lsKey('starred'));
    if(l)fcState.learned=new Set(JSON.parse(l));
    if(s)fcState.starred=new Set(JSON.parse(s));
  }catch(e){}
}
function lsSaveHistory(entry){
  try{
    const h=JSON.parse(localStorage.getItem(lsKey('quiz_history'))||'[]');
    h.unshift(entry);
    localStorage.setItem(lsKey('quiz_history'),JSON.stringify(h.slice(0,10)));
  }catch(e){}
}
function lsGetHistory(){
  try{return JSON.parse(localStorage.getItem(lsKey('quiz_history'))||'[]');}catch(e){return[];}
}
let fcState={learned:new Set(),starred:new Set()};
let fcFilter={domain:'',shuffle:false,unseen:false,starred:false};
let fcOrder=[]; // populated after CARDS loads in initApp()
let studyQueue=[],studyIdx=0,studyAnswerOpen=false;

function renderCards(){
  renderFcGrid();
  renderFcStats();
}

function getFcVisible(){
  let indices=fcOrder.slice();
  if(fcFilter.domain!=='') indices=indices.filter(i=>CARDS[i].d===parseInt(fcFilter.domain));
  if(fcFilter.unseen) indices=indices.filter(i=>!fcState.learned.has(i));
  if(fcFilter.starred) indices=indices.filter(i=>fcState.starred.has(i));
  return indices;
}

function renderFcGrid(){
  const grid=document.getElementById('fc-grid');
  if(!grid)return;
  const visible=getFcVisible();
  if(!visible.length){
    grid.innerHTML='<div class="fc-empty">No cards match the current filters.</div>';
    document.getElementById('fc-count-label').textContent='0 cards';
    return;
  }
  document.getElementById('fc-count-label').textContent=visible.length+' cards';
  grid.innerHTML=visible.map(i=>{
    const c=CARDS[i];
    const dom=DOMAINS[c.d];
    const isLearned=fcState.learned.has(i);
    const isStarred=fcState.starred.has(i);
    return`<div class="fccard${isLearned?' learned':''}${isStarred?' starred':''}" id="fcc-${i}">
      <div class="fcc-top">
        <span class="fcc-badge" style="background:${dom.color}22;color:${dom.color};border:1px solid ${dom.color}44">D${c.d+1} · ${dom.name.split(' ')[0].toUpperCase()}</span>
        <div class="fcc-actions">
          <button class="fcc-btn${isStarred?' star-on':''}" title="Star" onclick="toggleFcStar(event,${i})">★</button>
          <button class="fcc-btn${isLearned?' check-on':''}" title="Mark learned" onclick="toggleFcLearned(event,${i})">✓</button>
        </div>
      </div>
      <div class="fcc-body" onclick="toggleFcCard(${i})"><div class="fcc-q">${c.q}</div></div>
      <div class="fcc-reveal" onclick="toggleFcCard(${i})">click to reveal answer</div>
      <div class="fcc-answer">${c.a}</div>
    </div>`;
  }).join('');
}

function renderFcStats(){
  const total=CARDS.length;
  const learned=fcState.learned.size;
  const starred=fcState.starred.size;
  const unseen=total-learned;
  document.getElementById('fc-stat-learned').textContent=learned;
  document.getElementById('fc-stat-starred').textContent=starred;
  document.getElementById('fc-stat-unseen').textContent=unseen;
  // progress bar
  const pct=Math.round((learned/total)*100);
  document.getElementById('fc-progfill').style.width=pct+'%';
  document.getElementById('fc-prog-label').textContent=learned+' / '+total+' learned';
}

function toggleFcCard(i){
  const el=document.getElementById('fcc-'+i);
  if(!el)return;
  el.classList.toggle('open');
}
function toggleFcStar(e,i){
  e.stopPropagation();
  if(fcState.starred.has(i)) fcState.starred.delete(i);
  else fcState.starred.add(i);
  lsSave();renderFcGrid();renderFcStats();
}
function toggleFcLearned(e,i){
  e.stopPropagation();
  if(fcState.learned.has(i)) fcState.learned.delete(i);
  else fcState.learned.add(i);
  lsSave();renderFcGrid();renderFcStats();
}
function setFcDomain(btn,d){
  document.querySelectorAll('.fc-dtab').forEach(t=>t.classList.remove('active'));
  btn.classList.add('active');
  fcFilter.domain=d;
  renderFcGrid();
}
function toggleFcFilter(f){
  fcFilter[f]=!fcFilter[f];
  const btn=document.getElementById('fc-btn-'+f);
  if(btn) btn.classList.toggle('active',fcFilter[f]);
  if(f==='shuffle'){
    if(fcFilter.shuffle){
      fcOrder=fcOrder.slice().sort(()=>Math.random()-.5);
    } else {
      fcOrder=CARDS.map((_,i)=>i);
    }
  }
  renderFcGrid();
}
function markAllLearned(){
  getFcVisible().forEach(i=>fcState.learned.add(i));
  renderFcGrid();renderFcStats();
}
function resetAllCards(){
  fcState={learned:new Set(),starred:new Set()};
  fcOrder=CARDS.map((_,i)=>i);
  fcFilter={domain:'',shuffle:false,unseen:false,starred:false};
  document.querySelectorAll('.fc-dtab').forEach(t=>t.classList.remove('active'));
  document.querySelector('.fc-dtab[data-d=""]')?.classList.add('active');
  ['shuffle','unseen','starred'].forEach(f=>{
    document.getElementById('fc-btn-'+f)?.classList.remove('active');
  });
  renderFcGrid();renderFcStats();
}

// ── Study Mode ────────────────────────────────────────────────────────────────
function openStudyMode(){
  studyQueue=getFcVisible().slice();
  if(fcFilter.shuffle) studyQueue.sort(()=>Math.random()-.5);
  studyIdx=0;studyAnswerOpen=false;
  if(!studyQueue.length){alert('No cards in current filter.');return;}
  document.getElementById('study-overlay').classList.add('open');
  renderStudyCard();
}
function closeStudyMode(){
  document.getElementById('study-overlay').classList.remove('open');
}
function closeStudyOnBg(e){
  if(e.target===document.getElementById('study-overlay')) closeStudyMode();
}
function renderStudyCard(){
  const i=studyQueue[studyIdx];
  const c=CARDS[i];
  const dom=DOMAINS[c.d];
  document.getElementById('study-counter').textContent=(studyIdx+1)+' / '+studyQueue.length;
  document.getElementById('study-badge').textContent='D'+(c.d+1)+' · '+dom.name.split(' & ')[0];
  document.getElementById('study-badge').style.cssText=`background:${dom.color}22;color:${dom.color};border:1px solid ${dom.color}44`;
  document.getElementById('study-q').textContent=c.q;
  document.getElementById('study-hint').style.display='block';
  const ans=document.getElementById('study-answer');
  ans.innerHTML=c.a;
  ans.classList.remove('open');
  studyAnswerOpen=false;
}
function revealStudyAnswer(){
  document.getElementById('study-answer').classList.add('open');
  document.getElementById('study-hint').style.display='none';
  studyAnswerOpen=true;
}
function studyNav(dir){
  studyIdx=Math.max(0,Math.min(studyQueue.length-1,studyIdx+dir));
  renderStudyCard();
}
function studySkip(){
  if(studyIdx<studyQueue.length-1){studyIdx++;renderStudyCard();}
  else closeStudyMode();
}
function studyGotIt(){
  fcState.learned.add(studyQueue[studyIdx]);
  renderFcStats();
  // update card in grid if visible
  const i=studyQueue[studyIdx];
  const el=document.getElementById('fcc-'+i);
  if(el) el.classList.add('learned');
  if(studyIdx<studyQueue.length-1){studyIdx++;renderStudyCard();}
  else{closeStudyMode();}
}


// ── SCENARIOS TAB ─────────────────────────────────────────────────────────────
let scFilter = '';
let scRevealState = {}; // key: "si-qi" -> bool

function setScFilter(btn, s) {
  document.querySelectorAll('.sc-stab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  scFilter = s;
  renderScenarios();
}

function renderScenarios() {
  const cont = document.getElementById('sc-content');
  if (!cont) return;
  if (!Q.some(q => q.s !== undefined)) {
    cont.innerHTML = '<p style="text-align:center;color:var(--muted);padding:2rem">Scenarios are not available for this question bank.</p>';
    return;
  }
  const K = ['A','B','C','D','E','F','G'];
  const scenariosToShow = scFilter === '' ? SC.map((_,i)=>i) : [parseInt(scFilter)];

  cont.innerHTML = scenariosToShow.map(si => {
    const sc = SC[si];
    // Get questions for this scenario
    const qs = Q.map((q,qi) => ({...q, qi})).filter(q => q.s === si);
    const qCount = qs.length;

    return `<div class="sc-block" id="scb-${si}" style="border-left-color:${sc.c}20">
      <div class="sc-block-header" style="border-left-color:${sc.c}">
        <div class="sc-block-tag">
          SCENARIO ${sc.num}
          <span class="sc-q-count" style="background:${sc.c}22;color:${sc.c};border:1px solid ${sc.c}55">${qCount} question${qCount!==1?'s':''} attached</span>
        </div>
        <div class="sc-block-title" style="color:${sc.c}">${sc.n}</div>
        <div class="sc-block-doms">Primary Domains Tested: ${sc.doms}</div>
      </div>
      <div class="sc-block-desc">${sc.desc}</div>
      <div class="sc-block-actions">
        <button class="sc-act-btn" onclick="scRevealAll(${si})">REVEAL ALL ANSWERS</button>
        <button class="sc-act-btn" onclick="scHideAll(${si})">HIDE ALL ANSWERS</button>
        <button class="sc-quiz-btn" style="color:${sc.c};border-color:${sc.c}" onclick="scStartQuiz(${si})">GENERATE QUIZ FOR SCENARIO ${sc.num} →</button>
      </div>
      <div class="sc-questions">
        ${qs.map((q, qii) => {
          const typeLabel = q.type === 'single' ? 'SINGLE CHOICE' : 'MULTIPLE CHOICE';
          const revKey = `${si}-${q.qi}`;
          return `<div class="sc-qitem" id="scq-${si}-${q.qi}">
            <div class="sc-qitem-head" onclick="toggleScQ(${si},${q.qi})">
              <span class="sc-qnum">Question ${qii+1}</span>
              <span class="sc-qtag ${q.type}">${typeLabel}</span>
              ${getDiffBadge(q,'sc-qtag')}
              <span class="sc-qtext">${q.q}</span>
              <span class="sc-qchev">›</span>
            </div>
            <div class="sc-qbody">
              <ul class="sc-qopts">
                ${q.opts.map((o,oi) => `<li id="scopt-${si}-${q.qi}-${oi}" onclick="scOptClick(event,${si},${q.qi},${oi})"><span class="sc-optk">${K[oi]}</span><span>${o}</span></li>`).join('')}
              </ul>
              <button class="sc-revbtn" id="screvbtn-${si}-${q.qi}" onclick="toggleScAns(${si},${q.qi})">Reveal Answer</button>
              <div class="sc-ans-block" id="scans-${si}-${q.qi}">
                <div class="sc-ans-lbl">CORRECT ANSWER</div>
                <div class="sc-ans-val">${q.ans.map(a => K[a]).join(', ')}</div>
                <div>${q.exp}</div>
              </div>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
}

function toggleScQ(si, qi) {
  const el = document.getElementById(`scq-${si}-${qi}`);
  if (el) el.classList.toggle('open');
}

function toggleScAns(si, qi) {
  const ans = document.getElementById(`scans-${si}-${qi}`);
  const btn = document.getElementById(`screvbtn-${si}-${qi}`);
  if (!ans) return;
  ans.classList.toggle('open');
  if (btn) btn.textContent = ans.classList.contains('open') ? 'Hide Answer' : 'Reveal Answer';
}

function scOptClick(e, si, qi, oi) {
  e.stopPropagation();
  // Just highlight the clicked option; reveal on reveal button
  const K = ['A','B','C','D','E','F','G'];
  const q = Q.find((qq, idx) => qq.s === si && Q.filter(x=>x.s===si).indexOf(qq) >= 0);
  // Just toggle selection highlight without spoiling answer
  const el = document.getElementById(`scopt-${si}-${qi}-${oi}`);
  if (el) el.style.background = el.style.background ? '' : 'var(--surface)';
}

function scRevealAll(si) {
  const qs = Q.map((q,qi)=>({...q,qi})).filter(q=>q.s===si);
  qs.forEach(q => {
    const item = document.getElementById(`scq-${si}-${q.qi}`);
    if (item) item.classList.add('open');
    const ans = document.getElementById(`scans-${si}-${q.qi}`);
    if (ans) ans.classList.add('open');
    const btn = document.getElementById(`screvbtn-${si}-${q.qi}`);
    if (btn) btn.textContent = 'Hide Answer';
    // Mark correct options
    const K = ['A','B','C','D','E','F','G'];
    q.ans.forEach(a => {
      const opt = document.getElementById(`scopt-${si}-${q.qi}-${a}`);
      if (opt) opt.classList.add('correct');
    });
  });
}

function scHideAll(si) {
  const qs = Q.map((q,qi)=>({...q,qi})).filter(q=>q.s===si);
  qs.forEach(q => {
    const item = document.getElementById(`scq-${si}-${q.qi}`);
    if (item) item.classList.remove('open');
    const ans = document.getElementById(`scans-${si}-${q.qi}`);
    if (ans) ans.classList.remove('open');
    const btn = document.getElementById(`screvbtn-${si}-${q.qi}`);
    if (btn) btn.textContent = 'Reveal Answer';
    q.opts.forEach((_,oi) => {
      const opt = document.getElementById(`scopt-${si}-${q.qi}-${oi}`);
      if (opt) { opt.classList.remove('correct','incorrect'); opt.style.background=''; }
    });
  });
}

// ── Option formatter ──────────────────────────────────────────────────────────
// Detects structured content in option text and returns formatted HTML.
// Falls back to plain text for short / simple options.
function formatOpt(text){
  if(!text) return text;
  const t = text.trim();

  // Rule 1 — Numbered steps: (1) foo (2) bar (3) baz ...
  const numMatches = t.match(/\(\d+\)/g);
  if(numMatches && numMatches.length >= 3){
    const parts = t.split(/(?=\s*\(\d+\)\s)/).map(p=>p.trim()).filter(Boolean);
    const items = parts.map(p=>p.replace(/^\(\d+\)\s*/, '').trim());
    const nums  = parts.map(p=>{ const m=p.match(/^\((\d+)\)/); return m?m[1]:''; });
    return '<ol class="opt-steps">'
      + items.map((item,i)=>`<li><span class="opt-step-num">${nums[i]}</span><span>${item}</span></li>`).join('')
      + '</ol>';
  }

  // Rule 2 — Semicolon-separated concepts (long text with 1+ semicolons)
  if(t.length > 100 && t.includes(';')){
    const parts = t.split(/;\s*/).map(p=>p.trim()).filter(Boolean);
    if(parts.length >= 2){
      return '<div class="opt-semi">'
        + parts.map(p=>`<div class="opt-semi-item"><span class="opt-semi-bullet">›</span><span>${p}</span></div>`).join('')
        + '</div>';
    }
  }

  // Rule 3 — Em-dash clarification in long text: "Term — elaboration"
  if(t.length > 100 && t.includes(' — ')){
    const idx = t.indexOf(' — ');
    const head = t.slice(0, idx);
    const rest = t.slice(idx + 3);
    // Only break if the head is a meaningful chunk (not just 1-2 words)
    if(head.split(' ').length >= 3){
      return head
        + `<span class="opt-emdash-rest"><span class="opt-emdash-dash">—</span>${rest}</span>`;
    }
  }

  return t;
}

// Shuffle a question's options and remap its answer indices accordingly.
// Returns a new question object — original data is never mutated.
function shuffleOpts(q){
  const idxs=q.opts.map((_,i)=>i);
  for(let i=idxs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idxs[i],idxs[j]]=[idxs[j],idxs[i]];}
  // optMap[shuffledPos] = originalPos — stored so ua can be reverse-mapped on submit
  return {...q, opts:idxs.map(i=>q.opts[i]), ans:q.ans.map(a=>idxs.indexOf(a)), optMap:idxs};
}

function scStartQuiz(si) {
  // Set quiz filters to this scenario's domain then generate
  const qs = Q.filter(q => q.s === si);
  if (!qs.length) return;
  // Use the quiz view with a pre-filtered run
  quizQs = qs.map((q,i) => shuffleOpts({...q, origIdx: Q.indexOf(q)}));
  // shuffle question order
  for(let i=quizQs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[quizQs[i],quizQs[j]]=[quizQs[j],quizQs[i]];}
  quizAns = {}; quizDone = false; quizSource = 'scenario:'+si;
  switchView('quiz');
  if(timerInt)clearInterval(timerInt);
  document.getElementById('qm-timer').textContent='⏱ Untimed';
  document.getElementById('qm-timer').style.color='';
  renderQPaper();
}

function toggleDark(){
  const isDark=document.body.classList.toggle('dark');
  const btn=document.getElementById('dark-toggle-btn');
  if(btn)btn.textContent=isDark?'☀ Light':'🌙 Dark';
  try{localStorage.setItem(lsKey('dark'),isDark?'1':'0');}catch(e){}
}
function applyDarkPref(){
  try{
    if(localStorage.getItem(lsKey('dark'))==='1'){
      document.body.classList.add('dark');
      const btn=document.getElementById('dark-toggle-btn');
      if(btn)btn.textContent='☀ Light';
    }
  }catch(e){}
}

function init(){
  // Non-question UI setup — bank is loaded by initApp after config is ready
  lsLoad();lsLoadFlagged();applyDarkPref();renderCards();renderDomainJumpNav();
  const ifCb=document.getElementById('instant-feedback');if(ifCb)ifCb.checked=localStorage.getItem(lsKey('instant_feedback'))==='1';
  const savedTab=localStorage.getItem(lsKey('active_tab'));
  if(savedTab&&['bank','quiz','scenarios','cards'].includes(savedTab))switchView(savedTab);
}

function renderStats(){
  const t=Q.length,s=Q.filter(q=>q.type==='single').length,m=Q.filter(q=>q.type==='multi').length;
  const sc=SC.length,cards=CARDS.length;
  document.getElementById('stats-row').innerHTML=`
    <div class="schip"><div class="sn">${t}</div><div class="sl">Questions</div></div>
    <div class="schip"><div class="sn">${s}</div><div class="sl">Single Choice</div></div>
    <div class="schip"><div class="sn">${m}</div><div class="sl">Multi Select</div></div>
    <div class="schip"><div class="sn">${DOMAINS.length}</div><div class="sl">Domains</div></div>
    <div class="schip"><div class="sn">${cards}</div><div class="sl">Flash Cards</div></div>
  `;
  // Update logo subtitle dynamically
  const logoStats=document.getElementById('logo-stats');
  if(logoStats)logoStats.textContent=`${t}q + ${sc} Scenarios + ${cards} Cards`;
  // Update page title from config
  if(CFG&&CFG.app)document.title=`${CFG.app.title} (${t} Questions)`;
}

function renderLegend(){
  const byD=DOMAINS.map((_,i)=>Q.filter(q=>q.d===i).length);
  const cardsByD=DOMAINS.map((_,i)=>CARDS.filter(c=>c.d===i).length);
  document.getElementById('domain-legend').innerHTML=DOMAINS.map((d,i)=>`
    <div class="dli" onclick="jumpDomain(${i})">
      <div><span class="ddot" style="background:${d.color}"></span><span class="dln" style="color:${d.color}">${d.name}</span></div>
      <div class="dlw">${d.weight} of exam</div>
      <div style="display:flex;gap:8px;margin-top:4px">
        <span style="font-family:'JetBrains Mono',monospace;font-size:.65rem;background:${d.color}22;color:${d.color};padding:2px 7px;border-radius:3px;font-weight:700">${byD[i]} Qs</span>
        <span style="font-family:'JetBrains Mono',monospace;font-size:.65rem;background:var(--surface);color:var(--muted);padding:2px 7px;border-radius:3px">${cardsByD[i]} cards</span>
      </div>
    </div>`).join('');
}

function renderBank(){
  const cont=document.getElementById('bank-content');
  cont.innerHTML=DOMAINS.map((dom,di)=>{
    const qs=Q.map((q,i)=>({...q,idx:i})).filter(q=>q.d===di);
    return `<div class="dsec" id="dsec-${di}">
      <div class="dhead" onclick="toggleD(${di})" id="dh-${di}">
        <div class="dhl">
          <span class="dbadge" style="background:${dom.color}22;color:${dom.color};border:1px solid ${dom.color}44">D${di+1}</span>
          <span class="dtitle">${dom.name}</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="dmeta">${dom.weight} · ${qs.length}q</span>
          <span class="dchev">›</span>
        </div>
      </div>
      <div class="dbody" id="db-${di}">
        <div class="dacts">
          <button class="btnsm" onclick="revD(${di})">Reveal All</button>
          <button class="btnsm" onclick="hideD(${di})">Hide All</button>
        </div>
        ${qs.map((q,qi)=>renderQ(q,qi)).join('')}
      </div>
    </div>`;
  }).join('');
}

function renderQ(q,qi){
  const K=['A','B','C','D','E','F','G'];
  const typeLabel=q.type==='single'?'SINGLE CHOICE':'MULTIPLE CHOICE';
  const src=q.src?(SRC[q.src]||q.src):'';
  const idxs=q.opts.map((_,i)=>i);for(let i=idxs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idxs[i],idxs[j]]=[idxs[j],idxs[i]];}
  const sOpts=idxs.map(i=>q.opts[i]);const sAns=q.ans.map(a=>idxs.indexOf(a));
  const opts=sOpts.map((o,oi)=>`<li class="qopt" id="bopt-${q.idx}-${oi}"><span class="qoptk">${K[oi]}</span><span>${formatOpt(o)}</span></li>`).join('');
  const corrLetters=sAns.map(a=>K[a]).join(', ');
  return `<div class="qcard" id="qc-${q.idx}" data-domain="${q.d}" data-type="${q.type}" data-text="${q.q.toLowerCase()} ${q.opts.join(' ').toLowerCase()}">
    <div class="qmeta">
      <span class="qnum">Q${qi+1}</span>
      <span class="qtag ${q.type}">${typeLabel}</span>
      ${getDiffBadge(q)}
      <span class="qsrc">${src}</span>
    </div>
    <div class="qtext">${q.q}</div>
    <ul class="qopts">${opts}</ul>
    <div class="qacts">
      <button class="btnrev" id="br-${q.idx}" onclick="toggleA(${q.idx})">Reveal Answer</button>
      <button class="btn-flag${flaggedIds.has(q.idx)?' flagged':''}" id="flag-${q.idx}" onclick="toggleFlag(${q.idx})">${flaggedIds.has(q.idx)?'⚑ Flagged':'⚐ Flag'}</button>
    </div>
    <div class="ansblock" id="ab-${q.idx}">
      <div class="anslbl">Correct Answer</div>
      <div class="anstxt">${corrLetters}</div>
      <div class="exp">${q.exp}</div>
    </div>
  </div>`;
}

function toggleD(di){
  document.getElementById(`dh-${di}`)?.classList.toggle('open');
  document.getElementById(`db-${di}`)?.classList.toggle('open');
}
function toggleA(idx){
  const ab=document.getElementById(`ab-${idx}`),br=document.getElementById(`br-${idx}`);
  ab.classList.toggle('open');
  br.textContent=ab.classList.contains('open')?'Hide Answer':'Reveal Answer';
  br.classList.toggle('open',ab.classList.contains('open'));
}
function revealAll(){Q.forEach((_,i)=>{document.getElementById(`ab-${i}`)?.classList.add('open');const b=document.getElementById(`br-${i}`);if(b){b.textContent='Hide Answer';b.classList.add('open');}});DOMAINS.forEach((_,di)=>{document.getElementById(`dh-${di}`)?.classList.add('open');document.getElementById(`db-${di}`)?.classList.add('open');});}
function hideAll(){Q.forEach((_,i)=>{document.getElementById(`ab-${i}`)?.classList.remove('open');const b=document.getElementById(`br-${i}`);if(b){b.textContent='Reveal Answer';b.classList.remove('open');}});}
function revD(di){Q.forEach((q,i)=>{if(q.d===di){document.getElementById(`ab-${i}`)?.classList.add('open');const b=document.getElementById(`br-${i}`);if(b){b.textContent='Hide Answer';b.classList.add('open');}}});}
function hideD(di){Q.forEach((q,i)=>{if(q.d===di){document.getElementById(`ab-${i}`)?.classList.remove('open');const b=document.getElementById(`br-${i}`);if(b){b.textContent='Reveal Answer';b.classList.remove('open');}}});}
function jumpDomain(di){switchView('bank');const el=document.getElementById(`dsec-${di}`);if(el){el.scrollIntoView({behavior:'smooth',block:'start'});if(!document.getElementById(`dh-${di}`)?.classList.contains('open')){toggleD(di);}}}
let _filterBankTimeout=null;
function filterBank(){
  clearTimeout(_filterBankTimeout);
  _filterBankTimeout=setTimeout(_doFilterBank,150);
}
function _doFilterBank(){
  const s=document.getElementById('search-input').value.toLowerCase();
  const d=document.getElementById('filter-domain').value;
  const t=document.getElementById('filter-type').value;
  const src=document.getElementById('filter-src')?document.getElementById('filter-src').value:'';
  const flagOnly=document.getElementById('filter-flagged')?document.getElementById('filter-flagged').value==='flagged':false;
  let shown=0;
  Q.forEach((q,i)=>{
    const card=document.getElementById(`qc-${i}`);if(!card)return;
    const mt=!s||q.q.toLowerCase().includes(s)||q.opts.some(o=>o.toLowerCase().includes(s))||q.exp.toLowerCase().includes(s);
    const md=!d||q.d===parseInt(d);
    const mty=!t||q.type===t;
    const ms=!src||q.src===src;
    const mf=!flagOnly||flaggedIds.has(i);
    const show=(mt&&md&&mty&&ms&&mf);
    card.style.display=show?'':'none';
    if(show)shown++;
  });
  const lbl=document.getElementById('bank-count-label');
  if(lbl)lbl.textContent=`Showing ${shown} of ${Q.length} questions`;
  // additional mastery + difficulty filters (merged from patch)
  const mastFilter=document.getElementById('filter-mastery')?.value||'';
  const diffFilter=document.getElementById('filter-diff')?.value||'';
  if(mastFilter||diffFilter){
    const cards=document.querySelectorAll('.qcard');
    let vis=shown;
    cards.forEach(card=>{
      if(card.style.display==='none')return;
      const rawId=card.id.replace('qc-','');
      const qi=parseInt(rawId);
      const q=Q[qi];
      if(isNaN(qi)||!q){return;}
      let hide=false;
      if(mastFilter){const mc=getMasteryClass(qi);if(mc!==mastFilter)hide=true;}
      if(diffFilter){
        if(diffFilter==='none'&&q.difc)hide=true;
        else if(diffFilter&&diffFilter!=='none'&&q.difc!==diffFilter)hide=true;
      }
      if(hide){card.style.display='none';vis--;}
    });
    if(lbl)lbl.textContent=`Showing ${vis} of ${Q.length} questions`;
  }
}

// QUIZ
function generateQuiz(){
  const dom=document.getElementById('qdom').value;
  const typ=document.getElementById('qtype').value;
  let cnt=parseInt(document.getElementById('qcount').value)||30;
  const mins=parseInt(document.getElementById('qtime').value)||0;
  let pool=Q.map((q,i)=>({...q,origIdx:i}));
  const diff=document.getElementById('qdiff')?.value||'all';
  if(dom==='flagged'){
    pool=pool.filter(q=>flaggedIds.has(q.origIdx));
    if(pool.length===0){alert('⚑ No questions flagged! Go to the Question Bank and click "Flag" on items you want to focus on.');return;}
  }else if(dom==='fresh'){
    pool=pool.filter(q=>{const s=qStats[q.origIdx]||{c:0,w:0};return s.c+s.w===0;});
    if(pool.length===0){alert('✨ You\'ve attempted every question at least once — nothing is "fresh"!\n\nUse "All Domains" or retry incorrect ones instead.');return;}
  }else if(dom!=='all')pool=pool.filter(q=>q.d===parseInt(dom));
  if(typ!=='all')pool=pool.filter(q=>q.type===typ);
  if(diff!=='all')pool=pool.filter(q=>q.difc===diff);
  if(!pool.length){alert('No questions match selected filters.');return;}
  cnt=Math.min(cnt,pool.length);
  // Weighted shuffle: questions answered incorrectly more get higher weight
  // weight = 1 + (wrong * 3) — never-seen questions get weight 1, wrong ones get boosted
  const weighted=[];
  pool.forEach(q=>{
    const st=qStats[q.origIdx]||{c:0,w:0};
    const weight=1+st.w*3;
    for(let i=0;i<weight;i++)weighted.push(q);
  });
  // Fisher-Yates on weighted pool, then deduplicate preserving order
  for(let i=weighted.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[weighted[i],weighted[j]]=[weighted[j],weighted[i]];}
  const seen=new Set();
  const picked=[];
  for(const q of weighted){
    if(!seen.has(q.origIdx)){seen.add(q.origIdx);picked.push(q);}
    if(picked.length>=cnt)break;
  }
  // If we still need more (shouldn't happen but safety net), fill from pool
  if(picked.length<cnt){
    for(const q of pool){
      if(!seen.has(q.origIdx)){seen.add(q.origIdx);picked.push(q);}
      if(picked.length>=cnt)break;
    }
  }
  quizQs=picked.map(shuffleOpts);quizAns={};quizDone=false;
  // Tag the source for history pill
  if(dom==='flagged') quizSource='flagged';
  else if(dom==='fresh') quizSource='fresh';
  else if(dom!=='all') quizSource='domain:'+dom;
  else if(typ!=='all') quizSource='type:'+typ;
  else quizSource='all';
  document.getElementById('quiz-results').style.display='none';
  if(timerInt)clearInterval(timerInt);
  if(mins>0){
    timerSecs=mins*60;
    document.getElementById('qm-timer').textContent='⏱ '+fmtTime(timerSecs);
    timerInt=setInterval(()=>{
      timerSecs--;
      document.getElementById('qm-timer').textContent='⏱ '+fmtTime(timerSecs);
      const tel=document.getElementById('qm-timer');
      if(tel){
        if(timerSecs<=300&&timerSecs>0){tel.style.color='#dc2626';tel.classList.add('timer-danger');}
        else if(timerSecs<=10){tel.style.color='var(--acc4)';}
      }
      if(timerSecs<=0){clearInterval(timerInt);submitQuiz();}
    },1000);
  } else {
    document.getElementById('qm-timer').textContent='⏱ Untimed';
    document.getElementById('qm-timer').style.color='';
  }
  renderQPaper();
}

let quizModalIdx=0; // current question index in modal

function openQuizModal(){
  quizModalIdx=0;
  renderQuizQ();
  document.getElementById('quiz-modal').classList.add('open');
  document.body.style.overflow='hidden';
}

function renderQuizQ(){
  const K=['A','B','C','D','E','F','G'];
  const q=quizQs[quizModalIdx];
  if(!q) return;
  const n=quizQs.length;
  const si=q.origIdx!==undefined?q.origIdx:-1;
  const st=(si>=0&&si<qStats.length)?qStats[si]:{c:0,w:0};

  // header
  document.getElementById('qm-q-label').textContent=`Q ${quizModalIdx+1} of ${n}`;
  const typeBadge=document.getElementById('qm-type-badge');
  typeBadge.textContent=q.type==='single'?'SINGLE':'MULTI';
  typeBadge.className='qm-type-badge '+(q.type==='single'?'single':'multi');
  const difcBadge=document.getElementById('qm-difc-badge');
  if(q.difc){const dl={easy:'EASY',med:'MED',hard:'HARD'};difcBadge.textContent=dl[q.difc]||'';difcBadge.className='qm-type-badge '+q.difc;difcBadge.removeAttribute('hidden');}
  else{difcBadge.setAttribute('hidden','');}
  document.getElementById('qm-domain').textContent='D'+(q.d+1)+': '+DOMAINS[q.d].name;

  // progress bar
  const answeredCount=Object.keys(quizAns).filter(k=>quizAns[k]&&quizAns[k].size>0).length;
  document.getElementById('qm-prog').style.width=((quizModalIdx+1)/n*100)+'%';
  document.getElementById('qm-answered').textContent=answeredCount+' answered';

  // stat badge + flag button
  const statEl=document.getElementById('qm-stat-badge');
  const isFlagged=flaggedIds.has(q.origIdx);
  const statBadge=(st.c===0&&st.w===0)
    ?`<span style="font-family:'JetBrains Mono',monospace;font-size:.6rem;color:var(--muted);padding:2px 7px;border:1px solid var(--border);border-radius:3px">NEW</span>`
    :`<span style="font-family:'JetBrains Mono',monospace;font-size:.6rem;padding:2px 7px;border-radius:3px;border:1px solid var(--border);display:inline-flex;gap:6px"><span style="color:var(--acc3)" title="Correct">✓${st.c}</span><span style="color:var(--acc4)" title="Incorrect">✗${st.w}</span></span>`;
  statEl.style.cssText='margin-bottom:10px;min-height:20px;display:flex;align-items:center;justify-content:space-between';
  statEl.innerHTML=`<div>${statBadge}</div><button class="btn-flag${isFlagged?' flagged':''}" id="qm-flag-btn" onclick="toggleFlagQuizModal()" title="Flag this question (F)">${isFlagged?'⚑ Flagged':'⚐ Flag'}</button>`;

  // question text
  document.getElementById('qm-qtext').innerHTML=q.q+(q.type==='multi'?`<span style="font-family:'JetBrains Mono',monospace;font-size:.72rem;color:var(--acc5);margin-left:10px">(Pick ${q.ans.length})</span>`:'');

  // options — use existing quizAns state for this question
  const sel=quizAns[quizModalIdx]||new Set();
  const locked=document.getElementById('qm-instant-exp').style.display!=='none';
  document.getElementById('qm-opts').innerHTML=q.opts.map((o,oi)=>{
    let cls='modal-opt clickable';
    if(locked){
      if(q.ans.includes(oi)) cls+=' correct';
      else if(sel.has(oi)) cls+=' incorrect';
      else cls+=' neutral';
    } else {
      cls+=sel.has(oi)?' user-pick':' neutral';
    }
    return`<li class="${cls}" onclick="quizSelOpt(${quizModalIdx},${oi})"><span class="modal-optk">${K[oi]}</span><span>${formatOpt(o)}</span></li>`;
  }).join('');

  // instant exp
  const instExp=document.getElementById('qm-instant-exp');
  if(locked){
    // keep visible if it was — re-render body
    document.getElementById('qm-instant-body').innerHTML=q.exp||'';
    instExp.style.display='block';
  } else {
    instExp.style.display='none';
  }

  // nav buttons
  document.getElementById('qm-prev').disabled=quizModalIdx===0;
  document.getElementById('qm-next').disabled=quizModalIdx===n-1;

  // scroll body to top on question change
  const body=document.querySelector('.qm-body');
  if(body) body.scrollTop=0;
}

function renderQPaper(){
  // Kept as alias so scStartQuiz and any other callers still work
  openQuizModal();
}

function quizModalNav(dir){
  quizModalIdx=Math.max(0,Math.min(quizQs.length-1,quizModalIdx+dir));
  // reset instant-feedback lock when navigating to a different question
  document.getElementById('qm-instant-exp').style.display='none';
  renderQuizQ();
}

function quizModalSkip(){
  if(quizModalIdx<quizQs.length-1) quizModalNav(1);
}

function quizSelOpt(qi,oi){
  if(quizDone) return;
  const q=quizQs[qi];
  if(!quizAns[qi]) quizAns[qi]=new Set();

  const ifOn=document.getElementById('instant-feedback')?.checked;
  // If instant feedback already shown for this Q (locked), don't change selection
  const locked=document.getElementById('qm-instant-exp').style.display!=='none'&&qi===quizModalIdx;
  if(locked) return;

  if(q.type==='single'){
    quizAns[qi]=new Set([oi]);
  } else {
    if(quizAns[qi].has(oi)) quizAns[qi].delete(oi);
    else quizAns[qi].add(oi);
  }

  // update answered count in header
  const answered=Object.keys(quizAns).filter(k=>quizAns[k]&&quizAns[k].size>0).length;
  document.getElementById('qm-answered').textContent=answered+' answered';

  // instant feedback
  if(ifOn){
    const K=['A','B','C','D','E','F','G'];
    const ca=[...q.ans].sort();
    const ua=[...quizAns[qi]].sort();
    const shouldShow=(q.type==='single'||(q.type==='multi'&&ua.length===ca.length));
    if(shouldShow){
      // colour options
      const opts=document.getElementById('qm-opts').querySelectorAll('li');
      opts.forEach((el,idx)=>{
        el.className='modal-opt clickable';
        if(ca.includes(idx)) el.className+=' correct';
        else if(quizAns[qi].has(idx)) el.className+=' incorrect';
        else el.className+=' neutral';
      });
      // show explanation
      document.getElementById('qm-instant-body').innerHTML=q.exp||'';
      document.getElementById('qm-instant-exp').style.display='block';
      return; // skip normal re-render
    }
  }

  // Normal re-render (no instant feedback)
  renderQuizQ();
}

// Legacy alias — scStartQuiz uses renderQPaper which now calls openQuizModal
function selOpt(qi,oi){ quizSelOpt(qi,oi); }

function retryIncorrect(){
  if(!window._lastReview)return;
  const wrongQs=window._lastReview.filter(r=>!r.ok).map(r=>Q[r.si]||r.q);
  if(!wrongQs.length){alert('No incorrect questions to retry!');return;}
  quizQs=wrongQs.map(shuffleOpts);
  quizAns={};quizDone=false;quizSource='retry';
  document.getElementById('quiz-results').style.display='none';
  quizModalIdx=0;
  openQuizModal();
}

function submitQuiz(){
  if(timerInt)clearInterval(timerInt);
  quizDone=true;
  updateStreak();renderStreakBadge();
  // Close quiz modal first
  document.getElementById('quiz-modal').classList.remove('open');
  document.body.style.overflow='';
  let correct=0;
  const dr=DOMAINS.map(()=>({c:0,t:0}));
  const review=quizQs.map((q,qi)=>{
    const ua=quizAns[qi]?[...quizAns[qi]].sort():[];
    const ca=[...q.ans].sort();
    const ok=JSON.stringify(ua)===JSON.stringify(ca);
    if(ok)correct++;
    dr[q.d].t++;if(ok)dr[q.d].c++;
    // track per-question stats — origIdx is always set by init() so Q.indexOf is never needed
    const si=q.origIdx!==undefined?q.origIdx:q.idx!==undefined?q.idx:-1;
    if(si>=0&&si<qStats.length){
      if(ok)qStats[si].c++;else qStats[si].w++;
    }
    // uaDisplay/caDisplay: shuffled-position indices (match what user saw in the quiz)
    // uaOrig/caOrig: original-position indices (used for modal option highlighting)
    const om=q.optMap;
    const uaOrig=om?ua.map(i=>om[i]):ua;
    const caOrig=om?ca.map(i=>om[i]):ca;
    return{q,qi,ua:uaOrig,ca:caOrig,uaDisplay:ua,caDisplay:ca,ok,si};
  });
  lsSaveQStats();
  // (no in-page option colouring needed — quiz is modal-based)
  renderIntelDashboard();
  const pct=Math.round((correct/quizQs.length)*100);
  const passScore=(CFG&&CFG.exam&&CFG.exam.pass_score)||65;
  const pass=pct>=passScore;
  const reviewData=review.map(r=>({si:r.si,ua:r.ua,ca:r.ca,uaDisplay:r.uaDisplay,caDisplay:r.caDisplay,optMap:r.q.optMap||null,ok:r.ok}));
  lsSaveHistory({date:new Date().toLocaleDateString(),pct,correct,total:quizQs.length,pass,source:quizSource,domain:document.getElementById('qdom')?document.getElementById('qdom').value:'all',dr,reviewData});
  const passScore2=(CFG&&CFG.exam&&CFG.exam.pass_score)||65;
  document.getElementById('quiz-results').style.display='block';
  const deg=pct*3.6;
  document.getElementById('res-summary').innerHTML=`
    <div class="sring" style="--p:${deg}deg">
      <div class="sinner"><div class="spct">${pct}%</div><div class="ssub">${correct}/${quizQs.length}</div></div>
    </div>
    <div class="sverd ${pass?'pass':'fail'}">${pass?'✓ PASS':'✗ NEEDS WORK'}</div>
    <div class="sdet">Score: <strong>${pct}%</strong> · Passing threshold: ${CFG&&CFG.exam&&CFG.exam.pass_score?CFG.exam.pass_score:65}%</div>
    <div class="sdet" style="margin-top:5px">${pass?'You met the passing threshold. Aim for 900+ before the real exam.':'Keep studying — target 90%+ on practice papers before scheduling the exam.'}</div>`;
  document.getElementById('res-breakdown').innerHTML=DOMAINS.map((dom,di)=>{
    if(!dr[di].t)return'';
    const p=Math.round((dr[di].c/dr[di].t)*100);
    return`<div class="rbcard"><div class="rbdom" style="color:${dom.color}">D${di+1}: ${dom.name}</div><div class="rbsc">${dr[di].c}/${dr[di].t} <span style="color:var(--muted);font-size:.72rem">(${p}%)</span></div><div class="rbbar"><div class="rbfill" style="width:${p}%;background:${dom.color}"></div></div></div>`;
  }).join('');
  const K=['A','B','C','D','E','F','G'];
  // store review for modal access
  window._lastReview=review;
  const incorrectCount=review.filter(r=>!r.ok).length;
  const retryBtn=document.getElementById('btn-retry-incorrect');
  if(retryBtn)retryBtn.style.display=incorrectCount>0?'':'none';
  if(retryBtn)retryBtn.textContent=`Retry Incorrect (${incorrectCount})`;
  document.getElementById('res-review').innerHTML=`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.8rem;flex-wrap:wrap;gap:.6rem">
      <h3 style="font-family:'Playfair Display',serif">Detailed Review</h3>
      <div style="display:flex;align-items:center;gap:10px">
        <label class="incorrect-only-toggle"><input type="checkbox" id="chk-incorrect-only" onchange="filterReviewCards()"> Show incorrect only</label>
        <button class="btnpri" style="padding:7px 16px;font-size:.72rem" onclick="openReviewModal(0,window._lastReview,document.getElementById('chk-incorrect-only')?.checked)">Review All in Modal</button>
      </div>
    </div>
    <div id="review-cards-wrap">`+review.map(({q,qi,ua,ca,uaDisplay,caDisplay,ok},ri)=>{
      const K2=['A','B','C','D','E','F','G'];
      const uaLetters=(uaDisplay||ua).length?(uaDisplay||ua).map(a=>K2[a]).join(', '):'Not answered';
      const caLetters=(caDisplay||ca).map(a=>K2[a]).join(', ');
      return`
    <div class="revq review-card" data-ok="${ok}" data-ri="${ri}">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span class="revst ${ok?'cst':'wst'}">${ok?'✓ CORRECT':'✗ INCORRECT'}</span>
        <button class="btn-review-detail" onclick="openReviewModal(${ri},window._lastReview)">${ok?'Review':'Analyse Mistake'}</button>
      </div>
      <div class="revqt"><strong>Q${qi+1}.</strong> ${q.q}</div>
      <div class="rarow">
        <div class="rab ray"><div class="ral">Your Answer</div><div class="rav" style="color:${ok?'var(--acc3)':'var(--acc4)'}">${uaLetters}</div></div>
        <div class="rab rac"><div class="ral">Correct Answer</div><div class="rav" style="color:var(--acc3)">${caLetters}</div></div>
      </div>
      ${!ok?`<div class="revex">${q.exp}</div>`:''}
    </div>`;}).join('')+`</div>`;
}

function filterReviewCards(){
  const onlyIncorrect=document.getElementById('chk-incorrect-only')?.checked;
  document.querySelectorAll('.review-card').forEach(el=>{
    const ok=el.dataset.ok==='true';
    el.style.display=(onlyIncorrect&&ok)?'none':'';
  });
}

function cancelQuiz(){
  if(timerInt)clearInterval(timerInt);
  document.getElementById('quiz-modal').classList.remove('open');
  document.getElementById('quiz-results').style.display='none';
  document.body.style.overflow='';
  quizQs=[];quizAns={};quizDone=false;
}
function renderQuizHistory(){
  const h=lsGetHistory();
  const el=document.getElementById('quiz-history-list');
  if(!el)return;
  if(!h.length){
    el.innerHTML=`<div style="font-family:'JetBrains Mono',monospace;font-size:.82rem;color:var(--muted)">No quiz attempts yet. Generate a paper to get started.</div>`;
    return;
  }
  el.innerHTML=h.map((e,hi)=>{
    const heatmap=e.dr?`<div class="hist-heatmap" title="Domain scores: ${e.dr.map((d,i)=>d.t?'D'+(i+1)+' '+Math.round(d.c/d.t*100)+'%':'').filter(Boolean).join(' | ')}">${DOMAINS.map((dom,di)=>{
      if(!e.dr[di]||!e.dr[di].t)return`<div class="hist-hbar" style="background:var(--border)" title="D${di+1}: No Qs"></div>`;
      const p=Math.round(e.dr[di].c/e.dr[di].t*100);
      return`<div class="hist-hbar" style="background:${dom.color};opacity:${0.3+p/140}" title="D${di+1}: ${p}%"></div>`;
    }).join('')}</div>`:'';
    const reviewBtn=e.reviewData?`<span style="display:flex;align-items:center;gap:10px;margin-left:auto"><label class="incorrect-only-toggle" id="hist-ionly-${hi}"><input type="checkbox" id="hist-ionly-chk-${hi}"> Incorrect only</label><button class="btn-review-detail" onclick="loadHistoryReviewModal(${hi})">View Review →</button></span>`:'';
    // ── source pill ──
    let pillLabel='All Domains', pillBg='rgba(150,150,150,.15)', pillColor='var(--muted)', pillBorder='var(--border)';
    const src=e.source||'all';
    if(src.startsWith('scenario:')){
      const si=parseInt(src.split(':')[1]);
      const sc=SC[si];
      if(sc){pillLabel='Scenario '+sc.num;pillBg=sc.c+'22';pillColor=sc.c;pillBorder=sc.c+'66';}
    } else if(src.startsWith('domain:')){
      const di=parseInt(src.split(':')[1]);
      const dom=DOMAINS[di];
      if(dom){pillLabel='D'+(di+1)+' · '+dom.name.split(' ')[0];pillBg=dom.color+'22';pillColor=dom.color;pillBorder=dom.color+'66';}
    } else if(src.startsWith('type:')){
      const t=src.split(':')[1];
      pillLabel=t==='single'?'Single Choice Only':'Multi Choice Only';pillBg='rgba(88,166,255,.12)';pillColor='var(--acc2)';pillBorder='rgba(88,166,255,.3)';
    } else if(src==='flagged'){
      pillLabel='⚑ Flagged';pillBg='rgba(245,158,11,.15)';pillColor='#d97706';pillBorder='rgba(245,158,11,.4)';
    } else if(src==='fresh'){
      pillLabel='✨ Fresh';pillBg='rgba(99,102,241,.12)';pillColor='#6366f1';pillBorder='rgba(99,102,241,.35)';
    } else if(src==='retry'){
      pillLabel='↺ Retry';pillBg='rgba(99,102,241,.15)';pillColor='#6366f1';pillBorder='rgba(99,102,241,.4)';
    }
    const sourcePill=`<span style="font-family:'JetBrains Mono',monospace;font-size:.6rem;font-weight:700;padding:2px 9px;border-radius:20px;background:${pillBg};color:${pillColor};border:1px solid ${pillBorder};letter-spacing:.04em;white-space:nowrap">${pillLabel}</span>`;
    return`<div style="padding:8px 0;border-bottom:1px solid var(--border)">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <span style="font-family:'JetBrains Mono',monospace;font-size:.65rem;color:var(--muted);min-width:80px">${e.date}</span>
        <span style="font-family:'JetBrains Mono',monospace;font-size:.78rem;font-weight:700;color:${e.pass?'var(--acc3)':'var(--acc4)'}">${e.pct}%</span>
        <span style="font-size:.78rem;color:var(--muted)">${e.correct}/${e.total} correct</span>
        <span style="font-family:'JetBrains Mono',monospace;font-size:.65rem;padding:2px 8px;border-radius:3px;background:${e.pass?'rgba(63,185,80,.12)':'rgba(220,38,38,.1)'};color:${e.pass?'var(--acc3)':'var(--acc4)'};border:1px solid ${e.pass?'var(--cgoodborder)':'var(--cbadborder)'}">${e.pass?'PASS':'FAIL'}</span>
        ${sourcePill}
        ${reviewBtn}
      </div>
      ${heatmap}
    </div>`;
  }).join('');
}
function clearQuizHistory(){
  try{localStorage.removeItem(lsKey('quiz_history'));}catch(e){}
  renderQuizHistory();
}

function loadHistoryReview(hi){
  const h=lsGetHistory();
  const entry=h[hi];
  if(!entry||!entry.reviewData)return;
  // Reconstruct the full review array from saved indices + Q lookup
  const review=entry.reviewData.map((r,qi)=>{
    const q=Q[r.si];
    if(!q)return null;
    return{q,qi,ua:r.ua,ca:r.ca,uaDisplay:r.uaDisplay,caDisplay:r.caDisplay,optMap:r.optMap||null,ok:r.ok,si:r.si};
  }).filter(Boolean);
  if(!review.length){alert('Could not load this quiz — question data unavailable.');return;}
  quizDone=true;
  window._lastReview=review;
  // Rebuild dr from saved entry or recalculate
  const dr=entry.dr||DOMAINS.map(()=>({c:0,t:0}));
  // Render the results panel
  const pct=entry.pct;
  const pass=entry.pass;
  const correct=entry.correct;
  const total=entry.total;
  const passScore2=(CFG&&CFG.exam&&CFG.exam.pass_score)||65;
  const deg=pct*3.6;
  switchView('quiz');
  const qsetup=document.querySelector('#view-quiz .qsetup');
  if(qsetup)qsetup.style.display='none';
  const qhist=document.getElementById('quiz-history-panel');
  if(qhist)qhist.style.display='none';
  document.getElementById('quiz-results').style.display='block';
  document.getElementById('res-summary').innerHTML=`
    <div style="font-family:'JetBrains Mono',monospace;font-size:.68rem;color:var(--muted);margin-bottom:.8rem;letter-spacing:.06em;text-transform:uppercase">Reviewing: ${entry.date}</div>
    <div class="sring" style="--p:${deg}deg">
      <div class="sinner"><div class="spct">${pct}%</div><div class="ssub">${correct}/${total}</div></div>
    </div>
    <div class="sverd ${pass?'pass':'fail'}">${pass?'✓ PASS':'✗ NEEDS WORK'}</div>
    <div class="sdet">Score: <strong>${pct}%</strong> · Passing threshold: ${CFG&&CFG.exam&&CFG.exam.pass_score?CFG.exam.pass_score:65}%</div>`;
  document.getElementById('res-breakdown').innerHTML=DOMAINS.map((dom,di)=>{
    if(!dr[di]||!dr[di].t)return'';
    const p=Math.round((dr[di].c/dr[di].t)*100);
    return`<div class="rbcard"><div class="rbdom" style="color:${dom.color}">D${di+1}: ${dom.name}</div><div class="rbsc">${dr[di].c}/${dr[di].t} <span style="color:var(--muted);font-size:.72rem">(${p}%)</span></div><div class="rbbar"><div class="rbfill" style="width:${p}%;background:${dom.color}"></div></div></div>`;
  }).join('');
  const incorrectCount=review.filter(r=>!r.ok).length;
  const retryBtn=document.getElementById('btn-retry-incorrect');
  if(retryBtn){retryBtn.style.display=incorrectCount>0?'':'none';retryBtn.textContent=`Retry Incorrect (${incorrectCount})`;}
  const K=['A','B','C','D','E','F','G'];
  document.getElementById('res-review').innerHTML=`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.8rem;flex-wrap:wrap;gap:.6rem">
      <h3 style="font-family:'Playfair Display',serif">Detailed Review</h3>
      <div style="display:flex;align-items:center;gap:10px">
        <label class="incorrect-only-toggle"><input type="checkbox" id="chk-incorrect-only" onchange="filterReviewCards()"> Show incorrect only</label>
        <button class="btnpri" style="padding:7px 16px;font-size:.72rem" onclick="openReviewModal(0,window._lastReview,document.getElementById('chk-incorrect-only')?.checked)">Review All in Modal</button>
      </div>
    </div>
    <div id="review-cards-wrap">`+review.map(({q,qi,ua,ca,uaDisplay,caDisplay,ok},ri)=>{
      const K2=['A','B','C','D','E','F','G'];
      const uaLetters=(uaDisplay||ua).length?(uaDisplay||ua).map(a=>K2[a]).join(', '):'Not answered';
      const caLetters=(caDisplay||ca).map(a=>K2[a]).join(', ');
      return`
    <div class="revq review-card" data-ok="${ok}" data-ri="${ri}">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span class="revst ${ok?'cst':'wst'}">${ok?'✓ CORRECT':'✗ INCORRECT'}</span>
        <button class="btn-review-detail" onclick="openReviewModal(${ri},window._lastReview)">${ok?'Review':'Analyse Mistake'}</button>
      </div>
      <div class="revqt"><strong>Q${qi+1}.</strong> ${q.q}</div>
      <div class="rarow">
        <div class="rab ray"><div class="ral">Your Answer</div><div class="rav" style="color:${ok?'var(--acc3)':'var(--acc4)'}">${uaLetters}</div></div>
        <div class="rab rac"><div class="ral">Correct Answer</div><div class="rav" style="color:var(--acc3)">${caLetters}</div></div>
      </div>
      ${!ok?`<div class="revex">${q.exp}</div>`:''}
    </div>`;}).join('')+`</div>`;
  // Scroll results into view
  document.getElementById('quiz-results').scrollIntoView({behavior:'smooth',block:'start'});
}

// Directly launches the review modal from history, bypassing the results page
function loadHistoryReviewModal(hi){
  const h=lsGetHistory();
  const entry=h[hi];
  if(!entry||!entry.reviewData)return;
  const review=entry.reviewData.map((r,qi)=>{
    const q=Q[r.si];
    if(!q)return null;
    return{q,qi,ua:r.ua,ca:r.ca,uaDisplay:r.uaDisplay,caDisplay:r.caDisplay,optMap:r.optMap||null,ok:r.ok,si:r.si};
  }).filter(Boolean);
  if(!review.length){alert('Could not load this quiz — question data unavailable.');return;}
  window._lastReview=review;
  const incorrectOnly=document.getElementById(`hist-ionly-chk-${hi}`)?.checked||false;
  openReviewModal(0,review,incorrectOnly);
}

function restartQuiz(){
  document.getElementById('quiz-results').style.display='none';
  const qsetup=document.querySelector('#view-quiz .qsetup');
  if(qsetup)qsetup.style.display='';
  const qhist=document.getElementById('quiz-history-panel');
  if(qhist)qhist.style.display='';
  quizQs=[];quizAns={};quizDone=false;
}
function fmtTime(s){return`${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;}
function switchView(v){
  document.querySelectorAll('.view').forEach(el=>el.classList.remove('active'));
  document.querySelectorAll('.ntab').forEach(t=>t.classList.remove('active'));
  document.getElementById(`view-${v}`)?.classList.add('active');
  const idx={bank:0,quiz:1,scenarios:2,cards:3}[v]??0;
  document.querySelectorAll('.ntab')[idx]?.classList.add('active');
  if(v==='quiz'){renderQuizHistory();renderIntelDashboard();}
  // Show domain jump nav only in bank view
  const nav=document.getElementById('domain-jumpnav');
  if(nav)nav.classList.toggle('visible',v==='bank');
  // Persist active tab
  try{localStorage.setItem(lsKey('active_tab'),v);}catch(e){}
}

function renderDomainJumpNav(){
  const nav=document.getElementById('domain-jumpnav');
  if(!nav)return;
  nav.innerHTML=DOMAINS.map((d,i)=>`<button class="djn-btn" style="border-color:${d.color};color:${d.color}" onclick="jumpDomain(${i})" title="${d.name}">D${i+1}</button>`).join('');
}

// ── Bank Question Flagging ──
function toggleFlag(idx){
  if(flaggedIds.has(idx))flaggedIds.delete(idx);else flaggedIds.add(idx);
  lsSaveFlagged();
  // update bank button if present
  const btn=document.getElementById(`flag-${idx}`);
  if(btn){btn.classList.toggle('flagged',flaggedIds.has(idx));btn.textContent=flaggedIds.has(idx)?'⚑ Flagged':'⚐ Flag';}
  // update quiz modal flag button if the current question matches
  const qmBtn=document.getElementById('qm-flag-btn');
  if(qmBtn&&quizQs[quizModalIdx]&&quizQs[quizModalIdx].origIdx===idx){
    qmBtn.classList.toggle('flagged',flaggedIds.has(idx));
    qmBtn.textContent=flaggedIds.has(idx)?'⚑ Flagged':'⚐ Flag';
  }
}

function toggleFlagQuizModal(){
  const q=quizQs[quizModalIdx];
  if(!q)return;
  toggleFlag(q.origIdx);
}

document.addEventListener('DOMContentLoaded', initApp);

// ── REVIEW MODAL ──────────────────────────────────────────────────────────────
let modalReview=[]; // [{q,qi,ua,ca,ok}]
let modalIdx=0;
let modalShowIncorrectOnly=false;

function openReviewModal(startIdx, reviewArr, incorrectOnly){
  const arr=reviewArr||[];
  modalShowIncorrectOnly=!!incorrectOnly;
  modalReview=incorrectOnly?arr.filter(r=>!r.ok):arr;
  if(!modalReview.length) return;
  // Find actual index in modal list (startIdx is index in original arr; map to filtered)
  const targetItem=arr[startIdx];
  const mappedIdx=targetItem?Math.max(0,modalReview.indexOf(targetItem)):0;
  modalIdx=Math.max(0,Math.min(mappedIdx,modalReview.length-1));
  renderModal();
  document.getElementById('review-modal').classList.add('open');
  document.body.style.overflow='hidden';
}

function closeReviewModal(){
  document.getElementById('review-modal').classList.remove('open');
  document.body.style.overflow='';
}

function renderModal(){
  const K=['A','B','C','D','E','F','G'];
  const item=modalReview[modalIdx];
  if(!item) return;
  const {q,qi,ua,ca,ok}=item;
  // uaDisplay/caDisplay: shuffled positions (what user saw during quiz)
  const uaD=item.uaDisplay||ua;
  const caD=item.caDisplay||ca;
  const total=modalReview.length;
  // header status
  const statusEl=document.getElementById('modal-status');
  statusEl.className='revst '+(ok?'cst':'wst');
  statusEl.innerHTML=(ok?'✓ CORRECT':'✗ INCORRECT');
  // domain badge
  document.getElementById('modal-domain').textContent='D'+(q.d+1)+': '+DOMAINS[q.d].name;
  // question
  document.getElementById('modal-qtext').textContent=q.q;
  // options — show in quiz presentation order (shuffled), using stored optMap
  const optsList=document.getElementById('modal-opts');
  const om=item.optMap||q.optMap||null;
  let displayOpts;
  if(om){
    // Reconstruct the shuffled order from the original Q opts + saved optMap
    // om[shuffledPos] = origPos  →  shuffledOpts[shuffledPos] = origQ.opts[om[shuffledPos]]
    const origQ=(item.si>=0&&item.si<Q.length)?Q[item.si]:q;
    displayOpts=om.map(origPos=>origQ.opts[origPos]);
  } else {
    displayOpts=q.opts;
  }
  optsList.innerHTML=displayOpts.map((o,oi)=>{
    // oi is the shuffled/display position; use uaD/caD (also shuffled positions) for highlighting
    const isCorrect=caD.includes(oi);
    const isUserPick=uaD.includes(oi);
    let cls='modal-opt';
    if(isCorrect) cls+=' correct';
    else if(isUserPick) cls+=' incorrect';
    else cls+=' neutral';
    return`<li class="${cls}"><span class="modal-optk">${K[oi]}</span><span>${formatOpt(o)}</span></li>`;
  }).join('');
  // answer summary — use display (shuffled) labels to match what user saw
  document.getElementById('modal-your-ans').innerHTML='<div class="modal-ans-lbl">Your Answer</div><div class="modal-ans-val" style="color:'+(ok?'var(--acc3)':'var(--acc4)')+('">'+(uaD.length?uaD.map(a=>K[a]).join(', '):'Not answered')+'</div>');
  document.getElementById('modal-correct-ans').innerHTML='<div class="modal-ans-lbl">Correct Answer</div><div class="modal-ans-val" style="color:var(--acc3)">'+(caD.map(a=>K[a]).join(', '))+'</div>';
  // explanation
  document.getElementById('modal-exp').innerHTML=q.exp||'No explanation available.';
  // nav
  document.getElementById('modal-nav-info').textContent=(modalIdx+1)+' / '+total;
  document.getElementById('modal-prev').disabled=modalIdx===0;
  document.getElementById('modal-next').disabled=modalIdx===total-1;
  // difficulty badge + personal note (merged from patch)
  const si=item.si;
  // Inject difficulty badge next to domain in modal header
  const domainEl=document.getElementById('modal-domain');
  if(domainEl&&q.difc&&!domainEl.querySelector('.difc-badge')){
    const span=document.createElement('span');
    span.className='difc-badge';
    span.innerHTML=' '+getDiffBadge(q);
    domainEl.appendChild(span);
  }
  // Show personal note in review modal if exists
  const notes=getNotes();
  let noteEl=document.getElementById('modal-note-area');
  if(!noteEl){
    const expEl=document.getElementById('modal-exp');
    if(expEl){
      noteEl=document.createElement('div');
      noteEl.id='modal-note-area';
      noteEl.className='modal-note-area';
      expEl.parentNode.insertBefore(noteEl,expEl);
    }
  }
  if(noteEl){
    const note=si>=0?notes[si]:'';
    if(note){
      noteEl.innerHTML=`<div class="modal-note-label">📝 My Note</div><div class="modal-note-text">${note.replace(/</g,'&lt;')}</div>`;
      noteEl.style.display='block';
    }else{
      noteEl.innerHTML=`<button class="modal-add-note-btn" onclick="openNoteModal(${si})">📝 Add a note to this question</button>`;
      noteEl.style.display='block';
    }
  }
}

function modalNav(dir){
  modalIdx=Math.max(0,Math.min(modalReview.length-1,modalIdx+dir));
  renderModal();
}

document.addEventListener('keydown',function(e){
  // Data modal Escape (checked first to match former capture-phase priority)
  if(e.key==='Escape'&&document.getElementById('data-modal').classList.contains('open')){
    closeDataModal();return;
  }
  // Note modal Escape (checked first to match former capture-phase priority)
  if(e.key==='Escape'&&document.getElementById('note-modal')?.classList.contains('open')){
    closeNoteModal();return;
  }
  // Study mode shortcuts
  const studyOverlay=document.getElementById('study-overlay');
  if(studyOverlay&&studyOverlay.classList.contains('open')){
    if(e.key===' '||e.key==='Enter'){e.preventDefault();revealStudyAnswer();}
    if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();studyNav(1);}
    if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();studyNav(-1);}
    if(e.key==='g'||e.key==='G'){e.preventDefault();studyGotIt();}
    if(e.key==='Escape'){closeStudyMode();}
    return;
  }
  // Quiz modal shortcuts
  const quizModal=document.getElementById('quiz-modal');
  if(quizModal&&quizModal.classList.contains('open')){
    if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();quizModalNav(1);}
    if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();quizModalNav(-1);}
    if(e.key==='Escape'){e.preventDefault();cancelQuiz();}
    if(e.key==='f'||e.key==='F'){e.preventDefault();toggleFlagQuizModal();}
    // Number keys 1-4 select that option for current question
    const optIdx={'1':0,'2':1,'3':2,'4':3,'5':4,'a':0,'b':1,'c':2,'d':3,'e':4,'A':0,'B':1,'C':2,'D':3,'E':4}[e.key];
    if(optIdx!==undefined&&!quizDone){e.preventDefault();quizSelOpt(quizModalIdx,optIdx);}
    return;
  }
  // Review modal shortcuts
  const modal=document.getElementById('review-modal');
  if(!modal.classList.contains('open'))return;
  if(e.key==='Escape') closeReviewModal();
  if(e.key==='ArrowRight'||e.key==='ArrowDown') modalNav(1);
  if(e.key==='ArrowLeft'||e.key==='ArrowUp') modalNav(-1);
},true);

// ── V10 PATCH: DATA EXPORT / IMPORT ─────────────────────────────────────────
// "⇅ Data" button is in static HTML — see header in <body>

// DATA_KEYS is built dynamically after config loads (see initApp → getDataKeys)
let DATA_KEYS = [];
function getDataKeys(){
  const bankKeys = (CFG && CFG.banks ? CFG.banks : []).map(b => lsKey('qstats_'+b.id));
  return [
    lsKey('learned'), lsKey('starred'), lsKey('flagged'),
    ...bankKeys,
    lsKey('quiz_history'), lsKey('app_version'), lsKey('dark'),
    lsKey('instant_feedback'), lsKey('active_tab'),
    lsKey('streak'), lsKey('notes'),
  ];
}
let _dmPending=null;

function openDataModal(){
  renderDmStats();
  document.getElementById('data-modal').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeDataModal(){
  document.getElementById('data-modal').classList.remove('open');
  document.body.style.overflow='';
  _dmPending=null;
  document.getElementById('dm-preview').style.display='none';
  document.getElementById('dm-import-status').textContent='';
  document.getElementById('dm-import-status').className='data-status';
  document.getElementById('dm-export-status').textContent='';
  document.getElementById('dm-export-status').className='data-status';
  document.getElementById('dm-file').value='';
}
function renderDmStats(){
  let quizCount=0,flaggedCount=0,learnedCount=0;
  try{quizCount=JSON.parse(localStorage.getItem(lsKey('quiz_history'))||'[]').length;}catch(e){}
  try{flaggedCount=JSON.parse(localStorage.getItem(lsKey('flagged'))||'[]').length;}catch(e){}
  try{learnedCount=JSON.parse(localStorage.getItem(lsKey('learned'))||'[]').length;}catch(e){}
  // Count attempted questions across all configured banks
  const bankStats=(CFG&&CFG.banks?CFG.banks:[]).map(b=>{
    let att=0;
    try{const qs=JSON.parse(localStorage.getItem(lsKey('qstats_'+b.id))||'[]');att=qs.filter(s=>s&&(s.c+s.w)>0).length;}catch(x){}
    return{v:att,l:`${b.id} Qs attempted`};
  });
  document.getElementById('dm-stat-grid').innerHTML=[
    {v:quizCount,l:'Quizzes taken'},
    ...bankStats,
    {v:flaggedCount,l:'Flagged Qs'},
    {v:learnedCount,l:'Cards learned'},
  ].map(c=>`<div class="data-stat-card"><div class="data-stat-val">${c.v}</div><div class="data-stat-lbl">${c.l}</div></div>`).join('');
}
function doExport(){
  const out={};
  DATA_KEYS.forEach(k=>{const v=localStorage.getItem(k);if(v!==null)out[k]=v;});
  if(!Object.keys(out).length){alert('Nothing to export \u2014 no progress data found in this browser.');return;}
  const ver=(typeof APP_VERSION!=='undefined')?APP_VERSION:'9';
  const payload=JSON.stringify({_exported:new Date().toISOString(),_appVersion:ver,data:out},null,2);
  const blob=new Blob([payload],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  const examCode=(CFG&&CFG.exam&&CFG.exam.code?CFG.exam.code.toLowerCase().replace(/[^a-z0-9]/g,'_'):'exam');
  a.download=examCode+'_progress_backup_'+new Date().toISOString().slice(0,10)+'.json';
  a.click();
  URL.revokeObjectURL(url);
  const st=document.getElementById('dm-export-status');
  st.textContent='\u2713 Exported successfully!';
  st.className='data-status ok';
  setTimeout(()=>{st.textContent='';st.className='data-status';},4000);
}
function doImport(input){
  const file=input.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=e=>{
    try{
      const parsed=JSON.parse(e.target.result);
      if(!parsed.data||typeof parsed.data!=='object')throw new Error('Invalid format \u2014 missing data block');
      _dmPending=parsed.data;
      let quizCount=0,flaggedCount=0,learnedCount=0;
      try{quizCount=JSON.parse(parsed.data[lsKey('quiz_history')]||'[]').length;}catch(x){}
      try{flaggedCount=JSON.parse(parsed.data[lsKey('flagged')]||'[]').length;}catch(x){}
      try{learnedCount=JSON.parse(parsed.data[lsKey('learned')]||'[]').length;}catch(x){}
      const bankLines=(CFG&&CFG.banks?CFG.banks:[]).map(b=>{
        let att=0;
        try{const qs=JSON.parse(parsed.data[lsKey('qstats_'+b.id)]||'[]');att=qs.filter(s=>s&&(s.c+s.w)>0).length;}catch(x){}
        return `${b.id} Qs attempted:     ${att}`;
      });
      const exportedOn=parsed._exported?new Date(parsed._exported).toLocaleDateString():'unknown';
      document.getElementById('dm-preview-body').textContent=[
        'Exported on:            '+exportedOn,
        'App version in file:    '+(parsed._appVersion||'?'),
        'Quizzes:                '+quizCount,
        ...bankLines,
        'Flagged questions:      '+flaggedCount,
        'Flash cards learned:    '+learnedCount,
        'Keys present:           '+Object.keys(parsed.data).join(', '),
      ].join('\n');
      document.getElementById('dm-preview').style.display='block';
      document.getElementById('dm-import-status').textContent='';
    }catch(err){
      const st=document.getElementById('dm-import-status');
      st.textContent='\u2717 '+err.message;
      st.className='data-status err';
      _dmPending=null;
    }
  };
  reader.readAsText(file);
  input.value='';
}
function confirmImport(){
  if(!_dmPending)return;
  DATA_KEYS.forEach(k=>{if(_dmPending[k]!==undefined)localStorage.setItem(k,_dmPending[k]);});
  _dmPending=null;
  document.getElementById('dm-preview').style.display='none';
  const st=document.getElementById('dm-import-status');
  st.textContent='\u2713 Imported successfully \u2014 reloading\u2026';
  st.className='data-status ok';
  setTimeout(()=>location.reload(),1200);
}
function cancelImport(){
  _dmPending=null;
  document.getElementById('dm-preview').style.display='none';
  document.getElementById('dm-file').value='';
  document.getElementById('dm-import-status').textContent='';
}
function resetAllProgress(){
  if(!confirm('This will permanently delete all quiz history, question stats, flagged questions, and flash card progress from this browser.\n\nExport first if you want a backup.\n\nContinue?'))return;
  DATA_KEYS.forEach(k=>localStorage.removeItem(k));
  // also remove any legacy unprefixed keys that may exist from prior installs
  const st=document.getElementById('dm-import-status');
  st.textContent='\u2713 All progress cleared \u2014 reloading\u2026';
  st.className='data-status ok';
  setTimeout(()=>location.reload(),1200);
}


// ═══════════════════════════════════════════════════════════════════════════
// V11 ENHANCEMENTS
// ═══════════════════════════════════════════════════════════════════════════

// ── FEATURE 1: EXAM SIMULATION MODE ─────────────────────────────────────────
function launchExamSimulation(){
  // Exam parameters from config (fall back to safe defaults)
  const TOTAL = (CFG && CFG.exam && CFG.exam.full_exam_questions) || 50;
  const examMins = (CFG && CFG.exam && CFG.exam.full_exam_time_minutes) || 90;
  const weights = DOMAINS.length > 0
    ? DOMAINS.map(d => parseFloat(d.weight) / 100)
    : Array(DOMAINS.length||5).fill(1 / (DOMAINS.length||5));
  const counts=weights.map((w,i)=>{
    // Allocate proportionally, min 1
    return Math.max(1,Math.round(w*TOTAL));
  });
  // Adjust rounding errors to hit exactly TOTAL
  let sum=counts.reduce((a,b)=>a+b,0);
  while(sum<TOTAL){const i=counts.indexOf(Math.min(...counts));counts[i]++;sum++;}
  while(sum>TOTAL){const i=counts.indexOf(Math.max(...counts));counts[i]--;sum--;}

  let picked=[];
  counts.forEach((n,di)=>{
    const pool=Q.map((q,i)=>({q,i})).filter(({q})=>q.d===di);
    // Weighted: unseen and wrong-heavy first
    pool.sort((a,b)=>{
      const wa=qStats[a.i].w-qStats[a.i].c;
      const wb=qStats[b.i].w-qStats[b.i].c;
      return wb-wa+(Math.random()-.5)*2;
    });
    picked=picked.concat(pool.slice(0,n).map(x=>shuffleOpts({...x.q,origIdx:x.i})));
  });
  // Shuffle question order
  for(let i=picked.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[picked[i],picked[j]]=[picked[j],picked[i]];}
  quizQs=picked;
  quizAns={};quizDone=false;quizSource='exam-sim';
  switchView('quiz');
  const setup=document.querySelector('#view-quiz .qsetup');
  if(setup)setup.style.display='none';
  const hist=document.getElementById('quiz-history-panel');
  if(hist)hist.style.display='none';
  document.getElementById('quiz-results').style.display='none';
  // Set timer from config
  if(timerInt)clearInterval(timerInt);
  timerSecs=examMins*60;
  document.getElementById('qm-timer').textContent='⏱ '+fmtTime(timerSecs);
  document.getElementById('qm-timer').style.color='';
  timerInt=setInterval(()=>{
    timerSecs--;
    const el=document.getElementById('qm-timer');
    if(el){
      el.textContent='⏱ '+fmtTime(timerSecs);
      // Feature 7: danger warning at ≤5 min
      if(timerSecs<=300&&timerSecs>0){
        el.style.color='#dc2626';
        el.classList.add('timer-danger');
      }
    }
    if(timerSecs<=0){clearInterval(timerInt);submitQuiz();}
  },1000);
  // Disable instant feedback for simulation
  const ifCb=document.getElementById('instant-feedback');
  if(ifCb)ifCb.checked=false;
  openQuizModal();
}

// ── FEATURE 6: STUDY STREAK ──────────────────────────────────────────────────
function getStreak(){
  try{
    const data=JSON.parse(localStorage.getItem(lsKey('streak'))||'{}');
    return{count:data.count||0,lastDate:data.lastDate||null};
  }catch(e){return{count:0,lastDate:null};}
}
function updateStreak(){
  const today=new Date().toISOString().slice(0,10);
  let{count,lastDate}=getStreak();
  if(lastDate===today)return; // already logged today
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
  if(lastDate===yesterday){count++;}else{count=1;}
  try{localStorage.setItem(lsKey('streak'),JSON.stringify({count,lastDate:today}));}catch(e){}
  renderStreakBadge();
}
function renderStreakBadge(){
  const el=document.getElementById('streak-badge');
  if(!el)return;
  const{count}=getStreak();
  if(count>=2){
    el.textContent='🔥 '+count+'-day streak';
    el.style.display='inline-flex';
  }else{
    el.style.display='none';
  }
}

// ── FEATURE 5: PERSONAL NOTES ────────────────────────────────────────────────
function getNotes(){
  try{return JSON.parse(localStorage.getItem(lsKey('notes'))||'{}');}catch(e){return{};}
}
function saveNote(idx,text){
  const notes=getNotes();
  if(text.trim()){notes[idx]=text.trim();}else{delete notes[idx];}
  try{localStorage.setItem(lsKey('notes'),JSON.stringify(notes));}catch(e){}
}
function openNoteModal(idx){
  const notes=getNotes();
  const q=Q[idx];
  if(!q)return;
  document.getElementById('note-modal-qtext').textContent=q.q;
  document.getElementById('note-textarea').value=notes[idx]||'';
  document.getElementById('note-modal').dataset.idx=idx;
  document.getElementById('note-modal').classList.add('open');
  document.body.style.overflow='hidden';
  setTimeout(()=>document.getElementById('note-textarea').focus(),50);
}
function closeNoteModal(){
  document.getElementById('note-modal').classList.remove('open');
  document.body.style.overflow='';
}
function saveNoteFromModal(){
  const modal=document.getElementById('note-modal');
  const idx=parseInt(modal.dataset.idx);
  const text=document.getElementById('note-textarea').value;
  saveNote(idx,text);
  closeNoteModal();
  // Refresh note button in the bank card (stable q.idx == array index for bank)
  const noteBtn=document.getElementById(`note-btn-${idx}`);
  if(noteBtn){
    const hasNote=!!text.trim();
    noteBtn.className='note-btn'+(hasNote?' has-note':'');
    noteBtn.title=hasNote?'Edit note':'Add note';
    noteBtn.textContent=hasNote?'📝 Note':'📝';
  }
  // If review modal is open, refresh it to show updated note
  const reviewModal=document.getElementById('review-modal');
  if(reviewModal&&reviewModal.classList.contains('open')){
    renderModal();
  }
}

// ── FEATURE 3 & 8: MASTERY INDICATORS & MASTERY FILTER ──────────────────────
function getMasteryClass(idx){
  const s=qStats[idx];
  if(!s)return'unseen';
  const tot=s.c+s.w;
  if(tot===0)return'unseen';
  const acc=s.c/tot;
  if(acc>=0.6)return'mastered';
  if(acc>=0.3)return'struggling';
  return'failing';
}

// ── FEATURE 4: WEAK ZONE DRILL ───────────────────────────────────────────────
function launchWeakZoneDrill(){
  // Questions attempted at least once, sorted by worst accuracy
  const candidates=Q.map((q,i)=>({q,i,s:qStats[i]}))
    .filter(x=>x.s.c+x.s.w>0)
    .sort((a,b)=>{
      const accA=a.s.c/(a.s.c+a.s.w);
      const accB=b.s.c/(b.s.c+b.s.w);
      if(accA!==accB)return accA-accB;
      return(b.s.w-b.s.c)-(a.s.w-a.s.c);
    });
  if(candidates.length===0){
    alert('No attempted questions yet — complete a quiz first to build your weak zone.');
    return;
  }
  const pick=candidates.slice(0,Math.min(25,candidates.length));
  quizQs=pick.map(x=>shuffleOpts({...x.q,origIdx:x.i}));
  for(let i=quizQs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[quizQs[i],quizQs[j]]=[quizQs[j],quizQs[i]];}
  quizAns={};quizDone=false;quizSource='weak-zone';
  switchView('quiz');
  const setup=document.querySelector('#view-quiz .qsetup');
  if(setup)setup.style.display='none';
  const hist=document.getElementById('quiz-history-panel');
  if(hist)hist.style.display='none';
  document.getElementById('quiz-results').style.display='none';
  if(timerInt)clearInterval(timerInt);
  document.getElementById('qm-timer').textContent='⏱ Untimed';
  document.getElementById('qm-timer').style.color='';
  openQuizModal();
}

// ── FEATURE 7: TIMER DANGER WARNING ─────────────────────────────────────────
// Patched directly into generateQuiz timer interval and launchExamSimulation above.

// ── FEATURE 2: DIFFICULTY TAGS ───────────────────────────────────────────────
// Difficulty badge helper used in renderQ and quiz modal
function getDiffBadge(q,cls='qtag'){
  if(!q.difc)return'';
  const lbls={easy:'EASY',med:'MED',hard:'HARD'};
  const lbl=lbls[q.difc];
  if(!lbl)return'';
  return`<span class="${cls} ${q.difc}">${lbl}</span>`;
}

// ── REPLACE renderQ: add mastery border, difficulty badge, note button ────────
function renderQ(q,qi){
  const K=['A','B','C','D','E','F','G'];
  const typeLabel=q.type==='single'?'SINGLE CHOICE':'MULTIPLE CHOICE';
  const src=q.src?(SRC[q.src]||q.src):'';
  const idxs=q.opts.map((_,i)=>i);
  for(let i=idxs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idxs[i],idxs[j]]=[idxs[j],idxs[i]];}
  const sOpts=idxs.map(i=>q.opts[i]);
  const sAns=q.ans.map(a=>idxs.indexOf(a));
  const opts=sOpts.map((o,oi)=>`<li class="qopt" id="bopt-${q.idx}-${oi}"><span class="qoptk">${K[oi]}</span><span>${formatOpt(o)}</span></li>`).join('');
  const corrLetters=sAns.map(a=>K[a]).join(', ');
  // V11: mastery class, difficulty badge, note button
  const mc=getMasteryClass(q.idx);
  const diffBadge=getDiffBadge(q);
  const notes=getNotes();
  const hasNote=!!notes[q.idx];
  const noteLabel=hasNote?'📝 Note':'📝';
  const noteCls='note-btn'+(hasNote?' has-note':'');
  const noteTitle=hasNote?'Edit note':'Add note';
  return `<div class="qcard mastery-${mc}" id="qc-${q.idx}" data-domain="${q.d}" data-type="${q.type}" data-text="${q.q.toLowerCase()} ${q.opts.join(' ').toLowerCase()}">
    <div class="qmeta">
      <span class="qnum">Q${qi+1}</span>
      <span class="qtag ${q.type}">${typeLabel}</span>
      <span class="qsrc">${src}</span>
      ${diffBadge}
      <button class="${noteCls}" id="note-btn-${q.idx}" title="${noteTitle}" onclick="event.stopPropagation();openNoteModal(${q.idx})">${noteLabel}</button>
    </div>
    <div class="qtext">${q.q}</div>
    <ul class="qopts">${opts}</ul>
    <div class="qacts">
      <button class="btnrev" id="br-${q.idx}" onclick="toggleA(${q.idx})">Reveal Answer</button>
      <button class="btn-flag${flaggedIds.has(q.idx)?' flagged':''}" id="flag-${q.idx}" onclick="toggleFlag(${q.idx})">${flaggedIds.has(q.idx)?'⚑ Flagged':'⚐ Flag'}</button>
    </div>
    <div class="ansblock" id="ab-${q.idx}">
      <div class="anslbl">Correct Answer</div>
      <div class="anstxt">${corrLetters}</div>
      <div class="exp">${q.exp}</div>
    </div>
  </div>`;
}

// submitQuiz streak update is patched directly into the original function below

// Timer danger warning is already patched directly into generateQuiz timer interval.

// ── INIT V11 ──────────────────────────────────────────────────────────────────

// ── Question Bank Loading ─────────────────────────────────────────────────────
let currentBank = 'primary';

async function loadBank(bankId) {
  try {
    const res = await fetch('/api/questions?bank=' + bankId);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    Q = await res.json();
    currentBank = bankId;
    Q.forEach((q, i) => q.idx = i);
    qStats = Q.map(() => ({c: 0, w: 0}));
    lsLoadQStats();
    renderStats(); renderLegend(); renderBank();
    renderScenarios(); renderIntelDashboard(); renderQuizHistory();
    const lbl = document.getElementById('active-bank-label');
    if (lbl) {
      const bankCfg = CFG && CFG.banks ? CFG.banks.find(b => b.id === bankId) : null;
      lbl.textContent = bankCfg ? `${bankCfg.id} · ${Q.length}Q` : `${bankId} · ${Q.length}Q`;
    }
    const sel = document.getElementById('bank-selector');
    if (sel) sel.value = bankId;
  } catch (err) {
    console.error('Failed to load bank:', err);
    alert('Could not load question bank "' + bankId + '".\nMake sure the server is running:\n  python server.py');
  }
}

function onBankChange(sel) {
  const newBank = sel.value;
  if (newBank === currentBank) return;
  if (quizQs.length > 0 && !quizDone) {
    if (!confirm('Switching banks will cancel the current quiz. Continue?')) {
      sel.value = currentBank;
      return;
    }
    quizQs = []; quizAns = {}; quizDone = false;
    clearInterval(timerInt); timerInt = null;
    const qp = document.getElementById('quiz-paper');
    const qs = document.getElementById('qsetup');
    if (qp) qp.style.display = 'none';
    if (qs) qs.style.display = 'block';
  }
  loadBank(newBank);
}

// Post-init DOM enhancements — called by initApp() after DOM + config are ready
function initDomEnhancements(){
  renderStreakBadge();
  // Inject Weak Zone Drill button into intel panel
  const intelHeader=document.querySelector('.intel-panel-header');
  if(intelHeader){
    const wzBtn=document.createElement('button');
    wzBtn.className='btnsm weak-zone-btn';
    wzBtn.innerHTML='🎯 Weak Zone Drill';
    wzBtn.onclick=launchWeakZoneDrill;
    intelHeader.appendChild(wzBtn);
  }
  // Add mastery + difficulty filters to bank filter row
  const srow=document.querySelector('.srow');
  if(srow){
    const mastSel=document.createElement('select');
    mastSel.className='fsel';mastSel.id='filter-mastery';
    mastSel.innerHTML='<option value="">All Mastery</option><option value="mastered">🟢 Mastered</option><option value="struggling">🟡 Struggling</option><option value="failing">🔴 Failing</option><option value="unseen">⚪ Unseen</option>';
    mastSel.onchange=filterBank;
    const diffSel=document.createElement('select');
    diffSel.className='fsel';diffSel.id='filter-diff';
    diffSel.innerHTML='<option value="">All Difficulty</option><option value="easy">Easy</option><option value="med">Medium</option><option value="hard">Hard</option>';
    diffSel.onchange=filterBank;
    const revealBtn=srow.querySelector('button');
    srow.insertBefore(diffSel,revealBtn);
    srow.insertBefore(mastSel,revealBtn);
  }
}


// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE ENGINE — config-driven initialisation
// ═══════════════════════════════════════════════════════════════════════════

// Populate all subject-specific DOM elements from CFG + DOMAINS + SC
function populateDynamicDOM(){
  if(!CFG) return;

  // 1. Document title
  document.title = CFG.app.title || 'Exam Prep';

  // 2. Logo
  const logo = document.querySelector('.logo');
  if(logo) logo.innerHTML = `${CFG.app.logo_primary||'Exam'} <span>${CFG.app.logo_accent||'Prep'}</span> — ${CFG.app.logo_suffix||'Exam Prep'} · <span id="logo-stats" style="font-size:.9em;opacity:.8">…</span>`;

  // 3. Hero section
  const heroTitle = document.getElementById('hero-title');
  const heroDesc  = document.getElementById('hero-desc');
  if(heroTitle) heroTitle.innerHTML = `${CFG.exam.hero_title_line1||'Exam'} <em>${CFG.exam.hero_title_accent||''}</em><br>${CFG.exam.hero_title_line2||'Prep'}`;
  if(heroDesc)  heroDesc.textContent = CFG.exam.hero_description || '';

  // 4. Domain filter dropdown
  const filterDomain = document.getElementById('filter-domain');
  if(filterDomain) filterDomain.innerHTML = '<option value="">All Domains</option>' +
    DOMAINS.map((d,i)=>`<option value="${i}">D${i+1} — ${d.name}</option>`).join('');

  // 5. Source filter dropdown
  const filterSrc = document.getElementById('filter-src');
  if(filterSrc) filterSrc.innerHTML = '<option value="">All Sources</option>' +
    Object.entries(SRC).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');

  // 6. Bank selector
  const bankSel = document.getElementById('bank-selector');
  if(bankSel) bankSel.innerHTML = (CFG.banks||[]).map(b=>`<option value="${b.id}">${b.label||b.id}</option>`).join('');

  // 7. Quiz domain selector
  const qdom = document.getElementById('qdom');
  if(qdom) qdom.innerHTML =
    '<option value="all">All Domains (Weighted)</option>' +
    DOMAINS.map((d,i)=>`<option value="${i}">D${i+1} — ${d.name}</option>`).join('') +
    '<option value="flagged">⚑ Flagged Questions Only</option>' +
    '<option value="fresh">✨ Never Seen Before</option>';

  // 8. Flashcard domain tabs
  const fcDtabs = document.getElementById('fc-dtabs');
  if(fcDtabs) fcDtabs.innerHTML =
    '<button class="fc-dtab active" data-d="" onclick="setFcDomain(this,\'\')">ALL</button>' +
    DOMAINS.map((d,i)=>{
      const short = d.name.split(/[\s,&]/)[0].toUpperCase().slice(0,8);
      return `<button class="fc-dtab" data-d="${i}" onclick="setFcDomain(this,'${i}')">D${i+1} · ${short}</button>`;
    }).join('');

  // 9. Scenario filter tabs
  const scStabs = document.getElementById('sc-stabs');
  if(scStabs) scStabs.innerHTML =
    '<button class="sc-stab active" data-s="" onclick="setScFilter(this,\'\')">All Scenarios</button>' +
    SC.map((_,i)=>`<button class="sc-stab" data-s="${i}" onclick="setScFilter(this,'${i}')">Scenario ${String(i+1).padStart(2,'0')}</button>`).join('');

  // 10. Scenarios nav tab count
  const scenariosNtab = document.querySelector('.ntab[data-view="scenarios"]');
  if(scenariosNtab) scenariosNtab.textContent = SC.length ? `${SC.length} Scenarios` : 'Scenarios';

  // 11. Flash card header logo
  const fcHeaderLogo = document.querySelector('.fc-header-logo');
  if(fcHeaderLogo) fcHeaderLogo.innerHTML = `${CFG.app.logo_primary||'Exam'} <span>${CFG.app.logo_accent||'Prep'}</span> · Flash Cards`;

  // 12. Exam simulation button
  const examSimBtn = document.querySelector('.exam-sim-btn');
  if(examSimBtn) examSimBtn.textContent = `\uD83C\uDF93 Simulate Full Exam (${CFG.exam.full_exam_questions||50}Q · ${CFG.exam.full_exam_time_minutes||90} min)`;

  // 13. Active bank label (before loadBank runs)
  const activeLbl = document.getElementById('active-bank-label');
  if(activeLbl && CFG.banks && CFG.banks.length > 0) activeLbl.textContent = `${CFG.banks[0].id} · loading…`;
}

// Main async entry point
async function initApp(){
  // Step 1: Load config
  try{
    const cfgRes = await fetch('/api/config');
    if(!cfgRes.ok) throw new Error('HTTP ' + cfgRes.status);
    CFG = await cfgRes.json();
  }catch(err){
    console.error('Failed to load config.json:', err);
    document.body.innerHTML = `<div style="padding:2rem;font-family:monospace;color:#c45e08">
      <h2>&#9888; Could not load config.json</h2>
      <p>Make sure the server is running: <strong>python server.py</strong></p>
      <p>Error: ${err.message}</p></div>`;
    return;
  }

  // Step 2: Derive globals from config
  DOMAINS     = CFG.domains || [];
  SRC         = CFG.sources || {};
  LS_PFX      = (CFG.app && CFG.app.localStorage_prefix) || 'study_';
  APP_VERSION = (CFG.app && CFG.app.version) || '1';
  DATA_KEYS   = getDataKeys();
  SC = (CFG.scenarios || []).map((s,i) => ({
    n: s.title, c: s.color,
    num: String(i+1).padStart(2,'0'),
    doms: s.domains, desc: s.description,
  }));

  // Step 3: Load flashcards
  try{
    const fcRes = await fetch('/api/flashcards');
    if(fcRes.ok){ CARDS = await fcRes.json(); fcOrder = CARDS.map((_,i)=>i); }
  }catch(err){ console.warn('Flashcards unavailable:', err); CARDS=[]; fcOrder=[]; }

  // Step 4: Populate subject-specific DOM
  populateDynamicDOM();

  // Step 5: Core init (LS, dark mode, view routing)
  init();

  // Step 6: Load default question bank
  const defaultBank = (CFG.banks && CFG.banks.length > 0) ? CFG.banks[0].id : 'primary';
  await loadBank(defaultBank);

  // Step 7: Post-init DOM enhancements (weak-zone btn, mastery filter)
  initDomEnhancements();
}

// ── Question Import (client-side JSON file loading) ────────────────────────
// Allows loading questions from a local JSON file without restarting the server.
// Format: an array of question objects, or {"bankId": [...]} object.
function openImportQModal(){
  document.getElementById('import-q-modal')?.classList.add('open');
}
function closeImportQModal(){
  document.getElementById('import-q-modal')?.classList.remove('open');
  const inp=document.getElementById('import-q-file');
  if(inp)inp.value='';
}
function handleImportQFile(input){
  const file=input.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=e=>{
    try{
      let parsed=JSON.parse(e.target.result);
      let questions=Array.isArray(parsed)?parsed:[];
      if(!questions.length && typeof parsed==='object'){
        const firstKey=Object.keys(parsed)[0];
        if(firstKey) questions=parsed[firstKey];
      }
      if(!questions.length) throw new Error('No questions found in file');
      const st=document.getElementById('import-q-status');
      st.textContent=`\u2713 Ready to load ${questions.length} questions. Click Load to replace current bank.`;
      st.className='data-status ok';
      input._parsed=questions;
    }catch(err){
      const st=document.getElementById('import-q-status');
      st.textContent='\u2717 '+err.message; st.className='data-status err';
    }
  };
  reader.readAsText(file);
}
function confirmImportQ(){
  const input=document.getElementById('import-q-file');
  const qs=input&&input._parsed;
  if(!qs||!qs.length){alert('No questions loaded yet.');return;}
  Q=qs; currentBank='imported';
  Q.forEach((q,i)=>{q.idx=i;});
  qStats=Q.map(()=>({c:0,w:0}));
  renderStats();renderLegend();renderBank();renderScenarios();renderIntelDashboard();renderQuizHistory();
  const lbl=document.getElementById('active-bank-label');
  if(lbl) lbl.textContent=`imported \u00b7 ${Q.length}Q`;
  closeImportQModal();
}
