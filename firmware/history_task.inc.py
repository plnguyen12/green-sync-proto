# BEGIN GREENSYNC HISTORY ADDON
# Configure once locally. MQTT_USERNAME is reused from the original firmware.
# Never commit the actual token or Wi-Fi credentials. HTTPS verification required.
HISTORY_HOST = 'NHAP_HISTORY_WORKER_HOST'  # hostname only, no https://
HISTORY_WRITE_TOKEN = 'NHAP_WRITE_TOKEN'
HISTORY_CA_FILE = 'history_ca.der'  # trusted CA for the actual Worker certificate
HISTORY_INTERVAL_MS = 60000

async def _history_post(payload, ctx):
    import uasyncio as aio
    writer = None
    try:
        reader, writer = await aio.open_connection(HISTORY_HOST, 443, ssl=ctx, server_hostname=HISTORY_HOST)
        raw = json.dumps(payload).encode('utf-8')
        header = ('POST /api/history/record HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n' % (HISTORY_HOST,HISTORY_WRITE_TOKEN,len(raw))).encode()
        writer.write(header + raw)
        await writer.drain()
        status = await reader.readline()
        if not (status.startswith(b'HTTP/1.1 200 ') or status.startswith(b'HTTP/1.0 200 ')):
            raise OSError('History server rejected record')
    finally:
        if writer is not None:
            writer.close()

async def task_history():
    # Optional independent read-only telemetry. No changes to relay commands.
    if HISTORY_HOST.startswith('NHAP_') or HISTORY_WRITE_TOKEN.startswith('NHAP_'):
        print('History: not configured')
        return
    try:
        import uasyncio as aio
        import ssl
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.verify_mode = ssl.CERT_REQUIRED
        with open(HISTORY_CA_FILE,'rb') as f:
            ctx.load_verify_locations(cadata=f.read())
    except Exception as exc:
        print('History TLS unavailable:',exc)
        return
    last = None
    while not shutdown:
        now = time.ticks_ms()
        # Skip rather than contend with active pumps or missing sensor samples.
        # DNS/TLS behavior still needs bench testing on this OhStem build.
        due = last is None or time.ticks_diff(now,last) >= HISTORY_INTERVAL_MS
        fresh = last_sample is not None and time.ticks_diff(now,last_sample) <= 12000
        if due and fresh and clock_ms is not None and outputs['pump'] is False and outputs['ricePump'] is False:
            try:
                import network
                if network.WLAN(network.STA_IF).isconnected():
                    last = now
                    payload = {'username':MQTT_USERNAME,'sensors':dict(sensors)}
                    if any(v is not None for v in payload['sensors'].values()):
                        await aio.wait_for_ms(_history_post(payload,ctx),5000)
                        print('History: sent')
            except Exception as exc:
                last = now
                print('History upload failed:',exc)
        await asleep_ms(1000)
# END GREENSYNC HISTORY ADDON
