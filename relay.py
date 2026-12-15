"""Write park.json: a small keyless summary of live TDX parking for the iPhone widget.
Run by GitHub Actions (.github/workflows/relay.yml) with TDX_CLIENT_ID / TDX_CLIENT_SECRET as repo secrets.
Usage: python relay.py <out.json>
"""
import json, os, re, sys, time
from datetime import datetime, timedelta, timezone
import urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from city import city_counts

HERE = os.path.dirname(os.path.abspath(__file__))
TPE = timezone(timedelta(hours=8))
BASE = 'https://tdx.transportdata.tw/api/basic/v1/Parking/OnStreet/%s/City/Taipei'
SIDE = {'3052072': ('北側', 'North'), '3046227': ('南側', 'South'), '3041119': ('東側', 'East')}

P = json.loads(re.sub(r'^window.PARK=|;\s*$', '', open(os.path.join(HERE, 'data.js'), encoding='utf-8').read()))
SEGS = {s['id']: s for s in P['segs']}


def token():
    body = urllib.parse.urlencode({'grant_type': 'client_credentials', 'client_id': os.environ['TDX_CLIENT_ID'],
                                   'client_secret': os.environ['TDX_CLIENT_SECRET']}).encode()
    req = urllib.request.Request('https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token',
                                 data=body, headers={'Content-Type': 'application/x-www-form-urlencoded'})
    return json.load(urllib.request.urlopen(req, timeout=30))['access_token']


def get(tok, path):
    flt = ' or '.join("ParkingSegmentID eq '%s'" % i for i in SEGS)
    req = urllib.request.Request(BASE % path + '?' + urllib.parse.urlencode({'$filter': flt, '$format': 'JSON', '$top': 5000}),
                                 headers={'Authorization': 'Bearer ' + tok})
    for attempt in range(5):
        try:
            time.sleep(1)
            d = json.load(urllib.request.urlopen(req, timeout=60))
            return next((v for v in d.values() if isinstance(v, list)), d if isinstance(d, list) else [])
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt < 4:
                time.sleep(10 * (attempt + 1)); continue
            raise


def main(out):
    tok = token()
    ga = {g['ParkingSegmentID']: g for g in get(tok, 'ParkingSegmentAvailability')}
    sa = {s['ParkingSpotID']: s for s in get(tok, 'ParkingSpotAvailability')}
    allspots = [{'ParkingSpotID': x['id'], 'ParkingSegmentID': x['seg']} for x in json.load(open(os.path.join(HERE, 'spots.json'), encoding='utf-8'))]  # fixed list, saves a call
    try:
        cc = city_counts(SEGS)
    except Exception:
        cc = {}
    lanes = []
    for sid in P['parkSegs']:
        g = ga.get(sid, {})
        spots = sorted(({'no': p['ParkingSpotID'][-2:], 's': sa.get(p['ParkingSpotID'], {}).get('SpotStatus'),
                         'at': sa.get(p['ParkingSpotID'], {}).get('DataCollectTime')}
                        for p in allspots if p.get('ParkingSegmentID') == sid), key=lambda x: x['no'])
        lanes.append({'id': sid, 'name': SEGS[sid]['name'], 'side': SIDE.get(sid, ('', ''))[0],
                      'avail': g.get('AvailableSpaces'), 'total': g.get('TotalSpaces') or SEGS[sid]['total'],
                      'at': g.get('DataCollectTime'), 'city': cc.get(sid), 'spots': spots})
    near = []
    for sid, s in SEGS.items():
        g = ga.get(sid)
        if sid in P['parkSegs'] or not g or g.get('AvailableSpaces') is None or g['AvailableSpaces'] < 0:
            continue
        near.append({'name': s['name'], 'avail': g['AvailableSpaces'], 'total': g.get('TotalSpaces') or s['total'],
                     'dist': s['d'], 'fee': s.get('fee')})
    near.sort(key=lambda x: x['dist'])
    data = {'fetched': datetime.now(TPE).strftime('%Y-%m-%dT%H:%M:%S+08:00'), 'lanes': lanes, 'near': near[:10],
            'map': 'https://oa-parking-map.streamlit.app/'}
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('ok lanes=%d near=%d bytes=%d' % (len(lanes), len(near), os.path.getsize(out)))


if __name__ == '__main__':
    main(sys.argv[1])
