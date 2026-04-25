import { useState, useEffect, useCallback, useRef } from 'react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import axios from 'axios';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:8000';

const QUARRIES = [
  { id: 'A14', name: 'Chirchiq A-14',  status: 'danger', extracted: 840,  limit: 1000, x: 162, y: 42  },
  { id: 'B7',  name: 'Ohangaron B-7', status: 'danger', extracted: 680,  limit: 800,  x: 170, y: 88  },
  { id: 'C2',  name: 'Angren C-2',    status: 'warn',   extracted: 450,  limit: 600,  x: 218, y: 78  },
  { id: 'D9',  name: 'Sirdaryo D-9',  status: 'warn',   extracted: 320,  limit: 700,  x: 62,  y: 102 },
  { id: 'E3',  name: 'Bekabad E-3',   status: 'ok',     extracted: 900,  limit: 1000, x: 126, y: 148 },
  { id: 'F5',  name: 'Zangiota F-5',  status: 'ok',     extracted: 210,  limit: 500,  x: 124, y: 54  },
];

const ALERTS_STATIC = [
  { id: 1, type: 'danger', title: 'Geo-chegara buzildi',        desc: 'Karer A-14: GPS perimetridan 340m tashqarida qazish aniqlandi. Koordinatalar: 41°28\'N 69°35\'E', time: '08:42', karer: 'Chirchiq A-14' },
  { id: 2, type: 'danger', title: 'Hajm farqi kritik — 800m³',  desc: 'Yo\'ldosh: 1000m³ qazildi. Darvoza: 200m³ rasman chiqdi. Gap 800m³ — norasmiy yo\'l bilan olib ketilgan.', time: '09:15', karer: 'Ohangaron B-7' },
  { id: 3, type: 'warn',   title: 'Ortiqcha yuk aniqlandi',     desc: 'UZ-7823 mashina 34.2t bilan chiqdi. Ruxsat etilgan maksimum 25t. YPX bazasiga xabar ketdi.', time: '10:03', karer: 'Angren C-2'    },
  { id: 4, type: 'warn',   title: 'Tunda norasmiy faollik',     desc: '02:14–04:47 oralig\'ida 8 ta mashina litsenziyasiz hududdan chiqdi. Inspektor ro\'yxatida 0 ta mashina.', time: '04:51', karer: 'Sirdaryo D-9'  },
  { id: 5, type: 'ok',     title: 'Limit 90% ga yetdi',         desc: 'Karer E-3 yillik limitning 90%ini (900/1000m³) ishlatdi. Soliq inspeksiyasi va Kon-geologiya vazirligi xabardor qilindi.', time: '11:20', karer: 'Bekabad E-3'   },
];

const SC = { ok: '#22d3a0', warn: '#f59e0b', danger: '#f43f5e', blue: '#38bdf8' };

function useClock() {
  const [t, setT] = useState(new Date());
  useEffect(() => {
    const iv = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(iv);
  }, []);
  return t;
}

function genChartData() {
  return Array.from({ length: 24 }, (_, i) => {
    const sat  = Math.floor(Math.random() * 320 + 120);
    const gate = Math.floor(sat * (0.12 + Math.random() * 0.35));
    return { hour: `${String(i).padStart(2, '0')}:00`, sat, gate, gap: sat - gate };
  });
}

function genTruck() {
  const w = +(Math.random() * 28 + 4).toFixed(2);
  const v = +(w / 1.6 + Math.random() * 2).toFixed(1);
  return {
    id:      'UZ-' + String(Math.floor(Math.random() * 9000 + 1000)),
    weight:  w,
    volume:  v,
    time:    new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
    status:  w > 25 ? 'danger' : w > 20 ? 'warn' : 'ok',
    isNew:   true,
  };
}

function StatCard({ label, value, sub, color }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '12px 14px', borderTop: `2px solid ${color}` }}>
      <div style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color, letterSpacing: -1 }}>{value}</div>
      <div style={{ color: 'var(--muted)', fontSize: 9, marginTop: 3 }}>{sub}</div>
    </div>
  );
}

function PulsingDot({ color }) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex', width: 10, height: 10 }}>
      <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: color, opacity: 0.4, animation: 'ping 1.4s ease-out infinite' }} />
      <span style={{ position: 'relative', display: 'block', width: 10, height: 10, borderRadius: '50%', background: color }} />
    </span>
  );
}

function GeoMap({ selected, onSelect }) {
  const q = QUARRIES.find(x => x.id === selected);
  return (
    <div>
      <svg viewBox="0 0 320 180" style={{ width: '100%', display: 'block', background: '#080d14', borderRadius: 6, border: '1px solid var(--border)' }}>
        {[36, 72, 108, 144].map(y => <line key={y} x1={0} y1={y} x2={320} y2={y} stroke="#0d1520" strokeWidth={0.5} />)}
        {[64, 128, 192, 256].map(x => <line key={x} x1={x} y1={0} x2={x} y2={180} stroke="#0d1520" strokeWidth={0.5} />)}
        <text x={8} y={14} fill="#1e2a3a" fontSize={7} fontFamily="monospace">O'zbekiston — karer monitoring xaritasi</text>
        {QUARRIES.map(q => {
          const c = SC[q.status] || SC.ok;
          const isSel = selected === q.id;
          return (
            <g key={q.id} onClick={() => onSelect(isSel ? null : q.id)} style={{ cursor: 'pointer' }}>
              <circle cx={q.x} cy={q.y} r={isSel ? 14 : 10} fill={c} opacity={0.08} />
              <circle cx={q.x} cy={q.y} r={5} fill={c} opacity={0.9} />
              <circle cx={q.x} cy={q.y} r={5} fill="none" stroke={c} strokeWidth={1}>
                <animate attributeName="r" from={5} to={13} dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" from={0.6} to={0} dur="1.8s" repeatCount="indefinite" />
              </circle>
              <text x={q.x + 8} y={q.y + 4} fill={c} fontSize={7} fontFamily="monospace" fontWeight={isSel ? 700 : 400}>{q.id}</text>
            </g>
          );
        })}
      </svg>
      {q && (
        <div style={{ marginTop: 8, background: '#050810', border: `1px solid ${SC[q.status]}33`, borderRadius: 6, padding: '9px 12px', fontSize: 11 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ color: SC[q.status], fontWeight: 600 }}>{q.name}</span>
            <span style={{ color: 'var(--muted)', fontSize: 10 }}>ID: {q.id}</span>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end' }}>
            <div><div style={{ color: 'var(--muted)', fontSize: 9 }}>Qazilgan</div><div style={{ fontWeight: 600 }}>{q.extracted} m³</div></div>
            <div><div style={{ color: 'var(--muted)', fontSize: 9 }}>Limit</div><div style={{ fontWeight: 600 }}>{q.limit} m³</div></div>
            <div style={{ flex: 1 }}>
              <div style={{ color: 'var(--muted)', fontSize: 9, marginBottom: 4 }}>{Math.round((q.extracted / q.limit) * 100)}% ishlatildi</div>
              <div style={{ background: 'var(--border)', borderRadius: 3, height: 5 }}>
                <div style={{ width: `${(q.extracted / q.limit) * 100}%`, height: '100%', background: SC[q.status], borderRadius: 3, transition: 'width .5s' }} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#0d1117', border: '1px solid var(--border2)', borderRadius: 6, padding: '8px 12px', fontSize: 11 }}>
      <div style={{ color: 'var(--muted)', marginBottom: 4 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color }}>{p.name}: {p.value} m³</div>
      ))}
    </div>
  );
}

function AlertItem({ a }) {
  const c = SC[a.type] || SC.ok;
  return (
    <div style={{ borderLeft: `3px solid ${c}`, borderRadius: '0 6px 6px 0', padding: '9px 12px', marginBottom: 8, background: '#0a0e16' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ color: c, fontWeight: 600, fontSize: 11 }}>{a.title}</span>
        <span style={{ color: 'var(--muted)', fontSize: 10 }}>{a.time}</span>
      </div>
      <div style={{ color: 'var(--muted)', fontSize: 10, lineHeight: 1.6, marginBottom: 3 }}>{a.desc}</div>
      <div style={{ color: 'var(--dim)', fontSize: 9 }}>Karer: <span style={{ color: 'var(--text)' }}>{a.karer}</span></div>
    </div>
  );
}

function TruckTable({ trucks }) {
  return (
    <div style={{ overflowY: 'auto', maxHeight: 220 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {['Mashina', 'Vaqt', 'Og\'irlik', 'Hajm', 'Holat'].map(h => (
              <th key={h} style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 1, textTransform: 'uppercase', padding: '5px 8px', borderBottom: '1px solid var(--border)', fontWeight: 400, textAlign: 'left' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {trucks.map((t, i) => {
            const c = SC[t.status] || SC.ok;
            const label = t.status === 'danger' ? 'KRITIK' : t.status === 'warn' ? 'OGOHLANT.' : 'NORMAL';
            return (
              <tr key={t.id + i} style={{ animation: t.isNew && i === 0 ? 'row-in .6s ease' : 'none', borderBottom: '1px solid #0d111720' }}>
                <td style={{ padding: '6px 8px', fontWeight: i === 0 ? 600 : 400 }}>{t.id}</td>
                <td style={{ padding: '6px 8px', color: 'var(--muted)' }}>{t.time}</td>
                <td style={{ padding: '6px 8px', color: t.weight > 25 ? SC.danger : 'var(--text)' }}>{t.weight}t</td>
                <td style={{ padding: '6px 8px' }}>{t.volume}m³</td>
                <td style={{ padding: '6px 8px' }}>
                  <span style={{ background: c + '22', color: c, borderRadius: 3, padding: '2px 7px', fontSize: 9, fontWeight: 700, letterSpacing: 1 }}>{label}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DashboardTab({ trucks, chartData, totalWeight, gapTotal }) {
  const [selectedQ, setSelectedQ] = useState(null);

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 14 }}>
        <StatCard label="Faol karerlar"   value="6"                        sub="nazorat ostida"         color={SC.blue}   />
        <StatCard label="Bugungi chiqim"  value={`${totalWeight.toFixed(1)} t`} sub="umumiy og'irlik"   color={SC.ok}     />
        <StatCard label="Gap (sızıntı)"   value={`${gapTotal} m³`}         sub="yo'ldosh vs darvoza"   color={SC.danger}  />
        <StatCard label="Ogohlantirishlar" value="5"                        sub="2 kritik, 3 ogohlantirish" color={SC.warn} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase' }}>Geo-monitoring xaritasi</span>
            <div style={{ display: 'flex', gap: 10, fontSize: 9 }}>
              <span style={{ color: SC.ok }}>● Normal</span>
              <span style={{ color: SC.warn }}>● Ogohlantirish</span>
              <span style={{ color: SC.danger }}>● Kritik</span>
            </div>
          </div>
          <GeoMap selected={selectedQ} onSelect={setSelectedQ} />
        </div>

        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase' }}>Gap Analysis — 24 soat</span>
            <div style={{ display: 'flex', gap: 10, fontSize: 9 }}>
              <span style={{ color: SC.blue, opacity: .7 }}>█ Yo'ldosh</span>
              <span style={{ color: SC.ok }}>█ Darvoza</span>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={chartData} barSize={5} barCategoryGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2a3a" vertical={false} />
              <XAxis dataKey="hour" tick={{ fill: '#58718a', fontSize: 8 }} tickLine={false} axisLine={false} interval={5} />
              <YAxis tick={{ fill: '#58718a', fontSize: 8 }} tickLine={false} axisLine={false} width={28} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: '#38bdf810' }} />
              <Bar dataKey="sat"  name="Yo'ldosh" fill={SC.blue}  fillOpacity={0.5} radius={[2,2,0,0]} />
              <Bar dataKey="gate" name="Darvoza"  fill={SC.ok}    fillOpacity={0.85} radius={[2,2,0,0]} />
            </BarChart>
          </ResponsiveContainer>
          <div style={{ marginTop: 10, padding: '9px 11px', background: '#150508', border: `1px solid ${SC.danger}33`, borderRadius: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--muted)', fontSize: 10 }}>O'rtacha kunlik sızıntı</span>
              <span style={{ color: SC.danger, fontWeight: 700, fontSize: 15 }}>{gapTotal} m³</span>
            </div>
            <div style={{ color: 'var(--muted)', fontSize: 9, marginTop: 3 }}>Yo'ldosh {'>'} Darvoza → norasmiy chiqim mavjud</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 14 }}>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase' }}>Real-time mashina jurnali</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <PulsingDot color={SC.ok} />
              <span style={{ color: SC.ok, fontSize: 9 }}>JONLI</span>
            </div>
          </div>
          <TruckTable trucks={trucks} />
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <div style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 10 }}>Ogohlantirishlar</div>
          <div style={{ overflowY: 'auto', maxHeight: 240 }}>
            {ALERTS_STATIC.map(a => <AlertItem key={a.id} a={a} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function SimulatorTab({ onTruckEvent }) {
  const [gateState, setGateState] = useState('IDLE');
  const [scaleKg, setScaleKg] = useState(0);
  const [irIn, setIrIn] = useState(false);
  const [irOut, setIrOut] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [logs, setLogs] = useState([
    { msg: '=== MINERAL SHIELD SMART GATE v1.0 ===', cls: 'dim' },
    { msg: 'Karer ID: A14  |  Darvoza ID: GATE-A14-01', cls: 'dim' },
    { msg: '[WiFi] Ulanmoqda: MineralShield_Net ...', cls: 'info' },
    { msg: '[OK] WiFi ulandi! IP: 192.168.1.105', cls: 'ok' },
    { msg: '[NTP] Vaqt sinxronizatsiyasi...', cls: 'info' },
    { msg: '[OK] Tarozi kalibrovka qilindi. ZERO_FACTOR: 8515180', cls: 'ok' },
    { msg: '[OK] Tizim tayyor. Mashina kutilmoqda...', cls: 'ok' },
  ]);
  const [lastJson, setLastJson] = useState(null);
  const [manualKg, setManualKg] = useState('');
  const [showManual, setShowManual] = useState(false);
  const logRef = useRef(null);

  const addLog = useCallback((msg, cls = 'dim') => {
    const ts = new Date().toLocaleTimeString('uz-UZ');
    setLogs(prev => [...prev.slice(-60), { msg: `[${ts}] ${msg}`, cls }]);
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logs]);

  const runSimulation = useCallback((weightKg, material) => {
    if (gateState !== 'IDLE') {
      addLog('Darvoza band! Avvalgi mashina chiqishini kuting.', 'warn');
      return;
    }

    setIrIn(true);
    setGateState('VEHICLE_IN');
    addLog('[IR] KIRISH sensori ishga tushdi', 'ok');
    addLog('[>>] Mashina taroziga kirdi', 'info');

    setTimeout(() => {
      setGateState('MEASURING');
      addLog('[~] O\'lchash boshlandi (10 namuna)...', 'dim');

      let cur = 0;
      const step = weightKg / 35;
      const iv = setInterval(() => {
        cur = Math.min(cur + step, weightKg);
        setScaleKg(cur);
        if (cur >= weightKg) clearInterval(iv);
      }, 40);

      setTimeout(() => {
        const tons = (weightKg / 1000).toFixed(3);
        addLog(`[W] O'lchangan vazn: ${tons} tonna`, 'ok');
        if (weightKg > 25000) addLog('[!] OGOHLANTIRISH: Ortiqcha yuk! (> 25t)', 'err');

        setGateState('SENDING');
        addLog('[HTTP] POST → /api/v1/gate-event', 'info');

        const payload = {
          event_id:        `GATE-A14-01-${Date.now()}-${sentCount + 1}`,
          quarry_id:       'A14',
          gate_id:         'GATE-A14-01',
          weight_kg:       weightKg,
          weight_tons:     parseFloat(tons),
          timestamp:       new Date().toISOString(),
          is_overload:     weightKg > 25000,
          material_estimate: material,
          checksum:        ((weightKg * 100) ^ 0xDEAD).toString(16).toUpperCase().padStart(8, '0'),
        };
        setLastJson(payload);

        setTimeout(() => {
          addLog('[HTTP] 201 Created — ma\'lumot qabul qilindi', 'ok');
          addLog('[BLOCKCHAIN] Hash yozildi: ' + payload.checksum, 'ok');
          if (weightKg > 25000) addLog('[ALERT] YPX bazasiga ortiqcha yuk xabari yuborildi!', 'err');

          setSentCount(p => p + 1);
          onTruckEvent(weightKg, material);
          setGateState('DONE');

          setTimeout(() => {
            setIrOut(true);
            addLog('[IR] CHIQISH sensori ishga tushdi', 'ok');
            addLog('[<<] Mashina tarozidan chiqdi', 'dim');
            setTimeout(() => {
              setIrIn(false); setIrOut(false);
              setScaleKg(0); setGateState('IDLE');
              addLog('--- Keyingi mashina kutilmoqda ---\n', 'dim');
            }, 900);
          }, 2000);
        }, 1500);
      }, 1800);
    }, 1400);
  }, [gateState, sentCount, addLog, onTruckEvent]); 

  const stateColors = { IDLE: 'var(--muted)', VEHICLE_IN: 'var(--warn)', MEASURING: 'var(--blue)', SENDING: 'var(--purple)', DONE: 'var(--ok)' };
  const stateLabels = { IDLE: 'IDLE — Kutmoqda', VEHICLE_IN: 'VEHICLE_IN — Mashina kirdi', MEASURING: 'MEASURING — O\'lchamoqda', SENDING: 'SENDING — Serverga yuborilmoqda', DONE: 'DONE — Chiqishni kuting' };
  const overload = scaleKg > 25000;
  const scalePct = Math.min((scaleKg / 40000) * 100, 100);

  const logCls = { ok: SC.ok, warn: SC.warn, err: SC.danger, info: SC.blue, dim: '#58718a' };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
      <div style={{ background: '#080d14', border: '1px solid var(--border2)', borderRadius: 8, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: stateColors[gateState], boxShadow: `0 0 8px ${stateColors[gateState]}`, display: 'inline-block', transition: 'all .3s' }} />
          <span style={{ color: SC.blue, fontSize: 10, letterSpacing: 2, fontWeight: 600 }}>ESP32 HOLAT PANELI</span>
        </div>

        {[
          { label: 'WiFi signal', bar: 85, color: SC.ok, val: '−65 dBm' },
        ].map(r => (
          <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 9 }}>
            <span style={{ color: 'var(--muted)', fontSize: 10, width: 100, flexShrink: 0 }}>{r.label}</span>
            <div style={{ flex: 1, height: 5, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
              <div style={{ width: `${r.bar}%`, height: '100%', background: r.color, borderRadius: 3 }} />
            </div>
            <span style={{ color: r.color, fontSize: 11, fontWeight: 600, minWidth: 60 }}>{r.val}</span>
          </div>
        ))}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 9 }}>
          <span style={{ color: 'var(--muted)', fontSize: 10, width: 100, flexShrink: 0 }}>HX711 tarozi</span>
          <div style={{ flex: 1, height: 5, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ width: `${scalePct}%`, height: '100%', background: overload ? SC.danger : SC.blue, borderRadius: 3, transition: 'width .05s, background .3s' }} />
          </div>
          <span style={{ color: overload ? SC.danger : SC.ok, fontSize: 11, fontWeight: 600, minWidth: 80 }}>{(scaleKg / 1000).toFixed(2)} t</span>
        </div>

        {[
          { label: 'IR kirish',  active: irIn  },
          { label: 'IR chiqish', active: irOut },
        ].map(r => (
          <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 9 }}>
            <span style={{ color: 'var(--muted)', fontSize: 10, width: 100, flexShrink: 0 }}>{r.label}</span>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: r.active ? SC.ok : 'var(--dim)', boxShadow: r.active ? `0 0 6px ${SC.ok}` : 'none', display: 'inline-block', transition: 'all .2s' }} />
            <span style={{ color: 'var(--muted)', fontSize: 10 }}>{r.active ? 'Bloklandi' : 'Bo\'sh'}</span>
          </div>
        ))}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 9 }}>
          <span style={{ color: 'var(--muted)', fontSize: 10, width: 100, flexShrink: 0 }}>Holat</span>
          <span style={{ color: stateColors[gateState], fontWeight: 600, fontSize: 11, transition: 'color .3s' }}>{stateLabels[gateState]}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <span style={{ color: 'var(--muted)', fontSize: 10, width: 100, flexShrink: 0 }}>Yuborilgan</span>
          <span style={{ color: SC.ok, fontWeight: 600 }}>{sentCount} ta event</span>
        </div>

        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {[
            { label: 'Normal (18.5t)',    kg: 18500, mat: 'shag\'al' },
            { label: 'Ortiqcha (34.2t)',  kg: 34200, mat: 'ohak',   danger: true },
            { label: 'Yengil (8t)',        kg: 8000,  mat: 'tuproq' },
          ].map(b => (
            <button key={b.label} onClick={() => runSimulation(b.kg, b.mat)}
              style={{ border: `1px solid ${b.danger ? SC.danger : 'var(--border2)'}`, background: 'transparent', color: b.danger ? SC.danger : 'var(--text)', borderRadius: 5, padding: '7px 12px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, transition: 'all .2s' }}>
              {b.label}
            </button>
          ))}
          <button onClick={() => setShowManual(p => !p)}
            style={{ border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', borderRadius: 5, padding: '7px 12px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11 }}>
            Manual vazn
          </button>
        </div>

        {showManual && (
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input type="number" value={manualKg} onChange={e => setManualKg(e.target.value)}
              placeholder="kg (masalan: 22000)"
              style={{ flex: 1, background: '#050810', border: '1px solid var(--border2)', color: 'var(--text)', padding: '7px 10px', borderRadius: 5, fontFamily: 'var(--mono)', fontSize: 11 }} />
            <button onClick={() => { const v = parseFloat(manualKg); if (v > 99) { runSimulation(v, 'noaniq'); setShowManual(false); setManualKg(''); } }}
              style={{ border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', borderRadius: 5, padding: '7px 14px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11 }}>
              Yuborish
            </button>
          </div>
        )}
      </div>

      <div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14, marginBottom: 14 }}>
          <div style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 8 }}>Serial Monitor (ESP32 logi)</div>
          <div ref={logRef} style={{ background: '#050810', border: '1px solid var(--border)', borderRadius: 5, padding: 10, height: 160, overflowY: 'auto', fontSize: 10, lineHeight: 1.75 }}>
            {logs.map((l, i) => <div key={i} style={{ color: logCls[l.cls] || 'var(--muted)' }}>{l.msg}</div>)}
          </div>
        </div>

        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
          <div style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 8 }}>So'nggi yuborilgan JSON</div>
          <div style={{ background: '#050810', border: '1px solid var(--border)', borderRadius: 5, padding: 10, height: 140, overflowY: 'auto', fontSize: 10, lineHeight: 1.75, whiteSpace: 'pre' }}>
            {lastJson
              ? <span style={{ color: SC.blue }}>{'{\n'}{Object.entries(lastJson).map(([k, v]) => `  "${k}": ${JSON.stringify(v)}`).join(',\n')}{'\n}'}</span>
              : <span style={{ color: 'var(--muted)' }}>Simulyatsiyani boshlang...</span>
            }
          </div>
        </div>
      </div>
    </div>
  );
}

function AlertsTab() {
  return (
    <div style={{ maxWidth: 760 }}>
      {ALERTS_STATIC.map(a => <AlertItem key={a.id} a={a} />)}
    </div>
  );
}

export default function App() {
  const clock = useClock();
  const [tab, setTab] = useState('dashboard');
  const [trucks, setTrucks] = useState(() => Array.from({ length: 8 }, () => ({ ...genTruck(), isNew: false })));
  const [totalWeight, setTotalWeight] = useState(0);
  const [gapTotal, setGapTotal] = useState(0);
  const [chartData] = useState(genChartData);

  useEffect(() => {
    const iv = setInterval(() => {
      setTrucks(prev => {
        const t = { ...genTruck() };
        return [t, ...prev.slice(0, 19)];
      });
    }, 4000);
    return () => clearInterval(iv);
  }, []);

  const handleTruckEvent = useCallback((weightKg, material) => {
    const t = {
      id:      'UZ-' + String(Math.floor(Math.random() * 9000 + 1000)),
      weight:  +(weightKg / 1000).toFixed(2),
      volume:  +(weightKg / 1600 + Math.random() * 2).toFixed(1),
      time:    new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
      status:  weightKg > 25000 ? 'danger' : weightKg > 20000 ? 'warn' : 'ok',
      isNew:   true,
    };
    setTrucks(prev => [t, ...prev.slice(0, 19)]);
    setTotalWeight(p => +(p + t.weight).toFixed(2));
    setGapTotal(p => p + Math.floor(Math.random() * 600 + 300));
  }, []);

  const critCount = ALERTS_STATIC.filter(a => a.type === 'danger').length;
  const tabs = ['dashboard', 'simulator', 'alerts'];
  const tabLabels = { dashboard: 'Dashboard', simulator: 'ESP32 Simulyator', alerts: 'Ogohlantirishlar' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <div style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: '10px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <PulsingDot color={SC.ok} />
          <div>
            <div style={{ color: SC.ok, fontWeight: 700, letterSpacing: 3, fontSize: 13, fontFamily: 'var(--display)' }}>MINERAL SHIELD</div>
            <div style={{ color: 'var(--muted)', fontSize: 9, letterSpacing: 1 }}>ANTI-CORRUPTION MONITORING SYSTEM v1.0</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {critCount > 0 && (
            <div style={{ background: '#4c0519', border: `1px solid ${SC.danger}`, borderRadius: 4, padding: '3px 10px', color: SC.danger, fontSize: 10, fontWeight: 700, letterSpacing: 1, animation: 'badge-flash 1.5s infinite' }}>
              {critCount} KRITIK
            </div>
          )}
          <div style={{ color: 'var(--muted)', fontSize: 11 }}>{clock.toLocaleString('uz-UZ')}</div>
        </div>
      </div>

      <div style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: '0 20px', display: 'flex', flexShrink: 0 }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{ background: 'none', border: 'none', borderBottom: `2px solid ${tab === t ? SC.blue : 'transparent'}`, color: tab === t ? 'var(--text)' : 'var(--muted)', padding: '9px 16px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, fontWeight: tab === t ? 600 : 400, letterSpacing: 1, textTransform: 'uppercase', transition: 'all .2s' }}>
            {tabLabels[t]}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
        {tab === 'dashboard'  && <DashboardTab trucks={trucks} chartData={chartData} totalWeight={totalWeight} gapTotal={gapTotal} />}
        {tab === 'simulator'  && <SimulatorTab onTruckEvent={handleTruckEvent} />}
        {tab === 'alerts'     && <AlertsTab />}
      </div>
    </div>
  );
}
