// Read-only analytics service. Does not send commands to devices.
export const METRICS = Object.freeze({temperature:[-20,80],humidity:[0,100],soilOne:[0,100],lightLux:[0,1000000],light:[0,100],co2Ppm:[0,100000]});
const fields=Object.keys(METRICS), USER=/^[A-Za-z0-9_-]{1,100}$/, TOKEN=/^[A-Za-z0-9_-]{32,128}$/;
const HOUR=3600, DAY=86400, RETENTION=8*DAY;
const defaults={12:5,24:10,48:15,72:30,120:30,168:60};
function err(status,message){return Object.assign(new Error(message),{status});}
function originHeaders(req,env){const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};const o=req.headers.get('Origin');if(o&&(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).includes(o)){h['Access-Control-Allow-Origin']=o;h['Access-Control-Allow-Headers']='Authorization, Content-Type';h['Access-Control-Allow-Methods']='GET, POST, OPTIONS';h['Access-Control-Max-Age']='600';}return h;}
const reply=(body,status,h)=>new Response(JSON.stringify(body),{status,headers:h});
async function equal(a,b){if(!TOKEN.test(a||'')||!TOKEN.test(b||''))return false;const enc=new TextEncoder();const [x,y]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(a)),crypto.subtle.digest('SHA-256',enc.encode(b))]);const u=new Uint8Array(x),v=new Uint8Array(y);let d=0;for(let i=0;i<u.length;i++)d|=u[i]^v[i];return d===0;}
async function authorize(req,env,user,kind){if(!USER.test(user||''))throw err(400,'Invalid MQTT username');let accounts;try{accounts=JSON.parse(env.HISTORY_ACCOUNTS||'{}');}catch{throw err(503,'Account configuration unavailable');}const entry=Object.hasOwn(accounts,user)?accounts[user]:null;const token=(req.headers.get('Authorization')||'').match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1];if(!await equal(token,entry?.[kind]))throw err(401,'Unauthorized');}
export function validateSensors(value){if(!value||typeof value!=='object'||Array.isArray(value))throw err(400,'Invalid sensors');const out=fields.map(k=>{const v=value[k];if(v===null||v===undefined)return null;const [lo,hi]=METRICS[k];if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw err(400,'Invalid '+k);return v;});if(out.every(x=>x===null))throw err(400,'No fresh sensor values');return out;}
export function rangeParams(params,now){const hours=Number(params.get('hours')||24);if(!Number.isInteger(hours)||hours<12||hours>168)throw err(400,'hours must be 12–168');const metric=params.get('metric')||'temperature';if(!Object.hasOwn(METRICS,metric))throw err(400,'Invalid metric');const auto=hours<=12?5:hours<=24?10:hours<=48?15:hours<=120?30:60;const step=params.get('step')==='auto'||!params.has('step')?auto:Number(params.get('step'));if(![1,5,10,15,30,60].includes(step)||hours*60/step>10080)throw err(400,'Invalid step');return {hours,metric,step,end:now,start:now-hours*HOUR};}
async function body(req){const length=Number(req.headers.get('Content-Length')||0);if(length>2048)throw err(413,'Body too large');const reader=req.body?.getReader();if(!reader)throw err(400,'Missing body');const parts=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw err(413,'Body too large');}parts.push(value);}}finally{reader.releaseLock();}const b=new Uint8Array(size);let p=0;for(const a of parts){b.set(a,p);p+=a.length;}try{return JSON.parse(new TextDecoder().decode(b));}catch{throw err(400,'Invalid JSON');}}
export default {async fetch(req,env){const h=originHeaders(req,env),url=new URL(req.url),o=req.headers.get('Origin');try{
 if(o&&!h['Access-Control-Allow-Origin'])throw err(403,'Origin not allowed');
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
 const now=Math.floor(Date.now()/1000),path=url.pathname;
 if(path==='/api/history/record'&&req.method==='POST'){
   const data=await body(req);if(!data||typeof data!=='object')throw err(400,'Invalid body');const user=data.username;await authorize(req,env,user,'write');const values=validateSensors(data.sensors);const ts=Math.floor(now/60)*60;
   // One immutable sample per username per minute; retry does not duplicate.
   const result=await env.HISTORY.prepare('INSERT OR IGNORE INTO sensor_history (username,ts,temperature,humidity,soilOne,lightLux,light,co2Ppm) VALUES (?,?,?,?,?,?,?,?)').bind(user,ts,...values).run();
   return reply({ok:true,ts,inserted:!!result.meta?.changes},200,h);
 }
 if(path==='/api/history'&&req.method==='GET'){
   const user=url.searchParams.get('username');await authorize(req,env,user,'read');const {hours,metric,step,start,end}=rangeParams(url.searchParams,now);const seconds=step*60;
   // metric is from the fixed whitelist, other values are bound parameters.
   const [series,stats,last]=await env.HISTORY.batch([
    env.HISTORY.prepare(`SELECT CAST(ts / ? AS INTEGER)*? AS t, AVG(${metric}) AS avg, MIN(${metric}) AS min, MAX(${metric}) AS max, COUNT(${metric}) AS n FROM sensor_history WHERE username=? AND ts>=? AND ts<=? GROUP BY t ORDER BY t`).bind(seconds,seconds,user,start,end),
    env.HISTORY.prepare(`SELECT AVG(${metric}) AS avg, MIN(${metric}) AS min, MAX(${metric}) AS max, COUNT(${metric}) AS n FROM sensor_history WHERE username=? AND ts>=? AND ts<=?`).bind(user,start,end),
    env.HISTORY.prepare('SELECT MAX(ts) AS ts FROM sensor_history WHERE username=?').bind(user)
   ]);
   return reply({ok:true,username:user,hours,metric,step,start,end,points:series.results,stats:stats.results[0],latest:last.results[0]?.ts??null},200,h);
 }
 if(path==='/api/history/export'&&req.method==='GET'){
   const user=url.searchParams.get('username');await authorize(req,env,user,'read');const {start,end}=rangeParams(url.searchParams,now);
   const r=await env.HISTORY.prepare('SELECT ts,temperature,humidity,soilOne,lightLux,light,co2Ppm FROM sensor_history WHERE username=? AND ts>=? AND ts<=? ORDER BY ts LIMIT 10081').bind(user,start,end).all();const csv=['timestamp_utc,'+fields.join(','),...r.results.map(x=>[new Date(x.ts*1000).toISOString(),...fields.map(k=>x[k]??'')].join(','))].join('\r\n');return new Response(csv,{headers:{...h,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="greensync-history.csv"'}});
 }
 return reply({ok:false,error:'Not found'},404,h);
 }catch(e){return reply({ok:false,error:e.status?e.message:'Service unavailable'},e.status||503,h);}},async scheduled(_event,env){await env.HISTORY.prepare('DELETE FROM sensor_history WHERE ts < ?').bind(Math.floor(Date.now()/1000)-RETENTION).run();}};
