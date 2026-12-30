import { useMemo, useRef, useState } from 'react';
import { Download, EyeOff, Eye, Plus, Ruler, Trash2, Upload } from 'lucide-react';
import { useSiteRows } from './Destinations';
import { PUB_FORMATS, getPubCustom, hiddenKey, pubScreens, setPubCustom, usePubCustom, type PubCustom, type PubExtra } from '../core/publicity';
import { downloadBlob, uid } from '../core/format';
import { toast } from '../store';
import { Card, Field } from './ui';

const CITIES = ['Bogotá', 'Medellín', 'Cali', 'Barranquilla', 'Cartagena', 'Bucaramanga', 'Pereira', 'Cúcuta', 'Manizales', 'Villavicencio', 'Armenia'];
const label = (w: number, h: number) => (w === 1920 && h === 1080 ? 'HH · 1920×1080' : w === 1080 && h === 1920 ? 'VV · 1080×1920' : `${w}×${h}`);
const orient = (w: number, h: number) => (w > h ? 'Horizontal' : h > w ? 'Vertical' : 'Cuadrada');

interface Line {
  format: string;
  width: number;
  height: number;
  broadsign: number;
  added: PubExtra[];
  cities: [string, number][];
  sites: string[];
  hidden: boolean;
}

/** Medidas de las pantallas de publicidad: las de Broadsign y las que se agregan a mano (pantallas nuevas o que cambiaron). */
export function PubMeasuresView() {
  const rows = useSiteRows();
  const custom = usePubCustom();
  const base = useMemo(() => pubScreens(rows), [rows]);
  const [form, setForm] = useState({ format: 'TEM', width: '', height: '', site: '', city: 'Bogotá', count: '1', note: '' });
  const fileRef = useRef<HTMLInputElement>(null);

  const lines = useMemo(() => {
    const hidden = new Set(custom.hidden);
    const map = new Map<string, Line>();
    const get = (format: string, width: number, height: number) => {
      const k = hiddenKey(format, width, height);
      let l = map.get(k);
      if (!l) map.set(k, (l = { format, width, height, broadsign: 0, added: [], cities: [], sites: [], hidden: hidden.has(k) }));
      return l;
    };
    const cities = new Map<string, Map<string, number>>();
    const addCity = (k: string, c: string, n: number) => {
      const m = cities.get(k) ?? new Map<string, number>();
      m.set(c, (m.get(c) ?? 0) + n);
      cities.set(k, m);
    };
    for (const s of base) {
      const l = get(s.format, s.width, s.height);
      l.broadsign++;
      if (s.site && !l.sites.includes(s.site)) l.sites.push(s.site);
      addCity(hiddenKey(s.format, s.width, s.height), s.city, 1);
    }
    for (const e of custom.extras) {
      const l = get(e.format, e.width, e.height);
      l.added.push(e);
      addCity(hiddenKey(e.format, e.width, e.height), e.city || 'Sin ciudad', Math.max(1, e.count));
    }
    for (const [k, l] of map) l.cities = [...(cities.get(k) ?? [])].sort((a, b) => b[1] - a[1]);
    return [...map.values()];
  }, [base, custom]);

  const add = () => {
    const w = Math.round(+form.width);
    const h = Math.round(+form.height);
    if (!(w >= 16 && w <= 20000 && h >= 16 && h <= 20000)) return toast('Escribe el ancho y el alto en píxeles (p. ej. 1920 y 1080).', 'warn');
    const e: PubExtra = { id: uid(), format: form.format, width: w, height: h, site: form.site.trim().toUpperCase(), city: form.city.trim(), count: Math.max(1, Math.round(+form.count) || 1), note: form.note.trim() };
    const c = getPubCustom();
    // Si esa medida estaba oculta, al agregarla vuelve a contar.
    setPubCustom({ extras: [...c.extras, e], hidden: c.hidden.filter((x) => x !== hiddenKey(e.format, w, h)) });
    setForm((f) => ({ ...f, width: '', height: '', site: '', count: '1', note: '' }));
    toast(`Medida agregada: ${e.format} ${w}×${h}${e.site ? ` · ${e.site}` : ''}.`, 'ok');
  };
  const removeExtra = (id: string) => {
    const c = getPubCustom();
    setPubCustom({ ...c, extras: c.extras.filter((x) => x.id !== id) });
  };
  const toggleHidden = (l: Line) => {
    const c = getPubCustom();
    const k = hiddenKey(l.format, l.width, l.height);
    setPubCustom({ ...c, hidden: l.hidden ? c.hidden.filter((x) => x !== k) : [...c.hidden, k] });
    toast(l.hidden ? `${l.format} ${l.width}×${l.height} vuelve a contar.` : `${l.format} ${l.width}×${l.height} ya no cuenta para "a qué pantallas llega".`, 'ok');
  };
  const exportJson = () => {
    downloadBlob(new Blob([JSON.stringify(getPubCustom(), null, 2)], { type: 'application/json' }), `medidas_publicidad_${new Date().toISOString().slice(0, 10)}.json`);
  };
  const importJson = async (f: File) => {
    try {
      const v = JSON.parse(await f.text()) as PubCustom;
      if (!Array.isArray(v.extras) || !Array.isArray(v.hidden)) throw new Error('El archivo no es de medidas de publicidad.');
      const c = getPubCustom();
      const key = (e: PubExtra) => [e.format, e.width, e.height, e.site, e.city].join('|');
      const have = new Set(c.extras.map(key));
      const extras = [...c.extras, ...v.extras.filter((e) => e && e.width && e.height && e.format && !have.has(key(e))).map((e) => ({ ...e, id: uid() }))];
      setPubCustom({ extras, hidden: [...new Set([...c.hidden, ...v.hidden])] });
      toast(`Importadas: ${extras.length - c.extras.length} medida(s) nuevas.`, 'ok');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card title="Agregar medida" icon={<Plus className="h-4 w-4 text-accent" />}>
          <div className="space-y-3">
            <p className="text-xs text-slate-400">Para pantallas nuevas o que cambiaron de medida. Cuenta enseguida en “Preparar publicidad”.</p>
            <Field label="Formato">
              <select className="input" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })} aria-label="Formato">
                {PUB_FORMATS.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.code} · {f.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Ancho (px)">
                <input className="input font-mono" type="number" inputMode="numeric" placeholder="1920" value={form.width} onChange={(e) => setForm({ ...form, width: e.target.value })} aria-label="Ancho" />
              </Field>
              <Field label="Alto (px)">
                <input className="input font-mono" type="number" inputMode="numeric" placeholder="1080" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} aria-label="Alto" />
              </Field>
            </div>
            <Field label="Sitio o pantalla (opcional)">
              <input className="input uppercase" placeholder="Ej.: CC NUEVO · LED PLAZOLETA" value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })} aria-label="Sitio" />
            </Field>
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <Field label="Ciudad">
                <input className="input" list="pub-cities" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} aria-label="Ciudad" />
                <datalist id="pub-cities">
                  {CITIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field label="Pantallas">
                <input className="input font-mono" type="number" min={1} value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} aria-label="Cantidad de pantallas" />
              </Field>
            </div>
            <Field label="Nota (opcional)">
              <input className="input" placeholder="Ej.: instalada en enero" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} aria-label="Nota" />
            </Field>
            <button type="button" className="btn-primary w-full" onClick={add}>
              <Plus className="h-4 w-4" /> Agregar medida
            </button>
          </div>
        </Card>
        <Card title="Compartir con el equipo" icon={<Upload className="h-4 w-4 text-accent" />}>
          <p className="mb-3 text-xs text-slate-400">Las medidas agregadas se guardan en este navegador. Para que otro equipo las tenga, expórtalas y que las importe.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1 text-xs" onClick={exportJson}>
              <Download className="h-3.5 w-3.5" /> Exportar
            </button>
            <button type="button" className="btn-ghost flex-1 text-xs" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Importar
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importJson(f);
                e.target.value = '';
              }}
            />
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-4">
        {rows === null && <Card title="Medidas de publicidad"><p className="text-sm text-slate-400">Cargando pantallas…</p></Card>}
        {rows !== null && !base.length && (
          <Card title="Medidas de publicidad">
            <p className="text-sm text-slate-400">No está la base de pantallas de publicidad en este equipo. Puedes agregar las medidas a mano a la izquierda.</p>
          </Card>
        )}
        {PUB_FORMATS.map((f) => {
          const ls = lines.filter((l) => l.format === f.code).sort((a, b) => b.broadsign + b.added.length - (a.broadsign + a.added.length));
          if (!ls.length) return null;
          const total = ls.filter((l) => !l.hidden).reduce((a, l) => a + l.broadsign + l.added.reduce((x, e) => x + Math.max(1, e.count), 0), 0);
          return (
            <Card key={f.code} title={`${f.code} · ${f.name} (${total} pantallas)`} icon={<Ruler className="h-4 w-4 text-accent" />}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="text-xs text-slate-400">
                    <tr className="border-b border-white/10">
                      <th className="py-1.5 pr-3 font-semibold">Medida</th>
                      <th className="py-1.5 pr-3 font-semibold">Orientación</th>
                      <th className="py-1.5 pr-3 font-semibold">Pantallas</th>
                      <th className="py-1.5 pr-3 font-semibold">Ciudades</th>
                      <th className="py-1.5 pr-3 font-semibold">Sitios</th>
                      <th className="py-1.5 font-semibold" />
                    </tr>
                  </thead>
                  <tbody>
                    {ls.map((l) => (
                      <tr key={hiddenKey(l.format, l.width, l.height)} className={`border-b border-white/5 align-top ${l.hidden ? 'opacity-50' : ''}`}>
                        <td className="whitespace-nowrap py-1.5 pr-3 font-mono font-semibold text-slate-100">{label(l.width, l.height)}</td>
                        <td className="py-1.5 pr-3 text-slate-300">{orient(l.width, l.height)}</td>
                        <td className="whitespace-nowrap py-1.5 pr-3 text-slate-300">
                          {l.broadsign > 0 && <span>{l.broadsign} en Broadsign</span>}
                          {l.added.length > 0 && <span className="block text-emerald-300">+{l.added.reduce((x, e) => x + Math.max(1, e.count), 0)} agregada(s)</span>}
                          {l.hidden && <span className="block text-amber-300">No cuenta</span>}
                        </td>
                        <td className="py-1.5 pr-3 text-slate-300">{l.cities.map(([c, n]) => `${c} ${n}`).join(', ')}</td>
                        <td className="max-w-[320px] py-1.5 pr-3 text-xs text-slate-400">
                          {[...l.sites.slice(0, 4), ...l.added.map((e) => [e.site, e.note].filter(Boolean).join(' · ')).filter(Boolean)].join(', ')}
                          {l.sites.length > 4 ? ` y ${l.sites.length - 4} más` : ''}
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right">
                          {l.added.map((e) => (
                            <button key={e.id} type="button" className="ml-1 rounded-md p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-300" onClick={() => removeExtra(e.id)} title={`Quitar la agregada${e.site ? ` (${e.site})` : ''}`} aria-label="Quitar medida agregada">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))}
                          {l.broadsign > 0 && (
                            <button type="button" className="ml-1 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100" onClick={() => toggleHidden(l)} title={l.hidden ? 'Volver a contar esta medida' : 'Ya no se usa (cambió la pantalla): no contarla'} aria-label={l.hidden ? 'Volver a contar' : 'No contar'}>
                              {l.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
