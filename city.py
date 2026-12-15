"""Taipei 停管處 roadside feed (no key, about 5 MB, refreshed every ~10 min): street counts by segment.
city_counts(ids) -> {segment id: {'avail': int, 'at': ISO time}}; segments with no count (-99) are left out."""
import re, urllib.request

URL = 'https://tcgbusfs.blob.core.windows.net/blobtcmsv/TCMSV_roadquery.xml'


def city_counts(ids, timeout=60):
    ids = set(ids)
    txt = urllib.request.urlopen(URL, timeout=timeout).read().decode('utf-8', 'replace')
    out = {}
    for b in re.findall(r'<ROAD>(.*?)</ROAD>', txt, re.S):
        m = re.search(r'<roadSegID>(.*?)</roadSegID>', b)
        if not m or m.group(1) not in ids:
            continue
        a = re.search(r'<roadSegAvail>(-?\d+)</roadSegAvail>', b)
        u = re.search(r'<roadSegUpdatetime>(\d{8}T\d{6})</roadSegUpdatetime>', b)
        if not a or int(a.group(1)) < 0:
            continue
        at = None
        if u:
            s = u.group(1)
            at = '%s-%s-%sT%s:%s:%s+08:00' % (s[:4], s[4:6], s[6:8], s[9:11], s[11:13], s[13:15])
        out[m.group(1)] = {'avail': int(a.group(1)), 'at': at}
    return out
