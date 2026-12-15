// Park parking: free street spaces around the park next to the shop (和平東路三段119巷16號), live from TDX via a small relay file.
const FEED = "https://raw.githubusercontent.com/dccwustr/oa-parking-map/data/park.json";
const MAP = "https://oa-parking-map.streamlit.app/";
// park block, its bays (TDX space number + outline) and the shop, 0..1 in a frame of GEO.aspect (from widget_geom.py)
const GEO = {"aspect":1.512,"park":[[0.0571,0.4595],[0.0523,0.7121],[0.9477,0.7943],[0.9302,0.7194],[0.7773,0.0791],[0.0571,0.4595]],"shop":[0.9371,0.9209],"bays":{"3052072":[["11",[[0.1501,0.3916],[0.1986,0.3662]]],["12",[[0.2139,0.3581],[0.2624,0.3328]]],["13",[[0.2777,0.3247],[0.3261,0.2993]]],["14",[[0.3414,0.2912],[0.3899,0.2659]]],["15",[[0.4052,0.2578],[0.4537,0.2325]]],["16",[[0.469,0.2245],[0.5174,0.1991]]],["17",[[0.6206,0.1463],[0.6673,0.1218]]]],"3046227":[["01",[[0.8696,0.8058],[0.8202,0.8015]]],["02",[[0.7473,0.7965],[0.6978,0.7922]]],["03",[[0.6822,0.7904],[0.6327,0.7861]]],["04",[[0.5528,0.779],[0.5034,0.7746]]],["05",[[0.4877,0.7726],[0.4383,0.7683]]],["06",[[0.4225,0.7669],[0.373,0.7625]]],["07",[[0.3573,0.7612],[0.3079,0.7568]]]],"3041119":[["18",[[0.8158,0.1743],[0.832,0.2447]]],["19",[[0.8371,0.267],[0.8533,0.3374]]],["20",[[0.8584,0.3596],[0.8746,0.4299]]],["21",[[0.8797,0.4521],[0.8958,0.5226]]]]}};
const SIDES = { "北側": "North", "南側": "South", "東側": "East" };

const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const GREEN = { light: "#0E7A4F", dark: "#3DD68C" };
const S = system({ ground: { light: "#FFFFFF", dark: "#111317" }, ink: { light: "#111827", dark: "#F1F3F5" }, gray: { light: "#111827B3", dark: "#F1F3F5B3" }, muted: { light: "#1118279E", dark: "#F1F3F58C" }, accent: GREEN });
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };

const free = l => (typeof l.avail === "number" && l.avail >= 0 ? l.avail : null);
const say = l => (free(l) == null ? "–/" + l.total : free(l) + "/" + l.total);
const word = l => (free(l) == null ? "No data" : free(l) === 0 ? "Full" : free(l) + " free");

widget = {
  layout: 2,
  initialState: { lanes: [], fetched: null },
  refreshMinutes: 5,
  async load(ctx) {
    const r = await fetch(FEED);
    if (!r.ok) throw new Error("HTTP " + r.status + " for park feed: " + (await r.text()).slice(0, 200));
    const d = await r.json();
    if (!Array.isArray(d.lanes)) throw new Error("park feed has no lanes");
    ctx.state.lanes = d.lanes.slice(0, 3).map(l => ({ city: l.city && l.city.avail >= 0 ? { avail: +l.city.avail, at: Date.parse(l.city.at) || 0 } : null, id: String(l.id ?? ""), name: String(l.name ?? ""), side: SIDES[l.side] ?? String(l.side ?? ""),
      avail: l.avail, total: Math.min(Math.max(+l.total || 0, 1), 10), spots: (l.spots ?? []).slice(0, 10).map(s => ({ no: String(s.no ?? ""), s: s.s, at: Date.parse(s.at) || 0 })) }));
    ctx.state.fetched = Date.parse(d.fetched);
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) {
    // a space counts as free only if its sensor said free in the last 2 h; an older free report is a stuck sensor
    const FRESH = 2 * 3600000, fresh = sp => sp.s === 2 && sp.at && ctx.now - sp.at <= FRESH;
    // main count: the city 停管處 count if under 30 min old; else sensors that said free in the last 2 h; else the TDX street count
    const trust = l => (l.city && ctx.now - l.city.at <= 30 * 60000 ? { ...l, avail: l.city.avail } : l.spots.some(sp => sp.s) ? { ...l, avail: l.spots.filter(fresh).length } : l);
    const { t, second, round, root } = S, f = ctx.family, W = ctx.width, lanes = ctx.state.lanes.map(trust), R = { ...root, align: "leading", spacing: 0, design: "rounded" };
    const total = lanes.reduce((a, l) => a + (free(l) ?? 0), 0), all = lanes.reduce((a, l) => a + l.total, 0);
    const stale = ctx.state.fetched && ctx.now - ctx.state.fetched > 2 * 5 * 60000;
    const ago = stale ? Text({ date: ctx.state.fetched, style: "relative", font: 13, color: S.muted, lineLimit: 1 }) : null;
    const big = total === 0 ? "Full" : total + " free", heroColor = total ? GREEN : S.ink;
    const refresh = round("arrow-clockwise", "Refresh", "refresh", {}, { frameAlign: "trailing" });
    const hero = size => t(big, size, "bold", { color: heroColor, contentTransition: "numericText", accentable: true });
    if (!lanes.length) return VStack({ ...R, spacing: 8 }, HStack({ height: 32, maxWidth: "infinity" }, second("Park", 15, LEFT), refresh), Spacer(),
      Icon("car", { font: 34, style: "duotone", color: S.ink, fill: GREEN, label: "Parking" }), second(ctx.loadError ? "No live data" : "Loading spaces", 13));
    // the map: the park block, each bay in its real place, the shop as a dot.
    // free = solid green, taken = grey, stuck sensor or no report = a faint thin line
    const byNo = {};
    for (const l of lanes) for (const sp of l.spots) byNo[l.id + ":" + sp.no] = sp;
    const poly = pts => [["M", pts[0][0], pts[0][1]], ...pts.slice(1).map(p => ["L", p[0], p[1]]), ["Z"]];
    const map = h => {
      const w = Math.round(h * GEO.aspect), size = { width: w, height: h };
      const bays = Object.entries(GEO.bays).flatMap(([sid, list]) => list.map(([no, pts]) => {
        const sp = byNo[sid + ":" + no];
        const d = [["M", pts[0][0], pts[0][1]], ["L", pts[1][0], pts[1][1]]], lw = Math.max(3, h * 0.07);
        if (!sp || !sp.s || (sp.s === 2 && !fresh(sp))) return Path({ d, stroke: { color: S.ink, opacity: 0.25 }, lineWidth: 1.5, lineCap: "butt", ...size });
        return Path({ d, stroke: sp.s === 2 ? GREEN : { color: S.ink, opacity: 0.45 }, lineWidth: lw, lineCap: "butt", ...size });
      }));
      return ZStack({ align: "topLeading", ...size, label: "Map of the park: " + lanes.map(l => l.side + " " + word(l)).join(", ") },
        Path({ d: poly(GEO.park), fill: { light: "#DDEFD9", dark: "#1F3326" }, ...size }), ...bays,
        Circle({ fill: S.ink, width: 6, height: 6, offset: { x: GEO.shop[0] * w - 3, y: GEO.shop[1] * h - 3 } }));
    };
    if (f === "small") return ZStack({ ...R, align: "topTrailing" },
      VStack({ align: "leading", spacing: 0, ...FULL },
        second("Park", 15, { padding: { trailing: 36 } }), hero(28), Spacer({ minLength: 4 }),
        HStack({ spacing: 6, align: "bottom", maxWidth: "infinity" },
          VStack({ align: "leading", spacing: 2 }, lanes.map(l => t(l.side[0] + " " + say(l), 13, free(l) ? "semibold" : "regular", { color: free(l) ? S.ink : S.gray, monospacedDigit: true, fixedSize: true }))),
          Spacer({ minLength: 0 }), map(44))),
      Group({ margin: { top: -7 } }, refresh));
    const laneLine = (l, size) => HStack({ spacing: 6, maxWidth: "infinity" }, t(l.side, size, "semibold", { fixedSize: true }), Spacer({ minLength: 4 }),
      t(say(l), size, "semibold", { color: free(l) ? GREEN : S.gray, fixedSize: true, monospacedDigit: true }));
    if (f === "medium") return ZStack({ ...R, align: "topTrailing" },
      HStack({ spacing: 16, align: "bottom", ...FULL },
        VStack({ align: "leading", spacing: 0, width: 116, maxHeight: "infinity" },
          second("Park", 15), hero(28), Spacer({ minLength: 4 }),
          VStack({ align: "leading", spacing: 4, maxWidth: "infinity" }, lanes.map(l => laneLine(l, 13)))),
        HStack({ maxWidth: "infinity" }, Spacer({ minLength: 0 }), map(88))),
      Group({ margin: { top: -7 } }, refresh));
    // large and extra large: the hero, the map, then each lane with its street and count
    const xl = f === "extraLarge", mh = xl ? 140 : 104;
    const since = ms => { const m = Math.max(0, Math.round((ctx.now - ms) / 60000)); return m < 60 ? m + " min" : m < 1440 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " d"; };
    const freeNow = l => { const fs = l.spots.filter(fresh), st = l.spots.filter(sp => sp.s === 2 && !fresh(sp)); return (fs.length ? fs.map(sp => "No." + sp.no + " " + since(sp.at)).join(", ") : "none") + (st.length ? " · stuck: " + st.map(sp => sp.no).join(", ") : ""); };
    const lane = l => Link(MAP, HStack({ spacing: 8, height: 32, maxWidth: "infinity" }, t(l.side, 15, "semibold", { fixedSize: true }), second(l.name, 15, LEFT),
      t(word(l), 15, "semibold", { color: free(l) ? GREEN : S.gray, fixedSize: true, monospacedDigit: true })));
    const detail = xl ? VStack({ align: "leading", spacing: 8, maxWidth: "infinity" },
      t("Free now, time since it freed", 15, "semibold", LEFT),
      lanes.map(l => HStack({ spacing: 8, align: "top", maxWidth: "infinity" }, t(l.side, 13, "semibold", { width: 44, frameAlign: "leading" }), second(freeNow(l), 13, { lineLimit: 3, ...LEFT })))) : null;
    return VStack({ ...R, spacing: 0 },
      HStack({ height: 32, maxWidth: "infinity" }, second("Spaces free around the park", 15, LEFT), refresh),
      hero(xl ? 48 : 34), HStack({ spacing: 8 }, second("of " + all + " spaces", 15), ago),
      Spacer({ minLength: 8 }),
      Link(MAP, HStack({ maxWidth: "infinity" }, Spacer({ minLength: 0 }), map(mh), Spacer({ minLength: 0 }))),
      Spacer({ minLength: 8 }),
      VStack({ align: "leading", spacing: 0, maxWidth: "infinity" }, lanes.map(lane)),
      xl ? Spacer({ minLength: 12 }) : null, detail);
  },
};
