// History analytics, using the existing SQLite-backed GreenSyncMonitor.
// Direct device telemetry and browser telemetry share this same store; no D1 or new Worker.
export const METRICS=Object.freeze({temperature:[-20,80],humidity:[0,100],soilOne:[0,100],lightLux:[0,1000000],light:[0,100],co2Ppm:[0,100000]});
const fields=Object.keys(METRICS),HOUR=3600,RETENTION=8*86400,MAX_FARMS=20;
export const validHistoryUser=v=>typeof v==='string'&&v.length>=1&&v.length<=100&&!/[\s/+#\x00-\x1f\x7f]/.test(v);
const err=(status,message)=>Object.assign(Error(message),{status});
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export function validateHistorySensors(s){
  if(!s||typeof s!=='object'||Array.isArray(s))throw err(400,'Dữ liệu cảm biến không hợp lệ.');
  const values=fields.map(k=>{const v=s[k];if(v===null||v===undefined)return null;const [lo,hi]=METRICS[k];if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw err(400,'Dữ liệu '+k+' không hợp lệ.');return v;});
  return values.every(v=>v===null)?null:values;
}
export function rangeParams(params,now){
  const hours=Number(params.get('hours')||24);if(!Number.isInteger(hours)||hours<12||hours>168)throw err(400,'Khoảng thời gian phải từ 12–168 giờ.');
  const metric=params.get('metric')||'temperature';if(!Object.hasOwn(METRICS,metric))throw err(400,'Cảm biến không hợp lệ.');
  const auto=hours<=12?5:hours<=24?10:hours<=48?15:hours<=120?30:60;
  const step=params.get('step')==='auto'||!params.has('step')?auto:Number(params.get('step'));
  if(![1,5,10,15,30,60].includes(step)||hours*60/step>10080)throw err(400,'Giãn cách không hợp lệ.');
  return {hours,metric,step,start:now-hours*HOUR,end:now};
}
export class HistoryStore {
  constructor(storage){this.storage=storage;this.ready=false;this.lastCleanup=-Infinity;}
  db(){const sql=this.storage.sql;if(!sql)throw err(503,'SQLite MONITOR_STATE chưa sẵn sàng.');if(!this.ready){
    sql.exec(`CREATE TABLE IF NOT EXISTS gs_sensor_history_v1 (username TEXT NOT NULL, ts INTEGER NOT NULL, temperature REAL, humidity REAL, soilOne REAL, lightLux REAL, light REAL, co2Ppm REAL, PRIMARY KEY(username,ts)) WITHOUT ROWID`);
    sql.exec('CREATE INDEX IF NOT EXISTS gs_sensor_history_v1_ts ON gs_sensor_history_v1(ts)');this.ready=true;
  }return sql;}
  cleanup(now){const sql=this.db();if(now-this.lastCleanup>=900){sql.exec('DELETE FROM gs_sensor_history_v1 WHERE ts < ?',now-RETENTION);this.lastCleanup=now;}}
  record(username,sensors,observedAt,nowMs){
    if(!validHistoryUser(username))throw err(400,'Username MQTT không hợp lệ.');
    if(!Number.isFinite(observedAt)||observedAt<nowMs-30000||observedAt>nowMs+10000)throw err(400,'Dữ liệu quá cũ.');
    const values=validateHistorySensors(sensors);if(!values)return false;
    const now=Math.floor(nowMs/1000),ts=Math.floor(Math.min(observedAt,nowMs)/60000)*60;this.cleanup(now);const sql=this.db();
    // Limit active usernames within a small single-Worker installation.
    if(!sql.exec('SELECT 1 AS found FROM gs_sensor_history_v1 WHERE username=? LIMIT 1',username).toArray().length&&sql.exec('SELECT COUNT(DISTINCT username) AS n FROM gs_sensor_history_v1').one().n>=MAX_FARMS)throw err(429,'Đã đạt giới hạn 20 nhà kính có lịch sử.');
    const r=sql.exec(`INSERT INTO gs_sensor_history_v1 (username,ts,temperature,humidity,soilOne,lightLux,light,co2Ppm) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(username,ts) DO UPDATE SET
      temperature=COALESCE(excluded.temperature,gs_sensor_history_v1.temperature),
      humidity=COALESCE(excluded.humidity,gs_sensor_history_v1.humidity),
      soilOne=COALESCE(excluded.soilOne,gs_sensor_history_v1.soilOne),
      lightLux=COALESCE(excluded.lightLux,gs_sensor_history_v1.lightLux),
      light=COALESCE(excluded.light,gs_sensor_history_v1.light),
      co2Ppm=COALESCE(excluded.co2Ppm,gs_sensor_history_v1.co2Ppm)`,username,ts,...values);
    return r.rowsWritten>0;
  }
  readSummary(params,now){
    const user=params.get('username');if(!validHistoryUser(user))throw err(400,'Username MQTT không hợp lệ.');
    const {hours,start,end}=rangeParams(new URLSearchParams({username:user,hours:params.get('hours')||'24',metric:'temperature',step:'auto'}),now);
    this.cleanup(now);const sql=this.db();
    const fieldsSql=fields.map(k=>`AVG(${k}) AS ${k}`).join(', ');
    const stats=sql.exec(`SELECT ${fieldsSql}, COUNT(*) AS samples FROM gs_sensor_history_v1 WHERE username=? AND ts>=? AND ts<=?`,user,start,end).one();
    const latest=sql.exec('SELECT MAX(ts) AS ts FROM gs_sensor_history_v1 WHERE username=? AND ts>=? AND ts<=?',user,start,end).one().ts;
    return reply({ok:true,username:user,hours,start,end,averages:Object.fromEntries(fields.map(k=>[k,stats[k]])),samples:stats.samples,latest});
  }
  read(params,now,asCsv=false){
    const user=params.get('username');if(!validHistoryUser(user))throw err(400,'Username MQTT không hợp lệ.');
    const {hours,metric,step,start,end}=rangeParams(params,now);this.cleanup(now);const sql=this.db();
    if(asCsv){const rows=sql.exec('SELECT ts,temperature,humidity,soilOne,lightLux,light,co2Ppm FROM gs_sensor_history_v1 WHERE username=? AND ts>=? AND ts<=? ORDER BY ts LIMIT 10081',user,start,end).toArray();
      const csv=['timestamp_utc,'+fields.join(','),...rows.map(r=>[new Date(r.ts*1000).toISOString(),...fields.map(k=>r[k]??'')].join(','))].join('\r\n');
      return new Response(csv,{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="greensync-history.csv"'}});
    }
    // metric is fixed by the whitelist. User input and ranges are bound values.
    const seconds=step*60,points=sql.exec(`SELECT CAST(ts / ? AS INTEGER)*? AS t, AVG(${metric}) AS avg, MIN(${metric}) AS min, MAX(${metric}) AS max, COUNT(${metric}) AS n FROM gs_sensor_history_v1 WHERE username=? AND ts>=? AND ts<=? GROUP BY t ORDER BY t`,seconds,seconds,user,start,end).toArray();
    const stats=sql.exec(`SELECT AVG(${metric}) AS avg, MIN(${metric}) AS min, MAX(${metric}) AS max, COUNT(${metric}) AS n FROM gs_sensor_history_v1 WHERE username=? AND ts>=? AND ts<=?`,user,start,end).one();
    const latest=sql.exec('SELECT MAX(ts) AS ts FROM gs_sensor_history_v1 WHERE username=? AND ts>=? AND ts<=?',user,start,end).one().ts;
    return reply({ok:true,username:user,hours,metric,step,start,end,points,stats,latest});
  }
  handle(req,now){try{const u=new URL(req.url);if(u.pathname==='/history-summary')return this.readSummary(u.searchParams,Math.floor(now/1000));return this.read(u.searchParams,Math.floor(now/1000),u.pathname==='/history-export');}catch(e){return reply({ok:false,error:e.status?e.message:'Lịch sử tạm thời chưa khả dụng.'},e.status||503);}}
}
