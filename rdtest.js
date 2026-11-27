const fs=require('fs'), vm=require('vm');
const A=require('./engine.js'); const P=require('./personas.js');
const ctx={console, URL, location:{href:'http://x/'}}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync('src/reader.js','utf8')+';this.N=rdNormalize;this.R=rdRaw;this.S=rdScrub;this.C=rdNeedsCheck;this.P=rdPrompt;this.M=rdMerge;this.V=rdVerifyApply;this.VP=rdVerifyPrompt;this.SV=rdSalvage;this.PA=rdParse;this.CALL=rdCall;this.EX=rdExtract;this.TOK=rdTextOK;this.RP=rdResultPage;this.RF=rdRef;this.EG=rdEgfr;', ctx);
let ok=0, bad=0; const eq=(a,b,m)=>{ if(JSON.stringify(a)===JSON.stringify(b)) ok++; else { bad++; console.log('FAIL',m,JSON.stringify(a),'!=',JSON.stringify(b)); } };
const j=JSON.parse(fs.readFileSync('sample/precomputed.json','utf8'));
// PII injection
j.items.unshift({key:'other',label:'성명',value:'김순자',confidence:1},{key:'other',label:'주민등록번호',value:'580412-2******',confidence:1},{key:'other',label:'비고',value:'연락처 010-****-5521',confidence:1});
const m=ctx.N(j); const raw=ctx.R(m,'2026-11-12'); const rec=A.parseRecord(raw); const ref=A.parseRecord(P.KIM_RECORD);
eq(m.dropped,3,'pii dropped'); eq(JSON.stringify(m).includes('580412'),false,'no rrn'); eq(JSON.stringify(m).includes('김순자'),false,'no name');
const keys=r=>r.lines.flatMap(l=>l.found.map(f=>f.k)).sort();
eq(keys(rec),keys(ref),'same findings as hand-entered record');
eq(rec.meas.bmi,ref.meas.bmi,'bmi'); eq(rec.labs,ref.labs,'labs'); eq(rec.hp,{...ref.hp,date:'2026-11-12'},'hp');
eq(rec.egd.findings,ref.egd.findings,'egd'); eq(rec.egd.biopsy,false,'no biopsy'); eq(rec.colo.adenomas,1,'colo'); eq(rec.colo.date,'2021-10-14','colo date');
eq(m.other.map(o=>o.key),['uric','afp','cea','tsh'],'reference items');
eq(m.items.filter(ctx.C).length,0,'nothing to check');
// range + confidence checks
const j2={items:[{key:'a1c',label:'HbA1c',value:'61',unit:'%',confidence:0.95},{key:'fpg',label:'FBS',value:'1O8',confidence:0.6},{key:'antihbc',label:'HBc Ab',value:'양성',confidence:0.9},{key:'hbsag',label:'HBsAg',value:'음성',confidence:0.9},{key:'antihbs',label:'anti-HBs',value:'음성 (2.1)',confidence:0.9}]};
const m2=ctx.N(j2); eq(m2.items.find(i=>i.key==='a1c').check,['range'],'a1c range'); eq(m2.items.find(i=>i.key==='fpg').check.includes('conf'),true,'low conf');
const r2=A.parseRecord(ctx.R(m2,'2026-01-01')); eq(r2.antiHbc,'pos','antiHbc'); eq(r2.antiHbs,'neg','antiHbs kept separate');
// duplicate keeps higher confidence
const m3=ctx.N({items:[{key:'ldl',label:'LDL',value:'152',confidence:0.7},{key:'ldl',label:'LDL-C',value:'152',confidence:0.95}]}); eq(m3.items.length,1,'dedupe'); eq(m3.items[0].conf,0.95,'dedupe conf');
eq(ctx.P('Image 1: page 1','',[1,2]).includes('part 1 of 2'),true,'prompt part');
// held numbers do not reach the engine
const r3=A.parseRecord(ctx.R(m2,'2026-01-01')); eq(r3.labs.a1c,undefined,'a1c held'); eq(ctx.R(m2,'x').map.length,ctx.R(m2,'x').lines.length,'map');
// summary text loses to detail from another call; missing-page notes are dropped; findings on two pages are joined
const mm=ctx.M([{center:'C',exam_date:'2026-10-01',items:[{key:'a1c',label:'당화혈색소 (종합소견)',value:'당화혈색소 경도 상승(1단계), 5.7 미만인 경우 정상',page:1,source:'summary',confidence:0.9},{key:'egd',label:'위내시경',value:'위축성 위염.',page:3,source:'detail',confidence:0.95}],unreadable:['상세 결과 페이지가 제공되지 않아 LDL 수치 확인 불가']},
 {items:[{key:'a1c',label:'HbA1c',value:'5.9',unit:'%',page:5,source:'detail',confidence:0.95},{key:'egd',label:'조직검사',value:'조직검사: 장상피화생.',page:6,source:'detail',confidence:0.9}],unreadable:['7쪽 하단 혈압 칸이 가려짐']}]);
const m4=ctx.N(mm); const a1=m4.items.find(i=>i.key==='a1c'); eq([a1.value,a1.page,a1.src],['5.9',5,'detail'],'detail wins');
eq(m4.unread,['7쪽 하단 혈압 칸이 가려짐'],'missing-page note dropped'); eq(m4.items.find(i=>i.key==='egd').value,'위축성 위염. 조직검사: 장상피화생.','egd joined');
eq(m4.center,'C','center');
const m5=ctx.N({items:[{key:'a1c',label:'당화혈색소',value:'당화혈색소 경도 상승(1단계)',source:'summary',page:1,confidence:0.9}]}); eq(m5.items[0].check.includes('num'),true,'summary text is not a number');

// US records: the Korean restatement feeds the parser, the document origin is kept, and a negated finding is not "advanced"
const ju=JSON.parse(fs.readFileSync('sample/us_precomputed.json','utf8'));
const mu=ctx.N(ju); const ru=A.parseRecord(ctx.R(mu,'2025-09-12'));
eq(mu.origin,'us','us origin kept'); eq(ru.hbsag,'neg','Non-reactive read as negative'); eq(ru.antiHbs,'pos','Reactive read as positive'); eq(ru.hcv,'neg','HCV non-reactive');
eq([ru.colo.adenomas, ru.colo.sizeMm, ru.colo.advanced],[2,6,false],'two small adenomas, largest 6 mm, not advanced');
eq(ru.labs.a1c,5.9,'A1c from US record'); eq(ctx.R(mu,'x').source,'Bayside Family Medicine','center kept');
eq(ctx.P('Image 1: page 1','',null).includes('value_ko'),true,'prompt asks for a Korean restatement');
const cu=A.evaluate({country:'CN',birthYear:1972,sex:'F',arrivalYear:1998,answers:{},record:Object.assign(ru,{origin:'us_doc'})},{asOf:'2026-11-23'});
eq(cu.items.find(i=>i.id==='crc_done').tier,'done','US colonoscopy keeps CRC up to date'); eq(JSON.stringify(cu.items.find(i=>i.id==='crc_done').why).includes('(Korea)'),false,'no Korea wording on a US record');


// v1.2.1: past columns never become this exam's value; SI units are converted; history reaches the engine
{
  const mp=ctx.N({exam_date:'2026-05-20',items:[
    {key:'a1c',label:'HbA1c',value:'5.7',unit:'%',past:[{date:'2025-12-10',value:'5.8'},{date:'2023-12-12',value:'5.6'}],confidence:.95},
    {key:'ldl',label:'LDL',value:'174',date:'2023-12-12',confidence:.95},{key:'ldl',label:'LDL',value:'138',confidence:.95},{key:'ldl',label:'LDL',value:'166',date:'2025-12-10',confidence:.95},
    {key:'colo',label:'대장내시경',value:'정상',date:'2018-05-09',confidence:.9}]});
  const ld=mp.items.find(i=>i.key==='ldl'); eq([ld.value,ld.date,ld.past.map(p=>p.date)],['138','',['2025-12-10','2023-12-12']],'current LDL wins over past columns in any order');
  const rp=A.parseRecord(ctx.R(mp,'2026-05-20'));
  eq(rp.labs.ldl,138,'engine gets current LDL'); eq(A.histSeries(rp,r=>r.labs.a1c).map(x=>x.v),[5.6,5.8,5.7],'A1c trend oldest first');
  eq(rp.colo.date,'2018-05-09','history-only colonoscopy keeps its date');
  const mc=ctx.N({exam_date:'2025-06-01',origin:'other',items:[{key:'fpg',label:'空腹血糖',value:'7.0',unit:'mmol/L',confidence:.9},{key:'ldl',label:'LDL-C',value:'3.36',unit:'mmol/L',confidence:.9},{key:'hb',label:'血红蛋白',value:'128',unit:'g/L',confidence:.9},{key:'a1c',label:'HbA1c',value:'48',unit:'mmol/mol',confidence:.9}]});
  eq(mc.items.map(i=>[i.key,i.value,i.unit]),[['fpg','126','mg/dL'],['a1c','6.5','%'],['ldl','130','mg/dL'],['hb','12.8','g/dL']],'SI units converted');
  eq(mc.items.every(i=>!i.check.length),true,'converted values pass range checks');
  const rc=A.parseRecord(ctx.R(mc,'2025-06-01')); eq([rc.labs.fpg,rc.labs.a1c,rc.labs.ldl,rc.labs.hb],[126,6.5,130,12.8],'converted values reach the engine');
  eq(ctx.P('Image 1: page 1','',null).includes('"past"'),true,'prompt asks for past columns separately');
}
{ // cross-checks: a report says most things twice
  const ctxM={birthYear:1963,sex:'M',asOf:'2026-11-24'};
  const base=()=>({exam_date:'2026-03-03',result_date:'2026-03-03',marks_abnormal:true,summary:'당뇨병 (당화혈색소 6.8%, 2년 전 6.6%): 내과 진료. 신기능 저하 (eGFR 72 → 51). B형간염 표면항원 양성.',items:[
    {key:'height',label:'신장',value:'168',unit:'cm',confidence:.95},{key:'weight',label:'체중',value:'72',unit:'kg',confidence:.95},{key:'other',label:'체질량지수 (BMI)',value:'25.5',unit:'kg/m²',confidence:.95},
    {key:'tc',label:'총콜레스테롤',value:'188',unit:'mg/dL',ref:'≤199',confidence:.95},{key:'hdl',label:'HDL',value:'42',unit:'mg/dL',ref:'≥41',confidence:.95},{key:'ldl',label:'LDL',value:'112',unit:'mg/dL',ref:'≤129',confidence:.95},{key:'tg',label:'중성지방',value:'170',unit:'mg/dL',ref:'≤149',flag:'H',confidence:.95},
    {key:'fpg',label:'공복혈당',value:'108',unit:'mg/dL',ref:'70~99',flag:'H',confidence:.95},{key:'a1c',label:'당화혈색소',value:'6.8',unit:'%',ref:'4~5.6',flag:'H',past:[{date:'2024-03-05',value:'6.6'}],confidence:.95},
    {key:'cr',label:'크레아티닌',value:'1.48',unit:'mg/dL',ref:'0.7~1.2',flag:'H',confidence:.95},{key:'egfr',label:'eGFR',value:'51',unit:'mL/min/1.73m²',ref:'≥60',flag:'L',past:[{date:'2024-03-05',value:'72'}],confidence:.95},
    {key:'hbsag',label:'HBsAg',value:'양성 (2,418.0)',unit:'COI',ref:'<1.0 음성',flag:'양성',confidence:.95},{key:'antihbs',label:'Anti-HBs',value:'음성 (2.0)',unit:'mIU/mL',ref:'≥10 양성',confidence:.95},
    {key:'uprot',label:'요단백',value:'음성',ref:'음성',confidence:.95},{key:'mammo',label:'유방촬영',value:'특이 소견 없음. BI-RADS 1.',confidence:.95}]});
  const xs=m=>m.items.concat(m.other).filter(r=>r.check.includes('x')).map(r=>r.key+':'+r.xwhy.join('+')).sort();
  const run=f=>{ const j=base(); f(j); return ctx.N(j,ctxM); };
  eq(xs(run(()=>{})),[],'a consistent report raises nothing'); eq(run(()=>{}).dateCheck,undefined,'dates agree');
  eq(xs(run(j=>j.items.find(i=>i.key==='a1c').value='6.6')),['a1c:summary'],'past column taken as current: the summary disagrees');
  eq(xs(run(j=>j.items.find(i=>i.key==='fpg').value='98')),['fpg:flag'],'misread glucose now sits under its own high mark');
  eq(xs(run(j=>j.items.find(i=>i.key==='ldl').value='172')),['hdl:lipid','ldl:flag+lipid','tc:lipid','tg:lipid'],'LDL above total minus HDL (and above its own range without a mark)');
  eq(xs(run(j=>j.items.find(i=>i.key==='cr').value='0.48')),['cr:flag+egfr','egfr:egfr'],'creatinine and eGFR disagree');
  eq(xs(run(j=>j.items.find(i=>i.key==='height').value='163')),['height:bmi','weight:bmi'],'height against printed BMI');
  eq(xs(run(j=>j.items.find(i=>i.key==='antihbs').value='양성 (2.0)')),['antihbs:qual'],'positive word with a negative index');
  eq(xs(run(j=>j.items.find(i=>i.key==='hbsag').value='음성 (2,418.0)')),['hbsag:qual+summary'],'negative word with a positive index and mark');
  eq(xs(run(j=>j.items.find(i=>i.key==='uprot').value='양성')),['uprot:flag'],'abnormal word result without the report mark');
  eq(xs(run(j=>j.items.find(i=>i.key==='mammo').value='특이 소견 없음. BI-RADS 4A.')),['mammo:grade'],'a 4A called unremarkable');
  eq(run(j=>j.exam_date='2025-03-03').dateCheck,'date','exam year off by one against the result column date');
  const fs1=run(j=>{ const a=j.items.find(i=>i.key==='a1c'), c=j.items.find(i=>i.key==='cr'); c.flag=''; j.items.find(i=>i.key==='egfr').flag='H'; });
  eq(xs(fs1).filter(x=>/flag/.test(x)).length>0,true,'a mark moved two rows away is still questioned');
  const sh=run(j=>{ const f=j.items.find(i=>i.key==='fpg'), a=j.items.find(i=>i.key==='tg'); a.flag=''; f.flag='H'; j.items.find(i=>i.key==='hdl').flag='H'; });
  eq(xs(sh).length>0,true,'a stray mark on a normal row is questioned');
  const si=run(j=>{ const f=j.items.find(i=>i.key==='fpg'); f.value='6.0'; f.unit=''; f.ref=''; f.flag=''; });
  const fr=si.items.find(i=>i.key==='fpg'); eq([fr.value,fr.xwhy,fr.check.includes('range')],['108',['unit'],false],'missing mmol/L recognised by size and converted');
  eq(ctx.RF('70~99'),{lo:70,hi:99},'ref range'); eq(ctx.RF('<1.0 음성'),{hi:1,strict:true},'ref cutoff'); eq(ctx.RF('남 <90, 여 <85'),null,'sex-split ref skipped');
  eq(Math.round(ctx.EG(1.48,63,false)[0]),53,'CKD-EPI 2021');
  // the summary names another test inside brackets: no false alarm
  eq(xs(run(j=>{ j.summary='공복혈당장애 (당화혈색소 6.8).'; })),[],'summary clause stops at another test name');
  // second look: agreement confirms, disagreement replaces and is shown, then the cross-checks run again
  const v1=run(j=>j.items.find(i=>i.key==='a1c').value='6.6'), L=v1.items.concat(v1.other), ia=L.findIndex(r=>r.key==='a1c'), ib=L.findIndex(r=>r.key==='ldl');
  ctx.V(v1,[{i:ia,found:true,printed:'6.8 %',same:false,value:'6.8 %'},{i:ib,found:true,printed:'112',same:true,value:''}]);
  const a2=v1.items.find(r=>r.key==='a1c');
  eq([a2.value,a2.fixedFrom,a2.check.includes('fixed'),(a2.xwhy||[]).length],['6.8','6.6',true,0],'second look fixes the past-column mistake and the summary now agrees');
  eq(v1.items.find(r=>r.key==='ldl').verified,true,'second look confirms'); eq(v1.verify,{asked:2,fixed:1,confirmed:1,added:0},'second look tally');
  // a skipped table found on the second look is added and shown; a test already read is not added twice
  const v4=run(j=>{ j.items=j.items.filter(i=>!['hbsag','antihbs'].includes(i.key)); j.summary=''; });
  ctx.V(v4,{checks:[],missing:[{key:'hbsag',label:'HBs Ag',value:'음성 (0.33)',unit:'COI',ref:'<1.0 음성',page:2,img:4,y:0.3},{key:'antihbs',label:'Anti-HBs',value:'양성 (24.0)',unit:'mIU/mL',ref:'≥10 양성',page:2},{key:'ldl',label:'LDL',value:'112',page:1}]});
  const hb=v4.items.find(r=>r.key==='hbsag'); eq([hb&&hb.added,hb&&hb.check.includes('added'),v4.verify.added,v4.items.filter(r=>r.key==='ldl').length],[true,true,2,1],'skipped results added once, existing not doubled');
  const r4=A.parseRecord(ctx.R(v4,'2026-03-03')); eq([r4.hbsag,r4.antiHbs],['neg','pos'],'added results reach the engine');
  // a "different" answer that only adds a unit or a comment confirms; a history test is never added again as this exam's
  const v5=run(j=>{ j.items.push({key:'colo',label:'대장내시경',value:'정상',date:'2022-05-10',confidence:.9}); }), L5=v5.items.concat(v5.other);
  ctx.V(v5,{checks:[{i:L5.findIndex(r=>r.key==='antihbs'),found:true,same:false,value:'음성 (2.0) mIU/mL (참고치 ≥10 양성; 2.0은 참고치 미만)'},{i:L5.findIndex(r=>r.key==='mammo'),found:true,same:false,value:'특이 소견 없음, BI-RADS 1'}],missing:[{key:'colo',label:'대장내시경',value:'정상, 용종 없음',page:2},{key:'other',label:'CA125',value:'9',page:2}]});
  eq([v5.verify.fixed,v5.verify.confirmed,v5.verify.added,v5.items.find(r=>r.key==='antihbs').value],[0,2,0,'음성 (2.0)'],'comment-only answers confirm, history and other items are not added');
  const rv=A.parseRecord(ctx.R(v1,'2026-03-03')); eq(rv.labs.a1c,6.8,'engine gets the corrected value');
  const v2=run(j=>{ const f=j.items.find(i=>i.key==='ldl'); f.value='3.36'; f.unit='mmol/L'; }), L2=v2.items.concat(v2.other), il=L2.findIndex(r=>r.key==='ldl');
  ctx.V(v2,[{i:il,found:true,printed:'2.90 mmol/L',same:false,value:'2.90 mmol/L'}]); eq(v2.items.find(r=>r.key==='ldl').value,'112','corrected SI value converted again');
  const v3=run(()=>{}), L3=v3.items.concat(v3.other); ctx.V(v3,[{i:L3.findIndex(r=>r.key==='hbsag'),found:true,same:false,value:'홍길동 800101-1234567'}]);
  eq(JSON.stringify(v3).includes('800101-1'),false,'second look cannot bring an ID number back');
  eq(ctx.VP('Image 1: page 1',[{i:0,label:'LDL',value:'112 mg/dL',page:1}]).includes('THIS exam'),true,'verify prompt names the current column');
  eq(ctx.P('Image 1: page 1','',null).includes('marks_abnormal'),true,'prompt asks whether the report marks abnormal results');
}
// ---- robustness: a cut-off answer keeps every complete result, a cut-off call asks only for the rest, a failing page does not sink the read
(async()=>{
  const full=JSON.stringify(j);
  const cut=full.slice(0, Math.floor(full.length*0.6));
  const sv=ctx.SV(cut); eq(sv.items.length>5 && sv.items.length<j.items.length,true,'salvage keeps complete items');
  eq(sv.items.every(x=>x.label&&x.value!==undefined),true,'salvaged items are whole');
  eq(ctx.PA(full).items.length,j.items.length,'full parse');
  let calls=0;
  const mk=(ans)=>({ images:true, s: async (prompt,opts)=>{ calls++; return ans(prompt,opts,calls); } });
  const page=n=>({n,blobs:[{}],text:'',textOK:false});
  const C1=mk((pr,o,k)=> k===1 ? {text:cut,truncated:true} : {text:JSON.stringify({items:j.items.slice(sv.items.length)}),truncated:false});
  const r1=await ctx.CALL(C1,[page(1),page(2)],null,null,null);
  eq(r1.items.length,j.items.length,'continuation completes the list'); eq(calls,2,'one continuation call');
  calls=0;
  const C2=mk((pr,o,k)=>{ if(/page 2/.test(pr)&&!/page 1/.test(pr)) throw Object.assign(new Error('x'),{code:'parse'}); if(/page 1/.test(pr)&&/page 2/.test(pr)) throw Object.assign(new Error('x'),{code:'parse'}); return {text:JSON.stringify({items:[{key:'fpg',label:'공복혈당',value:'98',page:1}]}),truncated:false}; });
  const r2=await ctx.EX(C2,{batches:[[page(1),page(2)]],textOnly:false},null,null,null);
  eq(r2.failed,[2],'failed page reported'); eq(r2.json.items.length,1,'other page kept');
  let threw=null; try{ await ctx.EX(mk(()=>{throw Object.assign(new Error('n'),{code:'not_granted'});}),{batches:[[page(1)]],textOnly:false},null); }catch(e){threw=e.code;}
  eq(threw,'not_granted','permission errors stop at once');
  eq(ctx.TOK('공복혈당 98 mg/dL 총콜레스테롤 201 mg/dL HDL 52 LDL 128 중성지방 105 AST 22 ALT 19 감마GTP 18 크레아티닌 0.7 사구체여과율 88 요단백 음성 요잠혈 음성 혈색소 13.1'),true,'good text layer');
  eq(ctx.TOK('\u0001\u0002'.repeat(100)),false,'broken text layer');
  eq(ctx.RP('목차 1. 검진 안내 2. 생활 습관'),false,'contents page skipped'); eq(ctx.RP('공복혈당 98 mg/dL 판정 정상'),true,'result page kept');
  console.log(ok,'pass',bad,'fail'); process.exit(bad?1:0);
})();
