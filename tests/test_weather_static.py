from pathlib import Path
import json,re,unittest,zipfile
ROOT=Path(__file__).resolve().parents[1]
SITE=ROOT/'site'
class GreenSyncWeatherStaticTests(unittest.TestCase):
 def test_panel_precedes_environment_section(self):
  html=(SITE/'index.html').read_text()
  self.assertEqual(html.count('id="gsWeather"'),1)
  self.assertLess(html.index('id="gsWeather"'),html.index('Thông số môi trường'))
 def test_monitor_has_exactly_one_visible_soil_condition_row(self):
  html=(SITE/'index.html').read_text()
  monitor=html.split('id="view-monitor"',1)[1].split('id="view-settings"',1)[0]
  self.assertEqual(monitor.count('Tình trạng đất'),1)
  self.assertEqual(monitor.count('>Đất khu A<'),0)
  self.assertEqual(monitor.count('>Đất khu B<'),0)
 def test_hidden_hooks_keep_legacy_summary_unbroken(self):
  html=(SITE/'index.html').read_text()
  self.assertIn('hidden aria-hidden="true" id="soilOneValue"',html)
  self.assertIn('hidden aria-hidden="true" id="soilTwoValue"',html)
  code=(SITE/'scripts.js').read_text()
  self.assertIn("setText('soilConditionValue'",code)
 def test_weather_assets_precached_in_pwa(self):
  sw=(SITE/'service-worker.js').read_text()
  for name in ('weather-panel.js','weather-panel.css'):
   self.assertIn(name,sw)
   self.assertTrue((SITE/name).is_file())
 def test_user_provided_site_url_and_no_public_secrets(self):
  js=(SITE/'push-config.js').read_text()
  self.assertIn('https://greensync-stem.tranthanhliem-cmpp.workers.dev',js)
  self.assertNotIn('APP_ACCESS_TOKEN =',js)
 def test_deploy_configuration_hosts_assets_and_cron(self):
  w=json.loads((ROOT/'worker/wrangler.greensync.jsonc').read_text())
  self.assertEqual(w['name'],'greensync-stem')
  self.assertEqual(w['vars']['ALLOW_REAL_OUTPUTS'],'false')
  self.assertEqual(w['assets']['directory'],'../site')
  self.assertIn('*/15 * * * *',w['triggers']['crons'])
  self.assertEqual(w['vars']['SITE_ORIGIN'],'https://greensync-stem.tranthanhliem-cmpp.workers.dev')
 def test_firmware_preserved_byte_for_byte_from_previous_release(self):
  archived=Path('/mnt/data/GreenSync_V3_1_Http_Audit_Full_Source.zip')
  if not archived.exists():self.skipTest('previous archive unavailable on clean checkout')
  with zipfile.ZipFile(archived) as z:
   for f in (ROOT/'firmware').rglob('*.py'):
    rel=f.relative_to(ROOT)
    self.assertEqual(f.read_bytes(),z.read('GreenSync/'+rel.as_posix()),str(rel))
if __name__=='__main__': unittest.main()
