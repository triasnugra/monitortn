import './ambil.mjs';
import fs from 'node:fs';
import {catatanTnv2} from './catatan.mjs';
import {corongMesin} from './corong.mjs';
import {hipotesisLayer} from './hipotesis.mjs';
import {overlay} from './overlay.mjs';
import {buildCanonical} from './signals-core.mjs';
import {macroLayer} from './makro.mjs';
import {syncKalender} from './kalender-sync.mjs';
const C=JSON.parse(fs.readFileSync('config.json','utf8')),LOCAL=process.env.LOCAL_DIR,TOK=process.env.MONITOR_TOKEN;
const now=process.env.FAKE_NOW?Date.parse(process.env.FAKE_NOW):Date.now(),DAY=864e5,fin=r=>['TP','SL','kedaluwarsa'].includes(r.hasil);
async function getJ(e){
 if(LOCAL)return JSON.parse(fs.readFileSync(`${LOCAL}/${e.repo}-main/data/journal.json`,'utf8'));
 const r=await fetch(`https://raw.githubusercontent.com/${C.owner}/${e.repo}/main/data/journal.json`,{headers:TOK?{Authorization:'token '+TOK}:{}});
 if(!r.ok)throw new Error(`${e.id}: HTTP ${r.status} (repo privat? isi secret MONITOR_TOKEN)`);return r.json()}
async function lastCommit(e){if(LOCAL)return null;try{const r=await fetch(`https://api.github.com/repos/${C.owner}/${e.repo}/commits?path=data/journal.json&per_page=1`,{headers:{Accept:'application/vnd.github+json',...(TOK?{Authorization:'token '+TOK}:{})},signal:AbortSignal.timeout(10000)});if(!r.ok)return null;const j=await r.json();return j[0]?Date.parse(j[0].commit.committer.date):null}catch{return null}}
// Catatan sesi sinyal harian dari repo mesin: tnv2 = data/sesi.json, tnv2c2 = data/funnel.json (kolom d = tanggal UTC sesi).
// Dipakai untuk membedakan "sesi jalan tetapi 0 sinyal lolos" dari "sesi terlewat (cron GitHub telat/tidak jalan)".
// Bila file belum ada (mesin tn, atau mesin belum dipatch), mengembalikan null dan peringatan lama tetap dipakai.
async function getSesi(e){
 for(const f of['sesi','funnel']){try{
  let j=null;
  if(LOCAL){const p=`${LOCAL}/${e.repo}-main/data/${f}.json`;if(fs.existsSync(p))j=JSON.parse(fs.readFileSync(p,'utf8'))}
  else{const r=await fetch(`https://raw.githubusercontent.com/${C.owner}/${e.repo}/main/data/${f}.json`,{headers:TOK?{Authorization:'token '+TOK}:{},signal:AbortSignal.timeout(10000)});if(r.ok)j=await r.json()}
  if(Array.isArray(j)){const d=j.map(x=>x&&x.d).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x));if(d.length)return d}}catch{}}
 return null}
const wil=(k,n)=>{if(!n)return null;const z=1.96,p=k/n,d=1+z*z/n,c=p+z*z/(2*n),m=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n));return[(c-m)/d,(c+m)/d]};
const wk=r=>{const d=new Date(r.waktu.slice(0,10));const t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()));t.setUTCDate(t.getUTCDate()+4-(t.getUTCDay()||7));return t.getUTCFullYear()+'-'+Math.ceil(((t-Date.UTC(t.getUTCFullYear(),0,1))/DAY+1)/7)};
const net=r=>{const e=+r.entry,s=+r.sl;return +r.R-(C.costPct/100)/(Math.abs(e-s)/e)};
const sum=a=>a.reduce((x,y)=>x+y,0);
function stats(rows){const f=rows.filter(fin),tp=f.filter(r=>r.hasil==='TP').length,sl=f.filter(r=>r.hasil==='SL').length,n=f.map(net);
 const gp=sum(n.filter(x=>x>0)),gl=-sum(n.filter(x=>x<0)),Wk=new Set(f.map(wk)),days=new Set(rows.map(r=>r.waktu.slice(0,10)));
 let ci=null;if(Wk.size>=12){const g={};f.forEach(r=>(g[wk(r)]??=[]).push(net(r)));const v=Object.values(g),b=[];for(let i=0;i<2000;i++){let s=0,c=0;for(let j=0;j<v.length;j++){const x=v[Math.floor(Math.random()*v.length)];s+=sum(x);c+=x.length}b.push(s/c)}b.sort((a,c)=>a-c);ci=[b[50],b[1950]]}
 return{sinyal:rows.length,terisi:f.length,tp,sl,exp:f.length-tp-sl,tdkIsi:rows.filter(r=>r.hasil==='tidak terisi').length,menunggu:rows.filter(r=>r.hasil==='menunggu').length,
  win:tp+sl?tp/(tp+sl):null,tpRate:f.length?tp/f.length:null,winCI:wil(tp,tp+sl),netR:f.length?sum(n)/f.length:null,totalR:sum(n),pf:gl?gp/gl:null,minggu:Wk.size,hari:days.size,sinyalPerHari:days.size?rows.length/days.size:0,ci}}
const out={updated:new Date(now).toISOString(),cfg:{minTrades:C.minTrades,minWeeks:C.minWeeks},engines:[],warnings:[]};
const W=(lvl,e,t,aksi)=>out.warnings.push({lvl,e,t,aksi});
const RES={};const ENG={};const ALL=[];const px={};async function price(a){if(a in px)return px[a];try{const r=await fetch(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${a}USDT`,{signal:AbortSignal.timeout(8000)});px[a]=r.ok?+(await r.json()).price:null}catch{px[a]=null}return px[a]}
// Sumber data tunggal: signals-core.mjs memilih analisis MILIK tiap mesin (berdasar hash engine, bukan nama agen/tanggal).
const JALL={},GAGAL={};for(const e of C.engines){try{JALL[e.id]=await getJ(e)}catch(x){GAGAL[e.id]=x.message}}
const KAN=buildCanonical(JALL);
for(const [m,L] of Object.entries(KAN.laporan))console.log('kanonik',m,JSON.stringify({baris:L.baris_mesin,sendiri:L.sendiri,warisan:L.warisan_v1,twin:L.twin_dibuang}));
for(const e of C.engines){
 const J=JALL[e.id];if(!J){W('merah',e.id,'Jurnal tidak terbaca: '+GAGAL[e.id]+'. Mesin ini TIDAK ada di build ini; angka gabungan (batas harian, akhir pekan, audit, hipotesis) tidak lengkap','Jalankan ulang workflow monitor; bila berulang, periksa config.json atau secret MONITOR_TOKEN');continue}
 const OWN=new Set(KAN.rows.filter(x=>x.mesin===e.id&&x.milik==='sendiri').map(x=>x.id)),all=J.filter(r=>OWN.has(e.id+'|'+r.id)&&r.waktu>=e.start),com=all.filter(r=>r.waktu>=C.commonStart),last=all.at(-1);
 if(!last){W('merah',e.id,'Tidak ada baris jurnal untuk agen '+e.agen,'Periksa config.json');continue}
 const dd={};[...all].sort((a,b)=>a.waktu<b.waktu?-1:a.waktu>b.waktu?1:0).forEach(r=>{const d=r.waktu.slice(0,10);dd[d]=(dd[d]||0)+1;r.rk=dd[d]});
for(const r of all)ALL.push({e:e.id,w:r.waktu,d:r.waktu.slice(0,10),a:r.aset,arah:r.arah,h:r.hasil,R:fin(r)?net(r):null,rk:r.rk});
for(const r of all)RES[e.id+'|'+r.aset+'|'+r.waktu.slice(0,10)+'|'+r.arah]={h:r.hasil,R:fin(r)?net(r):null};ENG[e.id]=all;
const dir={};for(const s of['LONG','SHORT'])dir[s]=stats(all.filter(r=>r.arah===s));
 const th=tharp(all.filter(fin)),st=stats(all),sc=stats(com),s7=stats(all.filter(r=>r.waktu>=new Date(now-7*DAY).toISOString().slice(0,10)));
 const pend=(()=>{const s=new Set();return all.filter(r=>r.hasil==='menunggu').reverse().filter(r=>{const k=r.aset+'|'+r.arah+'|'+r.entry;if(s.has(k))return false;s.add(k);return true}).reverse()})();
 const dupN=all.filter(r=>r.hasil==='menunggu').length-pend.length;if(dupN>0)W('info',e.id,dupN+' sinyal menunggu duplikat (koin, arah, entry sama dengan analisis lebih baru) disembunyikan',null);for(const r of pend){const p=await price(r.aset);r.px=p;r.dist=p?(p-+r.entry)/+r.entry*100:null}
 const ready=[[st.terisi>=C.minTrades,`Trade terisi ${st.terisi}/${C.minTrades}`],[st.minggu>=C.minWeeks,`Minggu ${st.minggu}/${C.minWeeks}`],[!!st.ci&&st.ci[0]>0,'CI95 bawah R/trade > 0'],[st.pf>=1.2,'Profit factor >= 1,2']];
 if(th.ok&&th.n>=30){if(th.be<0.3)W('kuning',e.id,`Edge tipis terhadap biaya: biaya impas ${th.be.toFixed(2)}% (asumsi ${C.costPct}%). Selisih biaya/slippage kecil dapat menghapus profit`,'Uji biaya nyata di Binance (fee tier, slippage) sebelum uang sungguhan');if(th.top3!=null&&th.top3>0.5)W('kuning',e.id,`Hasil terkonsentrasi: 3 trade teratas = ${(th.top3*100).toFixed(0)}% dari total untung`,'Tanpa 3 trade itu R/trade = '+(th.meanEx3==null?'-':th.meanEx3.toFixed(2)))}
 out.engines.push({id:e.id,nama:e.nama,start:e.start,tharp:th,level:levelStat(all.filter(fin)),klaster:klasterStat(all.filter(fin)),all:st,sejakBersama:sc,tujuhHari:s7,dir,ready,layak:ready.every(x=>x[0]),
  jurnal:[...all].reverse().map(r=>{const x=+r.tx;return{w:r.waktu.slice(0,16),a:r.aset,d:r.arah,en:r.entry,sl:r.sl,tp:r.tp,h:r.hasil,R:r.R,al:r.alasan,sk:r.score??null,gr:r.grade??null,wx:Number.isFinite(x)&&x>0?new Date(x).toISOString().slice(0,16).replace('T',' '):null,wd:Number.isFinite(x)&&x>0&&+r.due===x}}),
  pending:pend.map(r=>({a:r.aset,d:r.arah,en:r.entry,sl:r.sl,tp:r.tp,px:r.px,dist:r.dist,w:r.waktu.slice(0,10),wt:r.waktu.slice(0,16),rk:r.rk}))});
 const lastAny=J.at(-1),age=(now-new Date(lastAny.waktu.replace(' UTC','Z').replace(' ','T')))/36e5;
 const SS=await getSesi(e);
 if(SS){const D=[...new Set(SS)].sort(),iso=t=>new Date(t).toISOString().slice(0,10),td=iso(now),yd=iso(now-DAY),hrU=new Date(now).getUTCHours(),last=D.at(-1);
  if(!D.includes(td)&&hrU>=12)W('kuning',e.id,`Sesi sinyal ${td} TERLEWAT: belum ada catatan sesi hari ini padahal jendela 01-12 UTC sudah lewat. Ini berarti mesin belum memindai pasar, BUKAN karena filter menolak semua coin`,'Buka repo mesin > Actions > Run workflow dengan force dicentang bila ingin sinyal terlambat; cek log step "Update jurnal sinyal"');
  else if(age>36&&(last===td||last===yd))W('info',e.id,`Tidak ada baris jurnal baru ${age.toFixed(0)} jam, tetapi sesi sinyal terakhir tercatat ${last}: mesin berjalan, memang tidak ada sinyal yang lolos filter`,null);
  else if(age>36)W('kuning',e.id,`Baris jurnal terakhir ${age.toFixed(0)} jam lalu dan sesi sinyal terakhir baru tercatat ${last}`,'Buka tab Actions di repo mesin dan cek log step "Update jurnal sinyal"');
  const d7=iso(now-7*DAY),mulai=D[0]>d7?D[0]:d7,miss=[];for(let t=Date.parse(mulai);t<Date.parse(td);t+=DAY){const d=iso(t);if(!D.includes(d))miss.push(d)}
  if(miss.length)W('info',e.id,`Sesi sinyal terlewat ${miss.length} hari dalam 7 hari terakhir (${miss.join(', ')}): pada hari itu tidak ada pemindaian, bukan filter yang menolak semua coin`,'Penyebab umum: cron GitHub telat/tidak jalan di jendela sinyal 01-12 UTC')}
 else if(age>36){const cm=await lastCommit(e),cage=cm==null?null:(now-cm)/36e5;
  if(cage!=null&&cage<=36)W('info',e.id,`Tidak ada baris jurnal baru ${age.toFixed(0)} jam, tetapi journal.json di-commit ${cage.toFixed(0)} jam lalu: workflow tampak hidup (mesin selektif)`,null);
  else W('kuning',e.id,`Baris jurnal terakhir ${age.toFixed(0)} jam lalu`+(cage==null?' (waktu commit tidak terbaca)':`, commit terakhir journal.json ${cage.toFixed(0)} jam lalu`)+'. Bisa berarti memang tidak ada sinyal, bukan workflow mati','Buka tab Actions di repo mesin sekali untuk memastikan')}
 if(st.sinyalPerHari>10)W('kuning',e.id,`Overtrading: ${st.sinyalPerHari.toFixed(0)} sinyal/hari. @eliz883: tidak harus trading tiap hari`,'Catatan untuk protokol berikutnya; mesin tidak diubah selama forward test');
 if(st.terisi<30)W('info',e.id,`Sampel kecil (${st.terisi} trade terisi): hasil belum bermakna`,'Tunggu data; jangan ubah mesin');
 const L=dir.LONG,S=dir.SHORT;
 if(L.terisi>=15&&S.terisi>=15&&(L.netR??0)<0&&(S.netR??0)>0.3)W('kuning',e.id,`Hasil bertumpu pada satu arah: LONG ${f2(L.netR)}R (n=${L.terisi}) vs SHORT ${f2(S.netR)}R (n=${S.terisi}). Kemungkinan bergantung rezim pasar`,'Hanya catatan: tunggu uji sebelum/sesudah rebound (lihat bagian Uji sebelum/sesudah rebound); mesin tidak diubah');
 if(st.sinyal&&st.tdkIsi/st.sinyal>.3)W('kuning',e.id,`${(100*st.tdkIsi/st.sinyal).toFixed(0)}% sinyal tidak terisi: entry limit terlalu jauh`,'Catatan untuk protokol berikutnya; mesin tidak diubah selama forward test');
 if(st.minggu<12)W('info',e.id,`Hanya ${st.minggu} minggu data: CI per minggu belum dapat dihitung`,'Syarat 20 minggu tetap penentu')}

// ===== Lapisan uji ala Van Tharp: SQN, sensitivitas biaya, distribusi R =====
function tharp(f){
 const n=f.length;if(n<2)return{n,ok:false};
 const g=f.map(r=>+r.R),risk=f.map(r=>Math.abs(+r.entry-+r.sl)/+r.entry);
 const mean=a=>a.reduce((x,y)=>x+y,0)/a.length,sd=a=>{const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1))};
 const net=c=>g.map((x,i)=>x-(c/100)/risk[i]);
 const nr=net(C.costPct),m=mean(nr),s=sd(nr),sqn=s>0?Math.sqrt(n)*m/s:null,sqn100=s>0?Math.sqrt(Math.min(n,100))*m/s:null;
 const be=mean(g)/mean(risk.map(x=>1/x))*100;
 const edges=[['<= -1,1',x=>x<=-1.1],['-1,1 s/d -0,5',x=>x>-1.1&&x<=-.5],['-0,5 s/d +0,5',x=>x>-.5&&x<.5],['+0,5 s/d +1,5',x=>x>=.5&&x<1.5],['+1,5 s/d +2,5',x=>x>=1.5&&x<=2.5],['> +2,5',x=>x>2.5]];
 const srt=[...nr].sort((a,b)=>b-a),pos=srt.filter(x=>x>0).reduce((a,b)=>a+b,0),top3=srt.slice(0,3).filter(x=>x>0).reduce((a,b)=>a+b,0);
 const cls=sqn==null?'-':sqn<1.6?'buruk':sqn<2?'di bawah rata-rata':sqn<2.5?'rata-rata':sqn<3?'bagus':'sangat bagus';
 return{ok:true,n,mean:m,sd:s,sqn,sqn100,cls,be,
  biaya:[0,.1,.2,.3,.5].map(c=>({c,r:mean(net(c))})),
  dist:edges.map(([l,fn])=>({l,n:g.filter(fn).length})),
  top3:pos>0?top3/pos:null,meanEx3:n>3?mean(srt.slice(3)):null}}
// ===== Level unik: sinyal berulang dengan koin, arah, entry, SL, TP sama dihitung SATU trade independen =====
// R/level = rata-rata R sesudah biaya semua baris pada level itu (bobot sama per level).
// N efektif (Kish) = N^2 / jumlah(ukuran klaster^2): turun bila banyak baris menumpuk di sedikit level.
function levelStat(f){
 const n=f.length,g={};for(const r of f)(g[[r.aset,r.arah,r.entry,r.sl,r.tp].join('|')]??=[]).push(r);
 const L=Object.values(g),u=L.length;if(!u)return{ok:false,n,u:0};
 const lv=L.map(v=>sum(v.map(net))/v.length),m=sum(lv)/u,sd=u>1?Math.sqrt(sum(lv.map(x=>(x-m)**2))/(u-1)):null;
 const tp=L.filter(v=>v[0].hasil==='TP').length,sl=L.filter(v=>v[0].hasil==='SL').length,big=L.reduce((a,v)=>v.length>a.n?{n:v.length,a:v[0].aset,d:v[0].arah}:a,{n:0});
 const ar={};for(const s of['LONG','SHORT']){const x=L.map((v,i)=>v[0].arah===s?lv[i]:null).filter(z=>z!=null),mu=x.length?sum(x)/x.length:null,sv=x.length>1?Math.sqrt(sum(x.map(z=>(z-mu)**2))/(x.length-1)):null;ar[s]={u:x.length,mean:mu,se:sv==null?null:sv/Math.sqrt(x.length)}}
 return{ok:true,n,u,dup:n-u,arah:ar,neff:n*n/sum(L.map(v=>v.length**2)),mean:m,sd,sqn:sd>0?Math.sqrt(u)*m/sd:null,tp,sl,exp:u-tp-sl,big}}
// ===== Klaster hari-arah: semua baris terisi pada hari UTC (waktu sinyal) dan arah yang sama = SATU unit (diagnostik; tidak mengubah mesin) =====
// Alasan: puluhan SHORT koin berbeda pada hari yang sama bergerak bersama pasar, jadi bukan sampel independen. R/klaster = rata-rata R sesudah biaya per klaster (bobot sama).
function klasterStat(f){
 const g={};for(const r of f)(g[r.waktu.slice(0,10)+'|'+r.arah]??=[]).push(net(r));
 const K=Object.entries(g).map(([k,v])=>({d:k.split('|')[0],arah:k.split('|')[1],n:v.length,r:sum(v)/v.length})),u=K.length;if(!u)return{ok:false,n:f.length,u:0};
 const st=a=>{const m=a.length?sum(a)/a.length:null,sd=a.length>1?Math.sqrt(sum(a.map(x=>(x-m)**2))/(a.length-1)):null;return{u:a.length,mean:m,sd,se:sd==null?null:sd/Math.sqrt(a.length),t:sd>0?m/(sd/Math.sqrt(a.length)):null}};
 const all=st(K.map(x=>x.r)),n=f.length,besar=K.filter(x=>x.n>=10),top=K.reduce((a,x)=>x.n>a.n?x:a,{n:0});
 return{ok:true,n,u,all,arah:{LONG:st(K.filter(x=>x.arah==='LONG').map(x=>x.r)),SHORT:st(K.filter(x=>x.arah==='SHORT').map(x=>x.r))},besar:besar.length,baris_besar:sum(besar.map(x=>x.n)),top:{d:top.d,arah:top.arah,n:top.n},hari:new Set(K.map(x=>x.d)).size}}
function klasterMd(out){let m='\n## Klaster hari-arah (unit independen kasar)\n';
 for(const e of out.engines){const k=e.klaster;if(!k||!k.ok){m+=`- ${e.id}: data belum cukup\n`;continue}
  m+=`- ${e.id}: ${k.n} baris terisi = ${k.u} klaster hari-arah (${k.hari} hari); R/klaster ${f2(k.all.mean)} ± ${f2(k.all.se)} (SD ${f2(k.all.sd)}, t ${f2(k.all.t)}${k.u<30?', N<30':''}); klaster >=10 baris: ${k.besar} (memuat ${k.baris_besar} baris = ${(100*k.baris_besar/k.n).toFixed(0)}%); klaster terbesar ${k.top.d} ${k.top.arah} ${k.top.n} baris; per arah (R/klaster ± galat baku): LONG n=${k.arah.LONG.u} ${f2(k.arah.LONG.mean)} ± ${f2(k.arah.LONG.se)}, SHORT n=${k.arah.SHORT.u} ${f2(k.arah.SHORT.mean)} ± ${f2(k.arah.SHORT.se)}\n`}
 return m+'- Catatan: klaster = baris terisi dengan tanggal UTC sinyal dan arah sama. Klaster pada hari berurutan masih berkorelasi (rezim sama), jadi ini batas atas independensi. |t| < 2 berarti belum dapat dibedakan dari nol. Jangan ditafsirkan sebelum klaster >= 30.\n'}
function levelMd(out){let m='\n## Level unik (trade independen)\n';
 for(const e of out.engines){const l=e.level;if(!l||!l.ok){m+=`- ${e.id}: data belum cukup\n`;continue}
  m+=`- ${e.id}: terisi ${l.n} baris = ${l.u} level unik (duplikat ${l.dup}); N efektif ${l.neff.toFixed(0)}; R/trade per baris ${f2(e.all.netR)} vs R/level ${f2(l.mean)} (SD ${f2(l.sd)}, SQN level ${f2(l.sqn)}${l.u<30?', N<30':''}); TP/SL/kedaluwarsa per level (baris pertama) ${l.tp}/${l.sl}/${l.exp}; level paling berulang ${l.big.a} ${l.big.d} ${l.big.n}x; per arah (R/level ± galat baku antar-level): LONG n=${l.arah.LONG.u} ${f2(l.arah.LONG.mean)} ± ${f2(l.arah.LONG.se)}, SHORT n=${l.arah.SHORT.u} ${f2(l.arah.SHORT.mean)} ± ${f2(l.arah.SHORT.se)}\n`}
 return m+'- Catatan: level = koin, arah, entry, SL, TP sama. Baris di level yang sama sering keluar bersamaan, jadi bukan bukti independen. SQN level jangan ditafsirkan sebelum level unik >= 30.\n'}
function tharpMd(out){let m='\n## Uji ala Van Tharp (SQN, biaya, distribusi R)\n';
 for(const e of out.engines){const t=e.tharp;if(!t||!t.ok){m+=`- ${e.id}: data belum cukup\n`;continue}
  m+=`- ${e.id}: N=${t.n}, R/trade ${t.mean.toFixed(2)}, SD ${t.sd.toFixed(2)}, SQN ${t.sqn==null?'-':t.sqn.toFixed(2)} (SQN100 ${t.sqn100==null?'-':t.sqn100.toFixed(2)}, ${t.cls}); biaya impas ${t.be.toFixed(2)}%; biaya 0,1/0,3/0,5%: ${[1,3,4].map(i=>t.biaya[i].r.toFixed(2)).join(' / ')}R; 3 trade teratas = ${t.top3==null?'-':(t.top3*100).toFixed(0)+'%'} dari total untung; R/trade tanpa 3 teratas ${t.meanEx3==null?'-':t.meanEx3.toFixed(2)}\n    distribusi R: ${t.dist.map(d=>d.l+': '+d.n).join(' | ')}\n`}
 return m+'- Catatan: SQN bergantung pada jumlah trade; sebelum N >= 30 jangan ditafsirkan. Skala kelas SQN adalah acuan umum, cocokkan dengan buku.\n'}
function syaratMd(out){let m='\n## Syarat uang sungguhan\n';
 for(const e of out.engines)m+=`- ${e.id}: ${e.layak?'LAYAK':'BELUM LAYAK'}; `+e.ready.map(x=>(x[0]?'[OK] ':'[BELUM] ')+x[1]).join('; ')+'\n';
 return m+'- Catatan: syarat ini dihitung dari baris jurnal monitor; gerbang protokol resmi memakai hitungan mesin (lihat "Hitungan resmi mesin"). Sebelum LAYAK: risiko maks 0,25% per trade dan patuhi rem darurat.\n'}
function cocokMd(out){const E=out.eliz;if(!E)return '';let m='\n## @eliz883: kecocokan ticker dengan sinyal engine (deskriptif, bukan sinyal)\n';
 m+=`- Postingan terakhir di monitor: ${E.lastPost||'-'}; ticker disebut (30 postingan terakhir): ${E.tickers.join(', ')||'-'}\n`;
 const ada=[],tanpa=[];
 for(const c of E.cocok||[]){if(c.sinyal.some(s=>s.n.length))ada.push(`- $${c.t}: `+c.sinyal.map(s=>s.e+': '+(s.n.join('; ')||'tidak ada sinyal')).join(' | '));else tanpa.push(c.t)}
 if(ada.length)m+=ada.join('\n')+'\n';
 if(tanpa.length)m+=`- Tanpa sinyal engine (${tanpa.length} ticker): ${tanpa.join(', ')}\n`;
 return m+'- Catatan: kecocokan = ada sinyal pada koin yang sama (maks 3 sinyal terbaru per mesin dari 120 baris jurnal terbaru), BUKAN kesamaan arah, waktu, atau horizon (@eliz883 sering membahas range makro). Jangan ditafsirkan sebagai validasi mesin.\n'}
function bolongMd(out){const G=out.gapDiag;let m='\n## Diagnostik data bolong (candle harian)\n';
 if(!G)return m+'- tidak terambil (akses Binance dari Actions gagal atau diagnostik tidak berjalan)\n';
 m+=`- ${G.gagal.length}/${G.cek} koin top volume punya candle harian bolong dalam 130 hari terakhir: ${G.gagal.map(x=>x.s+' (celah '+x.gap+')').join(', ')||'tidak ada'}\n`;
 return m+'- Catatan: koin saham tokenisasi sering punya celah akhir pekan/libur bursa dan bukan tanda data rusak. Hanya diagnostik; tidak mengubah mesin.\n'}
function f2(x){return x==null?'-':x.toFixed(2)}
function proyMd(out){let m='\n## Proyeksi gerbang (laju resmi, perkiraan kasar)\n';let ada=false;
 for(const e of out.engines){const p=e.proy;if(!p)continue;ada=true;
  m+=`- ${e.id}: laju ${p.pace.toFixed(1)} trade terisi/minggu aktif; sisa ${p.sisa} minggu menuju ${out.cfg.minWeeks} (paling cepat sekitar ${p.tgl}); perkiraan trade resmi saat itu ~${Math.round(p.proy)}/${out.cfg.minTrades}${p.cukup?'':'; 150 trade pada laju ini baru sekitar '+p.tgl150}\n`}
 if(!ada)return '';
 return m+'- Catatan: laju dihitung dari hanya beberapa minggu dan bergantung rezim pasar, jadi proyeksi ini kasar. Keputusan memperpanjang jendela harus dicatat SEBELUM melihat hasil, dengan N target tetap (bukan berhenti saat hasil tampak bagus).\n'}
function splitMd(){const S=C.splitRebound;if(!S||!S.tgl)return '';
 let m=`\n## Uji sebelum/sesudah rebound (didaftarkan di muka: potong menurut tanggal sinyal UTC ${S.tgl})\n`;
 for(const [id,all] of Object.entries(ENG)){const f=all.filter(fin),a=klasterStat(f.filter(r=>r.waktu.slice(0,10)<S.tgl)),b=klasterStat(f.filter(r=>r.waktu.slice(0,10)>=S.tgl));
  const ok=b&&b.ok&&b.u>=(S.minKlaster||30);
  const ln=(k,pre)=>!k||!k.ok?'belum ada data':(pre||ok)?`${k.u} klaster, R/klaster ${f2(k.all.mean)} ± ${f2(k.all.se)}; LONG n=${k.arah.LONG.u} ${f2(k.arah.LONG.mean)} ± ${f2(k.arah.LONG.se)}, SHORT n=${k.arah.SHORT.u} ${f2(k.arah.SHORT.mean)} ± ${f2(k.arah.SHORT.se)}`:`${k.u}/${S.minKlaster||30} klaster; angka sengaja belum ditampilkan`;
  m+=`- ${id}: sebelum: ${ln(a,true)} | sesudah: ${ln(b,false)}\n`}
 return m+'- Catatan: hanya trade yang SUDAH selesai; hasil sinyal terbaru baru lengkap setelah masa order 7 hari. Potongan ditetapkan sebelum data pasca-rebound cukup supaya tidak dipilih setelah melihat hasil. Satu rezim pasca-rebound yang pendek: jangan jadikan alasan mengubah mesin.\n'}
function resmiMd(out){let m='\n## Hitungan resmi mesin (forward-report.json, satu order aktif per koin)\n';
 for(const e of out.engines){const r=e.resmi;m+=r?`- ${e.id}: terisi ${r.terisi}/${out.cfg.minTrades}, minggu berbeda ${r.minggu}/${out.cfg.minWeeks}, selesai ${r.selesai}, menunggu ${r.menunggu}, dilewati dedupe ${r.dedupe}${r.mesinLain?`, diabaikan karena mesin berubah ${r.mesinLain}`:''}; evaluasi ${r.ready?'BOLEH':'BELUM boleh'} (laporan mesin ${r.dibuat?r.dibuat.slice(0,16):'-'} UTC); monitor menghitung terisi ${e.all.terisi} baris tanpa dedupe itu\n`:`- ${e.id}: forward-report.json tidak tersedia\n`}
 return m+'- Catatan: hitungan resmi inilah yang dipakai gerbang protokol. Mesin sengaja menyembunyikan angka kinerja sampai gerbang terpenuhi.\n'}
W('kuning','monitor','Penilaian monitor memakai hasil jurnal mesin (masa order 7 hari), bukan penilaian candle sendiri, sehingga tidak ada EXPIRED 3 hari yang menutup sinyal pemenang','Bila angka monitor berbeda dari jurnal mesin, itu bug monitor: laporkan');
for(const e of out.engines)if(!e.layak)W('merah',e.id,'BELUM LAYAK uang sungguhan: '+e.ready.filter(x=>!x[0]).map(x=>x[1]).join('; '),'Jika tetap trading di Binance, risiko maks 0,25% per trade');
// Hitungan RESMI mesin (data/forward-report.json: aturan satu order aktif per koin). Hanya informasi; tidak mengubah penilaian monitor.
async function getFwd(e){try{if(LOCAL){const p=`${LOCAL}/${e.repo}-main/data/${e.fwd||'forward-report.json'}`;return fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):null}
 const r=await fetch(`https://raw.githubusercontent.com/${C.owner}/${e.repo}/main/data/${e.fwd||'forward-report.json'}`,{headers:TOK?{Authorization:'token '+TOK}:{},signal:AbortSignal.timeout(10000)});return r.ok?await r.json():null}catch{return null}}
for(const e of out.engines){const CE=C.engines.find(x=>x.id===e.id),F=await getFwd(CE);e.resmi=F&&F.counts?{terisi:F.counts.terisi,selesai:F.counts.selesai,menunggu:F.counts.menunggu,dedupe:F.counts.dilewati_dedupe,minggu:F.counts.minggu_berbeda,ready:!!F.ready,mesinLain:F.counts.diabaikan_mesin_lain||0,dibuat:F.dibuat||null,protMulai:(F.protocol&&F.protocol.mulai)||null,protEngine:(F.protocol&&F.protocol.engine)||null}:null;
 if(e.resmi&&e.resmi.protMulai&&e.resmi.protMulai.slice(0,10)<e.start)W('merah',e.id,`Hitungan resmi memakai protokol yang mulai ${e.resmi.protMulai.slice(0,10)}, lebih awal dari start mesin ${e.start}: angka gerbang bisa mencakup baris warisan mesin lain`,'Periksa field fwd di config.json (file forward-report mana yang dibaca) dan forward-protocol di repo mesin')}
for(const e of out.engines){const r=e.resmi;if(!r||!(r.minggu>=3)||!(r.terisi>=0))continue;
 const pace=r.terisi/r.minggu,sisa=Math.max(0,out.cfg.minWeeks-r.minggu),proy=r.terisi+pace*sisa,tg=w=>new Date(now+w*7*DAY).toISOString().slice(0,10),
  tgl150=pace>0?tg(Math.max(0,(out.cfg.minTrades-r.terisi)/pace)):'-';
 e.proy={pace,sisa,proy,tgl:tg(sisa),tgl150,cukup:proy>=out.cfg.minTrades};
 if(!e.proy.cukup&&sisa>0)W('info',e.id,`Laju resmi ${pace.toFixed(1)} trade terisi/minggu aktif: saat minggu ke-${out.cfg.minWeeks} (paling cepat sekitar ${e.proy.tgl}) perkiraan hanya ~${Math.round(proy)}/${out.cfg.minTrades} trade; 150 trade baru tercapai sekitar ${tgl150}`,'Sudah diputuskan 2026-12-28: tunggu sampai 150 trade DAN 20 minggu (lihat catatan); bukan keputusan mesin')}
let EZ=[];try{EZ=JSON.parse(fs.readFileSync('data/eliz-posts.json','utf8'))}catch{}
const tick=new Set();EZ.slice(-30).forEach(p=>[...p.teks.matchAll(/\$([A-Z]{2,10})/g)].forEach(m=>{if(!['EUR','USD','TOTAL','OTHERS','DXY'].includes(m[1]))tick.add(m[1])}));
out.eliz={posts:EZ.slice(-10).reverse(),tickers:[...tick],lastPost:EZ.at(-1)?.tgl||null,cocok:[...tick].map(t=>({t,sinyal:out.engines.map(e=>({e:e.id,n:e.jurnal.slice(0,120).filter(r=>r.a===t).slice(0,3).map(r=>r.d+' '+r.w.slice(5,10)+' '+r.h)}))}))};
if(!EZ.length)W('kuning','eliz','data/eliz-posts.json kosong','Tambahkan postingan terbaru @eliz883');
else if((now-new Date(EZ.at(-1).tgl))/DAY>3)W('kuning','eliz',`Postingan @eliz883 terakhir di monitor sudah ${((now-new Date(EZ.at(-1).tgl))/DAY).toFixed(0)} hari`,'Perbarui data/eliz-posts.json');
fs.mkdirSync('site',{recursive:true});const OV=await overlay(out,C,RES,ALL);
// Kalender makro (FOMC/CPI/NFP/opsi Deribit): peringatan ke depan + uji jendela event. Tidak mengubah mesin.
const pw=w=>{let x=String(w).replace(' UTC','').replace(' ','T');if(!/(Z|[+-]\d\d:\d\d)$/.test(x))x+='Z';return Date.parse(x)};
const SYNC=await syncKalender({cfg:C.makro?.sinkron,now,cacheUrl:`https://${C.owner}.github.io/monitortn/kalender-auto.json`,local:!!process.env.LOCAL_DIR&&process.env.FORCE_SYNC!=='1'});
if(SYNC.simpan){fs.mkdirSync('site',{recursive:true});fs.writeFileSync('site/kalender-auto.json',JSON.stringify(SYNC.simpan))}
const EVM=macroLayer({cfg:C.makro,now,auto:SYNC,trades:ALL.map(x=>({t:pw(x.w),r:x.R,tp:x.h==='TP'}))});
out.makro=EVM.makro;{const o={merah:0,kuning:1,info:2};out.warnings.unshift(...EVM.warnings.sort((a,b)=>o[a.lvl]-o[b.lvl]))}const f=(x,d=2)=>x==null?'-':x.toFixed(d),pc=x=>x==null?'-':(100*x).toFixed(0)+'%';
const CAT=await catatanTnv2({C,ENG,JALL,out,now});out.catatan=CAT.out;out.warnings.unshift(...CAT.warnings);
const COR=await corongMesin({C,now,LOCAL,TOK});out.corong=COR.out;out.warnings.unshift(...COR.warnings);
// Penghitung hipotesis + kalkulator usulan penyaring (hanya membaca; tidak mengubah mesin).
const HIP=hipotesisLayer({C,ENG,out,now});out.hipotesis=HIP.out;out.warnings.unshift(...HIP.warnings);
let md=`# Laporan monitor untuk Claude (${out.updated})\n\n## Kinerja (hasil jurnal mesin, biaya ${C.costPct}% pulang-pergi)\n| Mesin | Sinyal | Terisi | TP/SL | Win TP/(TP+SL) | Win CI95 | TP/terisi | R/trade | PF | Minggu | Sejak ${C.commonStart}: terisi / R/trade | Layak uang nyata? |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
for(const e of out.engines)md+=`| ${e.nama} | ${e.all.sinyal} | ${e.all.terisi} | ${e.all.tp}/${e.all.sl} | ${pc(e.all.win)} | ${e.all.winCI?pc(e.all.winCI[0])+'-'+pc(e.all.winCI[1]):'-'} | ${pc(e.all.tpRate)} | ${f(e.all.netR)} | ${f(e.all.pf)} | ${e.all.minggu} | ${e.sejakBersama.terisi} / ${f(e.sejakBersama.netR)} | ${e.layak?'LAYAK':'BELUM'} |\n`;
md+=`\n## LONG vs SHORT\n`;for(const e of out.engines)md+=`- ${e.id}: LONG n=${e.dir.LONG.terisi} R/trade ${f(e.dir.LONG.netR)}; SHORT n=${e.dir.SHORT.terisi} R/trade ${f(e.dir.SHORT.netR)}\n`;
md+=syaratMd(out);md+=`\n## Warning\n`;for(const w of out.warnings)md+=`- [${w.lvl}] ${w.e}: ${w.t}${w.aksi?' -> '+w.aksi:''}\n`;
md+=`\n## Postingan terbaru @eliz883 (tickers: ${out.eliz.tickers.join(', ')||'-'})\n`;for(const p of out.eliz.posts.slice(0,5))md+=`- ${p.tgl}: ${p.teks.slice(0,400)}\n`;
md+=OV+EVM.md+CAT.md+COR.md+tharpMd(out)+levelMd(out)+klasterMd(out)+resmiMd(out)+proyMd(out)+splitMd()+HIP.md+cocokMd(out)+bolongMd(out);md+=`\n## Permintaan\nEvaluasi laporan ini, cocokkan dengan postingan @eliz883 di atas, lalu buatkan full coding perbaikan (zip utuh siap commit lewat GitHub web UI). Prinsip: jangan ubah core.mjs/trade-sim.mjs selama forward test tanpa memulai protokol baru; jujur soal sampel kecil dan rezim pasar. Unggah zip repo mesin terbaru bila perlu diverifikasi.\n`;
if(Object.keys(GAGAL).length)md=`> BUILD TIDAK LENGKAP: jurnal ${Object.keys(GAGAL).join(', ')} gagal diambil. Jangan bandingkan angka gabungan dengan laporan lain.\n\n`+md;
out.laporan=md;
let LG=[];if(!LOCAL){const r=await fetch(`https://${C.owner}.github.io/monitortn/laporan-log.json`);if(r.ok)LG=await r.json();else if(r.status!==404)throw new Error('laporan-log.json HTTP '+r.status+': build dihentikan agar riwayat tidak hilang')}
if(process.env.LOG_IN)LG=JSON.parse(fs.readFileSync(process.env.LOG_IN,'utf8'));
// Rekonstruksi laporan untuk tanggal yang terlewat (hanya 3 hari terakhir). BUKAN snapshot asli: dihitung ulang dari jurnal per akhir hari (WIB).
function recon(d){const cut=Date.parse(d)+864e5-7*36e5-1,ts=r=>Date.parse(r.waktu.replace(' UTC','Z').replace(' ','T'));
 let m=`# Laporan REKONSTRUKSI tanggal ${d} (dibuat ${out.updated.slice(0,10)}; BUKAN snapshot asli)\n\nDihitung ulang dari jurnal mesin dengan hanya memakai data sampai akhir ${d} (WIB). Hasil trade yang baru selesai setelah itu dianggap belum selesai. TIDAK mencakup kondisi pasar, keputusan monitor, dan harga pada hari itu.\n\n## Kinerja (biaya ${C.costPct}% pulang-pergi)\n| Mesin | Sinyal | Terisi | TP/SL | Win | R/trade | PF |\n|---|---|---|---|---|---|---|\n`;
 const T={engines:[]},D2=[];
 for(const [id,all] of Object.entries(ENG)){const rows=all.filter(r=>ts(r)<=cut).map(r=>r.tx&&r.tx>cut&&r.hasil!=='menunggu'?{...r,hasil:'menunggu'}:r);
  const st=stats(rows),th=tharp(rows.filter(fin)),dl=stats(rows.filter(r=>r.arah==='LONG')),ds=stats(rows.filter(r=>r.arah==='SHORT'));
  m+=`| ${id} | ${st.sinyal} | ${st.terisi} | ${st.tp}/${st.sl} | ${pc(st.win)} | ${f(st.netR)} | ${f(st.pf)} |\n`;
  D2.push(`- ${id}: LONG n=${dl.terisi} R/trade ${f(dl.netR)}; SHORT n=${ds.terisi} R/trade ${f(ds.netR)}`);T.engines.push({id,tharp:th})}
 m+=`\n## LONG vs SHORT\n${D2.join('\n')}\n`+tharpMd(T);
 const P=EZ.filter(p=>p.tgl.slice(0,10)<=d).slice(-5).reverse();
 m+=`\n## Postingan @eliz883 sampai ${d}\n${P.map(p=>`- ${p.tgl}: ${p.teks.slice(0,400)}`).join('\n')||'- tidak ada'}\n`;
 return m+`\n## Permintaan\nEvaluasi laporan rekonstruksi ini seperti laporan biasa, dengan catatan bahwa ia dihitung ulang dari jurnal, bukan snapshot asli.\n`}
// Satu laporan per tanggal (WIB). Laporan hari ini terus diperbarui; mulai besok ia membeku dan tampil 3 hari.
const wibD=iso=>new Date(new Date(iso).getTime()+7*36e5).toISOString().slice(0,10);
const hari=wibD(out.updated);
LG=LG.map(x=>x.d?x:{...x,d:wibD(x.t)});
for(const k of [3,2,1]){const d=new Date(Date.parse(hari)-k*864e5).toISOString().slice(0,10);if(!LG.some(x=>x.d===d))LG.push({id:d.replace(/-/g,'')+'0000',d,t:out.updated,md:recon(d),rekon:true})}
let cur=LG.find(x=>x.d===hari);
if(cur){cur.t=out.updated;cur.md=md}else{cur={id:hari.replace(/-/g,'')+'0000',d:hari,t:out.updated,md};LG.push(cur)}
out.hariIni=hari;out.hariId=cur.id;
const batas=new Date(Date.parse(hari)-4*864e5).toISOString().slice(0,10);
LG=LG.filter(x=>x.d>=batas).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0);
out.log=LG.map(x=>x.d===hari?{...x,md:''}:x);
fs.mkdirSync('site',{recursive:true});fs.writeFileSync('site/laporan-log.json',JSON.stringify(LG));
fs.mkdirSync('site',{recursive:true});fs.copyFileSync('index.html','site/index.html');if(fs.existsSync('vendor'))fs.cpSync('vendor','site/vendor',{recursive:true});fs.writeFileSync('site/data.json',JSON.stringify(out));fs.writeFileSync('site/laporan.md',md);console.log('OK',out.engines.length,'mesin,',out.warnings.length,'warning')