// ============================================================
//  PROJECT VIEWS — detail drawer + create/edit form
// ============================================================
import * as React from 'react'
import { useStore, sel, STAGES, stageIndex, manualNextStage, manualPrevStage, fmtMoney, fmtDate, fmtDateShort, daysBetween, addDays, docNo, docCount, DOC_LABELS, type DocKey, type DocListKey, MAX_DOCS_LISTA, stageBlockedReason, TODAY_ISO, uid, canEditProject, canRejectProject, isAdminRole, isDireccion, isIngenieria, SISTEMAS, SISTEMA_OTRO, ORIGENES, ORIGEN_OTRO, ESTADOS_MX, DIVISIONES, anunciosDe, prospectFolio, canSeeAllProspects, nextProjectCode, ocPendingAuth } from '../../core/data'
import { Modal, useUnsavedGuard, Field, Input, TextArea, Select, Combobox, FileField, MoneyInput, StageBadge, DocChip, PayBadge, Badge, Avatar, OCStatus, Empty } from '../../core/ui'
import { Icon } from '../../core/icons'
import { printRemision, remisionStatusBadge } from '../remisiones/remisiones'
import { ClientForm } from '../clients/clients'
import { WarehouseProjectLine, WarehouseLoadStrip } from '../warehouse/warehouse'
import type { AppState, ClientPayment, ClientPaymentInput, ClientPaymentStatus, DocRef, InternalPayment, PayStatus, Project, ProjectDocs, RejectOrderDecision, StageId } from '../../core/types'

/* ---- badge de estado de cobro + formulario de cobro del cliente ---- */
const COBRO_COLOR: Record<ClientPaymentStatus, string> = { Cobrado: 'var(--ok)', Programado: 'var(--warn)', Cancelado: 'var(--tx-3)' }
const cobroBadge = (s: ClientPaymentStatus) => <Badge color={COBRO_COLOR[s]}>{s}</Badge>

type CobroFormState = { id?: string; projectId: string; n: number | string; date: string; amount: number | string; concept: string; method: string; status: ClientPaymentStatus; comments: string; file?: string; filePath?: string }
export function CobroForm({ project, cobro, onClose, readOnly }: { project?: Project; cobro?: ClientPayment; onClose: () => void; readOnly?: boolean }) {
  const { state, dispatch } = useStore()
  const nextN = (pid: string) => Math.max(0, ...sel.clientPaymentsForProject(state, pid).map(c => c.n)) + 1
  const initPid = project?.id || cobro?.projectId || ''
  const [c, setC] = React.useState<CobroFormState>(() => cobro ? { ...cobro } : {
    projectId: initPid, n: initPid ? nextN(initPid) : 1, date: TODAY_ISO, amount: '', concept: '', method: '', status: 'Programado', comments: '',
  })
  const set = (k: keyof CobroFormState, v: unknown) => setC(s => ({ ...s, [k]: v }))
  const onPickProject = (pid: string) => setC(s => ({ ...s, projectId: pid, n: cobro ? s.n : (pid ? nextN(pid) : 1) }))
  const valid = c.projectId && c.date && c.amount
  const { requestClose, guard } = useUnsavedGuard(c, onClose)
  const save = () => { dispatch({ type: 'SAVE_CLIENT_PAYMENT', payment: { ...c, n: +c.n || 1, amount: +c.amount || 0 } as ClientPaymentInput }); onClose() }
  const proj = state.projects.find(x => x.id === c.projectId)
  // CANDADO: si el cobro se concilió desde Bancos, fecha / importe / estado vienen del estado de
  // cuenta y no se editan aquí (concepto, comentarios y comprobante sí).
  const bankTx = cobro?.id ? sel.bankTxForPayment(state, cobro.id) : undefined
  const total = proj ? sel.projectTotalConIva(proj) : 0
  const abonadoAntes = state.clientPayments.filter(x => x.projectId === c.projectId && x.status === 'Cobrado' && x.id !== c.id).reduce((a, x) => a + x.amount, 0)
  const abonado = abonadoAntes + (c.status === 'Cobrado' ? (+c.amount || 0) : 0)
  const saldoRestante = total - abonado
  return (
    <Modal width={500} icon={cobro ? 'edit' : 'plus'} title={cobro ? 'Editar cobro' : 'Registrar cobro del cliente'} sub={proj ? `${proj.code} · ${sel.clientName(state, proj.client)}` : undefined} onClose={requestClose}
      footer={<>
        <button className="btn btn-ghost" onClick={requestClose}>{readOnly ? 'Cerrar' : 'Cancelar'}</button>
        {!readOnly && <button className={'btn btn-primary' + (!valid ? ' opacity-50' : '')} disabled={!valid} onClick={save}><Icon name="check" size={15} /> Guardar cobro</button>}
      </>}>
      <fieldset disabled={readOnly} className="contents">
      {proj && (
        <div className="bg-bg-1 border border-line rounded-[8px] p-3 mb-3.5 grid grid-cols-3 gap-2 text-center">
          <div><div className="label-k">Total venta</div><div className="font-display font-bold text-[15px] mt-0.5">{fmtMoney(total)}</div></div>
          <div><div className="label-k">Abonado</div><div className="font-display font-bold text-[15px] mt-0.5 text-ok">{fmtMoney(abonado)}</div></div>
          <div><div className="label-k">Saldo restante</div><div className="font-display font-bold text-[15px] mt-0.5" style={{ color: saldoRestante > 0 ? 'var(--warn)' : 'var(--ok)' }}>{fmtMoney(saldoRestante)}</div></div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3.5">
        {!project && (
          <Field label="Proyecto" span={2}>
            <Select value={c.projectId} onChange={e => onPickProject(e.target.value)}>
              <option value="">Selecciona…</option>
              {state.projects.map(p => <option key={p.id} value={p.id}>{p.code} · {sel.clientName(state, p.client)}</option>)}
            </Select>
          </Field>
        )}
        {bankTx && (
          <div className="col-span-2 flex items-center gap-2 text-[12px] text-tx-2">
            <Badge color="var(--acc)">Banco</Badge>
            Conciliado con el estado de cuenta ({bankTx.bank}{bankTx.bankFrom ? ' · ' + bankTx.bankFrom : ''} · {fmtDateShort(bankTx.date)}): fecha, importe y estado vienen del banco. Para cambiarlos, quita la asignación en Cobranza → Bancos.
          </div>
        )}
        <Field label="No. de cobro"><Input type="number" value={c.n} onChange={e => set('n', e.target.value)} /></Field>
        <fieldset disabled={!!bankTx} className="contents">
          <Field label="Fecha"><Input type="date" value={c.date} onChange={e => set('date', e.target.value)} /></Field>
          <Field label="Importe (MXN)"><MoneyInput value={c.amount} onChange={v => set('amount', v)} className={bankTx ? 'opacity-60' : undefined} /></Field>
          <Field label="Estado">
            <Select value={c.status} onChange={e => set('status', e.target.value)}>
              {(['Cobrado', 'Programado', 'Cancelado'] as ClientPaymentStatus[]).map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
        </fieldset>
        <Field label="Concepto" span={2}>
          <Input list="cobro-concepts" value={c.concept} onChange={e => set('concept', e.target.value)} placeholder="Anticipo, Finiquito…" />
          <datalist id="cobro-concepts"><option value="Anticipo 50%" /><option value="Finiquito" /><option value="Abono" /><option value="Pago de contado" /></datalist>
        </Field>
        <Field label="Forma de pago / Ref." span={2}><Input value={c.method} onChange={e => set('method', e.target.value)} placeholder="Transferencia, cheque…" /></Field>
        <Field label="Comentarios" span={2}><Input value={c.comments} onChange={e => set('comments', e.target.value)} /></Field>
        <Field label="Comprobante de pago (imagen/PDF)" span={2}>
          <FileField label="" value={c.file || ''} path={c.filePath} folder={`client_payments/${c.projectId || 'nuevos'}`} onChange={v => setC(s => ({ ...s, file: v.name, filePath: v.path }))} accept=".pdf,.jpg,.jpeg,.png" />
        </Field>
      </div>
      </fieldset>
      {guard}
    </Modal>
  )
}

/** Estado editable del formulario de proyecto (campos numéricos admiten texto mientras se escribe). */
type ProjectFormState = {
  id?: string
  code: string
  stage: StageId
  client: string
  seller: string
  city: string
  division?: string
  entidad?: string          // Estado de la república (catálogo ESTADOS_MX)
  alias?: string
  origen?: string
  anuncioCodigo?: string
  sistemaVendido?: string
  ventaSubtotal?: number | string
  freight: number | string
  install: number | string
  weeks: number | string
  obs: string
  suppliers: string[]
  eta: string
  finiquito: PayStatus
  docs: ProjectDocs
  created?: string
  updated?: string
  remision?: string
  closedOn?: string
  surtidoAlmacen?: boolean
}

/* ---------- Move-stage control ---------- */
export function MoveStage({ project }: { project: Project }) {
  const { state, dispatch } = useStore()
  const [open, setOpen] = React.useState(false)
  // Saltan las etapas automáticas (p. ej. "Vencido"): esas solo las pone el sistema.
  const next = manualNextStage(project.stage)
  const prev = manualPrevStage(project.stage)
  // Requisito faltante para avanzar a la siguiente etapa (null = se puede avanzar).
  const nextBlocked = next ? stageBlockedReason(state, project, next.id) : null
  return (
    <div className="flex gap-2 items-center relative">
      {prev && (
        <button className="btn btn-ghost btn-sm" title={'Regresar a ' + prev.label}
          onClick={() => dispatch({ type: 'MOVE_STAGE', id: project.id, stage: prev.id })}>
          <Icon name="collapse" size={14} />
        </button>
      )}
      {next ? (
        <button className={'btn btn-primary btn-sm' + (nextBlocked ? ' opacity-50' : '')} disabled={!!nextBlocked}
          title={nextBlocked || undefined}
          onClick={() => dispatch({ type: 'MOVE_STAGE', id: project.id, stage: next.id })}>
          {project.stage === 'registro' ? 'Confirmar venta' : `Avanzar a ${next.short}`} <Icon name="arrowRight" size={14} />
        </button>
      ) : (
        <Badge color="var(--st-9)" icon="check" solid>Proyecto cerrado</Badge>
      )}
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(o => !o)}><Icon name="dots" size={15} /></button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)}></div>
          <div className="absolute bottom-[115%] right-0 z-[31] bg-bg-3 border border-line-2 shadow-[var(--shadow-2)] min-w-[230px] p-[5px] rounded-[8px] max-h-[58vh] overflow-y-auto">
            <div className="label-k pt-2 px-2.5 pb-1">Mover a etapa</div>
            {STAGES.map(s => (
              <div key={s.id} onClick={() => { dispatch({ type: 'MOVE_STAGE', id: project.id, stage: s.id }); setOpen(false) }}
                className="flex items-center gap-[9px] py-[7px] px-2.5 cursor-pointer"
                style={{ background: s.id === project.stage ? 'var(--bg-4)' : 'transparent' }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-4)'}
                onMouseLeave={e => e.currentTarget.style.background = s.id === project.stage ? 'var(--bg-4)' : 'transparent'}>
                <span className="w-[7px] h-[7px] rounded-full flex-none" style={{ background: s.color }}></span>
                <span className="font-mono text-[10px] text-tx-2 w-[18px]">{String(s.n).padStart(2,'0')}</span>
                <span className="text-[12.5px]">{s.label}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function InfoRow({ k, children }: { k: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-[9px] border-b border-line-soft">
      <span className="label-k">{k}</span>
      <span className="text-right text-[13px]">{children}</span>
    </div>
  )
}

/* ---- Estado del PAGO INTERNO de un servicio (flete/instalación) ----
   Resume las solicitudes de pago interno del proyecto para ese servicio y dice si:
   no se ha solicitado, se solicitó (aprobado/programado), va parcial o ya se pagó.
   Los pagos rechazados/cancelados no cuentan. */
const PI_ACTIVE = (ip: InternalPayment) => ip.status !== 'Rechazado' && ip.status !== 'Cancelado'
function pagoInternoEstado(payments: InternalPayment[], cost?: number): { label: string; color: string; detail: string } {
  const activos = payments.filter(PI_ACTIVE)
  if (activos.length === 0) return { label: 'Sin solicitar', color: 'var(--danger)', detail: 'No se ha solicitado el pago interno de este servicio' }
  const pagado = activos.filter(p => p.status === 'Pagado').reduce((a, p) => a + (p.amount || 0), 0)
  const solicitado = activos.reduce((a, p) => a + (p.amount || 0), 0)
  const ref = cost && cost > 0 ? cost : solicitado
  if (pagado <= 0) {
    // Sin pagar aún: refleja qué tan avanzada está la solicitud.
    const label = activos.some(p => p.status === 'Programado') ? 'Programado'
      : activos.some(p => p.status === 'Aprobado') ? 'Aprobado'
      : 'Solicitado'
    return { label, color: 'var(--warn)', detail: `Solicitado ${fmtMoney(solicitado)} · sin pagar` }
  }
  if (pagado >= ref - 0.5) return { label: 'Pagado', color: 'var(--ok)', detail: `Pagado ${fmtMoney(pagado)}` }
  return { label: 'Pago parcial', color: 'var(--st-5)', detail: `Pagado ${fmtMoney(pagado)} de ${fmtMoney(ref)}` }
}

/* ---- Renglón de servicio asignado (flete/instalación): proveedor + presupuesto vs costo ---- */
export function ServiceRow({ label, supplierId, budget, cost, state, payments }: { label: string; supplierId?: string; budget?: number; cost?: number; state: AppState; payments?: InternalPayment[] }) {
  const supplier = supplierId ? sel.supplier(state, supplierId) : undefined
  const hasCost = cost != null && cost > 0
  const over = hasCost && (budget || 0) > 0 && (cost || 0) > (budget || 0)
  const within = hasCost && !over
  // El indicador de pago interno solo tiene sentido cuando el servicio ya tiene proveedor
  // asignado o cuando ya existe alguna solicitud de pago interno.
  const showPI = payments && (!!supplierId || payments.some(PI_ACTIVE))
  const pi = showPI ? pagoInternoEstado(payments!, cost) : null
  return (
    <div className="flex items-center justify-between gap-3 text-[12.5px]">
      <div className="min-w-0">
        <div className="font-semibold text-tx-1">{label}</div>
        <div className="meta truncate">{supplier ? supplier.name : 'Sin proveedor asignado'}</div>
        {pi && <div className="mt-1" title={pi.detail}><Badge color={pi.color}>{pi.label}</Badge></div>}
      </div>
      <div className="text-right shrink-0">
        <div className="meta">Presupuesto {fmtMoney(budget)}</div>
        {hasCost
          ? <div className="mono font-semibold" style={{ color: over ? 'var(--danger)' : within ? 'var(--ok)' : 'var(--tx-1)' }}>
              {fmtMoney(cost)} {over ? '▲' : within ? '▼' : ''}
            </div>
          : <div className="meta">Sin costo</div>}
      </div>
    </div>
  )
}

/* ---------- Project detail drawer ---------- */
/** Modal de rechazo de un proyecto: pide el MOTIVO (obligatorio) y lo marca como
 *  rechazado (NO se borra; un admin puede restaurarlo desde Historial). El motivo queda
 *  en Actividad, se avisa a los admins y el prospecto de origen (si lo hay) regresa a
 *  "En espera". Si el proyecto tiene OC vivas o cobros, obliga a decidir qué pasa con
 *  cada uno: así ninguna compra sigue su camino colgada de un proyecto rechazado. */
function RejectProjectModal({ project, onDone, onClose }: { project: Project; onDone: () => void; onClose: () => void }) {
  const { state, dispatch } = useStore()
  const [reason, setReason] = React.useState('')
  const ocs = sel.ordersForProject(state, project.id).filter(o => !o.cancelled)
  const cobros = sel.clientPaymentsForProject(state, project.id)
  const cobrosTotal = cobros.reduce((a, c) => a + c.amount, 0)
  const prospecto = state.prospects.find(x => x.convertedProjectId === project.id)
  // Si era un DUPLICADO, el prospecto sigue Vendido y se religa al proyecto que se
  // queda. Candidatos: los demás proyectos del mismo cliente (o todos, si no hay).
  const mismoCliente = state.projects.filter(x => x.id !== project.id && x.client === project.client)
  const candidatos = mismoCliente.length ? mismoCliente : state.projects.filter(x => x.id !== project.id)
  const [prAction, setPrAction] = React.useState<'espera' | 'relink'>(() => mismoCliente.length ? 'relink' : 'espera')
  const [relinkTo, setRelinkTo] = React.useState(mismoCliente[0]?.id || '')
  // Destinos para mover OC / cobros: primero los del mismo cliente, luego el resto.
  const destinos = [...mismoCliente, ...state.projects.filter(x => x.id !== project.id && x.client !== project.client)]
  const destLabel = (x: Project) => `${x.code} · ${sel.clientName(state, x.client)}${x.alias ? ` · ${x.alias}` : ''}`
  // Decisión por OC: sin valor por defecto, para que sea una elección consciente.
  const [ocDec, setOcDec] = React.useState<Record<string, { action: '' | 'cancel' | 'move' | 'keep'; to: string }>>({})
  const decOf = (id: string) => ocDec[id] ?? { action: '' as const, to: '' }
  const setDec = (id: string, patch: Partial<{ action: '' | 'cancel' | 'move' | 'keep'; to: string }>) =>
    setOcDec(d => ({ ...d, [id]: { ...(d[id] ?? { action: '', to: '' }), ...patch } }))
  const [cbAction, setCbAction] = React.useState<'' | 'move' | 'delete'>('')
  const [cbTo, setCbTo] = React.useState('')
  const ocsOk = ocs.every(o => { const d = decOf(o.id); return d.action === 'cancel' || d.action === 'keep' || (d.action === 'move' && !!d.to) })
  const cobrosOk = cobros.length === 0 || cbAction === 'delete' || (cbAction === 'move' && !!cbTo)
  const ok = reason.trim().length >= 5 && (!prospecto || prAction === 'espera' || !!relinkTo) && ocsOk && cobrosOk
  const doReject = () => {
    if (!ok) return
    const orders: RejectOrderDecision[] = ocs.map(o => {
      const d = decOf(o.id)
      return d.action === 'move' ? { id: o.id, action: 'move', to: d.to } : { id: o.id, action: d.action === 'cancel' ? 'cancel' : 'keep' }
    })
    dispatch({
      type: 'REJECT_PROJECT', id: project.id, reason: reason.trim(),
      ...(prospecto ? { prospecto: prAction, relinkTo: prAction === 'relink' ? relinkTo : undefined } : {}),
      ...(orders.length ? { orders } : {}),
      ...(cobros.length ? { cobros: cbAction === 'move' ? { action: 'move' as const, to: cbTo } : { action: 'delete' as const } } : {}),
    })
    onClose(); onDone()
  }
  return (
    <Modal width={ocs.length || cobros.length ? 600 : 480} icon="alert" title={`Rechazar ${project.code}`} sub={sel.clientName(state, project.client)} onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className={'btn btn-danger' + (!ok ? ' opacity-50' : '')} disabled={!ok} onClick={doReject}><Icon name="close" size={14} /> Rechazar proyecto</button>
      </>}>
      <p className="m-0 mb-3 text-tx-1 leading-normal text-[13px]">
        El proyecto queda <b>rechazado</b>: sale de Proyectos y deja de contar en gráficas y metas, pero <b>no se borra</b> (un administrador puede restaurarlo desde Historial) y su código {project.code} no se vuelve a usar. El motivo queda registrado en Actividad y se avisa a los administradores.
      </p>
      {ocs.length > 0 && (
        <div className="mb-3 p-3 rounded-[8px] border" style={{ borderColor: 'var(--warn)', background: 'color-mix(in srgb, var(--warn) 8%, transparent)' }}>
          <div className="text-[12.5px] font-semibold mb-2" style={{ color: 'var(--warn)' }}>
            Este proyecto tiene {ocs.length} orden{ocs.length === 1 ? '' : 'es'} de compra. Decide qué pasa con {ocs.length === 1 ? 'ella' : 'cada una'}:
          </div>
          {ocs.map(o => {
            const d = decOf(o.id)
            return (
              <div key={o.id} className="mb-2 last:mb-0">
                <div className="flex items-center justify-between gap-3 text-[12.5px]">
                  <div className="min-w-0">
                    <span className="mono text-acc font-semibold">{o.number}</span>
                    <span className="text-tx-2"> · {sel.supplier(state, o.supplierId)?.name ?? 'Sin proveedor'} · {fmtMoney(o.amount)}</span>
                    {ocPendingAuth(o) && <span className="meta"> · pendiente de autorizar</span>}
                  </div>
                  <div className="w-[230px] shrink-0">
                    <Select value={d.action} onChange={e => setDec(o.id, { action: e.target.value as 'cancel' | 'move' | 'keep' | '' })}>
                      <option value="">¿Qué hacer con esta OC?</option>
                      <option value="cancel">Cancelarla (ya no se compra)</option>
                      <option value="move">Pasarla a otro proyecto</option>
                      <option value="keep">Dejarla por reasignar</option>
                    </Select>
                  </div>
                </div>
                {d.action === 'move' && (
                  <div className="mt-1.5">
                    <Select value={d.to} onChange={e => setDec(o.id, { to: e.target.value })}>
                      <option value="">Selecciona el proyecto que recibe la OC…</option>
                      {destinos.map(x => <option key={x.id} value={x.id}>{destLabel(x)}</option>)}
                    </Select>
                  </div>
                )}
                {d.action === 'keep' && (
                  <div className="meta mt-1">Queda marcada como "Proyecto rechazado" y no se podrá autorizar hasta que la edites y le pongas su proyecto nuevo (o la canceles).</div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {cobros.length > 0 && (
        <div className="mb-3 p-3 rounded-[8px] border" style={{ borderColor: 'var(--warn)', background: 'color-mix(in srgb, var(--warn) 8%, transparent)' }}>
          <div className="text-[12.5px] font-semibold mb-2" style={{ color: 'var(--warn)' }}>
            Tiene {cobros.length} cobro{cobros.length === 1 ? '' : 's'} del cliente por {fmtMoney(cobrosTotal)}. ¿Qué pasa con {cobros.length === 1 ? 'él' : 'ellos'}?
          </div>
          <label className="flex items-center gap-2 text-[12.5px] text-tx-1 cursor-pointer mb-1.5">
            <input type="radio" name="cb-reject" checked={cbAction === 'move'} onChange={() => setCbAction('move')} />
            Pasarlos a otro proyecto (el dinero es de otra venta)
          </label>
          {cbAction === 'move' && (
            <div className="mb-1.5 ml-6">
              <Select value={cbTo} onChange={e => setCbTo(e.target.value)}>
                <option value="">Selecciona el proyecto que recibe los cobros…</option>
                {destinos.map(x => <option key={x.id} value={x.id}>{destLabel(x)}</option>)}
              </Select>
            </div>
          )}
          <label className="flex items-center gap-2 text-[12.5px] text-tx-1 cursor-pointer">
            <input type="radio" name="cb-reject" checked={cbAction === 'delete'} onChange={() => setCbAction('delete')} />
            Eliminarlos (si venían del banco, el abono vuelve a "sin asignar")
          </label>
        </div>
      )}
      {prospecto && (
        <div className="mb-3">
          <div className="label-k mb-1.5">Prospecto ligado: {prospecto.name}</div>
          <label className="flex items-center gap-2 text-[12.5px] text-tx-1 cursor-pointer mb-1.5">
            <input type="radio" name="pr-reject" checked={prAction === 'espera'} onChange={() => setPrAction('espera')} />
            La venta no se concretó → vuelve a <b>"En espera"</b>
          </label>
          <label className="flex items-center gap-2 text-[12.5px] text-tx-1 cursor-pointer">
            <input type="radio" name="pr-reject" checked={prAction === 'relink'} onChange={() => setPrAction('relink')} />
            Este proyecto era un <b>duplicado</b> → sigue Vendido, ligado a:
          </label>
          {prAction === 'relink' && (
            <div className="mt-1.5 ml-6">
              <Select value={relinkTo} onChange={e => setRelinkTo(e.target.value)}>
                <option value="">Selecciona el proyecto que se queda…</option>
                {candidatos.map(x => <option key={x.id} value={x.id}>{x.code} · {sel.clientName(state, x.client)}{x.sistemaVendido ? ` · ${x.sistemaVendido}` : ''}</option>)}
              </Select>
              {!mismoCliente.length && <div className="meta mt-1">No hay otro proyecto de este cliente; elige de la lista completa.</div>}
            </div>
          )}
        </div>
      )}
      <Field label="Motivo del rechazo (obligatorio)">
        <TextArea autoFocus rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ej. El cliente canceló la compra / se capturó por error / se recotizará…" />
      </Field>
    </Modal>
  )
}

export function ProjectDetail({ project, onClose, onEdit, historial: historialProp = false, rechazado = false }: { project: Project; onClose: () => void; onEdit: () => void; historial?: boolean; rechazado?: boolean }) {
  const { state, dispatch } = useStore()
  // Un proyecto RECHAZADO se consulta igual que uno del Historial (solo lectura); lo único
  // que cambia es la acción del pie: restaurarlo (admin).
  const historial = historialProp || rechazado
  // Ventas, dirección e ingeniería: ver sin registrar/editar cobros ni mover etapa.
  // (Ventas registra la venta, pero la cobranza la maneja Administración/Finanzas.)
  // En el HISTORIAL todo es solo lectura: la única acción es "Restaurar a Proyectos".
  const readOnly = historial || state.currentUser?.role === 'ventas' || isDireccion(state.currentUser?.role) || isIngenieria(state.currentUser?.role)
  const p = state.projects.find(x => x.id === project.id) || state.rejectedProjects.find(x => x.id === project.id) || project
  const client = sel.client(state, p.client)
  const seller = sel.seller(state, p.seller)
  // Prospecto del que nació la venta (si se registró con "Registrar venta" desde Prospectos).
  const pf = sel.prospectoFechas(state, p)
  const ocs = sel.ordersForProject(state, p.id)
  const eta = daysBetween(p.eta)
  const ventaSub = p.ventaSubtotal || 0
  const ventaIva = ventaSub * 0.16
  const ventaTotal = ventaSub * 1.16
  // Utilidad = venta − compras/gastos (OCs del proyecto, sin contar las canceladas).
  // Misma fuente que la base de comisiones (sel.projectUtilidadSub).
  const comprasTotal = sel.projectComprasConIva(state, p.id)
  const comprasSub = comprasTotal / 1.16
  // Pagos internos: "Cost" = tal como se pagan (los con factura traen IVA) → bloque CON IVA.
  // "Sub" = llevados a subtotal (a los con factura se les quita el IVA) → bloque SIN IVA.
  const internalCost = sel.projectInternalPaymentsCost(state, p.id)
  const internalSub = sel.projectInternalPaymentsSub(state, p.id)
  // Movimientos "por fuera" (sin IVA) ligados al proyecto: ya restan en projectUtilidadSub,
  // así que también deben restarse en la utilidad con IVA para que ambas bases coincidan.
  const movementsCost = sel.projectMovementsCost(state, p.id)
  const utilSub = sel.projectUtilidadSub(state, p)
  const utilTotal = ventaTotal - comprasTotal - internalCost - movementsCost

  // Desglose de costos: clic en una línea de "Utilidad" lista qué partidas se están restando.
  type CostKind = 'compras' | 'internos' | 'movs'
  const [desglose, setDesglose] = React.useState<{ kind: CostKind; iva: boolean } | null>(null)
  const costRow = (label: string, amount: number, kind: CostKind, iva: boolean) => {
    const open = desglose?.kind === kind && desglose.iva === iva
    return (
      <button type="button" title="Clic para ver qué se está descontando"
        className="w-full flex justify-between items-center text-[12.5px] text-tx-2 py-[3px] px-0 bg-transparent border-none cursor-pointer hover:text-tx-0 text-left"
        onClick={() => setDesglose(open ? null : { kind, iva })}>
        <span className="inline-flex items-center gap-1"><Icon name={open ? 'chevronDown' : 'chevron'} size={11} className="opacity-60" /> {label}</span>
        <span className="mono">−{fmtMoney(amount)}</span>
      </button>
    )
  }
  const desgloseRows = (kind: CostKind, iva: boolean): { k: string; a: React.ReactNode; b?: React.ReactNode; monto: number }[] => {
    if (kind === 'compras') {
      return state.orders.filter(o => o.projectId === p.id && !o.cancelled).map(o => ({
        k: o.id, a: <><span className="mono text-acc">{o.number}</span> · {sel.supplier(state, o.supplierId)?.name ?? 'Sin proveedor'}</>,
        b: o.description, monto: iva ? o.amount : o.amount / 1.16,
      }))
    }
    if (kind === 'internos') {
      return state.internalPayments.filter(ip => ip.projectId === p.id && ip.status === 'Pagado' && !ip.movementId).map(ip => ({
        k: ip.id, a: <>{ip.concept} <span className="meta">· {ip.category}{ip.sinFactura ? ' · sin factura' : ''}</span></>,
        b: ip.supplierId ? sel.supplier(state, ip.supplierId)?.name : undefined,
        // Mismo criterio que projectInternalPaymentsSub: sin factura no trae IVA.
        monto: iva || ip.sinFactura ? ip.amount : (ip.subtotal != null ? ip.subtotal : ip.amount / 1.16),
      }))
    }
    const pagadas = new Set(state.movementLists.filter(l => !!l.comprobantePath).map(l => l.id))
    return state.movements.filter(m => m.projectId === p.id && m.status === 'Autorizado' && m.changedByDireccion !== 'removed' && pagadas.has(m.listId)).map(m => ({
      k: m.id, a: m.description, b: state.movementLists.find(l => l.id === m.listId)?.name, monto: m.amount,
    }))
  }
  const NOTA_DESGLOSE: Record<CostKind, (iva: boolean) => string> = {
    compras: iva => `Órdenes de compra no canceladas, ${iva ? 'con IVA' : 'sin IVA (total ÷ 1.16)'}.`,
    internos: () => 'Pagos internos ya pagados. Los sin factura que pasaron a una lista de movimientos se ven en "Movimientos".',
    movs: () => 'Movimientos autorizados de listas ya pagadas (con comprobante).',
  }
  const desgloseBox = (kind: CostKind, iva: boolean) => {
    if (desglose?.kind !== kind || desglose.iva !== iva) return null
    const rows = desgloseRows(kind, iva)
    return (
      <div className="my-1 border border-line rounded-[8px] bg-bg-2 overflow-hidden">
        {rows.length === 0 ? <div className="meta px-3 py-2">Sin partidas.</div> : rows.map(r => (
          <div key={r.k} className="flex justify-between gap-3 px-3 py-1.5 border-b border-line-soft last:border-b-0 text-[12px]">
            <div className="min-w-0"><div className="truncate text-tx-1">{r.a}</div>{r.b && <div className="meta truncate">{r.b}</div>}</div>
            <span className="mono shrink-0">−{fmtMoney(r.monto)}</span>
          </div>
        ))}
        <div className="meta px-3 py-1.5 border-t border-line">{NOTA_DESGLOSE[kind](iva)}</div>
      </div>
    )
  }
  const margen = ventaSub > 0 ? (utilSub / ventaSub) * 100 : null
  const cobros = sel.clientPaymentsForProject(state, p.id)
  const cobrado = sel.projectCobrado(state, p.id)
  const saldoCli = sel.projectSaldoCliente(state, p)
  const [cobro, setCobro] = React.useState<ClientPayment | {} | null>(null)

  // Logística (y admins) pueden subir docs de obra desde aquí, sin editar todo el proyecto:
  // Carta fin de obra, Remisión de salida y Evidencia de obra terminada.
  const canUploadObra = isAdminRole(state.currentUser?.role) || state.currentUser?.role === 'logistica'
  const obraFolder = `projects/${p.code || p.id}`
  const setObraDoc = (k: 'cartaFin' | 'remision', v: { name: string; path: string }) =>
    dispatch({ type: 'SAVE_PROJECT', project: { ...p, docs: { ...p.docs, [k]: { name: v.name, ok: !!v.name, ...(v.path ? { path: v.path } : {}) } } } })
  const addEvidencia = (v: { name: string; path: string }) => { if (!v.name) return; dispatch({ type: 'SAVE_PROJECT', project: { ...p, docs: { ...p.docs, evidencia: [...(p.docs.evidencia || []), { name: v.name, ok: true, path: v.path }] } } }) }
  const removeEvidencia = (i: number) => dispatch({ type: 'SAVE_PROJECT', project: { ...p, docs: { ...p.docs, evidencia: (p.docs.evidencia || []).filter((_, idx) => idx !== i) } } })
  // Cotizaciones (PDF) y Excels del cotizador, hasta MAX_DOCS_LISTA cada lista, desde la
  // ficha: admin/logística siempre; ventas en SUS proyectos (sin importar la etapa).
  const me = state.currentUser
  const canUploadCotiz = !historial && (isAdminRole(me?.role) || me?.role === 'logistica' || (me?.role === 'ventas' && p.seller === me.id))
  const addDocLista = (k: DocListKey, v: { name: string; path: string }) => {
    if (!v.name || (p.docs[k] || []).length >= MAX_DOCS_LISTA) return
    dispatch({ type: 'SAVE_PROJECT', project: { ...p, docs: { ...p.docs, [k]: [...(p.docs[k] || []), { name: v.name, ok: true, path: v.path }] } } })
  }
  const removeDocLista = (k: DocListKey, i: number) =>
    dispatch({ type: 'SAVE_PROJECT', project: { ...p, docs: { ...p.docs, [k]: (p.docs[k] || []).filter((_, idx) => idx !== i) } } })

  // Rechazar (con motivo; no se borra): misma regla que editar — admin siempre;
  // ventas solo SU proyecto mientras siga en Registro.
  const [reject, setReject] = React.useState(false)
  const canReject = !historial && canRejectProject(state.currentUser, p)

  return (
    <Modal width={760} onClose={onClose}
      title={<span className="flex items-center gap-3">{p.code} <StageBadge stage={p.stage} withNum /></span>}
      sub={`${client ? client.name : ''} · ${p.city}`}
      footer={rechazado ? (
        <>
          <div className="meta">Rechazado por {p.rejected?.by || '—'}{p.rejected?.at ? ` el ${fmtDate(p.rejected.at.slice(0, 10))}` : ''}</div>
          <div className="flex-1"></div>
          {isAdminRole(state.currentUser?.role) && (
            <button className="btn btn-primary" title="Regresa este proyecto a Proyectos, en la etapa en la que estaba"
              onClick={() => { dispatch({ type: 'RESTORE_REJECTED_PROJECT', id: p.id }); onClose() }}><Icon name="collapse" size={15} /> Restaurar proyecto</button>
          )}
        </>
      ) : historial ? (
        /* En el Historial la ÚNICA acción es restaurar: las modificaciones se hacen ya en Proyectos. */
        <>
          <div className="flex-1"></div>
          <button className="btn btn-primary" title="Regresar este proyecto a la vista de Proyectos"
            onClick={() => { dispatch({ type: 'SAVE_PROJECT', project: { ...p, restored: true } }); onClose() }}><Icon name="collapse" size={15} /> Restaurar a Proyectos</button>
        </>
      ) : (
        <>
          {canReject && <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} title="Marca el proyecto como rechazado dejando el motivo en Actividad" onClick={() => setReject(true)}><Icon name="close" size={15} /> Rechazar</button>}
          {canEditProject(state.currentUser, p) && <button className="btn btn-ghost" onClick={onEdit}><Icon name="edit" size={15} /> Editar datos</button>}
          {/* Recalcular comisiones de un proyecto finalizado (admin): útil si cambió el vendedor u overrides. */}
          {isAdminRole(state.currentUser?.role) && p.stage === 'finalizado' && (
            <button className="btn btn-ghost" title="Vuelve a calcular las comisiones según el vendedor y overrides actuales"
              onClick={() => dispatch({ type: 'RECALC_COMMISSIONS', id: p.id })}><Icon name="commissions" size={15} /> Recalcular comisiones</button>
          )}
          <div className="flex-1"></div>
          {/* Avanzar de etapa (confirmar/mover) solo para roles con gestión, no para Ventas ni Dirección. */}
          {state.currentUser?.role !== 'ventas' && !readOnly && <MoveStage project={p} />}
        </>
      )}>

      {rechazado && (
        <div className="flex items-start gap-2.5 mb-4 p-3 rounded-[8px] border text-[12.5px]" style={{ borderColor: 'var(--danger)', background: 'color-mix(in srgb, var(--danger) 10%, transparent)' }}>
          <Icon name="close" size={17} className="mt-0.5 flex-none" style={{ color: 'var(--danger)' }} />
          <div><strong style={{ color: 'var(--danger)' }}>Proyecto rechazado.</strong> No cuenta en Proyectos, gráficas ni metas. Motivo: {p.rejected?.reason || '—'}</div>
        </div>
      )}

      {/* stage stepper full */}
      <div className="flex gap-0.5 mb-5">
        {STAGES.map((s, i) => {
          const cur = stageIndex(p.stage)
          const active = i === cur
          return (
            <div key={s.id} title={s.label} className="flex-1 text-center">
              <div className="h-1" style={{ background: i <= cur ? s.color : 'var(--bg-4)', opacity: i <= cur ? 1 : 0.5 }}></div>
              <div className={'font-mono text-[8.5px] mt-[5px] whitespace-nowrap overflow-hidden text-ellipsis ' + (active ? 'font-bold' : 'font-normal')} style={{ color: active ? s.color : 'var(--tx-3)' }}>{String(s.n).padStart(2,'0')}</div>
            </div>
          )
        })}
      </div>

      {/* Estado en la cola de almacén (informativo: no altera fechas del proyecto). */}
      <div className="mb-4"><WarehouseProjectLine project={p} /></div>

      <div className="grid grid-cols-2 gap-6">
        <div>
          <div className="label-k mb-2">Datos generales</div>
          <InfoRow k="Cliente">{client ? client.name : '—'}</InfoRow>
          {p.alias && <InfoRow k="Nombre interno / Alias">{p.alias}</InfoRow>}
          <InfoRow k="División">{p.division || <span className="text-tx-3">Sin división</span>}</InfoRow>
          <InfoRow k="Origen">{p.origen || '—'}{p.anuncioCodigo && <span className="mono text-tx-2"> · {p.anuncioCodigo}</span>}</InfoRow>
          <InfoRow k="Sistema vendido">{p.sistemaVendido || '—'}</InfoRow>
          <InfoRow k="Ciudad destino"><Icon name="pin" size={12} className="align-[-1px] opacity-60" /> {p.city}{p.entidad ? <span className="text-tx-2">, {p.entidad}</span> : null}</InfoRow>
          <InfoRow k="Vendedor"><span className="inline-flex items-center gap-1.5"><Avatar name={seller ? seller.name : ''} size={20} /> {seller ? seller.name : '—'}</span></InfoRow>
          <InfoRow k="Fecha de registro">{p.created ? fmtDate(p.created) : '—'}</InfoRow>
          {pf.prospecto && (
            <InfoRow k="Prospecto de origen">
              {pf.folio && <span className="mono text-acc">{pf.folio} · </span>}{pf.prospecto.name}
              <div className="meta">Alta {fmtDate(pf.alta)}{pf.asignacion && <> · Asignado {fmtDate(pf.asignacion)}</>}{pf.diasCierre != null && <> · {pf.diasCierre} día{pf.diasCierre === 1 ? '' : 's'} a cierre</>}</div>
            </InfoRow>
          )}
          <InfoRow k="Semanas de entrega"><span className="mono">{p.weeks} sem</span></InfoRow>
          <InfoRow k="ETA proveedor">{p.eta ? <span>{fmtDate(p.eta)} {eta != null && <span className="font-mono text-[11px]" style={{ color: eta < 0 ? 'var(--danger)' : eta < 7 ? 'var(--warn)' : 'var(--tx-2)' }}>({eta < 0 ? `${-eta}d vencido` : eta + 'd'})</span>}</span> : '—'}</InfoRow>
          <InfoRow k="Finiquito"><PayBadge status={p.finiquito} /></InfoRow>
          {p.remision && <InfoRow k="Remisión"><span className="mono">{p.remision}</span></InfoRow>}
        </div>

        <div>
          <div className="label-k mb-2">Venta</div>
          <div className="bg-bg-1 border border-line p-3.5 mb-3.5">
            <div className="flex justify-between text-[12.5px] text-tx-2 py-[3px]"><span>Presupuesto flete</span><span className="mono">{fmtMoney(p.freight)}</span></div>
            <div className="flex justify-between text-[12.5px] text-tx-2 py-[3px]"><span>Presupuesto instalación</span><span className="mono">{fmtMoney(p.install)}</span></div>
            <div className="h-px bg-line my-2"></div>
            <div className="flex justify-between text-[12.5px] text-tx-1 py-[3px]"><span>Subtotal de la venta</span><span className="mono">{fmtMoney(ventaSub)}</span></div>
            <div className="flex justify-between text-[12.5px] text-tx-2 py-[3px]"><span>IVA 16%</span><span className="mono">{fmtMoney(ventaIva)}</span></div>
            <div className="flex justify-between items-baseline mt-1"><span className="label-k">Total con IVA</span><span className="font-display font-extrabold text-[19px]">{fmtMoney(ventaTotal)}</span></div>
          </div>

          <div className="label-k mb-2">Utilidad</div>
          <div className="bg-bg-1 border border-line p-3.5 mb-3.5">
            <div className="flex justify-between text-[12.5px] text-tx-1 py-[3px]"><span>Subtotal de la venta</span><span className="mono">{fmtMoney(ventaSub)}</span></div>
            {costRow('Compras / gastos (sin IVA)', comprasSub, 'compras', false)}{desgloseBox('compras', false)}
            {internalSub > 0 && <>{costRow('Pagos internos (sin IVA)', internalSub, 'internos', false)}{desgloseBox('internos', false)}</>}
            {movementsCost > 0 && <>{costRow('Movimientos (pagados)', movementsCost, 'movs', false)}{desgloseBox('movs', false)}</>}
            <div className="flex justify-between text-[12.5px] py-[3px]"><span className="text-tx-1 font-semibold">Utilidad sin IVA</span><span className="mono font-semibold" style={{ color: utilSub >= 0 ? 'var(--ok)' : 'var(--danger)' }}>{fmtMoney(utilSub)}</span></div>
            <div className="h-px bg-line my-2"></div>
            <div className="flex justify-between text-[12.5px] text-tx-1 py-[3px]"><span>Total con IVA</span><span className="mono">{fmtMoney(ventaTotal)}</span></div>
            {costRow('Compras / gastos (con IVA)', comprasTotal, 'compras', true)}{desgloseBox('compras', true)}
            {internalCost > 0 && <>{costRow('Pagos internos (con IVA)', internalCost, 'internos', true)}{desgloseBox('internos', true)}</>}
            {movementsCost > 0 && <>{costRow('Movimientos (pagados)', movementsCost, 'movs', true)}{desgloseBox('movs', true)}</>}
            <div className="flex justify-between items-baseline mt-1"><span className="label-k">Utilidad con IVA</span><span className="font-display font-extrabold text-[19px]" style={{ color: utilTotal >= 0 ? 'var(--ok)' : 'var(--danger)' }}>{fmtMoney(utilTotal)}</span></div>
            {margen != null && <div className="flex justify-between text-[11px] text-tx-3 mt-1.5"><span>Margen sobre venta</span><span className="mono">{margen.toFixed(1)}%</span></div>}
          </div>

          <div className="label-k mb-2">Servicios asignados (logística)</div>
          <div className="bg-bg-1 border border-line p-3.5 mb-3.5 flex flex-col gap-2.5">
            <ServiceRow label="Flete" supplierId={p.freightSupplierId} budget={p.freight} cost={p.freightCost} state={state}
              payments={state.internalPayments.filter(ip => ip.projectId === p.id && ip.category === 'Flete')} />
            <ServiceRow label="Instalación" supplierId={p.installSupplierId} budget={p.install} cost={p.installCost} state={state}
              payments={state.internalPayments.filter(ip => ip.projectId === p.id && ip.category === 'Instalación')} />
          </div>

          <div className="label-k mb-2">Proveedores asignados</div>
          <div className="flex flex-col gap-1.5">
            {p.surtidoAlmacen && <Badge color="var(--st-7)" icon="box">Surtido de almacén propio</Badge>}
            {p.suppliers.length === 0 && !p.surtidoAlmacen && <span className="meta">Sin proveedor asignado</span>}
            {p.suppliers.map(sid => { const s = sel.supplier(state, sid); return s ? (
              <div key={sid} className="flex items-center gap-2 text-[12.5px]"><Icon name="suppliers" size={14} className="opacity-60" /> {s.name}</div>
            ) : null })}
          </div>
        </div>
      </div>

      {/* observations */}
      {p.obs && (
        <div className="mt-5">
          <div className="label-k mb-2">Observaciones</div>
          <div className="bg-bg-1 py-[11px] px-3.5 text-[13px] text-tx-1 leading-[1.55]" style={{ borderLeft: '3px solid var(--acc)' }}>{p.obs}</div>
        </div>
      )}

      {/* documents */}
      <div className="mt-5">
        <div className="label-k mb-2">Documentos ({docCount(p).done}/7)</div>
        <div className="flex flex-wrap gap-2">
          {/* Cotizaciones y Excels son listas: un chip por archivo (o "faltante" si no hay ninguno) */}
          {(p.docs.cotizacion || []).length
            ? (p.docs.cotizacion || []).map((c, i) => <DocChip key={'cot' + i} doc={c} label={`Cotización ${i + 1}`} />)
            : <DocChip label="Cotización" />}
          {DOC_LABELS.map(d => <DocChip key={d.key} doc={p.docs[d.key]} label={d.label} />)}
          {(p.docs.ordenCompra || []).map((oc, i) => <DocChip key={'oc' + i} doc={oc} label={`Orden de compra ${i + 1}`} />)}
          {(p.docs.excel || []).length
            ? (p.docs.excel || []).map((x, i) => <DocChip key={'xl' + i} doc={x} label={`Excel ${i + 1}`} />)
            : <DocChip label="Excel" />}
        </div>
      </div>

      {/* Cotizaciones y Excels (varios) sin abrir el formulario completo */}
      {canUploadCotiz && (
        <div className="mt-5">
          <div className="label-k mb-2">Cotizaciones y Excel del cotizador</div>
          <div className="grid grid-cols-2 gap-3.5">
            <DocListField label="Cotización" docs={p.docs.cotizacion || []} folder={obraFolder} accept=".pdf,.jpg,.jpeg,.png"
              onAdd={v => addDocLista('cotizacion', v)} onRemove={i => removeDocLista('cotizacion', i)} />
            <DocListField label="Excel" docs={p.docs.excel || []} folder={obraFolder} accept=".xlsx,.xlsm,.xls,.csv"
              onAdd={v => addDocLista('excel', v)} onRemove={i => removeDocLista('excel', i)} />
          </div>
        </div>
      )}

      {/* Subida de documentos de obra (logística / admin) sin abrir el formulario completo */}
      {canUploadObra && (
        <div className="mt-5">
          <div className="label-k mb-2">Subir documentos de obra</div>
          <div className="grid grid-cols-2 gap-3.5">
            <FileField label="Carta fin de obra" value={p.docs.cartaFin.name} path={p.docs.cartaFin.path} folder={obraFolder} onChange={v => setObraDoc('cartaFin', v)} accept=".pdf,.jpg,.jpeg,.png" />
            <FileField label="Remisión de salida" value={p.docs.remision.name} path={p.docs.remision.path} folder={obraFolder} onChange={v => setObraDoc('remision', v)} accept=".pdf,.jpg,.jpeg,.png" />
          </div>
          <div className="mt-3">
            <div className="label-k mb-1.5">Evidencia de obra terminada ({(p.docs.evidencia || []).length})</div>
            <div className="grid grid-cols-2 gap-3.5">
              {(p.docs.evidencia || []).map((ev, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="flex-1 min-w-0"><DocChip doc={ev} label={ev.name || `Evidencia ${i + 1}`} /></div>
                  <button type="button" className="btn btn-sm btn-ghost shrink-0" title="Quitar" onClick={() => removeEvidencia(i)}><Icon name="trash" size={13} /></button>
                </div>
              ))}
              <FileField label="" value="" folder={`${obraFolder}/evidencia`} onChange={addEvidencia} accept=".jpg,.jpeg,.png,.webp" />
            </div>
          </div>
        </div>
      )}

      {/* OCs */}
      {ocs.length > 0 && (
        <div className="mt-5">
          <div className="label-k mb-2">Órdenes de compra ({ocs.length})</div>
          <div className="border border-line">
            {ocs.map(o => { const s = sel.supplier(state, o.supplierId); return (
              <div key={o.id} className="flex items-center gap-3 py-[10px] px-3 border-b border-line-soft text-[12.5px]">
                <span className="mono text-acc">{o.number}</span>
                <span className="flex-1 text-tx-1">{s ? s.name : ''}</span>
                <span className="mono">{fmtMoney(o.amount)}</span>
                <OCStatus status={sel.ocStatus(state, o)} />
              </div>
            ) })}
          </div>
        </div>
      )}

      {/* remisiones de salida del proyecto */}
      {(() => {
        const rems = sel.remisionesForProject(state, p.id)
        if (rems.length === 0) return null
        return (
          <div className="mt-5">
            <div className="label-k mb-2">Remisiones de salida ({rems.length})</div>
            <div className="border border-line rounded-[8px] overflow-hidden">
              <table className="tbl">
                <thead><tr><th>Folio</th><th>Fecha</th><th className="num">Partidas</th><th>Estatus</th><th></th></tr></thead>
                <tbody>
                  {rems.map(r => (
                    <tr key={r.id} style={{ cursor: 'default' }}>
                      <td><span className="mono text-acc font-semibold">{r.number}</span></td>
                      <td className="num text-tx-1 text-[12px]">{fmtDateShort(r.date)}</td>
                      <td className="num mono text-[12px]">{r.items.length}</td>
                      <td>{remisionStatusBadge(r.status)}</td>
                      <td><div className="flex gap-1 justify-end">
                        {r.filePath && <DocChip doc={{ name: r.file || 'Remisión PDF', ok: true, path: r.filePath }} label="PDF" />}
                        <button className="btn btn-ghost btn-sm" title="Generar / ver PDF" onClick={() => printRemision(state, r)}><Icon name="download" size={13} /> PDF</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      })()}

      {/* cobros del cliente (ingresos del proyecto) */}
      <div className="mt-5">
        <div className="spread mb-2">
          <span className="label-k">Cobros del cliente</span>
          {!readOnly && <button className="btn btn-ghost btn-sm" onClick={() => setCobro({})}><Icon name="plus" size={13} /> Registrar cobro</button>}
        </div>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div className="bg-bg-1 border border-line rounded-[8px] p-3"><div className="label-k">Total venta (c/IVA)</div><div className="font-display font-bold text-[16px] mt-0.5">{fmtMoney(ventaTotal)}</div></div>
          <div className="bg-bg-1 border border-line rounded-[8px] p-3"><div className="label-k">Cobrado</div><div className="font-display font-bold text-[16px] mt-0.5 text-ok">{fmtMoney(cobrado)}</div></div>
          <div className="bg-bg-1 border border-line rounded-[8px] p-3"><div className="label-k">Saldo por cobrar</div><div className="font-display font-bold text-[16px] mt-0.5" style={{ color: saldoCli > 0 ? 'var(--warn)' : 'var(--ok)' }}>{fmtMoney(saldoCli)}</div></div>
        </div>
        {cobros.length === 0 ? <Empty icon="money">Sin cobros registrados</Empty> : (
          <div className="border border-line rounded-[8px] overflow-hidden">
            <table className="tbl">
              <thead><tr><th>#</th><th>Fecha</th><th>Concepto</th><th className="num">Importe</th><th className="num">Acum.</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {cobros.map(c => {
                  const acum = cobros.filter(x => x.status !== 'Cancelado' && x.n <= c.n).reduce((a, x) => a + x.amount, 0)
                  return (
                  <tr key={c.id} style={{ cursor: 'default' }}>
                    <td className="mono">{c.n}</td>
                    <td className="num text-tx-1 text-[12px]">{fmtDateShort(c.date)}</td>
                    <td className="text-[12.5px]">{c.concept || '—'}{c.method ? <div className="meta mt-px">{c.method}</div> : null}</td>
                    <td className="num">{fmtMoney(c.amount)}</td>
                    <td className="num text-[12px]">{fmtMoney(acum)}<div className="meta">de {fmtMoney(ventaTotal)}</div></td>
                    <td>{cobroBadge(c.status)}</td>
                    <td>{!readOnly && <div className="flex gap-1 justify-end">
                      <button className="icon-btn w-7 h-7" title="Editar" onClick={() => setCobro(c)}><Icon name="edit" size={13} /></button>
                      <button className="icon-btn w-7 h-7" title="Eliminar" onClick={() => dispatch({ type: 'DELETE_CLIENT_PAYMENT', id: c.id })}><Icon name="trash" size={13} /></button>
                    </div>}</td>
                  </tr>
                ) })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {cobro && <CobroForm project={p} cobro={'id' in cobro ? cobro : undefined} onClose={() => setCobro(null)} readOnly={readOnly} />}
      {reject && <RejectProjectModal project={p} onClose={() => setReject(false)} onDone={onClose} />}
    </Modal>
  )
}

/* ---------- Create / edit form ---------- */
const blank = (): ProjectFormState => ({
  code: '', stage: 'registro',
  client: '', seller: '', city: '', entidad: '', division: '', alias: '', origen: '', anuncioCodigo: '', sistemaVendido: '', ventaSubtotal: '', freight: '', install: '', weeks: '', obs: '',
  suppliers: [], eta: '', finiquito: 'pending', created: TODAY_ISO,
  docs: { cotizacion: [], layout: docNo(), anticipo: docNo(), ordenCompra: [], finiquito: docNo(), remision: docNo(), cartaFin: docNo(), excel: [], evidencia: [] },
})

/** Lista de archivos de un proyecto (cotizaciones PDF, excels): chips con vista
 *  previa, botón para quitar y un campo para subir otro hasta `max`. */
function DocListField({ label, docs, folder, accept, max = MAX_DOCS_LISTA, onAdd, onRemove }: {
  label: string
  docs: DocRef[]
  folder: string
  accept: string
  max?: number
  onAdd: (v: { name: string; path: string }) => void
  onRemove: (i: number) => void
}) {
  return (
    <div className="field">
      <label>{label} ({docs.length}/{max})</label>
      <div className="flex flex-col gap-2">
        {docs.map((d, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="flex-1 min-w-0"><DocChip doc={d} label={d.name || `${label} ${i + 1}`} /></div>
            <button type="button" className="btn btn-sm btn-ghost shrink-0" title="Quitar" onClick={() => onRemove(i)}><Icon name="trash" size={13} /></button>
          </div>
        ))}
        {docs.length < max
          ? <FileField label="" value="" folder={folder} onChange={onAdd} accept={accept} />
          : <div className="meta">Máximo {max}. Quita uno para subir otro.</div>}
      </div>
    </div>
  )
}

/* ---- Vista rápida de la info del cliente desde el formulario de proyecto ---- */
function ClientInfoModal({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const { state } = useStore()
  const c = sel.client(state, clientId)
  if (!c) return null
  const sub = [c.rfc || c.city, c.since ? `Cliente desde ${fmtDate(c.since)}` : ''].filter(Boolean).join(' · ')
  const Row = ({ k, v, mono }: { k: string; v?: React.ReactNode; mono?: boolean }) => (
    <div className="flex justify-between gap-4 py-[7px] border-b border-line-soft">
      <span className="label-k">{k}</span>
      <span className={'text-right text-[13px] ' + (mono ? 'mono' : '')}>{v || '—'}</span>
    </div>
  )
  return (
    <Modal width={460} icon="clients" title={c.name} sub={sub} onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}>
      <div className="flex flex-col gap-2.5 mb-4">
        {c.contact && <div className="flex items-center gap-[9px] text-[13px]"><Icon name="user" size={15} className="text-tx-2" /> {c.contact}</div>}
        {c.phone && <div className="flex items-center gap-[9px] text-[13px]"><Icon name="phone" size={15} className="text-tx-2" /> <span className="mono">{c.phone}</span></div>}
        {c.email && <div className="flex items-center gap-[9px] text-[13px]"><Icon name="mail" size={15} className="text-tx-2" /> {c.email}</div>}
        {c.city && <div className="flex items-center gap-[9px] text-[13px]"><Icon name="pin" size={15} className="text-tx-2" /> {c.city}</div>}
      </div>
      {(c.razonSocial || c.rfc || c.regimenFiscal || c.cp || c.usoCFDI || c.diasCredito != null || c.limiteCredito != null) && (
        <>
          <div className="label-k mb-1.5">Datos fiscales</div>
          <div className="bg-bg-1 border border-line p-3">
            <Row k="Razón social" v={c.razonSocial} />
            <Row k="RFC" v={c.rfc} mono />
            <Row k="Régimen fiscal" v={c.regimenFiscal} mono />
            <Row k="Código postal" v={c.cp} mono />
            <Row k="Uso de CFDI" v={c.usoCFDI} mono />
            {c.diasCredito != null && <Row k="Días de crédito" v={String(c.diasCredito)} />}
            {c.limiteCredito != null && <Row k="Límite de crédito" v={fmtMoney(c.limiteCredito)} />}
          </div>
        </>
      )}
    </Modal>
  )
}

export function ProjectForm({ project, prefill, onClose, onSaved }: { project?: Project; prefill?: Partial<Project>; onClose: () => void; onSaved?: (project: Project) => void }) {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const isVentas = me?.role === 'ventas'
  const [p, setP] = React.useState<ProjectFormState>(() => project
    ? JSON.parse(JSON.stringify(project))
    // Proyecto nuevo (opcionalmente prellenado desde un prospecto): id estable para poder
    // enlazar el prospecto convertido; el reducer lo trata como nuevo igualmente.
    : { ...blank(), code: nextProjectCode(state), seller: isVentas ? me!.id : '', id: uid('p'), ...prefill })
  const isNew = !project
  const set = (k: keyof ProjectFormState, v: unknown) => setP(s => ({ ...s, [k]: v }))
  // Origen: catálogo cerrado (el mismo que en prospectos); lo que no esté en él es "Otro" (texto libre).
  const [origenOtro, setOrigenOtro] = React.useState(() => !!p.origen && !ORIGENES.includes(p.origen))
  // Anuncio individual: solo CC Racks con una campaña CTC como origen (catálogo ANUNCIOS_CTC).
  const anuncios = anunciosDe(p.division, p.origen)
  // Sistema vendido: catálogo cerrado; lo que no esté en él se trata como "Otro" (texto libre).
  const [sistemaOtro, setSistemaOtro] = React.useState(() => !!p.sistemaVendido && !SISTEMAS.includes(p.sistemaVendido))
  const [showClient, setShowClient] = React.useState(false)
  const [addClient, setAddClient] = React.useState(false)
  // Prospecto de origen: se elige aquí para ligar la venta con su prospecto (el vínculo vive
  // en prospect.convertedProjectId). Cuando el formulario se abre desde Prospectos con
  // "Registrar venta" (trae `prefill`), el vínculo lo hace esa pantalla y el campo no se muestra.
  const ligaProspecto = !prefill
  const prospectoPrevio = project ? sel.prospectOf(state, project) : undefined
  const [prospectId, setProspectId] = React.useState(prospectoPrevio?.id || '')
  // Se ofrecen los prospectos que aún no están ligados a otra venta. Un vendedor de piso
  // solo ve los suyos (igual que en Prospectos); primero los del vendedor del proyecto.
  const prospectOpts = !ligaProspecto ? [] : state.prospects
    // (El que ya está ligado a este proyecto siempre aparece, sea de quien sea.)
    .filter(x => x.convertedProjectId === p.id || (!x.convertedProjectId && (canSeeAllProspects(me) || x.seller === me?.id)))
    .sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1))
    .sort((a, b) => Number(b.seller === p.seller) - Number(a.seller === p.seller))
    .map(x => ({
      value: x.id,
      label: [prospectFolio(x), x.name].filter(Boolean).join(' · '),
      sub: [x.empresa, sel.sellerName(state, x.seller), x.resultado, x.costo != null ? fmtMoney(x.costo) : ''].filter(s => s && s !== '—').join(' · '),
    }))
  // ETA proveedor automático: fecha base (creación o hoy) + semanas de entrega × 7 días.
  const etaBase = (project?.created || '').slice(0, 10) || TODAY_ISO
  const setWeeks = (v: string) => setP(s => {
    const w = +v
    return { ...s, weeks: v, eta: w > 0 ? addDays(Math.round(w * 7), etaBase) : s.eta }
  })
  const setDoc = (k: DocKey, v: { name: string; path: string }) => setP(s => ({ ...s, docs: { ...s.docs, [k]: { name: v.name, ok: !!v.name, ...(v.path ? { path: v.path } : {}) } } }))
  // Evidencia de obra terminada: lista de imágenes (varias). Requisito para finalizar.
  const addEvidencia = (v: { name: string; path: string }) => { if (!v.name) return; setP(s => ({ ...s, docs: { ...s.docs, evidencia: [...(s.docs.evidencia || []), { name: v.name, ok: true, path: v.path }] } })) }
  const removeEvidencia = (i: number) => setP(s => ({ ...s, docs: { ...s.docs, evidencia: (s.docs.evidencia || []).filter((_, idx) => idx !== i) } }))
  // Cotizaciones (PDF) y Excels: listas de hasta MAX_DOCS_LISTA archivos cada una.
  const addDocLista = (k: DocListKey, v: { name: string; path: string }) => {
    if (!v.name) return
    setP(s => (s.docs[k] || []).length >= MAX_DOCS_LISTA ? s : ({ ...s, docs: { ...s.docs, [k]: [...(s.docs[k] || []), { name: v.name, ok: true, path: v.path }] } }))
  }
  const removeDocLista = (k: DocListKey, i: number) => setP(s => ({ ...s, docs: { ...s.docs, [k]: (s.docs[k] || []).filter((_, idx) => idx !== i) } }))
  const docFolder = `projects/${p.code || project?.id || 'nuevos'}`

  // División (CC Racks / Racks Tapatíos): obligatoria al registrar; los proyectos viejos
  // sin división se pueden seguir editando, pero el campo queda marcado para capturarla.
  const faltaDivision = !p.division
  // Estado de la república: obligatorio al registrar (dirige las campañas de marketing).
  const faltaEntidad = !p.entidad
  // Comprobante de anticipo: obligatorio al REGISTRAR la venta (sin anticipo no hay venta).
  // Los proyectos que ya existen sin él se pueden seguir editando.
  const faltaAnticipo = isNew && !p.docs.anticipo?.ok
  const valid = p.client && p.city && p.seller && (!isNew || (!faltaDivision && !faltaEntidad && !faltaAnticipo))
  const docLabel = (d: { key: DocKey; label: string }) => d.key === 'anticipo' && isNew ? 'Comprobante de anticipo * (obligatorio)' : d.label
  const ventaSub = +(p.ventaSubtotal || 0)
  const ventaIva = ventaSub * 0.16
  const ventaTotal = ventaSub * 1.16
  // Guardia de cambios sin guardar: si el formulario se tocó, confirma antes de salir.
  const { requestClose, guard } = useUnsavedGuard({ p, prospectId }, onClose)
  const save = () => {
    // Ventas: el vendedor SIEMPRE es él mismo (no puede registrar ventas a nombre de otro).
    const seller = isVentas ? me!.id : p.seller
    // El código de anuncio solo se conserva si sigue siendo válido para la división y el origen elegidos.
    const anuncioCodigo = anuncios.includes(p.anuncioCodigo || '') ? p.anuncioCodigo : undefined
    const project = { ...p, seller, anuncioCodigo, ventaSubtotal: ventaSub, freight: +p.freight || 0, install: +p.install || 0, weeks: +p.weeks || 0 } as Project
    dispatch({ type: 'SAVE_PROJECT', project })
    // Prospecto de origen: si cambió, se suelta el anterior (vuelve a "En espera") y el
    // elegido queda Vendido apuntando a este proyecto.
    if (ligaProspecto && prospectId !== (prospectoPrevio?.id || '')) {
      if (prospectoPrevio) dispatch({ type: 'SAVE_PROSPECT', prospect: { ...prospectoPrevio, convertedProjectId: undefined, resultado: 'En espera' } })
      const nuevo = state.prospects.find(x => x.id === prospectId)
      if (nuevo) dispatch({ type: 'SAVE_PROSPECT', prospect: { ...nuevo, resultado: 'Vendido', convertedProjectId: project.id } })
    }
    onSaved?.(project)
    onClose()
  }

  return (
    <Modal width={720} icon={isNew ? 'plus' : 'edit'}
      title={isNew ? 'Registrar venta / proyecto' : 'Editar proyecto'}
      sub={isNew ? 'Captura los datos iniciales de la venta' : p.code}
      onClose={requestClose}
      footer={<>
        <button className="btn btn-ghost" onClick={requestClose}>Cancelar</button>
        {faltaAnticipo && <span className="text-[12px] font-semibold" style={{ color: 'var(--danger)' }}>Falta el comprobante de anticipo</span>}
        <button className={'btn btn-primary' + (!valid ? ' opacity-50 cursor-not-allowed' : '')} disabled={!valid} onClick={save}>
          <Icon name="check" size={15} /> {isNew ? 'Registrar proyecto' : 'Guardar cambios'}
        </button>
      </>}>
      <div className="grid grid-cols-3 gap-3.5">
        <Field label="Código de proyecto"><Input className="input mono" value={p.code} onChange={e => set('code', e.target.value)} /></Field>
        <Field label="Cliente">
          <div className="flex gap-1.5 items-stretch">
            <div className="flex-1 min-w-0">
              <Combobox value={p.client} onChange={v => set('client', v)} placeholder="Buscar cliente…"
                options={state.clients.map(c => ({ value: c.id, label: c.name, sub: c.rfc || c.city }))} />
            </div>
            <button type="button" className="btn btn-ghost px-2.5 shrink-0" disabled={!p.client}
              title={p.client ? 'Ver información del cliente' : 'Selecciona un cliente'} onClick={() => setShowClient(true)}>
              <Icon name="eye" size={15} />
            </button>
            <button type="button" className="btn btn-ghost px-2.5 shrink-0" title="Agregar cliente nuevo" onClick={() => setAddClient(true)}>
              <Icon name="plus" size={15} />
            </button>
          </div>
        </Field>
        <Field label={<>Nombre interno / Alias <span className="meta font-normal">(opcional)</span></>}>
          <Input value={p.alias || ''} onChange={e => set('alias', e.target.value)} placeholder="Cómo conoces al cliente" />
        </Field>
        <Field label={<>División <span style={{ color: 'var(--danger)' }}>*</span>{!isNew && faltaDivision && <span className="meta font-normal"> · sin capturar</span>}</>}>
          <Select value={p.division || ''} onChange={e => set('division', e.target.value)}>
            <option value="">Selecciona…</option>
            {DIVISIONES.map(m => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
        <Field label="Ciudad destino"><Input value={p.city} onChange={e => set('city', e.target.value)} placeholder="Ej. Monterrey" /></Field>
        <Field label={<>Estado (república) <span style={{ color: 'var(--danger)' }}>*</span>{!isNew && faltaEntidad && <span className="meta font-normal"> · sin capturar</span>}</>}>
          <Select value={p.entidad || ''} onChange={e => set('entidad', e.target.value)}>
            <option value="">Selecciona…</option>
            {ESTADOS_MX.map(s => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Sistema vendido">
          <Select value={sistemaOtro ? SISTEMA_OTRO : (p.sistemaVendido || '')} onChange={e => {
            const v = e.target.value
            if (v === SISTEMA_OTRO) { setSistemaOtro(true); set('sistemaVendido', '') }
            else { setSistemaOtro(false); set('sistemaVendido', v) }
          }}>
            <option value="">Selecciona…</option>
            {SISTEMAS.map(s => <option key={s} value={s}>{s}</option>)}
            <option value={SISTEMA_OTRO}>{SISTEMA_OTRO}</option>
          </Select>
        </Field>
        {sistemaOtro && <Field label="Especificar sistema"><Input value={p.sistemaVendido || ''} onChange={e => set('sistemaVendido', e.target.value)} placeholder="Describe el sistema" autoFocus /></Field>}

        <Field label="Origen">
          <Select value={origenOtro ? ORIGEN_OTRO : (p.origen || '')} onChange={e => {
            const v = e.target.value
            if (v === ORIGEN_OTRO) { setOrigenOtro(true); set('origen', '') }
            else { setOrigenOtro(false); set('origen', v) }
          }}>
            <option value="">Selecciona…</option>
            {ORIGENES.map(o => <option key={o} value={o}>{o}</option>)}
            <option value={ORIGEN_OTRO}>{ORIGEN_OTRO}</option>
          </Select>
        </Field>
        {origenOtro && <Field label="Especificar origen"><Input value={p.origen || ''} onChange={e => set('origen', e.target.value)} placeholder="Describe el origen" autoFocus /></Field>}
        {anuncios.length > 0 && (
          <Field label="Anuncio">
            <Select value={anuncios.includes(p.anuncioCodigo || '') ? p.anuncioCodigo : ''} onChange={e => set('anuncioCodigo', e.target.value)}>
              <option value="">Selecciona…</option>
              {anuncios.map(a => <option key={a} value={a}>{a}</option>)}
            </Select>
          </Field>
        )}

        {ligaProspecto && (
          <Field span={3} label={<>Prospecto de origen <span className="meta font-normal">(opcional · liga la venta con su prospecto)</span></>}>
            <Combobox value={prospectId} onChange={setProspectId} options={prospectOpts}
              placeholder="Buscar por folio, nombre o empresa…" emptyText="No hay prospectos sin venta ligada" />
          </Field>
        )}

        <Field label="Vendedor">
          <Select value={p.seller} onChange={e => set('seller', e.target.value)} disabled={isVentas}>
            <option value="">Selecciona…</option>
            {sel.vendedores(state).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Etapa actual">
          <Select value={p.stage} onChange={e => set('stage', e.target.value)} disabled={isVentas}>
            {STAGES.map(s => <option key={s.id} value={s.id}>{String(s.n).padStart(2,'0')} · {s.label}</option>)}
          </Select>
        </Field>
        <Field label="Semanas de entrega"><Input type="number" value={p.weeks} onChange={e => setWeeks(e.target.value)} placeholder="6" /></Field>

        <Field label="Presupuesto flete (MXN)"><MoneyInput value={p.freight} onChange={v => set('freight', v)} placeholder="0" /></Field>
        <Field label="Presupuesto instalación (MXN)"><MoneyInput value={p.install} onChange={v => set('install', v)} placeholder="0" /></Field>
        <Field label={<>ETA proveedor <span className="meta font-normal">(auto)</span></>}><Input type="date" value={p.eta} onChange={e => set('eta', e.target.value)} /></Field>
        <Field label="Fecha de registro"><Input type="date" value={(p.created || '').slice(0, 10)} onChange={e => set('created', e.target.value)} /></Field>
        {/* Pedido surtido con material de almacén propio: no lleva OC a proveedor y por eso
            puede Finalizar sin OC. Lo marca admin/logística; ventas solo lo ve. */}
        <Field label="Origen del material">
          <label className={'inline-flex items-center gap-2 text-[12.5px] mt-1.5 ' + (isVentas ? 'opacity-60' : 'cursor-pointer')}>
            <input type="checkbox" className="cursor-pointer" checked={!!p.surtidoAlmacen} disabled={isVentas}
              onChange={e => set('surtidoAlmacen', e.target.checked)} />
            Surtido de almacén propio (sin OC a proveedor)
          </label>
        </Field>
      </div>

      {/* Carga de almacén al momento de comprometer las semanas de entrega.
          Es informativa: no valida ni ajusta la ETA, la decisión sigue siendo del vendedor. */}
      <WarehouseLoadStrip />

      {/* venta: subtotal (ya incluye flete e instalación) → IVA → total */}
      <div className="mt-4 bg-bg-1 border border-line rounded-[8px] p-3.5">
        <div className="grid grid-cols-[1fr_auto_auto] gap-5 items-end">
          <Field label="Subtotal de la venta (incluye flete e instalación)"><MoneyInput value={p.ventaSubtotal ?? ''} onChange={v => set('ventaSubtotal', v)} placeholder="0" /></Field>
          <div className="text-right"><div className="label-k">IVA 16%</div><div className="mono mt-1">{fmtMoney(ventaIva)}</div></div>
          <div className="text-right"><div className="label-k">Total con IVA</div><div className="font-display font-extrabold text-[18px] mt-1">{fmtMoney(ventaTotal)}</div></div>
        </div>
      </div>

      <div className="mt-4">
        <Field label="Observaciones (cambios de color, peticiones especiales)">
          <TextArea value={p.obs} onChange={e => set('obs', e.target.value)} placeholder="Ej. Cambio de color a gris RAL 7016, refuerzo en niveles bajos…" />
        </Field>
      </div>

      <div className="mt-4">
        <div className="label-k mb-2">Documentos</div>
        {/* Dos columnas balanceadas (4 y 4): izquierda = docs impares + Excel; derecha = docs pares + Evidencia. */}
        <div className="grid grid-cols-2 gap-3.5 items-start">
          {/* Columna izquierda */}
          <div className="flex flex-col gap-3.5">
            {/* Varias cotizaciones (opciones / fases) y varios excels del cotizador */}
            <DocListField label="Cotización" docs={p.docs.cotizacion || []} folder={docFolder} accept=".pdf,.jpg,.jpeg,.png"
              onAdd={v => addDocLista('cotizacion', v)} onRemove={i => removeDocLista('cotizacion', i)} />
            {DOC_LABELS.filter((_, i) => i % 2 === 0).map(d => (
              <FileField key={d.key} label={docLabel(d)} value={p.docs[d.key]?.name} path={p.docs[d.key]?.path} folder={docFolder} onChange={v => setDoc(d.key, v)} accept=".pdf,.xlsx,.xls,.jpg,.png,.dwg" />
            ))}
            <DocListField label="Excel" docs={p.docs.excel || []} folder={docFolder} accept=".xlsx,.xlsm,.xls,.csv"
              onAdd={v => addDocLista('excel', v)} onRemove={i => removeDocLista('excel', i)} />
          </div>
          {/* Columna derecha */}
          <div className="flex flex-col gap-3.5">
            {DOC_LABELS.filter((_, i) => i % 2 === 1).map(d => (
              <FileField key={d.key} label={docLabel(d)} value={p.docs[d.key]?.name} path={p.docs[d.key]?.path} folder={docFolder} onChange={v => setDoc(d.key, v)} accept=".pdf,.xlsx,.xls,.jpg,.png,.dwg" />
            ))}
            <div className="field">
              <label>Evidencia de obra terminada ({(p.docs.evidencia || []).length})</label>
              <div className="flex flex-col gap-2">
                {(p.docs.evidencia || []).map((ev, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="flex-1 min-w-0"><DocChip doc={ev} label={ev.name || `Evidencia ${i + 1}`} /></div>
                    <button type="button" className="btn btn-sm btn-ghost shrink-0" title="Quitar" onClick={() => removeEvidencia(i)}><Icon name="trash" size={13} /></button>
                  </div>
                ))}
                <FileField label="" value="" folder={`${docFolder}/evidencia`} onChange={addEvidencia} accept=".jpg,.jpeg,.png,.webp" />
              </div>
            </div>
          </div>
        </div>
        {(p.docs.ordenCompra || []).length > 0 && (
          <div className="mt-3">
            <div className="label-k mb-1.5">Órdenes de compra ({p.docs.ordenCompra.length})</div>
            <div className="flex flex-wrap gap-2">
              {p.docs.ordenCompra.map((oc, i) => <DocChip key={i} doc={oc} label={`Orden de compra ${i + 1}`} />)}
            </div>
          </div>
        )}
        <div className="meta mt-2">Requisito para finalizar el proyecto: Carta fin de obra + al menos una imagen de evidencia.</div>
      </div>

      {guard}
      {showClient && p.client && <ClientInfoModal clientId={p.client} onClose={() => setShowClient(false)} />}
      {addClient && <ClientForm requestApproval onCreated={(cli) => setP(s => ({ ...s, client: cli.id }))} onClose={() => setAddClient(false)} />}
    </Modal>
  )
}
