"""OA parking map — phone version. Fetches TDX live parking itself every 5 minutes.
Secrets (Streamlit Cloud → Settings → Secrets): TDX_CLIENT_ID, TDX_CLIENT_SECRET.
"""
import json, re, time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
import streamlit as st
import streamlit.components.v1 as components

from city import city_counts

HERE = Path(__file__).parent
TPE = timezone(timedelta(hours=8))
BASE = 'https://tdx.transportdata.tw/api/basic/v1/Parking/OnStreet/%s/City/Taipei'
TOKEN_URL = 'https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token'

st.set_page_config(page_title='Parking near the shop', page_icon='🅿️', layout='centered')
st.markdown('<style>.block-container{padding:0.4rem 0.3rem 0 0.3rem;max-width:520px}'
            'header,footer,#MainMenu{visibility:hidden}</style>', unsafe_allow_html=True)

DATA_JS = (HERE / 'data.js').read_text(encoding='utf-8')
SEG_IDS = [s['id'] for s in json.loads(re.sub(r'^window.PARK=|;\s*$', '', DATA_JS))['segs']]
PAGE = (HERE / 'page.html').read_text(encoding='utf-8')


def _secret(k):
    return st.secrets[k]


@st.cache_data(ttl=3000, show_spinner=False)
def token():
    r = requests.post(TOKEN_URL, data={'grant_type': 'client_credentials', 'client_id': _secret('TDX_CLIENT_ID'),
                                       'client_secret': _secret('TDX_CLIENT_SECRET')}, timeout=30)
    r.raise_for_status()
    return r.json()['access_token']


def get(path):
    flt = ' or '.join("ParkingSegmentID eq '%s'" % i for i in SEG_IDS)
    for attempt in range(3):
        r = requests.get(BASE % path, params={'$filter': flt, '$format': 'JSON', '$top': 5000},
                         headers={'Authorization': 'Bearer ' + token()}, timeout=60)
        if r.status_code == 429 and attempt < 2:
            time.sleep(8); continue
        if r.status_code == 401 and attempt < 2:
            token.clear(); continue
        r.raise_for_status()
        d = r.json()
        return next((v for v in d.values() if isinstance(v, list)), d if isinstance(d, list) else [])


@st.cache_data(show_spinner=False)
def spots():  # fixed list of spaces (positions), saved in the repo: saves a TDX call
    return json.loads((HERE / 'spots.json').read_text(encoding='utf-8'))


@st.cache_data(ttl=120, show_spinner=False)
def city():
    try:
        return city_counts(SEG_IDS)
    except Exception:
        return {}


@st.cache_data(ttl=60, show_spinner=False)
def live():
    sp = spots()
    sa, ga = get('ParkingSpotAvailability'), get('ParkingSegmentAvailability')
    cc = city()
    stt = {s['ParkingSpotID']: dict(s=s.get('SpotStatus'), at=s.get('DataCollectTime'), dev=s.get('DeviceStatus')) for s in sa}
    return dict(ok=True, fetched=datetime.now(TPE).strftime('%Y-%m-%dT%H:%M:%S+08:00'), error=None,
                spots=[dict(p, **stt.get(p['id'], {})) for p in sp],
                segs={g['ParkingSegmentID']: dict(avail=g.get('AvailableSpaces'), total=g.get('TotalSpaces'),
                                                  at=g.get('DataCollectTime'), full=g.get('FullStatus'), city=cc.get(g['ParkingSegmentID'])) for g in ga})


def current():
    """Live data; on failure keep the last good copy and flag it so the page shows a warning."""
    try:
        d = live()
        st.session_state['last_good'] = d
        return d
    except Exception as e:
        old = dict(st.session_state.get('last_good') or {})
        old.setdefault('spots', []); old.setdefault('segs', {}); old.setdefault('fetched', None)
        why = 'TDX key missing in app Secrets' if isinstance(e, KeyError) or 'Secret' in type(e).__name__ else type(e).__name__
        old.update(ok=False, error='%s at %s' % (why, datetime.now(TPE).strftime('%H:%M')))
        return old


@st.fragment(run_every=60)
def show():
    L = json.dumps(current(), ensure_ascii=False).replace('</', '<\\/')
    inline = ('<script>window.EMBED=true;window.LIVE=%s;</script>\n<script>%s</script>'
              % (L, DATA_JS.replace('</', '<\\/')))
    html = PAGE.replace('<script src="data.js"></script>', inline)
    components.html(html, height=1900, scrolling=True)


show()
