// ============================================================
//  AUTORIZAR OC — bandeja del autorizador de órdenes de compra
//  Toda OC nueva (a proveedores externos o a CC Racks) nace
//  "pendiente" y aparece aquí. El autorizador la revisa, la
//  modifica si hace falta y la autoriza; hasta entonces no entra
//  a almacén, no admite abonos y su PDF sale marcado.
//  Quién autoriza: canAuthorizeOC (core/data).
// ============================================================
import * as React from 'react'
import { useStore, sel, fmtMoney, fmtMoney2, fmtDate, fmtDateShort, canAuthorizeOC, ocPendingAuth } from '../../core/data'
import { Modal, Empty, KPI, Badge } from '../../core/ui'
import { Icon } from '../../core/icons'
import { OrderForm, authorizeOrder, printOC } from '../orders/orders'
import type { AppState, Order } from '../../core/types'

const proyectoDe = (state: AppState, o: Order) => (o.projectId ? state.projects.find(p => p.id === o.projectId) : undefined)
const solicitante = (state: AppState, o: Order) => state.users.find(u => u.id === o.authRequestedBy)?.name || o.responsible || '—'

/* ---- Revisión de una OC pendiente: datos, materiales y acciones ---- */
function ReviewModal({ order, canAuth, onClose, onEdit }: { order: Order; canAuth: boolean; onClose: () => void; onEdit: () => void }) {
  const { state, dispatch } = useStore()
  const o = state.orders.find(x => x.id === order.id) || order
  const supplier = sel.supplier(state, o.supplierId)
  const project = proyectoDe(state, o)
  const items = o.items || []
  const subtotal = items.reduce((a, it) => a + (it.qty || 0) * (it.unitPrice || 0), 0)
  const [busy, setBusy] = React.useState(false)
  const autorizar = async () => {
    setBusy(true)
    try { await authorizeOrder(state, dispatch, o); onClose() } finally { setBusy(false) }
  }
  const dato = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-3 border-b border-line-soft py-[7px]"><span className="label-k flex-none">{k}</span><span className="text-right">{v}</span></div>
  )
  return (
    <Modal width={820} icon="orders" onClose={onClose}
      title={<span className="flex items-center gap-3">{o.number} <Badge color="var(--warn)">Por autorizar</Badge></span>}
      sub={supplier ? supplier.name : '—'}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        <button className="btn btn-ghost" onClick={() => printOC(state, o, items)}><Icon name="download" size={14} /> Ver PDF</button>
        <div className="flex-1"></div>
        {canAuth && <button className="btn btn-ghost" disabled={busy} onClick={onEdit}><Icon name="edit" size={15} /> Modificar</button>}
        {canAuth && <button className="btn btn-primary" disabled={busy} onClick={autorizar}><Icon name="check" size={15} /> {busy ? 'Autorizando…' : 'Autorizar'}</button>}
      </>}>
      <div className="grid grid-cols-3 gap-3.5 mb-5">
        <div className="bg-bg-1 border border-line rounded-[8px] p-3.5"><div className="label-k">Monto de la OC</div><div className="font-display font-extrabold text-[22px] mt-1">{fmtMoney(o.amount)}</div><div className="meta mt-0.5">{items.length ? 'con IVA' : 'capturado a mano'}</div></div>
        <div className="bg-bg-1 border border-line rounded-[8px] p-3.5"><div className="label-k">Venta del proyecto</div><div className="font-display font-extrabold text-[22px] mt-1">{project ? fmtMoney(sel.projectTotalConIva(project)) : '—'}</div><div className="meta mt-0.5">{project ? 'con IVA' : 'sin proyecto'}</div></div>
        <div className="bg-bg-1 border border-line rounded-[8px] p-3.5"><div className="label-k">OC del proyecto</div><div className="font-display font-extrabold text-[22px] mt-1">{project ? fmtMoney(sel.projectComprasConIva(state, project.id)) : '—'}</div><div className="meta mt-0.5">{project ? `${sel.ordersForProject(state, project.id).filter(x => !x.cancelled).length} OC, incluida esta` : ''}</div></div>
      </div>

      <div className="grid grid-cols-2 gap-x-6 mb-5 text-[13px]">
        {dato('Fecha OC', fmtDate(o.date))}
        {dato('Entrega estimada', o.deliveryDate ? fmtDate(o.deliveryDate) : '—')}
        {dato('Proyecto', project ? `${project.code} · ${sel.clientName(state, project.client)}` : '—')}
        {dato('Condiciones', o.conditions || '—')}
        {dato('Responsable', o.responsible || '—')}
        {dato('La solicitó', solicitante(state, o))}
        {o.description && !project && dato('Descripción', o.description)}
      </div>

      <div className="label-k mb-2">Materiales ({items.length})</div>
      {items.length === 0 ? (
        <div className="bg-bg-1 border border-line rounded-[8px] p-3 text-center text-tx-3 text-[12px]">Sin partidas: el monto se capturó a mano.</div>
      ) : (
        <div className="border border-line rounded-[8px] overflow-hidden">
          <div className="overflow-auto max-h-[300px]">
            <table className="tbl">
              <thead><tr>
                <th>Parte</th><th>Color</th><th className="num">Cant.</th><th>Material</th><th>Descripción</th><th>Dimensiones</th>
                <th className="num">C. unit.</th><th className="num">Importe</th>
              </tr></thead>
              <tbody>
                {items.map(it => (
                  <tr key={it.id} style={{ cursor: 'default' }}>
                    <td className="text-[12px]">{it.parte || '—'}</td>
                    <td className="text-[12px]">{it.color || '—'}</td>
                    <td className="num">{it.qty}</td>
                    <td className="text-[12px]">{it.material || '—'}</td>
                    <td className="text-[12.5px]">{it.description || '—'}</td>
                    <td className="text-[12px]">{it.dimensiones || '—'}</td>
                    <td className="num">{fmtMoney2(it.unitPrice)}</td>
                    <td className="num">{fmtMoney2((it.qty || 0) * (it.unitPrice || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-6 p-3 bg-bg-1 border-t border-line text-[13px]">
            <div className="text-right"><div className="label-k">Subtotal</div><div className="mono mt-0.5">{fmtMoney2(subtotal)}</div></div>
            <div className="text-right"><div className="label-k">IVA 16%</div><div className="mono mt-0.5">{fmtMoney2(subtotal * 0.16)}</div></div>
            <div className="text-right"><div className="label-k">Total</div><div className="mono mt-0.5 font-bold text-[15px]">{fmtMoney2(subtotal * 1.16)}</div></div>
          </div>
        </div>
      )}
    </Modal>
  )
}

export function OcAuthPage() {
  const { state } = useStore()
  const canAuth = canAuthorizeOC(state.currentUser)
  const [review, setReview] = React.useState<Order | null>(null)
  const [edit, setEdit] = React.useState<Order | null>(null)

  // Pendientes: las canceladas no se autorizan (cancelar es la forma de rechazar una OC).
  const pendientes = state.orders
    .filter(o => ocPendingAuth(o) && !o.cancelled)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.number || '').localeCompare(b.number || '', 'es', { numeric: true })))
  const recientes = state.orders
    .filter(o => o.authStatus === 'autorizada' && o.authAt)
    .sort((a, b) => (a.authAt! < b.authAt! ? 1 : -1))
    .slice(0, 15)
  const montoPend = pendientes.reduce((a, o) => a + o.amount, 0)
  const proveedores = new Set(pendientes.map(o => o.supplierId)).size

  return (
    <div>
      <div className="spread mb-[18px] flex-wrap gap-3">
        <div className="sec-title m-0"><h2>Autorizar órdenes de compra</h2><span className="sub">Revisa, modifica si hace falta y autoriza cada OC antes de que salga al proveedor</span></div>
      </div>

      <div className="grid grid-cols-3 gap-3.5 mb-4">
        <KPI label="OC por autorizar" value={pendientes.length} icon="orders" accent foot={pendientes.length ? 'Esperando revisión' : 'Bandeja al día'} />
        <KPI label="Monto por autorizar" value={montoPend} format={fmtMoney} icon="money" />
        <KPI label="Proveedores" value={proveedores} icon="suppliers" />
      </div>

      <div className="card overflow-hidden mb-5">
        <div className="card-h"><Icon name="alert" size={17} style={{ color: 'var(--warn)' }} /><span className="ttl">Pendientes de autorización</span></div>
        {pendientes.length === 0 ? <Empty icon="check">No hay órdenes de compra por autorizar</Empty> : (
          <div className="overflow-auto">
            <table className="tbl">
              <thead><tr>
                <th>OC</th><th>Fecha</th><th>Proveedor</th><th>Proyecto</th><th>Condiciones</th>
                <th className="num">Monto</th><th>La solicitó</th><th></th>
              </tr></thead>
              <tbody>
                {pendientes.map(o => {
                  const project = proyectoDe(state, o)
                  return (
                    <tr key={o.id} onClick={() => setReview(o)}>
                      <td className="whitespace-nowrap"><span className="mono text-acc font-semibold">{o.number}</span></td>
                      <td className="num text-tx-2 text-[12px] whitespace-nowrap">{fmtDateShort(o.date)}</td>
                      <td className="text-[12.5px] max-w-[220px] truncate">{sel.supplier(state, o.supplierId)?.name || '—'}</td>
                      <td className="text-tx-1 text-[12px] max-w-[240px] truncate">{project ? `${project.code} · ${sel.clientName(state, project.client)}`
                        : sel.orderRejectedProject(state, o) ? <span className="font-semibold" style={{ color: 'var(--danger)' }}>{sel.orderRejectedProject(state, o)!.code} RECHAZADO · reasigna o cancela</span>
                        : (o.description || 'Sin proyecto')}</td>
                      <td className="text-tx-2 text-[11.5px] max-w-[170px] truncate">{o.conditions}</td>
                      <td className="num font-semibold">{fmtMoney(o.amount)}</td>
                      <td className="text-tx-2 text-[12px]">{solicitante(state, o)}</td>
                      <td className="text-right"><button className="btn btn-primary btn-sm" onClick={e => { e.stopPropagation(); setReview(o) }}><Icon name="search" size={13} /> Revisar</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="card-h"><Icon name="check" size={17} className="text-ok" /><span className="ttl">Autorizadas recientemente</span></div>
        {recientes.length === 0 ? <Empty icon="orders">Aún no se ha autorizado ninguna orden de compra</Empty> : (
          <div className="overflow-auto">
            <table className="tbl">
              <thead><tr><th>OC</th><th>Proveedor</th><th>Proyecto</th><th className="num">Monto</th><th>Autorizó</th><th>Fecha</th></tr></thead>
              <tbody>
                {recientes.map(o => {
                  const project = proyectoDe(state, o)
                  return (
                    <tr key={o.id} style={{ cursor: 'default' }}>
                      <td className="whitespace-nowrap"><span className="mono text-acc font-semibold">{o.number}</span></td>
                      <td className="text-[12.5px] max-w-[220px] truncate">{sel.supplier(state, o.supplierId)?.name || '—'}</td>
                      <td className="text-tx-1 text-[12px] max-w-[240px] truncate">{project ? `${project.code} · ${sel.clientName(state, project.client)}` : (o.description || 'Sin proyecto')}</td>
                      <td className="num">{fmtMoney(o.amount)}</td>
                      <td className="text-[12px]">{o.authBy || '—'}</td>
                      <td className="num text-tx-2 text-[12px] whitespace-nowrap">{fmtDateShort(o.authAt!.slice(0, 10))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {review && !edit && <ReviewModal order={review} canAuth={canAuth} onClose={() => setReview(null)} onEdit={() => setEdit(state.orders.find(x => x.id === review.id) || review)} />}
      {/* Al cerrar el formulario se vuelve a la revisión, ya con los cambios guardados. */}
      {edit && <OrderForm order={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
