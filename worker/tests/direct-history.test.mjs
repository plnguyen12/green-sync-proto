import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleBridge} from '../src/bridge.js';
import {GreenSyncMonitor,handleHistory} from '../src/monitor.js';

class KV {
  constructor(){this.map=new Map();}
  async get(k,format){const v=this.map.get(k);return v===undefined?null:format==='json'?JSON.parse(v):v;}
  async put(k,v){this.map.set(k,String(v));}
  async delete(k){this.map.delete(k);}
}
class Storage {
  constructor(){this.db=new DatabaseSync(':memory:');this.map=new Map();this.sql={exec:(query,...args)=>{const stmt=this.db.prepare(query);if(/^\s*(SELECT|WITH)/i.test(query)){const rows=stmt.all(...args).map(x=>({...x}));return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0];}};}const result=stmt.run(...args);return {rowsWritten:Number(result.changes),toArray:()=>[]};}};}
  async get(k){return structuredClone(this.map.get(k));}
  async put(k,v){this.map.set(k,structuredClone(v));}
}
const pair='monitor-pairing-test-123456';
function makeEnv(){
  const storage=new Storage();
  const obj=new GreenSyncMonitor({storage},{DEVICE_ID:'farm-01'});
  const env={DEVICE_TOKEN:'device-secret-token-0123456789',DEVICE_ID:'farm-01',DEVICE_STATE:new KV(),PUSH_PAIRING_CODE:pair,
    MONITOR_STATE:{idFromName:id=>id,get:id=>{assert.equal(id,'farm-01');return obj;}}};
  return {env,storage};
}
function telemetry(seq=1){return {deviceId:'farm-01',bootId:'1234567890abcdef',seq,
  sensors:{temperature:31.5,humidity:72,soilOne:43,soilTwo:null,light:55,lightLux:8200,co2Ppm:510},
  outputs:{light:false,pump:false,fan:false},manualMode:true,hardwareVerified:false,
  wiringProfile:'OhStem YOLO UNO GS1',thresholds:{fanOn:42,soilDry:40,lightOn:3}};}
test('YOLO UNO direct telemetry writes to existing SQLite history without browser/Camera Station',async()=>{
  const {env}=makeEnv();
  const req=new Request('https://greensync-stem.tranthanhliem-cmpp.workers.dev/api/bridge/device/telemetry',{
    method:'POST',headers:{Authorization:'Bearer '+env.DEVICE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(telemetry())});
  const res=await handleBridge(req,env,async()=>({sent:0}),{waitUntil:p=>p.catch(()=>{})});
  assert.equal(res.status,200);
  const body=await res.json();
  assert.equal(body.ok,true);
  assert.equal(body.history.stored,true);
  const historyReq=new Request('https://greensync-stem.tranthanhliem-cmpp.workers.dev/api/history?username=greensync&metric=temperature&hours=24&step=auto',{
    headers:{Authorization:'Bearer '+pair,'X-GS-Client':'a'.repeat(32)}});
  const history=await handleHistory(historyReq,env);
  assert.equal(history.status,200);
  const data=await history.json();
  assert.equal(data.stats.n,1);
  assert.equal(data.stats.avg,31.5);
});
test('direct device telemetry rejects wrong token and wrong device without recording',async()=>{
  const {env,storage}=makeEnv();
  const badToken=new Request('https://greensync-stem.tranthanhliem-cmpp.workers.dev/api/bridge/device/telemetry',{
    method:'POST',headers:{Authorization:'Bearer wrong-token','Content-Type':'application/json'},body:JSON.stringify(telemetry())});
  assert.equal((await handleBridge(badToken,env)).status,401);
  const badDevice=telemetry();badDevice.deviceId='other-device';
  const badRequest=new Request('https://greensync-stem.tranthanhliem-cmpp.workers.dev/api/bridge/device/telemetry',{
    method:'POST',headers:{Authorization:'Bearer '+env.DEVICE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(badDevice)});
  assert.equal((await handleBridge(badRequest,env)).status,404);
  assert.equal(storage.map.size,0);
});
