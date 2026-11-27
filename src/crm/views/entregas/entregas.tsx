// ============================================================
//  FECHAS DE ENTREGA — una fila por orden de compra ya hecha a proveedor, para
//  saber cuándo llega el material de cada proyecto: OC, proveedor, cliente,
//  proyecto, fecha de inicio (registro de la venta), fecha de entrega y comentarios.
//
//  - La fecha de entrega es la MISMA "Fecha estimada de entrega" de la OC
//    (order.deliveryDate); aquí se puede capturar/corregir sin abrir la OC.
//  - La ven TODOS los roles. Ventas solo ve las OC de SUS proyectos; el resto, todas.
//  - Editan admin, dirección y David Ríos; los demás (logística incluida) solo consultan.
// ============================================================
import * as React from 'react'
import { useStore, sel, fmtDateShort, daysBetween, isAdminRole, isDireccion, PROJECT_EDIT_EMAILS } from '../../core/data'
import { Select, Seg, Empty, KPI, useFitTableHeight } from '../../core/ui'
import { Icon } from '../../core/icons'
import type { Order, Project } from '../../core/types'

type Fila = { o: Order; p: Project; cliente: string; proveedor: string; inicio: string; dias: number | null }

/** Texto y color de "cuánto falta" para la entrega. */
const faltan = (dias: number | null, cerrado: boolean): { txt: string; color: string } | null => {
  if (dias == null || cerrado) return null
  if (dias < 0) return { txt: `vencida hace ${-dias} día${dias === -1 ? '' : 's'}`, color: 'var(--danger)' }
  if (dias === 0) return { txt: 'hoy', color: 'var(--warn)' }
  return { txt: `faltan ${dias} día${dias === 1 ? '' : 's'}`, color: dias <= 7 ? 'var(--warn)' : 'var(--tx-2)' }
}

/** Comentario editable: se guarda al salir del campo o con Enter (Esc descarta). */
function ComentarioCell({ order, readOnly }: { order: Order; readOnly: boolean }) {
  const { dispatch } = useStore()
  const guardado = order.deliveryNotes || ''
  const [txt, setTxt] = React.useState(guardado)
  // Si el comentario cambia por fuera (otra persona, realtime), se refleja aquí.
  React.useEffect(() => { setTxt(guardado) }, [guardado])
  if (readOnly) return <span className="text-[12.5px] text-tx-1 whitespace-pre-wrap break-words">{guardado || <span className="text-tx-3">—</span>}</span>
  const commit = () => { if (txt.trim() !== guardado) dispatch({ type: 'SET_ORDER_ENTREGA', id: order.id, deliveryNotes: txt }) }
  return (
    <input className="input h-8 text-[12.5px] min-w-[220px]" value={txt} placeholder="Agregar comentario…"
      onChange={e => setTxt(e.target.value)} onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') { setTxt(guardado); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()) }
      }} />
  )
}

export function EntregasPage() {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const isVentas = me?.role === 'ventas'
  // Capturan la fecha y el comentario: admin (y superadmin), dirección y David Ríos (por
  // correo). Todos los demás roles —logística incluida— solo consultan.
  const canEdit = isAdminRole(me?.role) || isDireccion(me?.role)
    || (!!me?.email && PROJECT_EDIT_EMAILS.includes(me.email.toLowerCase()))

  const [q, setQ] = React.useState('')
  const [fSeller, setFSeller] = React.useState('')
  // "En curso" = proyectos que aún no se finalizan (lo que de verdad se está esperando).
  const [ver, setVer] = React.useState('curso')
  const [sort, setSort] = React.useState<{ key: string; dir: number }>({ key: 'entrega', dir: 1 })
  const tabla = useFitTableHeight()

  // Una fila por OC viva (no cancelada) ligada a un proyecto. Ventas: solo sus proyectos.
  const todas: Fila[] = state.orders.flatMap(o => {
    if (o.cancelled || !o.projectId) return []
    const p = state.projects.find(x => x.id === o.projectId)
    if (!p || (isVentas && p.seller !== me!.id)) return []
    return [{
      o, p, cliente: sel.clientName(state, p.client), proveedor: sel.supplier(state, o.supplierId)?.name || '—',
      inicio: (p.created || '').slice(0, 10), dias: o.deliveryDate ? daysBetween(o.deliveryDate) : null,
    }]
  })
  const enCurso = todas.filter(f => f.p.stage !== 'finalizado')
  const base = ver === 'curso' ? enCurso : todas

  const needle = q.trim().toLowerCase()
  const rows = base.filter(f =>
    (!fSeller || f.p.seller === fSeller) &&
    (!needle || `${f.o.number} ${f.proveedor} ${f.cliente} ${f.p.code} ${f.p.alias || ''} ${f.o.deliveryNotes || ''}`.toLowerCase().includes(needle)),
  )
  // Orden: por defecto la entrega más próxima arriba; las que no tienen fecha, al final.
  const val = (f: Fila): string | number => {
    switch (sort.key) {
      case 'oc': return f.o.number.toLowerCase()
      case 'proveedor': return f.proveedor.toLowerCase()
      case 'cliente': return f.cliente.toLowerCase()
      case 'proyecto': return f.p.code
      case 'inicio': return f.inicio
      default: return f.o.deliveryDate || (sort.dir > 0 ? '9999' : '')
    }
  }
  rows.sort((a, b) => { const va = val(a), vb = val(b); return (va > vb ? 1 : va < vb ? -1 : 0) * sort.dir })
  const th = (key: string, label: string) => (
    <th className="sortable" style={{ whiteSpace: 'nowrap' }} title="Clic para ordenar"
      onClick={() => setSort(s => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }))}>
      {label}{sort.key === key && <span className="text-acc"> {sort.dir < 0 ? '▼' : '▲'}</span>}
    </th>
  )

  const sellerOpts = [...new Set(base.map(f => f.p.seller).filter(Boolean))]
  const sinFecha = enCurso.filter(f => !f.o.deliveryDate).length
  const vencidas = enCurso.filter(f => f.dias != null && f.dias < 0).length
  const semana = enCurso.filter(f => f.dias != null && f.dias >= 0 && f.dias <= 7).length

  return (
    <div>
      <div className="spread mb-[18px] flex-wrap gap-3">
        <div className="sec-title m-0">
          <h2>Fechas de entrega</h2>
          <span className="sub">{isVentas ? 'Pedidos a proveedor de tus proyectos' : 'Pedidos a proveedor por proyecto'}</span>
        </div>
        <Seg value={ver} onChange={setVer} options={[{ value: 'curso', label: 'En curso' }, { value: 'todas', label: 'Todas' }]} />
      </div>

      <div className="grid grid-cols-4 gap-3.5 mb-4">
        <KPI label="Pedidos en curso" value={enCurso.length} icon="orders" accent />
        <KPI label="Llegan en 7 días" value={semana} icon="calendar" />
        <KPI label="Entrega vencida" value={vencidas} icon="flag" foot={vencidas ? 'La fecha ya pasó y el proyecto sigue abierto' : 'Al corriente'} />
        <KPI label="Sin fecha de entrega" value={sinFecha} icon="edit" foot={sinFecha ? 'Falta capturarla' : 'Todas capturadas'} />
      </div>

      <div className="flex gap-2 mb-3.5 items-center flex-wrap">
        <div className="relative flex-[1_1_240px] max-w-[320px]">
          <Icon name="search" size={15} className="absolute left-[11px] top-2.5 text-tx-3" />
          <input className="input pl-[34px]" placeholder="Buscar OC, cliente, proyecto, proveedor…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {!isVentas && (
          <Select value={fSeller} onChange={e => setFSeller(e.target.value)} className="w-auto min-w-[170px]">
            <option value="">Todos los vendedores</option>
            {sellerOpts.map(id => <option key={id} value={id}>{sel.sellerName(state, id)}</option>)}
          </Select>
        )}
        {(q || fSeller) && <button className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setFSeller('') }}><Icon name="close" size={13} /> Limpiar</button>}
        <span className="meta">{rows.length} de {base.length}</span>
      </div>

      <div className="card overflow-hidden">
        <div ref={tabla.ref} className="overflow-auto" style={{ maxHeight: tabla.maxH }}>
          <table className="tbl">
            <thead><tr>
              {th('oc', 'Núm. de OC')}{th('proveedor', 'Proveedor')}{th('cliente', 'Cliente')}{th('proyecto', 'Proyecto')}
              {th('inicio', 'Fecha de inicio')}{th('entrega', 'Fecha de entrega')}<th>Comentarios</th>
            </tr></thead>
            <tbody>
              {rows.map(f => {
                const cerrado = f.p.stage === 'finalizado'
                const ft = faltan(f.dias, cerrado)
                return (
                  <tr key={f.o.id} style={{ cursor: 'default' }}>
                    <td className="mono font-semibold text-[12.5px] whitespace-nowrap">{f.o.number}</td>
                    <td className="text-[12.5px] text-tx-1">{f.proveedor}</td>
                    <td className="text-[12.5px] text-tx-1">{f.cliente}{f.p.alias && <div className="meta">{f.p.alias}</div>}</td>
                    <td className="mono text-[12.5px] whitespace-nowrap">{f.p.code}{cerrado && <div className="meta">Finalizado</div>}</td>
                    <td className="num text-tx-2 text-[12.5px] whitespace-nowrap">{f.inicio ? fmtDateShort(f.inicio) : '—'}</td>
                    <td className="whitespace-nowrap">
                      {canEdit ? (
                        <input type="date" className="input h-8 text-[12.5px] w-[150px]" value={f.o.deliveryDate || ''}
                          onChange={e => dispatch({ type: 'SET_ORDER_ENTREGA', id: f.o.id, deliveryDate: e.target.value })} />
                      ) : (
                        <span className="num text-[12.5px]">{f.o.deliveryDate ? fmtDateShort(f.o.deliveryDate) : <span className="text-tx-3">Sin fecha</span>}</span>
                      )}
                      {ft && <div className="text-[11px] font-semibold mt-0.5" style={{ color: ft.color }}>{ft.txt}</div>}
                    </td>
                    <td><ComentarioCell order={f.o} readOnly={!canEdit} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon="orders">Sin pedidos a proveedor{q || fSeller ? ' que coincidan' : ver === 'curso' ? ' en curso' : ''}</Empty>}
      </div>
      {canEdit && <div className="meta mt-2">La fecha se guarda al elegirla y el comentario al salir del campo. Es la misma “Fecha estimada de entrega” de la orden de compra.</div>}
    </div>
  )
}
