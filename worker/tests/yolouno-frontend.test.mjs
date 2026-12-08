import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root = new URL('../../site/', import.meta.url);
const html = readFileSync(new URL('index.html',root),'utf8');
const client = readFileSync(new URL('greensync-http.js',root),'utf8');
const config = readFileSync(new URL('farm-config.js',root),'utf8');
test('site includes new CO2+lux indicators without spoofing soilTwo',()=>{
  for(const id of ['co2PpmValue','lightLuxValue','summarySoilTwo']) assert.ok(html.includes(`id="${id}"`));
  assert.ok(html.includes('Khu A: đầu dò A0'));
  assert.ok(client.includes('s.sensors?.[key]'));
});
test('canonical Cloudflare topics stay independent from old OhStem V1-V8 meanings',()=>{
  for(const [key,topic] of [['temperature','V1'],['humidity','V2'],['soilOne','V3'],['soilTwo','V4'],
     ['lightSensor','V5'],['light','V6'],['pump','V7'],['fan','V8'],['mode','V9']]){
    const regex=new RegExp(`${key}: \\{[^}]*channel: '${topic}'`);
    assert.match(config,regex);
  }
  assert.match(client,/temperature:'V1',humidity:'V2',soilOne:'V3',soilTwo:'V4',light:'V5'/);
});
test('unsafe default old OhStem provider cannot send mismatched output channels',()=>{
  const scripts=readFileSync(new URL('scripts.js',root),'utf8');
  assert.match(scripts,/if \(state\.config\.provider === 'ohstem'\) \{\s+setMqttStatus\('MQTT AGRINOVA V2/);
  assert.match(scripts,/function publishChannel\(channel, payload\) \{\s+\/\/ Hard safety barrier:[\s\S]*if \(state\.config\.provider === 'ohstem'\) return;/);
  assert.match(scripts,/function setDevice\(device, isOn, options = \{\}\) \{[\s\S]*state\.config\.provider === 'ohstem'/);
});
test('missing A0 or soil B is reset instead of retaining stale values',()=>{
  const scripts=readFileSync(new URL('scripts.js',root),'utf8');
  assert.ok(client.includes('greensync:bridge-missing-sensors'));
  assert.ok(client.includes('required.filter(k=>!data.online'));
  assert.ok(scripts.includes("window.addEventListener('greensync:bridge-missing-sensors'"));
  assert.ok(scripts.includes('state.sensors[key]=null'));
});
