// ============================================================
//  PROSPECTOS — CRM de leads PREVIO a Proyectos.
//  El vendedor lleva el conteo de a quién le está cotizando; cuando el cliente
//  confirma, "Marcar como vendido" y luego "Registrar venta" crea el Proyecto
//  prellenando el formulario con los datos del prospecto.
// ============================================================
import * as React from 'react'
import { useStore, sel, fmtMoney, fmtDateShort, daysBetween, diasEntre, TODAY_ISO, uid, canEditProspects, canManageProspects, canSeeAllProspects, canOpenProspectDetail, SISTEMAS, SISTEMA_OTRO, ORIGENES, ORIGEN_OTRO, ESTADOS_MX, DIVISIONES, normalizeOrigen, normalizeSistema, anunciosDe, prospectFolio } from '../../core/data'
import { Modal, Field, Input, TextArea, Select, MoneyInput, FileField, DocChip, Badge, Avatar, Empty, KPI, Confirm, Combobox, useUnsavedGuard, useFitTableHeight } from '../../core/ui'
import { Icon } from '../../core/icons'
import { ProjectForm } from '../projects/project_views'
import { exportProspectosExcel, type ProspectoRow } from '../../core/export_prospectos'
import { excelErrorMsg } from '../../core/excel_export'
import { RangoMesesModal, rangoLabel, type RangoMeses } from '../../core/excel_rango'
import type { AppState, Project, Prospect, ProspectComment, ProspectEstado, ProspectEvaluation, ProspectInput, ProspectResultado } from '../../core/types'

const ESTADOS: ProspectEstado[] = ['Nuevo', 'Contactado', 'Cotizado', 'Negociación']
const RESULTADOS: ProspectResultado[] = ['En espera', 'Vendido', 'Perdido']
const ESTADO_COLOR: Record<ProspectEstado, string> = {
  Nuevo: 'var(--tx-2)', Contactado: 'var(--st-2)', Cotizado: 'var(--ok)', 'Negociación': 'var(--st-5)',
}
const RESULTADO_COLOR: Record<ProspectResultado, string> = {
  'En espera': 'var(--warn)', Vendido: 'var(--ok)', Perdido: 'var(--danger)',
}

/** ¿Lo creó Raxium hace poco? La base les pone id "rx" + 16 hexadecimales (step52). El tope de
 *  días evita que en un navegador nuevo, sin registro de vistos, salgan marcados los viejos. */
const DIAS_NUEVO_RAXIUM = 7
const esRecienteRaxium = (p: Prospect) =>
  /^rx[0-9a-f]{16}$/.test(p.id) && p.resultado === 'En espera' && !!p.createdAt &&
  (diasEntre(p.createdAt, TODAY_ISO) ?? 99) <= DIAS_NUEVO_RAXIUM

/* ---- Evaluación rápida de calidad del prospecto (5 criterios × 5/3/1) ---- */
type EvalKey = 'necesidad' | 'autoridad' | 'informacion' | 'urgencia' | 'presupuesto'
const EVAL_CRITERIOS: { key: EvalKey; label: string; question: string; options: { v: number; t: string }[] }[] = [
  {
    key: 'necesidad', label: '1. Necesidad real del prospecto',
    question: '¿El prospecto tiene una necesidad real y clara para el proyecto?',
    options: [
      { v: 5, t: 'Sí, tiene un proyecto definido y sabe qué necesita' },
      { v: 3, t: 'Está evaluando opciones, pero tiene una necesidad probable' },
      { v: 1, t: 'Solo está preguntando precios sin explicar contexto' },
    ],
  },
  {
    key: 'autoridad', label: '2. Autoridad de decisión',
    question: '¿La persona con la que hablamos decide o participa en la decisión de compra?',
    options: [
      { v: 5, t: 'Sí, decide o participa directamente en la compra' },
      { v: 3, t: 'Influye en la decisión, pero debe consultar con alguien más' },
      { v: 1, t: 'Solo está recopilando información para otra persona' },
    ],
  },
  {
    key: 'informacion', label: '3. Información técnica disponible',
    question: '¿El prospecto tiene información técnica suficiente para cotizar correctamente?',
    options: [
      { v: 5, t: 'Tiene medidas, pesos, layout, fotos o información clara' },
      { v: 3, t: 'Tiene algunos datos, pero falta completar información' },
      { v: 1, t: 'No tiene datos claros del proyecto' },
    ],
  },
  {
    key: 'urgencia', label: '4. Urgencia del proyecto',
    question: '¿El prospecto tiene una fecha definida o urgencia para comprar?',
    options: [
      { v: 5, t: 'Compra inmediata o tiene fecha definida' },
      { v: 3, t: 'Planea comprar en las próximas semanas o meses' },
      { v: 1, t: 'No tiene fecha clara de compra' },
    ],
  },
  {
    key: 'presupuesto', label: '5. Presupuesto o avance del proyecto',
    question: '¿El prospecto ya tiene presupuesto autorizado o avance real en el proyecto?',
    options: [
      { v: 5, t: 'Tiene presupuesto autorizado o proyecto aprobado' },
      { v: 3, t: 'Está armando presupuesto o comparando para aprobación' },
      { v: 1, t: 'Solo está comparando precios sin compromiso claro' },
    ],
  },
]
/** Puntaje total (5 a 25); null si no está evaluado. */
const scoreOf = (e?: ProspectEvaluation): number | null =>
  e ? EVAL_CRITERIOS.reduce((a, c) => a + (Number(e[c.key]) || 0), 0) : null
/** Banda de calidad según el puntaje (tabla de resultado del documento). */
const bandOf = (score: number): { label: string; color: string; hint: string } =>
  score >= 20 ? { label: 'Caliente', color: 'var(--danger)', hint: 'Dar seguimiento prioritario' }
    : score >= 15 ? { label: 'Bueno', color: 'var(--ok)', hint: 'Requiere seguimiento y asesoría' }
      : score >= 10 ? { label: 'Tibio', color: 'var(--warn)', hint: 'Enviar propuesta básica y nutrir' }
        : { label: 'Frío', color: 'var(--tx-3)', hint: 'No invertir demasiada ingeniería todavía' }
/** Etiqueta de calidad del prospecto ('—' si aún no se evalúa). */
const calidadOf = (p: Prospect): string | null => {
  const s = scoreOf(p.evaluacion)
  return s == null || s <= 0 ? null : bandOf(s).label
}
const CALIDADES = ['Caliente', 'Bueno', 'Tibio', 'Frío', 'Sin evaluar']
const SIN_ANUNCIO = 'Sin anuncio'
const SIN_SISTEMA = 'Sin sistema'

/** Mes al que pertenece el prospecto ('YYYY-MM'), por fecha de asignación
 *  (o la fecha de alta si no tiene). Base del filtro por mes. */
const mesKey = (p: Prospect): string => (p.fechaAsignacion || p.createdAt || '').slice(0, 7)
/** Etiqueta legible del mes: "Julio 2026". */
const mesLabel = (key: string): string => {
  const [y, m] = key.split('-').map(Number)
  if (!y || !m) return key
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Nombre del vendedor tolerante a id de vendedor O id de usuario (ventas). */
const sellerNameOf = (state: AppState, id: string) => {
  const s = sel.sellerName(state, id)
  return s !== '—' ? s : (sel.userName(state, id) || '—')
}

/** Días transcurridos desde el último contacto (para el "Seguimiento"). */
function seguimiento(p: Prospect): { label: string; color: string; dias: number | null } {
  if (!p.ultimoContacto) return { label: '—', color: 'var(--tx-3)', dias: null }
  const d = daysBetween(p.ultimoContacto)
  const dias = d == null ? null : -d   // daysBetween(pasado) es negativo → días transcurridos
  if (dias == null) return { label: '—', color: 'var(--tx-3)', dias: null }
  if (dias <= 0) return { label: 'Al día', color: 'var(--ok)', dias: 0 }
  return { label: `${dias} día${dias === 1 ? '' : 's'}`, color: dias <= 2 ? 'var(--warn)' : 'var(--danger)', dias }
}

/* ============================================================
   Formulario de prospecto
   ============================================================ */
type ProspectFormState = {
  id?: string; name: string; seller: string; empresa: string; email: string; phone: string; city: string; entidad: string; division: string
  fechaAsignacion: string; estado: ProspectEstado; ultimoContacto: string; costo: number | string
  sistema: string; anuncio: string; anuncioCodigo: string; resultado: ProspectResultado; notas: string
  cotizacion?: string; cotizacionPath?: string; cotizaciones: { name: string; path?: string }[]
  convertedProjectId?: string; createdAt?: string
}
/** Máximo de cotizaciones que se pueden adjuntar a un prospecto. */
const MAX_COTIZACIONES = 10   // la base usa el mismo tope con lo que llega de Raxium (step52)
/** Aplica lo que el usuario cambió en el formulario sobre la versión ACTUAL del prospecto.
 *  Mientras el formulario está abierto puede llegar una cotización de Raxium (o el cambio
 *  de otra persona): lo que el usuario no tocó se queda como está ahora, no como estaba al
 *  abrir. Las cotizaciones se combinan: se respetan las que agregó y las que quitó. */
function mergeProspect(base: Prospect, actual: Prospect, editado: ProspectInput): ProspectInput {
  const out: Record<string, unknown> = { ...actual }
  const b = base as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(editado)) {
    if (k.startsWith('cotizacion')) continue
    if (JSON.stringify(v ?? '') !== JSON.stringify(b[k] ?? '')) out[k] = v
  }
  type Cot = { name: string; path?: string }
  const key = (c: Cot) => c.path || c.name
  const lista = (x: Prospect): Cot[] => x.cotizaciones?.length ? x.cotizaciones : (x.cotizacion ? [{ name: x.cotizacion, path: x.cotizacionPath }] : [])
  const antes = new Set(lista(base).map(key)), quedan = new Set((editado.cotizaciones || []).map(key))
  const actuales = lista(actual).filter(c => quedan.has(key(c)) || !antes.has(key(c)))
  const ya = new Set(actuales.map(key))
  const cotizaciones = [...actuales, ...(editado.cotizaciones || []).filter(c => !antes.has(key(c)) && !ya.has(key(c)))]
  return { ...out, cotizaciones, cotizacion: cotizaciones[0]?.name, cotizacionPath: cotizaciones[0]?.path } as ProspectInput
}
/** `readOnly` = ficha de consulta: mismos campos, deshabilitados y sin Guardar
 *  (las cotizaciones sí se pueden abrir). */
function ProspectForm({ prospect, onClose, readOnly = false }: { prospect?: Prospect; onClose: () => void; readOnly?: boolean }) {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  // Un vendedor "de piso" solo puede crear prospectos a su nombre; los gerentes
  // (Gerente General / de Ventas) y el admin sí pueden asignarlos a otro vendedor.
  const isVentas = !canSeeAllProspects(me)
  const [p, setP] = React.useState<ProspectFormState>(() => prospect ? {
    ...prospect,
    empresa: prospect.empresa || '', email: prospect.email || '', phone: prospect.phone || '', city: prospect.city || '', entidad: prospect.entidad || '', division: prospect.division || '',
    fechaAsignacion: prospect.fechaAsignacion || '', ultimoContacto: prospect.ultimoContacto || '',
    costo: prospect.costo ?? '', sistema: prospect.sistema || '', anuncio: prospect.anuncio || '', anuncioCodigo: prospect.anuncioCodigo || '', notas: prospect.notas || '',
    // Compatibilidad: si aún no tiene lista, siembra la cotización única anterior.
    cotizaciones: prospect.cotizaciones?.length
      ? [...prospect.cotizaciones]
      : (prospect.cotizacion ? [{ name: prospect.cotizacion, path: prospect.cotizacionPath }] : []),
  } : {
    name: '', seller: isVentas ? me!.id : '', empresa: '', email: '', phone: '', city: '', entidad: '', division: '',
    fechaAsignacion: TODAY_ISO, estado: 'Nuevo', ultimoContacto: TODAY_ISO, costo: '', sistema: '', anuncio: '', anuncioCodigo: '',
    resultado: 'En espera', notas: '', cotizaciones: [],
  })
  const addCotizacion = (v: { name: string; path: string }) => {
    if (!v.name) return
    setP(s => s.cotizaciones.length >= MAX_COTIZACIONES ? s : { ...s, cotizaciones: [...s.cotizaciones, { name: v.name, path: v.path }] })
  }
  const removeCotizacion = (i: number) => setP(s => ({ ...s, cotizaciones: s.cotizaciones.filter((_, idx) => idx !== i) }))
  const set = (k: keyof ProspectFormState, v: unknown) => setP(s => ({ ...s, [k]: v }))
  // Anuncio / origen: catálogo cerrado (el mismo que en proyectos); lo que no esté en él es "Otro" (texto libre).
  const [anuncioOtro, setAnuncioOtro] = React.useState(() => !!p.anuncio && !ORIGENES.includes(p.anuncio))
  // Anuncio individual: solo CC Racks con una campaña CTC como origen (catálogo ANUNCIOS_CTC).
  const anuncios = anunciosDe(p.division, p.anuncio)
  // Sistema: catálogo cerrado (el mismo que en proyectos); lo que no esté en él es "Otro" (texto libre).
  const [sistemaOtro, setSistemaOtro] = React.useState(() => !!p.sistema && !SISTEMAS.includes(p.sistema))
  // División (CC Racks / Racks Tapatíos): obligatoria al registrar un prospecto nuevo.
  const isNew = !prospect
  const faltaDivision = !p.division
  // Estado de la república: obligatorio al registrar (dirige las campañas de marketing).
  const faltaEntidad = !p.entidad
  const valid = p.name.trim() && p.seller && (!isNew || (!faltaDivision && !faltaEntidad))
  const { requestClose, guard } = useUnsavedGuard(p, onClose)
  const save = () => {
    const seller = isVentas ? me!.id : p.seller
    const payload: ProspectInput = {
      ...prospect, id: prospect?.id, name: p.name.trim(), seller, estado: p.estado, resultado: p.resultado,
      empresa: p.empresa.trim() || undefined, email: p.email.trim() || undefined, phone: p.phone.trim() || undefined,
      city: p.city.trim() || undefined, entidad: p.entidad || undefined, division: p.division || undefined,
      fechaAsignacion: p.fechaAsignacion || undefined, ultimoContacto: p.ultimoContacto || undefined,
      costo: p.costo === '' ? undefined : +p.costo, sistema: p.sistema.trim() || undefined, anuncio: p.anuncio.trim() || undefined,
      // Solo se conserva si sigue siendo válido para la división y el origen elegidos.
      anuncioCodigo: anuncios.includes(p.anuncioCodigo) ? p.anuncioCodigo : undefined,
      notas: p.notas.trim() || undefined,
      // La lista manda; los campos legado reflejan la PRIMERA cotización.
      cotizaciones: p.cotizaciones,
      cotizacion: p.cotizaciones[0]?.name, cotizacionPath: p.cotizaciones[0]?.path,
      convertedProjectId: p.convertedProjectId,
    }
    const actual = prospect && state.prospects.find(x => x.id === prospect.id)
    dispatch({ type: 'SAVE_PROSPECT', prospect: prospect && actual ? mergeProspect(prospect, actual, payload) : payload }); onClose()
  }
  return (
    <Modal width={640} icon={readOnly ? 'eye' : prospect ? 'edit' : 'plus'} title={readOnly ? 'Prospecto' : prospect ? 'Editar prospecto' : 'Nuevo prospecto'}
      sub={[prospectFolio(prospect), readOnly ? 'Solo consulta' : ''].filter(Boolean).join(' · ') || undefined} onClose={readOnly ? onClose : requestClose}
      footer={readOnly ? <button className="btn btn-ghost" onClick={onClose}>Cerrar</button> : <>
        <button className="btn btn-ghost" onClick={requestClose}>Cancelar</button>
        <div className="flex-1"></div>
        <button className={'btn btn-primary' + (!valid ? ' opacity-50' : '')} disabled={!valid} onClick={save}><Icon name="check" size={15} /> Guardar</button>
      </>}>
      {/* El fieldset deshabilita de un golpe todos los campos en modo consulta. */}
      <fieldset disabled={readOnly} className="grid grid-cols-2 gap-3.5 border-0 p-0 m-0 min-w-0">
        <Field label="Nombre del prospecto"><Input value={p.name} onChange={e => set('name', e.target.value)} placeholder="Contacto" autoFocus={!readOnly} /></Field>
        <Field label={<>División <span style={{ color: 'var(--danger)' }}>*</span>{!isNew && faltaDivision && <span className="meta font-normal"> · sin capturar</span>}</>}>
          <Select value={p.division} onChange={e => set('division', e.target.value)}>
            <option value="">Selecciona…</option>
            {DIVISIONES.map(m => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
        <Field label="Empresa"><Input value={p.empresa} onChange={e => set('empresa', e.target.value)} placeholder="Opcional" /></Field>
        <Field label="Teléfono"><Input value={p.phone} onChange={e => set('phone', e.target.value)} placeholder="55 0000 0000" /></Field>
        <Field label="Correo"><Input value={p.email} onChange={e => set('email', e.target.value)} placeholder="correo@ejemplo.com" /></Field>
        <Field label="Ciudad"><Input value={p.city} onChange={e => set('city', e.target.value)} placeholder="Ciudad" /></Field>
        <Field label={<>Estado (república) <span style={{ color: 'var(--danger)' }}>*</span>{!isNew && faltaEntidad && <span className="meta font-normal"> · sin capturar</span>}</>}>
          <Select value={p.entidad} onChange={e => set('entidad', e.target.value)}>
            <option value="">Selecciona…</option>
            {ESTADOS_MX.map(s => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        {!isVentas && (
          <Field label="Vendedor">
            <Select value={p.seller} onChange={e => set('seller', e.target.value)}>
              <option value="">Selecciona…</option>
              {sel.vendedores(state).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Estado"><Select value={p.estado} onChange={e => set('estado', e.target.value)}>{ESTADOS.map(s => <option key={s} value={s}>{s}</option>)}</Select></Field>
        <Field label="Resultado"><Select value={p.resultado} onChange={e => set('resultado', e.target.value)}>{RESULTADOS.map(s => <option key={s} value={s}>{s}</option>)}</Select></Field>
        <Field label="Fecha de asignación"><Input type="date" value={p.fechaAsignacion} onChange={e => set('fechaAsignacion', e.target.value)} /></Field>
        <Field label="Último contacto"><Input type="date" value={p.ultimoContacto} onChange={e => set('ultimoContacto', e.target.value)} /></Field>
        <Field label="Sistema">
          <Select value={sistemaOtro ? SISTEMA_OTRO : p.sistema} onChange={e => {
            const v = e.target.value
            if (v === SISTEMA_OTRO) { setSistemaOtro(true); set('sistema', '') }
            else { setSistemaOtro(false); set('sistema', v) }
          }}>
            <option value="">Selecciona…</option>
            {SISTEMAS.map(s => <option key={s} value={s}>{s}</option>)}
            <option value={SISTEMA_OTRO}>{SISTEMA_OTRO}</option>
          </Select>
        </Field>
        {sistemaOtro && <Field label="Especificar sistema"><Input value={p.sistema} onChange={e => set('sistema', e.target.value)} placeholder="Describe el sistema" autoFocus /></Field>}
        <Field label="Anuncio / origen">
          <Select value={anuncioOtro ? ORIGEN_OTRO : (p.anuncio || '')} onChange={e => {
            const v = e.target.value
            if (v === ORIGEN_OTRO) { setAnuncioOtro(true); set('anuncio', '') }
            else { setAnuncioOtro(false); set('anuncio', v) }
          }}>
            <option value="">Selecciona…</option>
            {ORIGENES.map(a => <option key={a} value={a}>{a}</option>)}
            <option value={ORIGEN_OTRO}>{ORIGEN_OTRO}</option>
          </Select>
        </Field>
        {anuncioOtro && <Field label="Especificar origen"><Input value={p.anuncio} onChange={e => set('anuncio', e.target.value)} placeholder="Describe el origen" autoFocus /></Field>}
        {anuncios.length > 0 && (
          <Field label="Anuncio">
            <Select value={anuncios.includes(p.anuncioCodigo) ? p.anuncioCodigo : ''} onChange={e => set('anuncioCodigo', e.target.value)}>
              <option value="">Selecciona…</option>
              {anuncios.map(a => <option key={a} value={a}>{a}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Costo / cotización (Sin IVA)"><MoneyInput value={p.costo} onChange={v => set('costo', v)} placeholder="0" /></Field>
      </fieldset>
      {/* Fuera del fieldset: en modo consulta las cotizaciones deben poder abrirse. */}
      <div className="grid grid-cols-2 gap-3.5 mt-3.5">
        {/* Hasta MAX_COTIZACIONES: a veces se cotiza más de una opción al mismo prospecto. */}
        <Field label={`Cotizaciones (${p.cotizaciones.length}/${MAX_COTIZACIONES})`} span={2}>
          <div className="flex flex-col gap-2">
            {p.cotizaciones.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="flex-1 min-w-0"><DocChip doc={{ name: c.name, ok: true, path: c.path }} label={c.name || `Cotización ${i + 1}`} /></div>
                {!readOnly && <button type="button" className="btn btn-sm btn-ghost shrink-0" title="Quitar cotización" onClick={() => removeCotizacion(i)}><Icon name="trash" size={13} /></button>}
              </div>
            ))}
            {readOnly ? (
              p.cotizaciones.length === 0 && <div className="meta">Sin cotizaciones</div>
            ) : p.cotizaciones.length < MAX_COTIZACIONES ? (
              <FileField label="" value="" folder={`prospects/${prospect?.id || 'nuevos'}`}
                onChange={addCotizacion} accept=".pdf,.xlsx,.xls,.jpg,.png" />
            ) : (
              <div className="meta">Máximo {MAX_COTIZACIONES} cotizaciones. Quita una para subir otra.</div>
            )}
          </div>
        </Field>
        <Field label="Notas" span={2}><Input value={p.notas} onChange={e => set('notas', e.target.value)} placeholder="Seguimiento, detalles…" disabled={readOnly} /></Field>
      </div>
      {guard}
    </Modal>
  )
}

/* ============================================================
   Hilo de comentarios de un prospecto
   ============================================================ */
const fmtWhen = (iso: string) => {
  try { return new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) }
  catch { return '' }
}
/** Fecha de HOY en local (yyyy-mm-dd). Se recalcula al vuelo (no como TODAY_ISO, que
 *  se fija al cargar la app y se volvería obsoleta en una sesión que cruza la medianoche). */
const hoyISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function ProspectComments({ prospect, onClose }: { prospect: Prospect; onClose: () => void }) {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const readOnly = !canEditProspects(me)
  const p = state.prospects.find(x => x.id === prospect.id) || prospect
  const comments = p.comments || []
  const [text, setText] = React.useState('')
  const add = () => {
    const t = text.trim(); if (!t || !me) return
    const c: ProspectComment = { id: uid('cm'), author: me.id, authorName: me.name, text: t, at: new Date().toISOString() }
    // Comentar cuenta como contacto: refresca el "Último contacto" (y con eso el
    // Seguimiento vuelve a "Al día").
    dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, comments: [...comments, c], ultimoContacto: hoyISO() } })
    setText('')
  }
  return (
    <Modal width={520} icon="comment" title="Comentarios" sub={p.name} onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}>
      <div className="flex flex-col gap-3 max-h-[52vh] overflow-y-auto mb-3 pr-1">
        {comments.length === 0 ? <Empty icon="comment">Sin comentarios aún</Empty> : comments.map(c => (
          <div key={c.id} className="flex gap-2.5">
            <Avatar name={c.authorName || '—'} size={28} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[12.5px]">{c.authorName || '—'}</span>
                <span className="meta">{fmtWhen(c.at)}</span>
              </div>
              <div className="text-[13px] text-tx-1 mt-1 whitespace-pre-wrap break-words bg-bg-1 border border-line rounded-[8px] px-3 py-2">{c.text}</div>
            </div>
          </div>
        ))}
      </div>
      {!readOnly && (
        <div className="border-t border-line pt-3">
          <div className="flex gap-2 items-end">
            <div className="flex-1"><TextArea value={text} onChange={e => setText(e.target.value)} placeholder="Escribe un comentario…"
              onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add() } }} /></div>
            <button className={'btn btn-primary' + (!text.trim() ? ' opacity-50' : '')} disabled={!text.trim()} onClick={add}><Icon name="comment" size={14} /> Comentar</button>
          </div>
          <div className="meta mt-1.5">Al comentar se actualiza el <b>último contacto</b> a hoy y el seguimiento vuelve a “Al día”.</div>
        </div>
      )}
    </Modal>
  )
}

/* ============================================================
   Evaluación de calidad del prospecto
   ============================================================ */
function ProspectEval({ prospect, onClose }: { prospect: Prospect; onClose: () => void }) {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const readOnly = !canEditProspects(me)
  const p = state.prospects.find(x => x.id === prospect.id) || prospect
  const [e, setE] = React.useState<ProspectEvaluation>(() => p.evaluacion
    ? { ...p.evaluacion }
    : { necesidad: 0, autoridad: 0, informacion: 0, urgencia: 0, presupuesto: 0 })
  const total = EVAL_CRITERIOS.reduce((a, c) => a + (Number(e[c.key]) || 0), 0)
  const completo = EVAL_CRITERIOS.every(c => Number(e[c.key]) > 0)
  const band = bandOf(total)
  const save = () => {
    dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, evaluacion: { ...e, at: new Date().toISOString(), by: me?.id, byName: me?.name } } })
    onClose()
  }
  return (
    <Modal width={560} icon="star" title="Evaluación de calidad" sub={p.name} onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <div className="flex-1"></div>
        {!readOnly && <button className={'btn btn-primary' + (!completo ? ' opacity-50' : '')} disabled={!completo} onClick={save}><Icon name="check" size={15} /> Guardar evaluación</button>}
      </>}>
      {/* Resultado en vivo */}
      <div className="bg-bg-1 border border-line rounded-[8px] p-3.5 mb-4 flex items-center gap-4">
        <div className="text-center shrink-0">
          <div className="label-k">Puntaje</div>
          <div className="font-display font-extrabold text-[24px] mt-0.5">
            {completo ? total : '—'}<span className="text-tx-3 text-[13px]"> /25</span>
          </div>
        </div>
        <div className="flex-1 min-w-0">
          {completo ? (<>
            <Badge color={band.color}>{band.label}</Badge>
            <div className="meta mt-1">{band.hint}</div>
          </>) : <div className="meta">Responde los 5 criterios para calcular la calidad del prospecto.</div>}
        </div>
      </div>

      {EVAL_CRITERIOS.map(c => (
        <div key={c.key} className="mb-4">
          <div className="label-k">{c.label}</div>
          <div className="text-[13px] font-semibold text-tx-0 mt-0.5 mb-2 leading-snug">{c.question}</div>
          <div className="flex flex-col gap-1.5">
            {c.options.map(o => {
              const on = Number(e[c.key]) === o.v
              return (
                <button key={o.v} type="button" disabled={readOnly}
                  onClick={() => setE(s => ({ ...s, [c.key]: o.v }))}
                  className="flex items-center gap-2.5 text-left px-3 py-2 rounded-[8px] border text-[12.5px]"
                  style={{ borderColor: on ? 'var(--acc)' : 'var(--line)', background: on ? 'var(--acc-ghost)' : 'transparent', transition: 'background .12s, border-color .12s' }}>
                  <span className="mono font-bold w-4 shrink-0" style={{ color: on ? 'var(--acc)' : 'var(--tx-3)' }}>{o.v}</span>
                  <span className={on ? 'text-tx-0' : 'text-tx-1'}>{o.t}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}

      {p.evaluacion?.at && (
        <div className="meta mt-1">Última evaluación: {fmtWhen(p.evaluacion.at)}{p.evaluacion.byName ? ` · ${p.evaluacion.byName}` : ''}</div>
      )}
    </Modal>
  )
}

/* ============================================================
   Ligar un prospecto a una venta (proyecto) que YA está registrada.
   Para las ventas que se capturaron directo en Proyectos sin pasar por
   "Registrar venta": el prospecto queda Vendido y apuntando a ese proyecto.
   ============================================================ */
function ProspectLink({ prospect, onClose }: { prospect: Prospect; onClose: () => void }) {
  const { state, dispatch } = useStore()
  const [pid, setPid] = React.useState('')
  // Solo proyectos que todavía no tienen prospecto de origen (un proyecto, un prospecto).
  const ligados = new Set(state.prospects.map(x => x.convertedProjectId).filter(Boolean))
  const opciones = state.projects
    .filter(x => !ligados.has(x.id))
    .sort((a, b) => (a.created < b.created ? 1 : -1))
    // Primero las ventas del mismo vendedor: es donde casi siempre está la que se busca.
    .sort((a, b) => Number(b.seller === prospect.seller) - Number(a.seller === prospect.seller))
    .map(x => ({
      value: x.id,
      label: `${x.code} · ${sel.clientName(state, x.client)}`,
      sub: [x.alias, sel.sellerName(state, x.seller), fmtDateShort(x.created.slice(0, 10)), fmtMoney(x.ventaSubtotal || 0)].filter(Boolean).join(' · '),
    }))
  const save = () => {
    if (!pid) return
    const actual = state.prospects.find(x => x.id === prospect.id) || prospect   // pudo cambiar con la ventana abierta
    dispatch({ type: 'SAVE_PROSPECT', prospect: { ...actual, resultado: 'Vendido', convertedProjectId: pid } })
    onClose()
  }
  return (
    <Modal width={520} icon="clip" title="Ligar a una venta registrada" sub={[prospectFolio(prospect), prospect.name].filter(Boolean).join(' · ')} onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <div className="flex-1"></div>
        <button className={'btn btn-primary' + (!pid ? ' opacity-50' : '')} disabled={!pid} onClick={save}><Icon name="check" size={15} /> Ligar</button>
      </>}>
      <p className="text-[13px] text-tx-1 mb-3">
        Úsalo cuando la venta de este prospecto <b>ya está en Proyectos</b>. Si aún no se registra, cierra esta ventana y usa <b>Registrar venta</b>.
      </p>
      <Field label="Proyecto">
        <Combobox value={pid} onChange={setPid} options={opciones} placeholder="Buscar por código, cliente o alias…" emptyText="No hay proyectos sin prospecto ligado" />
      </Field>
      <div className="meta mt-2">Solo aparecen los proyectos que todavía no tienen un prospecto de origen.</div>
    </Modal>
  )
}

/* ============================================================
   Página de Prospectos
   ============================================================ */
export function ProspectosPage() {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const readOnly = !canEditProspects(me)   // dirección y marketing: solo lectura (salvo los autorizados)
  const canManage = canManageProspects(me)   // crear, eliminar y pasar la venta a Proyectos
  // En solo lectura, el clic en un renglón abre la ficha de consulta solo a quien está autorizado.
  const canDetail = canOpenProspectDetail(me)

  const [form, setForm] = React.useState<Prospect | {} | null>(null)
  const [convert, setConvert] = React.useState<Prospect | null>(null)
  const [del, setDel] = React.useState<Prospect | null>(null)
  const [deconvert, setDeconvert] = React.useState<Prospect | null>(null)
  const [link, setLink] = React.useState<Prospect | null>(null)
  const [comments, setComments] = React.useState<Prospect | null>(null)
  const [evalP, setEvalP] = React.useState<Prospect | null>(null)
  // Código del proyecto ligado a un prospecto (PRY-2026-042), o '' si no hay.
  const projectCodeOf = (p: Prospect) => (p.convertedProjectId && state.projects.find(x => x.id === p.convertedProjectId)?.code) || ''
  const [f, setF] = React.useState({ q: '', seller: '', estado: '', resultado: '', calidad: '', mes: '', anuncio: '', sistema: '' })
  // Orden por columna: clic en el encabezado alterna 1º / 2º / sin orden. Las columnas
  // numéricas y de fecha arrancan de mayor a menor (lo más grande o reciente arriba);
  // las de texto, de A a Z.
  const [sort, setSort] = React.useState<{ key: string; dir: number }>({ key: '', dir: 0 })
  const DESC_FIRST = ['folio', 'seguimiento', 'costo', 'calidad', 'fechaAsig', 'ultContacto']
  const toggleSort = (key: string) => setSort(s => {
    const primero = DESC_FIRST.includes(key) ? -1 : 1
    return s.key !== key ? { key, dir: primero } : s.dir === primero ? { key, dir: -primero } : { key: '', dir: 0 }
  })
  const th = (key: string, label: string, cls = '') => (
    <th className={'sortable ' + cls} onClick={() => toggleSort(key)} title="Clic para ordenar" style={{ whiteSpace: 'nowrap' }}>
      {label}{sort.key === key && <span className="text-acc"> {sort.dir < 0 ? '▼' : '▲'}</span>}
    </th>
  )
  const tabla = useFitTableHeight()

  // Marcador "Nuevo · Raxium": por usuario y guardado en el navegador (como en Cobranza).
  // Se quita al abrir el prospecto.
  const seenKey = `prospectos_raxium_seen_v1_${me?.id ?? 'anon'}`
  const [seen, setSeen] = React.useState<Set<string>>(() => {
    try { return new Set<string>(JSON.parse(localStorage.getItem(seenKey) || '[]')) } catch { return new Set<string>() }
  })
  const isNew = (p: Prospect) => esRecienteRaxium(p) && !seen.has(p.id)
  const abrir = (p: Prospect) => {
    if (isNew(p)) {
      const next = new Set(seen).add(p.id)
      try { localStorage.setItem(seenKey, JSON.stringify([...next])) } catch { /* ignore */ }
      setSeen(next)
    }
    setForm(p)
  }

  const sellerName = (id: string) => sellerNameOf(state, id)

  // Alcance: los de rol Ventas solo ven SUS prospectos, salvo que su PUESTO sea
  // Gerente General o Gerente de Ventas (esos ven los de todo el equipo, como el admin).
  // Los PERDIDOS salen de esta vista y viven en la vista "Perdidos".
  const verTodo = canSeeAllProspects(me)
  const visibles = (verTodo ? state.prospects : state.prospects.filter(p => p.seller === me?.id))
    .filter(p => p.resultado !== 'Perdido')

  // Categoría de anuncio (origen) de un prospecto, llevada al catálogo ORIGENES:
  // lo escrito a mano se reconoce, lo no reconocido es "Otro" y lo vacío "Sin anuncio".
  const anuncioCat = (p: Prospect) => normalizeOrigen(p.anuncio) || SIN_ANUNCIO
  // Lo mismo para el sistema, llevado al catálogo SISTEMAS ("MINIRACK" → Minirack estándar…).
  const sistemaCat = (p: Prospect) => normalizeSistema(p.sistema) || SIN_SISTEMA
  // Filtros de la tabla; el de mes se pasa aparte para que el Excel pueda usar un rango.
  const pasa = (p: Prospect, mes: (k: string) => boolean) => {
    if (f.seller && p.seller !== f.seller) return false
    if (f.anuncio && anuncioCat(p) !== f.anuncio) return false
    if (f.sistema && sistemaCat(p) !== f.sistema) return false
    if (!mes(mesKey(p))) return false
    if (f.estado && p.estado !== f.estado) return false
    if (f.resultado && p.resultado !== f.resultado) return false
    if (f.calidad) {
      const c = calidadOf(p)
      if (f.calidad === 'Sin evaluar' ? c !== null : c !== f.calidad) return false
    }
    if (f.q) {
      // También por folio (PROS-0042) y por el código del proyecto ligado (PRY-2026-042).
      const hay = `${p.name} ${p.empresa || ''} ${p.phone || ''} ${p.city || ''} ${p.sistema || ''} ${prospectFolio(p)} ${projectCodeOf(p)}`.toLowerCase()
      if (!hay.includes(f.q.toLowerCase())) return false
    }
    return true
  }
  const rows = visibles.filter(p => pasa(p, k => !f.mes || k === f.mes))
  // Valor de cada columna para ordenar. Seguimiento = días sin contacto (sin contacto
  // cuenta como el mayor rezago); estado y resultado siguen el orden del flujo; calidad
  // por puntaje; lo vacío (sin costo, sin evaluar) queda al final en orden descendente.
  const ordenar = (arr: Prospect[]) => {
    if (!sort.key) return arr
    const val = (p: Prospect): string | number => {
      switch (sort.key) {
        case 'folio': return p.folio ?? -1
        case 'nombre': return p.name.toLowerCase()
        case 'vendedor': return sellerName(p.seller).toLowerCase()
        case 'empresa': return (p.empresa || '').toLowerCase()
        case 'telefono': return p.phone || ''
        case 'ciudad': return `${p.entidad || ''} ${p.city || ''}`.trim().toLowerCase()
        case 'fechaAsig': return p.fechaAsignacion || ''
        case 'estado': return ESTADOS.indexOf(p.estado)
        case 'ultContacto': return p.ultimoContacto || ''
        case 'seguimiento': return seguimiento(p).dias ?? 1e9
        case 'costo': return p.costo ?? -1
        case 'resultado': return RESULTADOS.indexOf(p.resultado)
        case 'calidad': return scoreOf(p.evaluacion) ?? -1
        case 'sistema': return (p.sistema || '').toLowerCase()
        case 'anuncio': return (p.anuncio || '').toLowerCase()
        default: return ''
      }
    }
    return arr.sort((a, b) => { const va = val(a), vb = val(b); return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir })
  }
  ordenar(rows)
  // Sin un orden elegido, los nuevos de Raxium van arriba.
  if (!sort.key) rows.sort((a, b) => Number(isNew(b)) - Number(isNew(a)))

  // Opciones de vendedor (ids presentes en los prospectos VISIBLES).
  const sellerOpts = [...new Set(visibles.map(p => p.seller).filter(Boolean))]
  // Categorías de anuncio presentes en los prospectos visibles, en el orden del catálogo
  // (luego "Otro" y "Sin anuncio" si aplican).
  const anuncioOpts = (() => {
    const hay = new Set(visibles.map(anuncioCat))
    return [...ORIGENES, 'Otro', SIN_ANUNCIO].filter(o => hay.has(o))
  })()
  // Sistemas presentes en los prospectos visibles, en el orden del catálogo.
  const sistemaOpts = (() => {
    const hay = new Set(visibles.map(sistemaCat))
    return [...SISTEMAS, 'Otro', SIN_SISTEMA].filter(o => hay.has(o))
  })()
  // Meses presentes en los prospectos (más reciente primero).
  const mesOpts = [...new Set(visibles.map(mesKey).filter(Boolean))].sort((a, b) => (a < b ? 1 : -1))
  // KPIs — reflejan EXACTAMENTE lo que muestra la tabla (todos los filtros aplicados).
  // Así, al filtrar por "Vendido" y no haber ninguno, los KPIs salen en 0.
  const kpiBase = rows
  const vendidosPorConvertir = kpiBase.filter(p => p.resultado === 'Vendido' && !p.convertedProjectId).length
  const totalCosto = kpiBase.reduce((a, p) => a + (p.costo || 0), 0)
  // Anuncio (origen) más usado dentro del conjunto filtrado.
  const anuncioTop = (() => {
    const conteo = new Map<string, number>()
    for (const p of kpiBase) {
      const a = (p.anuncio || '').trim()
      if (a) conteo.set(a, (conteo.get(a) || 0) + 1)
    }
    let best: { name: string; n: number } | null = null
    for (const [name, n] of conteo) if (!best || n > best.n) best = { name, n }
    return best
  })()
  const hasFilters = f.q || f.seller || f.estado || f.resultado || f.calidad || f.mes || f.anuncio || f.sistema

  // Comentario más reciente del prospecto, para el Excel: "dd/mm/aaaa · Autor: texto".
  const ultimoComentario = (p: Prospect) => {
    const c = (p.comments || []).reduce<ProspectComment | null>((best, x) => (!best || x.at > best.at ? x : best), null)
    return c ? `${fmtDateShort(c.at.slice(0, 10))} · ${c.authorName || '—'}: ${c.text}` : ''
  }
  // Exporta a Excel con los filtros de la tabla, pero el MES lo decide el modal:
  // solo el mes filtrado, un rango o todos los meses. Con detalle y formato.
  const [xls, setXls] = React.useState(false)
  const exportExcel = (r: RangoMeses) => {
    const unMes = r.desde === r.hasta
    const data0 = ordenar(visibles.filter(p => pasa(p, k => r.todos || (k >= r.desde && k <= r.hasta))))
    const partes: string[] = []
    if (f.seller) partes.push(`Vendedor: ${sellerName(f.seller)}`)
    partes.push(r.todos ? 'Todos los meses' : `${unMes ? 'Mes' : 'Meses'}: ${rangoLabel(r)}`)
    if (f.estado) partes.push(`Estado: ${f.estado}`)
    if (f.resultado) partes.push(`Resultado: ${f.resultado}`)
    if (f.calidad) partes.push(`Calidad: ${f.calidad}`)
    if (f.anuncio) partes.push(`Anuncio: ${f.anuncio}`)
    if (f.sistema) partes.push(`Sistema: ${f.sistema}`)
    if (f.q) partes.push(`Búsqueda: "${f.q}"`)
    const subtitulo = `Filtros — ${partes.join('  ·  ')}`
    const data: ProspectoRow[] = data0.map(p => {
      const sg = seguimiento(p)
      const s = scoreOf(p.evaluacion)
      const proj = p.convertedProjectId ? state.projects.find(x => x.id === p.convertedProjectId) : undefined
      return {
        folio: prospectFolio(p),
        nombre: p.name, division: p.division || '', empresa: p.empresa || '', vendedor: sellerName(p.seller),
        telefono: p.phone || '', correo: p.email || '', region: p.entidad || '', ciudad: p.city || '',
        sistema: p.sistema || '', anuncio: p.anuncio || '', anuncioCodigo: p.anuncioCodigo || '',
        fechaAsignacion: p.fechaAsignacion || '', mes: mesKey(p), estado: p.estado,
        ultimoContacto: p.ultimoContacto || '', seguimiento: sg.label,
        resultado: p.resultado, costo: p.costo ?? null,
        calidad: (s != null && s > 0) ? bandOf(s).label : 'Sin evaluar',
        puntaje: (s != null && s > 0) ? `${s}/25` : '',
        convertido: proj ? proj.code : '', ultimoComentario: ultimoComentario(p),
        notas: p.notas || '',
      }
    })
    const archivo = r.todos ? `todos_${TODAY_ISO}` : unMes ? r.desde : `${r.desde}_a_${r.hasta}`
    exportProspectosExcel(data, { subtitulo, hoy: TODAY_ISO, archivo })
      .catch(err => { console.error('[export] fallo al generar el Excel', err); alert(excelErrorMsg(err)) })
  }

  const markSold = (p: Prospect) => dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, resultado: 'Vendido' } })
  // Marcar "Perdido" (cliente ya no responde): sale de Prospectos y pasa a la vista Perdidos.
  const markLost = (p: Prospect) => dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, resultado: 'Perdido' } })
  // Deshacer "Vendido": regresa el resultado a "En espera".
  const unmarkSold = (p: Prospect) => dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, resultado: 'En espera' } })
  // Regresar un prospecto CONVERTIDO a prospecto: desvincula (y opcionalmente elimina) el
  // proyecto que se había creado, y deja el prospecto activo de nuevo ("En espera").
  const doDeconvert = (p: Prospect, deleteProject: boolean) => {
    // "Eliminar proyecto" = RECHAZARLO (ya no se borra: queda en Historial → Rechazados y su
    // código no se reutiliza). El propio rechazo regresa el prospecto a "En espera".
    if (deleteProject && p.convertedProjectId && state.projects.some(x => x.id === p.convertedProjectId)) {
      dispatch({ type: 'REJECT_PROJECT', id: p.convertedProjectId, reason: 'Regresado a prospecto', prospecto: 'espera' })
    } else {
      dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, convertedProjectId: undefined, resultado: 'En espera' } })
    }
    setDeconvert(null)
  }

  // Prellenado del formulario de proyecto con los datos del prospecto (sin cliente:
  // ese se agrega en el propio formulario).
  const prefillFrom = (pr: Prospect): Partial<Project> => ({
    seller: pr.seller,
    city: pr.city || '',
    entidad: pr.entidad,
    division: pr.division,
    sistemaVendido: pr.sistema,
    origen: pr.anuncio,
    anuncioCodigo: pr.anuncioCodigo,
    alias: pr.name,
    ventaSubtotal: pr.costo,
    obs: `Prospecto: ${pr.name}${pr.empresa ? ' · ' + pr.empresa : ''}${pr.phone ? ' · Tel: ' + pr.phone : ''}${pr.email ? ' · ' + pr.email : ''}`,
  })
  const onConverted = (pr: Prospect, project: Project) => {
    const actual = state.prospects.find(x => x.id === pr.id) || pr   // pudo cambiar mientras se capturaba la venta
    dispatch({ type: 'SAVE_PROSPECT', prospect: { ...actual, resultado: 'Vendido', convertedProjectId: project.id } })
    setConvert(null)
  }

  return (
    <div>
      <div className="spread mb-[18px] flex-wrap gap-3">
        <div className="sec-title m-0"><h2>Prospectos</h2><span className="sub">Seguimiento de leads antes de registrar la venta</span></div>
        <div className="flex gap-2.5 items-center">
          <button className="btn btn-ghost" title="Exportar a Excel: el mes filtrado, un rango o todos los meses (con los demás filtros de la tabla)" onClick={() => setXls(true)}><Icon name="download" size={15} /> Exportar Excel</button>
          {canManage && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" size={15} /> Nuevo prospecto</button>}
        </div>
      </div>
      {xls && (
        <RangoMesesModal meses={mesOpts} mesActual={f.mes} titulo="Exportar prospectos"
          onClose={() => setXls(false)} onExportar={exportExcel} />
      )}

      <div className="grid grid-cols-4 gap-3.5 mb-4">
        <KPI label={f.seller ? `Prospectos · ${sellerName(f.seller)}` : 'Total prospectos'} value={kpiBase.length} icon="clients" accent />
        <KPI label="Costo total" value={totalCosto} format={fmtMoney} icon="money" />
        <KPI label="Anuncio más usado" value={anuncioTop ? anuncioTop.name : '—'} icon="trendUp"
          foot={anuncioTop ? `${anuncioTop.n} de ${kpiBase.length} prospecto${anuncioTop.n === 1 ? '' : 's'}` : 'Sin datos'} />
        <KPI label="Vendidos por registrar" value={vendidosPorConvertir} icon="flag" foot={vendidosPorConvertir ? 'Falta crear el proyecto' : 'Al corriente'} />
      </div>

      <div className="flex gap-2 mb-3.5 items-center flex-wrap">
        <div className="relative flex-[1_1_220px] max-w-[300px]">
          <Icon name="search" size={15} className="absolute left-[11px] top-2.5 text-tx-3" />
          <input className="input pl-[34px]" placeholder="Buscar nombre, empresa, teléfono, folio…" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
        </div>
        {/* El filtro por vendedor solo tiene sentido para quien ve a todo el equipo. */}
        {verTodo && (
          <Select value={f.seller} onChange={e => setF({ ...f, seller: e.target.value })} className="w-auto min-w-[160px]">
            <option value="">Todos los vendedores</option>
            {sellerOpts.map(id => <option key={id} value={id}>{sellerName(id)}</option>)}
          </Select>
        )}
        <Select value={f.estado} onChange={e => setF({ ...f, estado: e.target.value })} className="w-auto min-w-[140px]">
          <option value="">Todos los estados</option>
          {ESTADOS.map(s => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={f.resultado} onChange={e => setF({ ...f, resultado: e.target.value })} className="w-auto min-w-[140px]">
          <option value="">Todos los resultados</option>
          {/* Los "Perdido" viven en la vista Perdidos, no en el filtro de esta. */}
          {RESULTADOS.filter(r => r !== 'Perdido').map(s => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={f.calidad} onChange={e => setF({ ...f, calidad: e.target.value })} className="w-auto min-w-[140px]">
          <option value="">Toda calidad</option>
          {CALIDADES.map(s => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={f.anuncio} onChange={e => setF({ ...f, anuncio: e.target.value })} className="w-auto min-w-[150px]" title="Filtrar por tipo de anuncio (origen)">
          <option value="">Todos los anuncios</option>
          {anuncioOpts.map(a => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Select value={f.sistema} onChange={e => setF({ ...f, sistema: e.target.value })} className="w-auto min-w-[150px]" title="Filtrar por tipo de sistema">
          <option value="">Todos los sistemas</option>
          {sistemaOpts.map(a => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Select value={f.mes} onChange={e => setF({ ...f, mes: e.target.value })} className="w-auto min-w-[150px]">
          <option value="">Todos los meses</option>
          {mesOpts.map(m => <option key={m} value={m}>{mesLabel(m)}</option>)}
        </Select>
        {hasFilters && <button className="btn btn-ghost btn-sm" onClick={() => setF({ q: '', seller: '', estado: '', resultado: '', calidad: '', mes: '', anuncio: '', sistema: '' })}><Icon name="close" size={13} /> Limpiar</button>}
        <span className="meta">{rows.length} de {visibles.length}</span>
      </div>

      <div className="card overflow-hidden">
        <div ref={tabla.ref} className="overflow-auto" style={{ maxHeight: tabla.maxH }}>
          <table className="tbl">
            <thead><tr>
              {th('folio', 'Folio')}{th('nombre', 'Nombre')}{th('vendedor', 'Vendedor')}{th('empresa', 'Empresa')}{th('telefono', 'Teléfono')}{th('ciudad', 'Región / Ciudad')}
              {th('fechaAsig', 'Fecha asig.')}{th('estado', 'Estado')}{th('ultContacto', 'Últ. contacto')}
              {th('seguimiento', 'Seguimiento')}
              {th('costo', 'Costo', 'num')}{th('resultado', 'Resultado')}{th('calidad', 'Calidad')}{th('sistema', 'Sistema')}{th('anuncio', 'Anuncio')}<th></th>
            </tr></thead>
            <tbody>
              {rows.map(p => {
                const sg = seguimiento(p)
                return (
                  <tr key={p.id} onClick={() => (!readOnly || canDetail) && abrir(p)} style={readOnly && !canDetail ? { cursor: 'default' } : undefined}>
                    <td className="mono text-[12px] text-tx-2 whitespace-nowrap">{prospectFolio(p) || '—'}</td>
                    <td className="font-semibold text-tx-1 text-[12.5px]">
                      {p.name}
                      {isNew(p) && <div className="mt-1 whitespace-nowrap" title="Cliente nuevo que llegó de Raxium. La marca se quita al abrirlo."><Badge solid color="var(--acc)">Nuevo · Raxium</Badge></div>}
                    </td>
                    <td className="text-[12px]">{sellerName(p.seller)}</td>
                    <td className="text-tx-2 text-[12px]">{p.empresa || '—'}</td>
                    <td className="mono text-[12px]">{p.phone || '—'}</td>
                    <td className="text-tx-1 text-[12px]">{p.entidad || p.city ? <>{p.entidad || <span className="text-tx-3">Sin región</span>}{p.city && <div className="meta">{p.city}</div>}</> : '—'}</td>
                    <td className="num text-tx-2 text-[12px]">{p.fechaAsignacion ? fmtDateShort(p.fechaAsignacion) : '—'}</td>
                    <td><Badge color={ESTADO_COLOR[p.estado]}>{p.estado}</Badge></td>
                    <td className="num text-tx-2 text-[12px]">{p.ultimoContacto ? fmtDateShort(p.ultimoContacto) : '—'}</td>
                    <td><span className="text-[11.5px] font-semibold" style={{ color: sg.color }}>{sg.label}</span></td>
                    <td className="num">{p.costo != null ? fmtMoney(p.costo) : '—'}</td>
                    <td><Badge color={RESULTADO_COLOR[p.resultado]}>{p.resultado}</Badge></td>
                    <td>
                      {(() => {
                        const s = scoreOf(p.evaluacion)
                        if (s == null || s <= 0) return <span className="text-tx-3 text-[12px]">—</span>
                        const b = bandOf(s)
                        return <span className="inline-flex items-center gap-1.5" title={b.hint}>
                          <Badge color={b.color}>{b.label}</Badge>
                          <span className="mono text-[11px] text-tx-2">{s}/25</span>
                        </span>
                      })()}
                    </td>
                    <td className="text-tx-2 text-[12px]">{p.sistema || '—'}</td>
                    <td className="text-tx-2 text-[12px]">{p.anuncio || '—'}{p.anuncioCodigo && <div className="meta mono">{p.anuncioCodigo}</div>}</td>
                    <td onClick={e => e.stopPropagation()}>
                      <div className="flex gap-1.5 justify-end items-center flex-nowrap">
                        {!readOnly && (
                          <>
                            {p.convertedProjectId ? (
                              <>
                                <Badge color="var(--st-9)" icon="check">{projectCodeOf(p) || 'En Proyectos'}</Badge>
                                {canManage && <button className="icon-btn w-8 h-8" title="Regresar a prospecto (desvincular / rechazar el proyecto)" onClick={() => setDeconvert(p)}><Icon name="collapse" size={13} /></button>}
                              </>
                            ) : p.resultado === 'Vendido' ? (
                              <>
                                {canManage && <button className="btn btn-primary btn-sm h-8 whitespace-nowrap" onClick={() => setConvert(p)}><Icon name="flag" size={13} /> Registrar venta</button>}
                                {canManage && <button className="icon-btn w-8 h-8" title="Ligar a una venta que ya está registrada en Proyectos" onClick={() => setLink(p)}><Icon name="clip" size={13} /></button>}
                                <button className="icon-btn w-8 h-8" title="Deshacer 'Vendido' (regresar a En espera)" onClick={() => unmarkSold(p)}><Icon name="collapse" size={13} /></button>
                              </>
                            ) : (
                              <>
                                <button className="btn btn-ghost btn-sm h-8 whitespace-nowrap" title="Marcar como vendido" onClick={() => markSold(p)}><Icon name="check" size={13} /> Marcar vendido</button>
                                <button className="icon-btn w-8 h-8" title="Marcar como perdido (el cliente ya no responde)" onClick={() => markLost(p)}><Icon name="eyeOff" size={13} /></button>
                              </>
                            )}
                            <button className="icon-btn w-8 h-8" title="Editar" onClick={() => abrir(p)}><Icon name="edit" size={13} /></button>
                            {canManage && <button className="icon-btn w-8 h-8" title="Eliminar" onClick={() => setDel(p)}><Icon name="trash" size={13} /></button>}
                          </>
                        )}
                        {(() => {
                          const s = scoreOf(p.evaluacion)
                          const b = s != null && s > 0 ? bandOf(s) : null
                          return (
                            <button className="icon-btn w-8 h-8" title={b ? `Calidad: ${b.label} (${s}/25)` : 'Evaluar calidad del prospecto'} onClick={() => setEvalP(p)}>
                              <Icon name="star" size={13} style={b ? { color: b.color } : undefined} />
                            </button>
                          )
                        })()}
                        <button className="icon-btn w-8 h-8 relative" title="Comentarios" onClick={() => setComments(p)}>
                          <Icon name="comment" size={13} />
                          {(p.comments?.length || 0) > 0 && <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 grid place-items-center rounded-full text-white text-[9px] font-bold leading-none" style={{ background: 'var(--acc)' }}>{p.comments!.length}</span>}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon="clients">Sin prospectos{hasFilters ? ' que coincidan con los filtros' : ' — agrega el primero'}</Empty>}
      </div>

      {form && <ProspectForm prospect={'id' in form ? form : undefined} readOnly={readOnly} onClose={() => setForm(null)} />}
      {convert && (
        <ProjectForm prefill={prefillFrom(convert)} onClose={() => setConvert(null)} onSaved={(project) => onConverted(convert, project)} />
      )}
      {link && <ProspectLink prospect={link} onClose={() => setLink(null)} />}
      {comments && <ProspectComments prospect={comments} onClose={() => setComments(null)} />}
      {evalP &&<ProspectEval prospect={evalP} onClose={() => setEvalP(null)} />}
      {del && (
        <Confirm title="Eliminar prospecto" danger
          message={`¿Seguro que quieres eliminar el prospecto "${del.name}"? Esta acción no se puede deshacer.`}
          onConfirm={() => { dispatch({ type: 'DELETE_PROSPECT', id: del.id }); setDel(null) }}
          onClose={() => setDel(null)} />
      )}
      {deconvert && (() => {
        const proj = deconvert.convertedProjectId ? state.projects.find(x => x.id === deconvert.convertedProjectId) : undefined
        // Con OC vivas o cobros, el rechazo se hace desde Proyectos: ahí se decide qué pasa con cada uno.
        const conDinero = !!proj && (sel.ordersForProject(state, proj.id).some(o => !o.cancelled) || sel.clientPaymentsForProject(state, proj.id).length > 0)
        return (
          <Modal width={480} icon="collapse" title="Regresar a prospecto" sub={deconvert.name} onClose={() => setDeconvert(null)}
            footer={<>
              <button className="btn btn-ghost" onClick={() => setDeconvert(null)}>Cancelar</button>
              <div className="flex-1"></div>
              <button className="btn btn-ghost" onClick={() => doDeconvert(deconvert, false)}>Solo desvincular</button>
              <button className={'btn btn-danger' + (conDinero || !proj ? ' opacity-50' : '')} disabled={conDinero || !proj} onClick={() => doDeconvert(deconvert, true)}><Icon name="close" size={14} /> Rechazar proyecto</button>
            </>}>
            <p className="text-[13px] text-tx-1 mb-3">
              El prospecto <b>{deconvert.name}</b> volverá a estar activo (resultado <b>En espera</b>) y podrás gestionarlo de nuevo.
            </p>
            <div className="bg-bg-1 border border-line rounded-[8px] p-3 text-[12.5px] text-tx-2">
              {proj ? <>Proyecto vinculado: <span className="mono text-acc">{proj.code}</span> · {sel.clientName(state, proj.client)}</> : 'El proyecto vinculado ya no existe.'}
              <ul className="mt-2 list-disc pl-4 space-y-1">
                <li><b>Solo desvincular</b>: conserva el proyecto en Proyectos, pero el prospecto ya no lo apunta.</li>
                <li><b>Rechazar proyecto</b>: el proyecto{proj ? ` ${proj.code}` : ''} sale de Proyectos (queda en Historial → Rechazados, no se borra) y el prospecto vuelve a la lista.</li>
              </ul>
              {conDinero && <div className="mt-2 font-semibold" style={{ color: 'var(--warn)' }}>Este proyecto tiene órdenes de compra o cobros: recházalo desde Proyectos, donde se decide qué pasa con cada uno.</div>}
            </div>
          </Modal>
        )
      })()}
    </div>
  )
}

/* ============================================================
   Página de PERDIDOS — prospectos con resultado "Perdido" (el cliente ya no
   responde). Salen de Prospectos pero quedan guardados aquí; se pueden Reactivar.
   ============================================================ */
export function PerdidosPage() {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const readOnly = !canEditProspects(me)
  const canManage = canManageProspects(me)
  const verTodo = canSeeAllProspects(me)

  const [q, setQ] = React.useState('')
  const [fSeller, setFSeller] = React.useState('')
  const [form, setForm] = React.useState<Prospect | null>(null)
  const [comments, setComments] = React.useState<Prospect | null>(null)
  const [del, setDel] = React.useState<Prospect | null>(null)
  const tabla = useFitTableHeight()

  const base = (verTodo ? state.prospects : state.prospects.filter(p => p.seller === me?.id))
    .filter(p => p.resultado === 'Perdido')
  const rows = base.filter(p =>
    (!fSeller || p.seller === fSeller) &&
    (!q || `${p.name} ${p.empresa || ''} ${p.phone || ''} ${p.city || ''} ${p.sistema || ''} ${prospectFolio(p)}`.toLowerCase().includes(q.toLowerCase())),
  ).sort((a, b) => ((a.updated || a.createdAt || '') < (b.updated || b.createdAt || '') ? 1 : -1))

  const sellerOpts = [...new Set(base.map(p => p.seller).filter(Boolean))]
  const costoPerdido = base.reduce((a, p) => a + (p.costo || 0), 0)
  const reactivate = (p: Prospect) => dispatch({ type: 'SAVE_PROSPECT', prospect: { ...p, resultado: 'En espera' } })

  return (
    <div>
      <div className="spread mb-[18px]">
        <div className="sec-title m-0">
          <h2>Perdidos</h2>
          <span className="sub">Prospectos que ya no responden · {base.length} guardado{base.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3.5 mb-4">
        <KPI label="Prospectos perdidos" value={base.length} icon="eyeOff" />
        <KPI label="Costo cotizado perdido" value={costoPerdido} format={fmtMoney} icon="money" />
      </div>

      <div className="flex gap-2 mb-3.5 items-center flex-wrap">
        <div className="relative flex-[1_1_220px] max-w-[300px]">
          <Icon name="search" size={15} className="absolute left-[11px] top-2.5 text-tx-3" />
          <input className="input pl-[34px]" placeholder="Buscar nombre, empresa, teléfono…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {verTodo && (
          <Select value={fSeller} onChange={e => setFSeller(e.target.value)} className="w-auto min-w-[160px]">
            <option value="">Todos los vendedores</option>
            {sellerOpts.map(id => <option key={id} value={id}>{sellerNameOf(state, id)}</option>)}
          </Select>
        )}
        {(q || fSeller) && <button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setFSeller('') }}><Icon name="close" size={13} /> Limpiar</button>}
        <span className="meta">{rows.length} de {base.length}</span>
      </div>

      <div className="card overflow-hidden">
        <div ref={tabla.ref} className="overflow-auto" style={{ maxHeight: tabla.maxH }}>
          <table className="tbl">
            <thead><tr>
              <th>Folio</th><th>Nombre</th><th>Vendedor</th><th>Empresa</th><th>Teléfono</th><th>Región / Ciudad</th>
              <th>Sistema</th><th>Calidad</th><th>Últ. contacto</th><th></th>
            </tr></thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.id} onClick={() => setForm(p)}>
                  <td className="mono text-[12px] text-tx-2 whitespace-nowrap">{prospectFolio(p) || '—'}</td>
                  <td className="font-semibold text-tx-1 text-[12.5px]">{p.name}</td>
                  <td className="text-[12px]">{sellerNameOf(state, p.seller)}</td>
                  <td className="text-tx-2 text-[12px]">{p.empresa || '—'}</td>
                  <td className="mono text-[12px]">{p.phone || '—'}</td>
                  <td className="text-tx-1 text-[12px]">{p.entidad || p.city ? <>{p.entidad || <span className="text-tx-3">Sin región</span>}{p.city && <div className="meta">{p.city}</div>}</> : '—'}</td>
                  <td className="text-tx-2 text-[12px]">{p.sistema || '—'}</td>
                  <td>{(() => {
                    const s = scoreOf(p.evaluacion)
                    if (s == null || s <= 0) return <span className="text-tx-3 text-[12px]">—</span>
                    const b = bandOf(s)
                    return <Badge color={b.color}>{b.label}</Badge>
                  })()}</td>
                  <td className="num text-tx-2 text-[12px]">{p.ultimoContacto ? fmtDateShort(p.ultimoContacto) : '—'}</td>
                  <td onClick={e => e.stopPropagation()}>
                    <div className="flex gap-1.5 justify-end items-center flex-nowrap">
                      {!readOnly && <button className="btn btn-ghost btn-sm h-8 whitespace-nowrap" title="Reactivar (regresar a Prospectos como 'En espera')" onClick={() => reactivate(p)}><Icon name="collapse" size={13} /> Reactivar</button>}
                      <button className="icon-btn w-8 h-8 relative" title="Comentarios" onClick={() => setComments(p)}>
                        <Icon name="comment" size={13} />
                        {(p.comments?.length || 0) > 0 && <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 grid place-items-center rounded-full text-white text-[9px] font-bold leading-none" style={{ background: 'var(--acc)' }}>{p.comments!.length}</span>}
                      </button>
                      {canManage && <button className="icon-btn w-8 h-8" title="Eliminar" onClick={() => setDel(p)}><Icon name="trash" size={13} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon="eyeOff">Sin prospectos perdidos{q || fSeller ? ' que coincidan' : ''}</Empty>}
      </div>

      {form && <ProspectForm prospect={form} readOnly={readOnly} onClose={() => setForm(null)} />}
      {comments && <ProspectComments prospect={comments} onClose={() => setComments(null)} />}
      {del && (
        <Confirm title="Eliminar prospecto" danger
          message={`¿Eliminar definitivamente el prospecto perdido "${del.name}"? Esta acción no se puede deshacer.`}
          onConfirm={() => { dispatch({ type: 'DELETE_PROSPECT', id: del.id }); setDel(null) }}
          onClose={() => setDel(null)} />
      )}
    </div>
  )
}
