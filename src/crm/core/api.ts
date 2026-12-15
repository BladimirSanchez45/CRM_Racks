// ============================================================
//  Capa de acceso a datos (Supabase)
//  Lee de la base y mapea las columnas snake_case de Postgres
//  a los campos camelCase de los tipos del front (types.ts).
// ============================================================
import { supabase } from './supabase'
import type {
  Client, Supplier, User, Seller, Project, Order, Payment,
  ClientPayment, Commission, Activity, Notification, AppState,
  Remision, InternalPayment, Movement, MovementList, AppSettings, Campaign, MaterialRequest, Prospect,
  AgendaEvent, WarehouseItem, InventoryFamily, InventoryItem, InventoryMove, InventoryKit, BankTransaction, CfdiDoc,
  Employee, VacationEntitlement, VacationRequest,
} from './types'
import { WAREHOUSE_DAYS_DEFAULT } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

function mapUser(r: any): User {
  return {
    id: r.id,
    name: r.name ?? '',
    email: r.email,
    role: r.role,
    initials: r.initials ?? '',
    active: !!r.active,
    ...(r.title ? { title: r.title } : {}),
  }
}

function mapClient(r: any): Client {
  return {
    id: r.id,
    name: r.name,
    city: r.city ?? '',
    contact: r.contact ?? '',
    phone: r.phone ?? '',
    email: r.email ?? '',
    since: r.since ?? '',
    ...(r.razon_social ? { razonSocial: r.razon_social } : {}),
    ...(r.rfc ? { rfc: r.rfc } : {}),
    ...(r.regimen_fiscal ? { regimenFiscal: r.regimen_fiscal } : {}),
    ...(r.cp ? { cp: r.cp } : {}),
    ...(r.uso_cfdi ? { usoCFDI: r.uso_cfdi } : {}),
    ...(r.dias_credito != null ? { diasCredito: r.dias_credito } : {}),
    ...(r.limite_credito != null ? { limiteCredito: Number(r.limite_credito) } : {}),
    ...(r.metodo_pago ? { metodoPago: r.metodo_pago } : {}),
    ...(r.forma_pago ? { formaPago: r.forma_pago } : {}),
    ...(r.pending ? { pending: true } : {}),
    ...(r.requested_by ? { requestedBy: r.requested_by } : {}),
  }
}

function mapSupplier(r: any): Supplier {
  return {
    id: r.id,
    name: r.name,
    cat: r.cat ?? '',
    contact: r.contact ?? '',
    phone: r.phone ?? '',
    email: r.email ?? '',
    city: r.city ?? '',
    rating: r.rating ?? 0,
    active: !!r.active,
    notes: r.notes ?? '',
    ...(r.direccion ? { direccion: r.direccion } : {}),
    ...(r.dias_credito != null ? { diasCredito: r.dias_credito } : {}),
    ...(r.cuenta_banco ? { cuentaBanco: r.cuenta_banco } : {}),
    ...(r.prefijo ? { prefijo: r.prefijo } : {}),
    ...(r.interno ? { interno: true } : {}),
  }
}

/** Trae todos los clientes ordenados por nombre. */
export async function fetchClients(): Promise<Client[]> {
  const data = await selectAll('clients', { column: 'name' })
  return (data ?? []).map(mapClient)
}

/** Trae todos los proveedores ordenados por nombre. */
export async function fetchSuppliers(): Promise<Supplier[]> {
  const data = await selectAll('suppliers', { column: 'name' })
  return (data ?? []).map(mapSupplier)
}

/* ============================================================
   AUTENTICACIÓN
   ============================================================ */

/** Inicia sesión con correo y contraseña (Supabase Auth). */
/* ---- Cierre de sesión por inactividad ----
   Supabase mantiene la sesión indefinidamente (auto-refresca el token). Para exigir
   re-login tras INACTIVITY_LIMIT_MS sin usar la app, guardamos la marca de "última
   actividad" en localStorage. Vive aquí (junto a signIn/signOut) para marcarla ANTES
   de autenticar y evitar carreras con el evento SIGNED_IN. */
export const INACTIVITY_LIMIT_MS = 8 * 60 * 60 * 1000   // 8 horas
const ACTIVITY_KEY = 'ccracks_last_activity'
export const touchActivity = () => { try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())) } catch { /* ignore */ } }
export const clearActivity = () => { try { localStorage.removeItem(ACTIVITY_KEY) } catch { /* ignore */ } }
/** ¿Expiró por inactividad? Sin marca → true (no podemos garantizar; pide login). */
export const inactivityExpired = (): boolean => {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY)
    if (!raw) return true
    return Date.now() - (Number(raw) || 0) > INACTIVITY_LIMIT_MS
  } catch { return false }
}

export async function signIn(email: string, password: string): Promise<void> {
  touchActivity()   // marca actividad ANTES de autenticar (el callback SIGNED_IN ya la verá fresca)
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) { clearActivity(); throw error }
}

/** Cierra la sesión actual. */
export async function signOut(): Promise<void> {
  clearActivity()
  await supabase.auth.signOut()
}

/** Cambia la contraseña del usuario en sesión (no requiere ser admin). */
export async function changeMyPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

/** Perfil (public.users) del usuario autenticado, o null si no hay sesión. */
export async function fetchMyProfile(): Promise<User | null> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return null
  const { data, error } = await supabase.from('users').select('*').eq('id', auth.user.id).single()
  if (error) throw error
  return data ? mapUser(data) : null
}

/** Lista de usuarios (para el panel de administración). */
export async function fetchUsers(): Promise<User[]> {
  const data = await selectAll('users', { column: 'name' })
  return (data ?? []).map(mapUser)
}

/* ---- Gestión de usuarios (vía Edge Function 'admin-users', solo admin) ---- */

async function callAdminUsers(payload: Record<string, unknown>): Promise<any> {
  // invoke() agrega automáticamente el token del usuario en sesión.
  const { data, error } = await supabase.functions.invoke('admin-users', { body: payload })
  if (error) {
    // Intenta extraer el mensaje de error que devuelve la función.
    try {
      const ctx = (error as any).context
      const body = ctx && typeof ctx.json === 'function' ? await ctx.json() : null
      if (body?.error) throw new Error(body.error)
    } catch (inner) {
      if (inner instanceof Error && inner.message) throw inner
    }
    throw error
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export function createUser(u: Partial<User> & { email: string; password: string }) {
  return callAdminUsers({ action: 'create', user: u })
}
export function updateUser(u: Partial<User> & { id: string }) {
  return callAdminUsers({ action: 'update', user: u })
}
export function toggleUser(id: string) {
  return callAdminUsers({ action: 'toggle', id })
}
export function removeUser(id: string) {
  return callAdminUsers({ action: 'delete', id })
}
/** Inicia sesión COMO otro usuario (suplantación, solo admin / testing).
 *  Reemplaza la sesión actual: quien llama queda logueado como el destino. */
export async function impersonateUser(id: string): Promise<void> {
  const res = await callAdminUsers({ action: 'impersonate', id })
  const tokenHash = res?.token_hash
  if (!tokenHash) throw new Error('No se pudo generar el acceso de suplantación.')
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
  if (error) throw error
}

/* ============================================================
   ENTIDADES OPERATIVAS — lectura y escritura
   (snake_case en la base ↔ camelCase en el front; JSONB para
    docs/items/suppliers)
   ============================================================ */

const orNull = (v?: string) => (v && v.trim() ? v : null)

/** Lee TODAS las filas de una tabla, por páginas de 1000.
 *  Supabase (PostgREST, max-rows) corta cada consulta en 1000 filas y NO avisa: sin
 *  paginar, las tablas que crecen llegaban incompletas al front (comisiones ya pasa de
 *  1300). El recálculo de comisiones trabajaba a ciegas con las filas que faltaban:
 *  creaba otras con id nuevo → duplicados (antes del índice único) o escrituras
 *  rechazadas y "comisiones perdidas" (después). Orden determinista (+ desempate por
 *  `tie`) para que las páginas no se traslapen. */
const PAGE_SIZE = 1000
async function selectAll(
  table: string,
  order?: { column: string; ascending?: boolean },
  tie: string = 'id',
  opts?: { columns?: string; filter?: (q: any) => any },
): Promise<any[]> {
  const rows: any[] = []
  let expected: number | null = null
  for (let from = 0; ; from += PAGE_SIZE) {
    // La primera página pide también el conteo exacto: sirve de autocomprobación.
    let q: any = supabase.from(table).select(opts?.columns ?? '*', from === 0 ? { count: 'exact' } : undefined)
    if (opts?.filter) q = opts.filter(q)
    if (order) q = q.order(order.column, { ascending: order.ascending ?? true })
    if (!order || order.column !== tie) q = q.order(tie, { ascending: true })
    const { data, error, count } = await q.range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    if (from === 0 && typeof count === 'number') expected = count
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }
  // Si la base dice que hay más filas de las que llegaron, algo se quedó fuera: que se note
  // en la consola Y en pantalla (loadAll entrega `dataWarnings` al estado y la app lo muestra).
  if (expected != null && rows.length < expected) {
    const msg = `${table}: la base tiene ${expected} filas y el CRM solo cargó ${rows.length}`
    console.error('[supabase] ' + msg)
    dataWarnings.push(msg)
  }
  return rows
}
/** Avisos de carga incompleta detectados por selectAll en la última carga. */
const dataWarnings: string[] = []
async function upsert(table: string, row: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.from(table).upsert(row)
  if (error) throw error
}
async function removeRow(table: string, id: string): Promise<void> {
  const { error } = await supabase.from(table).delete().eq('id', id)
  if (error) throw error
}

/* ---- Vendedores ---- */
function mapSeller(r: any): Seller {
  return { id: r.id, name: r.name ?? '', initials: r.initials ?? '', rate: Number(r.rate ?? 0), overrideRate: Number(r.override_rate ?? 0) }
}
export async function fetchSellers(): Promise<Seller[]> {
  const data = await selectAll('sellers', { column: 'name' })
  return (data ?? []).map(mapSeller)
}
export const saveSeller = (s: Seller) =>
  upsert('sellers', { id: s.id, name: s.name, initials: s.initials, rate: s.rate, override_rate: s.overrideRate ?? 0 })
export const deleteSeller = (id: string) => removeRow('sellers', id)

/* ---- Proyectos ---- */
const emptyDoc = () => ({ name: '', ok: false })
const emptyDocs = (): Project['docs'] => ({
  cotizacion: [], layout: emptyDoc(), anticipo: emptyDoc(), ordenCompra: [],
  finiquito: emptyDoc(), remision: emptyDoc(), cartaFin: emptyDoc(), excel: [], evidencia: [],
})
/** Normaliza los docs de un proyecto: `cotizacion`, `excel`, `ordenCompra` y
 *  `evidencia` deben ser LISTAS. Proyectos viejos guardaban un solo objeto en
 *  cotizacion / excel / ordenCompra → se convierte a [obj] (o [] si estaba vacío). */
function normalizeDocs(raw: any): Project['docs'] {
  const docs = { ...emptyDocs(), ...(raw ?? {}) } as any
  const toList = (v: any) => Array.isArray(v) ? v : (v && (v.ok || v.name) ? [v] : [])
  docs.cotizacion = toList(docs.cotizacion)
  docs.excel = toList(docs.excel)
  docs.ordenCompra = toList(docs.ordenCompra)
  if (!Array.isArray(docs.evidencia)) docs.evidencia = []
  return docs as Project['docs']
}
function mapProject(r: any): Project {
  return {
    id: r.id, code: r.code, stage: r.stage,
    client: r.client ?? '', seller: r.seller ?? '', city: r.city ?? '',
    ...(r.entidad ? { entidad: r.entidad } : {}),
    ...(r.division ? { division: r.division } : {}),
    ...(r.alias ? { alias: r.alias } : {}),
    ...(r.origen ? { origen: r.origen } : {}),
    ...(r.anuncio_codigo ? { anuncioCodigo: r.anuncio_codigo } : {}),
    ...(r.sistema_vendido ? { sistemaVendido: r.sistema_vendido } : {}),
    ...(r.venta_subtotal != null ? { ventaSubtotal: Number(r.venta_subtotal) } : {}),
    freight: Number(r.freight ?? 0), install: Number(r.install ?? 0), weeks: r.weeks ?? 0,
    ...(r.freight_supplier_id ? { freightSupplierId: r.freight_supplier_id } : {}),
    ...(r.freight_cost != null ? { freightCost: Number(r.freight_cost) } : {}),
    ...(r.install_supplier_id ? { installSupplierId: r.install_supplier_id } : {}),
    ...(r.install_cost != null ? { installCost: Number(r.install_cost) } : {}),
    obs: r.obs ?? '',
    docs: normalizeDocs(r.docs),
    suppliers: Array.isArray(r.suppliers) ? r.suppliers : [],
    eta: r.eta ?? '', finiquito: r.finiquito ?? 'pending',
    created: r.created, updated: r.updated,
    ...(r.closed_on ? { closedOn: r.closed_on } : {}),
    ...(r.remision ? { remision: r.remision } : {}),
    ...(r.restored ? { restored: true } : {}),
    ...(r.surtido_almacen ? { surtidoAlmacen: true } : {}),
    ...(r.rejected_at ? { rejected: { at: r.rejected_at, by: r.rejected_by ?? '', reason: r.rejected_reason ?? '' } } : {}),
  }
}
function projectRow(p: Project): Record<string, unknown> {
  return {
    id: p.id, code: p.code, stage: p.stage, client: p.client, seller: p.seller, city: p.city,
    entidad: p.entidad ?? null,
    division: p.division ?? null,
    alias: p.alias ?? null,
    origen: p.origen ?? null,
    anuncio_codigo: p.anuncioCodigo ?? null,
    sistema_vendido: p.sistemaVendido ?? null, venta_subtotal: p.ventaSubtotal ?? null,
    freight: p.freight, install: p.install,
    freight_supplier_id: p.freightSupplierId ?? null, freight_cost: p.freightCost ?? null,
    install_supplier_id: p.installSupplierId ?? null, install_cost: p.installCost ?? null,
    weeks: p.weeks, obs: p.obs,
    docs: p.docs, suppliers: p.suppliers,
    eta: orNull(p.eta), finiquito: p.finiquito,
    created: p.created, updated: p.updated,
    closed_on: p.closedOn ?? null, remision: p.remision ?? null,
    restored: p.restored ?? false,
    surtido_almacen: p.surtidoAlmacen ?? false,   // requiere step38_proyecto_surtido_almacen.sql
    // Rechazo sin borrar: requiere step51_proyecto_rechazo_candados.sql
    rejected_at: p.rejected?.at ?? null, rejected_by: p.rejected?.by ?? null, rejected_reason: p.rejected?.reason ?? null,
  }
}
export async function fetchProjects(): Promise<Project[]> {
  const data = await selectAll('projects', { column: 'created', ascending: false })
  return (data ?? []).map(mapProject)
}
export const saveProject = (p: Project) => upsert('projects', projectRow(p))
/** Guarda un proyecto NUEVO y devuelve el código con el que quedó en la base. El código
 *  que propone el front lo valida un trigger (step51): si ese número ya se usó alguna vez
 *  (aunque el proyecto ya no exista) o alguien más lo tomó al mismo tiempo, la base asigna
 *  el siguiente y aquí se entera el front. */
export async function saveNewProject(p: Project): Promise<string> {
  const { data, error } = await supabase.from('projects').upsert(projectRow(p)).select('code').single()
  if (error) throw error
  return (data as { code?: string } | null)?.code || p.code
}
export const deleteProject = (id: string) => removeRow('projects', id)

/* ---- Órdenes de compra ---- */
function mapOrder(r: any): Order {
  return {
    id: r.id, number: r.number, date: r.date ?? '', supplierId: r.supplier_id ?? '',
    description: r.description ?? '', conditions: r.conditions ?? '', amount: Number(r.amount ?? 0),
    responsible: r.responsible ?? '', file: r.file ?? '',
    ...(r.file_path ? { filePath: r.file_path } : {}),
    ...(r.delivery_date ? { deliveryDate: r.delivery_date } : {}),
    ...(r.delivery_notes ? { deliveryNotes: r.delivery_notes } : {}),
    ...(r.project_id ? { projectId: r.project_id } : {}),
    ...(Array.isArray(r.items) && r.items.length ? { items: r.items } : {}),
    ...(r.cancelled ? { cancelled: true } : {}),
    ...(r.consumo_manual ? { consumoManual: true } : {}),
    ...(r.auth_status ? { authStatus: r.auth_status } : {}),
    ...(r.auth_by ? { authBy: r.auth_by } : {}),
    ...(r.auth_at ? { authAt: r.auth_at } : {}),
    ...(r.auth_requested_by ? { authRequestedBy: r.auth_requested_by } : {}),
  }
}
function orderRow(o: Order): Record<string, unknown> {
  return {
    id: o.id, number: o.number, date: orNull(o.date), supplier_id: o.supplierId,
    description: o.description, conditions: o.conditions, amount: o.amount,
    responsible: o.responsible, file: o.file, file_path: o.filePath ?? null,
    delivery_date: orNull(o.deliveryDate), project_id: o.projectId ?? null, items: o.items ?? [], cancelled: !!o.cancelled,
    // Solo se manda cuando el campo viene definido: así una OC normal se guarda aunque la
    // columna (step36) todavía no exista en la base; marcar/desmarcar sí la requiere.
    ...(o.consumoManual !== undefined ? { consumo_manual: !!o.consumoManual } : {}),
    // Autorización (step50): igual, solo cuando la OC ya trae estado de autorización.
    ...(o.authStatus !== undefined ? {
      auth_status: o.authStatus, auth_by: o.authBy ?? null, auth_at: o.authAt ?? null,
      auth_requested_by: o.authRequestedBy ?? null,
    } : {}),
  }
}
export async function fetchOrders(): Promise<Order[]> {
  const data = await selectAll('orders', { column: 'date', ascending: false })
  return (data ?? []).map(mapOrder)
}
export const saveOrder = (o: Order) => upsert('orders', orderRow(o))
/** Guarda SOLO la fecha de entrega y/o el comentario de entrega de una OC (vista "Fechas
 *  de entrega"). Es un UPDATE parcial: no reescribe el resto de la OC, así que no pisa lo
 *  que otra persona esté editando en ella. `delivery_notes` (step48) no va en orderRow:
 *  por eso guardar la OC desde su formulario nunca borra el comentario. */
export async function saveOrderEntrega(id: string, patch: { deliveryDate?: string; deliveryNotes?: string }): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.deliveryDate !== undefined) row.delivery_date = orNull(patch.deliveryDate)
  if (patch.deliveryNotes !== undefined) row.delivery_notes = patch.deliveryNotes.trim() || null
  if (!Object.keys(row).length) return
  const { error } = await supabase.from('orders').update(row).eq('id', id)
  if (error) throw error
}
export const deleteOrder = (id: string) => removeRow('orders', id)

/* ---- Pagos de OC ---- */
function mapPayment(r: any): Payment {
  return {
    id: r.id, orderId: r.order_id, n: r.n ?? 1, date: r.date ?? '', amount: Number(r.amount ?? 0),
    method: r.method ?? '', status: r.status, comments: r.comments ?? '',
  }
}
function paymentRow(p: Payment): Record<string, unknown> {
  return {
    id: p.id, order_id: p.orderId, n: p.n, date: orNull(p.date), amount: p.amount,
    method: p.method, status: p.status, comments: p.comments,
  }
}
export async function fetchPayments(): Promise<Payment[]> {
  const data = await selectAll('payments')
  return (data ?? []).map(mapPayment)
}
export const savePayment = (p: Payment) => upsert('payments', paymentRow(p))
export const deletePayment = (id: string) => removeRow('payments', id)

/* ---- Cobros del cliente ---- */
function mapClientPayment(r: any): ClientPayment {
  return {
    id: r.id, projectId: r.project_id, n: r.n ?? 1, date: r.date ?? '', amount: Number(r.amount ?? 0),
    concept: r.concept ?? '', method: r.method ?? '', status: r.status, comments: r.comments ?? '',
    ...(r.file ? { file: r.file } : {}),
    ...(r.file_path ? { filePath: r.file_path } : {}),
  }
}
function clientPaymentRow(c: ClientPayment): Record<string, unknown> {
  return {
    id: c.id, project_id: c.projectId, n: c.n, date: orNull(c.date), amount: c.amount,
    concept: c.concept, method: c.method, status: c.status, comments: c.comments,
    file: c.file ?? null, file_path: c.filePath ?? null,
  }
}
export async function fetchClientPayments(): Promise<ClientPayment[]> {
  const data = await selectAll('client_payments')
  return (data ?? []).map(mapClientPayment)
}
export const saveClientPayment = (c: ClientPayment) => upsert('client_payments', clientPaymentRow(c))
export const deleteClientPayment = (id: string) => removeRow('client_payments', id)

/* ---- Comisiones ---- */
function mapCommission(r: any): Commission {
  return {
    id: r.id, projectId: r.project_id, seller: r.seller ?? '', amount: Number(r.amount ?? 0),
    status: r.status, month: r.month, manual: !!r.manual,
  }
}
export async function fetchCommissions(): Promise<Commission[]> {
  const data = await selectAll('commissions')
  return (data ?? []).map(mapCommission)
}
export const saveCommission = (c: Commission) =>
  upsert('commissions', { id: c.id, project_id: c.projectId, seller: c.seller, amount: c.amount, status: c.status, month: c.month, manual: !!c.manual })
export const deleteCommission = (id: string) => removeRow('commissions', id)

/* ---- Remisiones de salida ---- */
function mapRemision(r: any): Remision {
  return {
    id: r.id, number: r.number ?? '', projectId: r.project_id ?? '', date: r.date ?? '',
    destination: r.destination ?? '', items: Array.isArray(r.items) ? r.items : [],
    status: r.status, notes: r.notes ?? '', file: r.file ?? '',
    createdBy: r.created_by ?? '', createdAt: r.created_at,
    ...(r.carrier_id ? { carrierId: r.carrier_id } : {}),
    ...(r.phone ? { phone: r.phone } : {}),
    ...(r.received_by ? { receivedBy: r.received_by } : {}),
    ...(r.file_path ? { filePath: r.file_path } : {}),
    ...(r.address && typeof r.address === 'object' ? { address: r.address } : {}),
    ...(r.delivery_type ? { deliveryType: r.delivery_type } : {}),
    ...(r.origin ? { origin: r.origin } : {}),
    ...(r.division ? { division: r.division } : {}),
  }
}
function remisionRow(r: Remision): Record<string, unknown> {
  return {
    // Solo se manda cuando viene definido: así una remisión sin domicilio detallado se
    // guarda aunque la columna (step49) todavía no exista en la base.
    ...(r.address !== undefined ? { address: r.address } : {}),
    ...(r.deliveryType ? { delivery_type: r.deliveryType } : {}),
    ...(r.origin ? { origin: r.origin } : {}),
    ...(r.division ? { division: r.division } : {}),
    id: r.id, number: r.number, project_id: r.projectId, date: orNull(r.date),
    carrier_id: r.carrierId ?? null, destination: r.destination, phone: orNull(r.phone), received_by: orNull(r.receivedBy),
    items: r.items ?? [], status: r.status, notes: r.notes, file: r.file, file_path: r.filePath ?? null,
    created_by: r.createdBy, created_at: r.createdAt,
  }
}
export async function fetchRemisiones(): Promise<Remision[]> {
  const data = await selectAll('remisiones', { column: 'date', ascending: false })
  return (data ?? []).map(mapRemision)
}
export const saveRemision = (r: Remision) => upsert('remisiones', remisionRow(r))
export const deleteRemision = (id: string) => removeRow('remisiones', id)

/* ---- Pagos internos (con flujo de aprobación) ---- */
function mapInternalPayment(r: any): InternalPayment {
  return {
    id: r.id, concept: r.concept ?? '', category: r.category, amount: Number(r.amount ?? 0),
    status: r.status, requestedBy: r.requested_by ?? '', notes: r.notes ?? '', file: r.file ?? '',
    createdAt: r.created_at,
    ...(r.project_id ? { projectId: r.project_id } : {}),
    ...(r.supplier_id ? { supplierId: r.supplier_id } : {}),
    ...(r.origen ? { origen: r.origen } : {}),
    ...(r.destino ? { destino: r.destino } : {}),
    ...(r.scheduled_date ? { scheduledDate: r.scheduled_date } : {}),
    ...(r.approved_by ? { approvedBy: r.approved_by } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at } : {}),
    ...(r.reject_reason ? { rejectReason: r.reject_reason } : {}),
    ...(r.file_path ? { filePath: r.file_path } : {}),
    ...(r.comprobante ? { comprobante: r.comprobante } : {}),
    ...(r.comprobante_path ? { comprobantePath: r.comprobante_path } : {}),
    ...(r.subtotal != null ? { subtotal: Number(r.subtotal) } : {}),
    ...(r.sin_factura ? { sinFactura: true } : {}),
    ...(r.movement_id ? { movementId: r.movement_id } : {}),
    ...(r.movement_list_id ? { movementListId: r.movement_list_id } : {}),
  }
}
function internalPaymentRow(p: InternalPayment): Record<string, unknown> {
  return {
    id: p.id, concept: p.concept, category: p.category, project_id: p.projectId ?? null,
    supplier_id: p.supplierId ?? null, amount: p.amount, scheduled_date: orNull(p.scheduledDate),
    origen: p.origen ?? null, destino: p.destino ?? null,
    status: p.status, requested_by: p.requestedBy, approved_by: p.approvedBy ?? null,
    decided_at: p.decidedAt ?? null, reject_reason: orNull(p.rejectReason), notes: p.notes,
    file: p.file, file_path: p.filePath ?? null,
    comprobante: p.comprobante ?? null, comprobante_path: p.comprobantePath ?? null,
    subtotal: p.subtotal ?? null,
    sin_factura: !!p.sinFactura, movement_id: p.movementId ?? null, movement_list_id: p.movementListId ?? null,
    created_at: p.createdAt,
  }
}
export async function fetchInternalPayments(): Promise<InternalPayment[]> {
  const data = await selectAll('internal_payments', { column: 'created_at', ascending: false })
  return (data ?? []).map(mapInternalPayment)
}
export const saveInternalPayment = (p: InternalPayment) => upsert('internal_payments', internalPaymentRow(p))
export const deleteInternalPayment = (id: string) => removeRow('internal_payments', id)

/* ---- Listas de movimientos "por fuera" (cada jueves = una lista) ---- */
function mapMovementList(r: any): MovementList {
  return {
    id: r.id, name: r.name ?? '', date: r.date ?? '', bankBalance: Number(r.bank_balance ?? 0),
    status: r.status, createdBy: r.created_by ?? '', createdAt: r.created_at,
    ...(r.sent_at ? { sentAt: r.sent_at } : {}),
    ...(r.authorized_by ? { authorizedBy: r.authorized_by } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at } : {}),
    ...(r.reject_reason ? { rejectReason: r.reject_reason } : {}),
    ...(r.comprobante ? { comprobante: r.comprobante } : {}),
    ...(r.comprobante_path ? { comprobantePath: r.comprobante_path } : {}),
  }
}
function movementListRow(l: MovementList): Record<string, unknown> {
  return {
    id: l.id, name: l.name, date: orNull(l.date), bank_balance: l.bankBalance, status: l.status,
    created_by: l.createdBy || null, sent_at: l.sentAt ?? null,
    authorized_by: l.authorizedBy ?? null, decided_at: l.decidedAt ?? null,
    reject_reason: orNull(l.rejectReason),
    comprobante: l.comprobante ?? null, comprobante_path: l.comprobantePath ?? null,
    created_at: l.createdAt,
  }
}
export async function fetchMovementLists(): Promise<MovementList[]> {
  const data = await selectAll('movement_lists', { column: 'date', ascending: false })
  return (data ?? []).map(mapMovementList)
}
export const saveMovementList = (l: MovementList) => upsert('movement_lists', movementListRow(l))
export const deleteMovementList = (id: string) => removeRow('movement_lists', id)

/* ---- Movimientos individuales (pertenecen a una lista) ---- */
function mapMovement(r: any): Movement {
  return {
    id: r.id, listId: r.list_id ?? '', date: r.date ?? '', description: r.description ?? '', amount: Number(r.amount ?? 0),
    status: r.status, createdBy: r.created_by ?? '', createdAt: r.created_at,
    ...(r.project_id ? { projectId: r.project_id } : {}),
    ...(r.authorized_by ? { authorizedBy: r.authorized_by } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at } : {}),
    ...(r.reject_reason ? { rejectReason: r.reject_reason } : {}),
    ...(r.changed_by_direccion ? { changedByDireccion: r.changed_by_direccion } : {}),
    ...(r.internal_payment_id ? { internalPaymentId: r.internal_payment_id } : {}),
  }
}
function movementRow(m: Movement): Record<string, unknown> {
  return {
    id: m.id, list_id: m.listId || null, date: orNull(m.date), description: m.description, amount: m.amount,
    project_id: m.projectId ?? null, status: m.status,
    created_by: m.createdBy || null, authorized_by: m.authorizedBy ?? null,
    decided_at: m.decidedAt ?? null, reject_reason: orNull(m.rejectReason),
    changed_by_direccion: m.changedByDireccion ?? null,
    created_at: m.createdAt,
  }
}
export async function fetchMovements(): Promise<Movement[]> {
  const data = await selectAll('movements', { column: 'date', ascending: false })
  return (data ?? []).map(mapMovement)
}
export const saveMovement = (m: Movement) => upsert('movements', movementRow(m))
export const deleteMovement = (id: string) => removeRow('movements', id)

/* ---- Campañas de marketing (presupuesto total + anuncios en JSONB) ---- */
function mapCampaign(r: any): Campaign {
  return {
    id: r.id, name: r.name ?? '', budget: Number(r.budget ?? 0),
    ads: Array.isArray(r.ads) ? r.ads.map((a: any) => ({ id: String(a.id), name: a.name ?? '', amount: Number(a.amount ?? 0) })) : [],
    createdAt: r.created_at,
    ...(r.created_by ? { createdBy: r.created_by } : {}),
  }
}
function campaignRow(c: Campaign): Record<string, unknown> {
  return {
    id: c.id, name: c.name, budget: c.budget, ads: c.ads,
    created_by: c.createdBy ?? null, created_at: c.createdAt,
  }
}
export async function fetchCampaigns(): Promise<Campaign[]> {
  const data = await selectAll('campaigns', { column: 'created_at', ascending: false })
  return (data ?? []).map(mapCampaign)
}
export const saveCampaign = (c: Campaign) => upsert('campaigns', campaignRow(c))
export const deleteCampaign = (id: string) => removeRow('campaigns', id)

/* ---- Pedidos de material (renglones en JSONB) ---- */
const dateOnly = (v: unknown): string | undefined => (v ? String(v).slice(0, 10) : undefined)
function mapMaterialRequest(r: any): MaterialRequest {
  const eta = dateOnly(r.eta), receivedAt = dateOnly(r.received_at)
  return {
    id: r.id, requestedBy: r.requested_by ?? '', requestedAt: dateOnly(r.requested_at) ?? '',
    supplier: r.supplier ?? '',
    items: Array.isArray(r.items) ? r.items.map((i: any) => ({ id: String(i.id), description: i.description ?? '', qty: String(i.qty ?? '') })) : [],
    status: r.status ?? 'pedido', createdAt: r.created_at,
    ...(r.reference ? { reference: r.reference } : {}),
    ...(eta ? { eta } : {}),
    ...(receivedAt ? { receivedAt } : {}),
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
  }
}
function materialRequestRow(m: MaterialRequest): Record<string, unknown> {
  return {
    id: m.id, requested_by: m.requestedBy, requested_at: m.requestedAt, supplier: m.supplier,
    reference: m.reference ?? null, items: m.items, eta: m.eta ?? null, status: m.status,
    received_at: m.receivedAt ?? null, notes: m.notes ?? null,
    created_by: m.createdBy ?? null, created_at: m.createdAt,
  }
}
export async function fetchMaterialRequests(): Promise<MaterialRequest[]> {
  // Tolerante: si la tabla aún no existe (falta correr step46), la app carga igual
  // con la lista vacía en vez de tronar toda la carga inicial.
  try {
    const data = await selectAll('material_requests', { column: 'requested_at', ascending: false })
    return (data ?? []).map(mapMaterialRequest)
  } catch (e) {
    console.error('[supabase] material_requests no se pudo cargar (falta correr step46_pedidos_material.sql?)', e)
    return []
  }
}
export const saveMaterialRequest = (m: MaterialRequest) => upsert('material_requests', materialRequestRow(m))
export const deleteMaterialRequest = (id: string) => removeRow('material_requests', id)

/* ---- Bancos: renglones del estado de cuenta ---- */
function mapBankTx(r: any): BankTransaction {
  return {
    id: r.id, bank: r.bank ?? 'BBVA', date: r.date ?? '', kind: r.kind, amount: Number(r.amount ?? 0),
    ...(r.balance != null ? { balance: Number(r.balance) } : {}),
    concept: r.concept ?? '', detail: r.detail ?? '', reference: r.reference ?? '', numRef: r.num_ref ?? '', bankFrom: r.bank_from ?? '',
    hash: r.hash, category: r.category ?? 'cliente',
    ...(r.project_id ? { projectId: r.project_id } : {}),
    ...(r.client_payment_id ? { clientPaymentId: r.client_payment_id } : {}),
    paymentCreated: !!r.payment_created, notes: r.notes ?? '',
    ...(r.imported_by ? { importedBy: r.imported_by } : {}),
    importedAt: r.imported_at ?? '',
  }
}
function bankTxRow(t: BankTransaction): Record<string, unknown> {
  return {
    id: t.id, bank: t.bank, date: t.date, kind: t.kind, amount: t.amount, balance: t.balance ?? null,
    concept: t.concept, detail: t.detail, reference: t.reference, num_ref: t.numRef, bank_from: t.bankFrom, hash: t.hash,
    category: t.category, project_id: t.projectId ?? null, client_payment_id: t.clientPaymentId ?? null,
    payment_created: t.paymentCreated, notes: t.notes, imported_by: t.importedBy ?? null, imported_at: t.importedAt,
  }
}
export async function fetchBankTxs(): Promise<BankTransaction[]> {
  let data: any[]
  try {
    data = await selectAll('bank_transactions', { column: 'date', ascending: false })
  } catch (error: any) {
    // Si todavía no se corrió step28_bancos.sql (tabla inexistente), no tumbar la carga
    // de TODA la app: Bancos simplemente arranca vacío y se avisa en consola.
    if (error?.code === 'PGRST205' || /bank_transactions/.test(error?.message ?? '')) {
      console.warn('[supabase] Falta la tabla bank_transactions (corre database/step28_bancos.sql):', error?.message)
      return []
    }
    throw error
  }
  return data.map(mapBankTx)
}
export const saveBankTx = (t: BankTransaction) => upsert('bank_transactions', bankTxRow(t))
/** Inserta en lote; los renglones cuyo hash ya exista se ignoran (dedupe a nivel base). */
export async function insertBankTxs(txs: BankTransaction[]): Promise<void> {
  if (!txs.length) return
  const { error } = await supabase.from('bank_transactions').upsert(txs.map(bankTxRow), { onConflict: 'hash', ignoreDuplicates: true })
  if (error) throw error
}
export const deleteBankTx = (id: string) => removeRow('bank_transactions', id)

/* ---- CFDI (factura / complemento de pago) por abono ---- */
function mapCfdi(r: any): CfdiDoc {
  return {
    id: r.id, bankTxId: r.bank_tx_id, kind: r.kind,
    ...(r.project_id ? { projectId: r.project_id } : {}),
    uuid: r.uuid ?? '', serie: r.serie ?? '', folio: r.folio ?? '', fecha: r.fecha ?? '',
    total: Number(r.total ?? 0), metodoPago: r.metodo_pago ?? '',
    rfcReceptor: r.rfc_receptor ?? '', nombreReceptor: r.nombre_receptor ?? '', relatedUuid: r.related_uuid ?? '',
    ...(r.pdf ? { pdf: r.pdf } : {}), ...(r.pdf_path ? { pdfPath: r.pdf_path } : {}),
    ...(r.xml ? { xml: r.xml } : {}), ...(r.xml_path ? { xmlPath: r.xml_path } : {}),
    notes: r.notes ?? '',
    ...(r.created_by ? { createdBy: r.created_by } : {}),
    createdAt: r.created_at ?? '',
  }
}
function cfdiRow(d: CfdiDoc): Record<string, unknown> {
  return {
    id: d.id, bank_tx_id: d.bankTxId, project_id: d.projectId ?? null, kind: d.kind,
    uuid: d.uuid, serie: d.serie, folio: d.folio, fecha: orNull(d.fecha), total: d.total, metodo_pago: d.metodoPago,
    rfc_receptor: d.rfcReceptor, nombre_receptor: d.nombreReceptor, related_uuid: d.relatedUuid,
    pdf: d.pdf ?? null, pdf_path: d.pdfPath ?? null, xml: d.xml ?? null, xml_path: d.xmlPath ?? null,
    notes: d.notes, created_by: d.createdBy ?? null, created_at: d.createdAt,
  }
}
export async function fetchCfdiDocs(): Promise<CfdiDoc[]> {
  let data: any[]
  try {
    data = await selectAll('cfdi_docs', { column: 'created_at' })
  } catch (error: any) {
    if (error?.code === 'PGRST205' || /cfdi_docs/.test(error?.message ?? '')) {
      console.warn('[supabase] Falta la tabla cfdi_docs (corre database/step29_cfdi.sql):', error?.message)
      return []
    }
    throw error
  }
  return data.map(mapCfdi)
}
export const saveCfdiDoc = (d: CfdiDoc) => upsert('cfdi_docs', cfdiRow(d))
export const deleteCfdiDoc = (id: string) => removeRow('cfdi_docs', id)

/* ---- Agenda personal (pendientes, recordatorios y citas) ----
   Las horas se guardan como texto 'HH:MM' (no TIME) para que el front no tenga
   que lidiar con zonas horarias ni con el formato 'HH:MM:SS' de Postgres. */
function mapAgendaEvent(r: any): AgendaEvent {
  return {
    id: r.id, userId: r.user_id ?? '', kind: r.kind ?? 'pendiente', title: r.title ?? '',
    date: r.date ?? '', start: r.start_time ?? '09:00', done: !!r.done,
    createdAt: r.created_at ?? new Date().toISOString(),
    ...(Array.isArray(r.participants) && r.participants.length ? { participants: r.participants as string[] } : {}),
    ...(Array.isArray(r.done_by) && r.done_by.length ? { doneBy: r.done_by as string[] } : {}),
    ...(r.end_time ? { end: r.end_time } : {}),
    ...(r.location ? { location: r.location } : {}),
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.link_kind ? { linkKind: r.link_kind } : {}),
    ...(r.link_id ? { linkId: r.link_id } : {}),
    ...(r.created_by ? { createdBy: r.created_by } : {}),
  }
}
function agendaEventRow(e: AgendaEvent): Record<string, unknown> {
  return {
    id: e.id, user_id: e.userId, kind: e.kind, title: e.title, date: e.date,
    start_time: e.start, end_time: e.end ?? null, location: e.location ?? null,
    notes: e.notes ?? null, done: e.done, link_kind: e.linkKind ?? null,
    link_id: e.linkId ?? null, created_by: e.createdBy ?? null, created_at: e.createdAt,
    participants: e.participants ?? [], done_by: e.doneBy ?? [],
  }
}
export async function fetchAgendaEvents(): Promise<AgendaEvent[]> {
  const data = await selectAll('agenda_events', { column: 'date', ascending: false })
  return (data ?? []).map(mapAgendaEvent)
}
export const saveAgendaEvent = (e: AgendaEvent) => upsert('agenda_events', agendaEventRow(e))
export const deleteAgendaEvent = (id: string) => removeRow('agenda_events', id)

/* ---- Almacén: cola de trabajo ---- */
function mapWarehouseItem(r: any): WarehouseItem {
  return {
    id: r.id, orderId: r.order_id ?? '', position: Number(r.position ?? 0),
    status: r.status ?? 'pendiente', enteredAt: r.entered_at ?? new Date().toISOString(),
    ...(r.size ? { size: r.size } : {}),
    ...(r.days != null ? { days: Number(r.days) } : {}),
    ...(r.estimated_done ? { estimatedDone: r.estimated_done } : {}),
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.started_at ? { startedAt: r.started_at } : {}),
    ...(r.ready_at ? { readyAt: r.ready_at } : {}),
    ...(r.done_at ? { doneAt: r.done_at } : {}),
  }
}
function warehouseItemRow(w: WarehouseItem): Record<string, unknown> {
  return {
    id: w.id, order_id: w.orderId, position: w.position, size: w.size ?? null, days: w.days ?? null,
    status: w.status, estimated_done: orNull(w.estimatedDone), notes: w.notes ?? null,
    entered_at: w.enteredAt, started_at: w.startedAt ?? null, done_at: w.doneAt ?? null,
    // Igual que consumo_manual: solo si el renglón trae el campo (columna del step37).
    ...('readyAt' in w ? { ready_at: w.readyAt ?? null } : {}),
  }
}
export async function fetchWarehouse(): Promise<WarehouseItem[]> {
  const data = await selectAll('warehouse_queue', { column: 'position' })
  return (data ?? []).map(mapWarehouseItem)
}
export const saveWarehouseItem = (w: WarehouseItem) => upsert('warehouse_queue', warehouseItemRow(w))
export const deleteWarehouseItem = (id: string) => removeRow('warehouse_queue', id)

/* ---- Inventario: familias, claves y kardex ----
   Las lecturas van envueltas en `sinTabla`: mientras no se corra
   step26_inventario.sql, el módulo llega vacío en vez de tumbar el
   `Promise.all` de loadAll() y con él la carga de TODO el CRM. */

/** Devuelve [] si la tabla todavía no existe; cualquier otro error sí truena. */
async function sinTabla<T>(fn: () => Promise<T[]>, tabla: string): Promise<T[]> {
  try {
    return await fn()
  } catch (err) {
    const e = err as { code?: string; message?: string }
    const falta = e?.code === '42P01' || e?.code === 'PGRST205' || /does not exist|schema cache/i.test(e?.message ?? '')
    if (!falta) throw err
    console.warn(`[supabase] La tabla "${tabla}" no existe todavía: corre database/step26_inventario.sql`)
    return []
  }
}

function mapInvFamily(r: any): InventoryFamily {
  return {
    id: r.id, name: r.name ?? '', unit: r.unit ?? 'pza',
    rows: Array.isArray(r.row_vals) ? r.row_vals : [],
    cols: Array.isArray(r.col_vals) ? r.col_vals : [],
    position: Number(r.position ?? 0),
    ...(r.row_label ? { rowLabel: r.row_label } : {}),
    ...(r.col_label ? { colLabel: r.col_label } : {}),
  }
}
function invFamilyRow(f: InventoryFamily): Record<string, unknown> {
  return {
    id: f.id, name: f.name, unit: f.unit,
    row_label: orNull(f.rowLabel), col_label: orNull(f.colLabel),
    row_vals: f.rows ?? [], col_vals: f.cols ?? [], position: f.position,
  }
}
function mapInvItem(r: any): InventoryItem {
  return {
    id: r.id, familyId: r.family_id ?? '', qty: Number(r.qty ?? 0),
    counted: !!r.counted, updatedAt: r.updated_at ?? new Date().toISOString(),
    ...(r.row_id ? { rowId: r.row_id } : {}),
    ...(r.col_id ? { colId: r.col_id } : {}),
    ...(r.label ? { label: r.label } : {}),
    ...(r.sub ? { sub: r.sub } : {}),
  }
}
function invItemRow(i: InventoryItem): Record<string, unknown> {
  return {
    id: i.id, family_id: i.familyId, row_id: i.rowId ?? null, col_id: i.colId ?? null,
    label: orNull(i.label), sub: orNull(i.sub), qty: i.qty,
    counted: i.counted, updated_at: i.updatedAt,
  }
}
function mapInvMove(r: any): InventoryMove {
  return {
    id: r.id, itemId: r.item_id ?? '', motivo: r.motivo ?? 'Entrada',
    qty: Number(r.qty ?? 0), balance: Number(r.balance ?? 0), userId: r.user_id ?? '',
    at: r.at ?? new Date().toISOString(),
    ...(r.ref ? { ref: r.ref } : {}),
    ...(r.order_id ? { orderId: r.order_id } : {}),
    ...(r.project_id ? { projectId: r.project_id } : {}),
  }
}
function invMoveRow(m: InventoryMove): Record<string, unknown> {
  return {
    id: m.id, item_id: m.itemId, motivo: m.motivo, qty: m.qty, balance: m.balance,
    user_id: orNull(m.userId), ref: orNull(m.ref),
    order_id: m.orderId ?? null, project_id: m.projectId ?? null, at: m.at,
  }
}
export const fetchInvFamilies = (): Promise<InventoryFamily[]> => sinTabla(async () => {
  const data = await selectAll('inventory_families', { column: 'position' })
  return (data ?? []).map(mapInvFamily)
}, 'inventory_families')

export const fetchInvItems = (): Promise<InventoryItem[]> => sinTabla(async () => {
  const data = await selectAll('inventory_items')
  return (data ?? []).map(mapInvItem)
}, 'inventory_items')

/** Kardex reciente. Se acota para no arrastrar años de historial al front. */
export const fetchInvMoves = (limit = 500): Promise<InventoryMove[]> => sinTabla(async () => {
  const { data, error } = await supabase.from('inventory_moves').select('*').order('at', { ascending: false }).limit(limit)
  if (error) throw error
  return (data ?? []).map(mapInvMove)
}, 'inventory_moves')
export const saveInvFamily = (f: InventoryFamily) => upsert('inventory_families', invFamilyRow(f))
export const deleteInvFamily = (id: string) => removeRow('inventory_families', id)
export const saveInvItem = (i: InventoryItem) => upsert('inventory_items', invItemRow(i))
/** Alta en lote (completar la cuadrícula): UNA petición en vez de una por clave. */
export async function saveInvItems(items: InventoryItem[]): Promise<void> {
  if (!items.length) return
  const { error } = await supabase.from('inventory_items').upsert(items.map(invItemRow))
  if (error) throw error
}
export const deleteInvItem = (id: string) => removeRow('inventory_items', id)
export const saveInvMove = (m: InventoryMove) => upsert('inventory_moves', invMoveRow(m))

/* ---- Paquetes (kits) de inventario ---- */
function mapInvKit(r: any): InventoryKit {
  return {
    id: r.id, name: r.name ?? '',
    components: Array.isArray(r.components) ? r.components : [],
    position: Number(r.position ?? 0),
  }
}
function invKitRow(k: InventoryKit): Record<string, unknown> {
  return { id: k.id, name: k.name, components: k.components ?? [], position: k.position }
}
export const fetchInvKits = (): Promise<InventoryKit[]> => sinTabla(async () => {
  const data = await selectAll('inventory_kits', { column: 'position' })
  return (data ?? []).map(mapInvKit)
}, 'inventory_kits')
/** OC que ya tienen salida en el kardex. Se consulta aparte porque el kardex solo se carga
 *  acotado a los últimos movimientos y, con el tiempo, el consumo viejo quedaría fuera. */
export const fetchInvConsumedOrders = (): Promise<string[]> => sinTabla(async () => {
  // Paginado: el consumo crece sin límite y una sola consulta se corta en 1000 filas.
  const data = await selectAll('inventory_moves', undefined, 'id', {
    columns: 'id, order_id',
    filter: q => q.eq('motivo', 'Salida a proyecto').not('order_id', 'is', null),
  })
  return [...new Set(data.map((r: any) => String(r.order_id)))]
}, 'inventory_moves')
export const saveInvKit = (k: InventoryKit) => upsert('inventory_kits', invKitRow(k))
export const deleteInvKit = (id: string) => removeRow('inventory_kits', id)

/* ---- Vacaciones: empleados, paquetes de días y solicitudes ----
   Las lecturas van con `sinTabla`: mientras no se corra step31_vacaciones.sql
   el módulo llega vacío en vez de tumbar el loadAll() de todo el CRM. */
function mapEmployee(r: any): Employee {
  return {
    id: r.id, name: r.name ?? '', hireDate: r.hire_date ?? '',
    ...(r.user_id ? { userId: r.user_id } : {}),
    active: !!r.active, createdAt: r.created_at ?? '',
  }
}
function employeeRow(e: Employee): Record<string, unknown> {
  return {
    id: e.id, name: e.name, hire_date: e.hireDate,
    user_id: e.userId ?? null, active: e.active, created_at: e.createdAt,
  }
}
function mapVacEntitlement(r: any): VacationEntitlement {
  return {
    id: r.id, employeeId: r.employee_id ?? '', label: r.label ?? '',
    days: Number(r.days ?? 0), daysTaken: Number(r.days_taken ?? 0), daysPaid: Number(r.days_paid ?? 0),
    daysSettled: Number(r.days_settled ?? 0),
    ...(r.obtained_on ? { obtainedOn: r.obtained_on } : {}),
    ...(r.expires_on ? { expiresOn: r.expires_on } : {}),
    notes: r.notes ?? '', createdAt: r.created_at ?? '',
  }
}
function vacEntitlementRow(v: VacationEntitlement): Record<string, unknown> {
  return {
    id: v.id, employee_id: v.employeeId, label: v.label,
    days: v.days, days_taken: v.daysTaken, days_paid: v.daysPaid, days_settled: v.daysSettled,
    obtained_on: orNull(v.obtainedOn), expires_on: orNull(v.expiresOn),
    notes: v.notes, created_at: v.createdAt,
  }
}
function mapVacRequest(r: any): VacationRequest {
  return {
    id: r.id, employeeId: r.employee_id ?? '', startDate: r.start_date ?? '', endDate: r.end_date ?? '',
    days: Number(r.days ?? 0), notes: r.notes ?? '', status: r.status ?? 'Pendiente',
    ...(r.requested_by ? { requestedBy: r.requested_by } : {}),
    ...(r.decided_by ? { decidedBy: r.decided_by } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at } : {}),
    ...(r.reject_reason ? { rejectReason: r.reject_reason } : {}),
    createdAt: r.created_at ?? '',
  }
}
function vacRequestRow(v: VacationRequest): Record<string, unknown> {
  return {
    id: v.id, employee_id: v.employeeId, start_date: v.startDate, end_date: v.endDate,
    days: v.days, notes: v.notes, status: v.status,
    requested_by: v.requestedBy ?? null, decided_by: v.decidedBy ?? null,
    decided_at: v.decidedAt ?? null, reject_reason: orNull(v.rejectReason),
    created_at: v.createdAt,
  }
}
export const fetchEmployees = (): Promise<Employee[]> => sinTabla(async () => {
  const data = await selectAll('employees', { column: 'name' })
  return (data ?? []).map(mapEmployee)
}, 'employees')
export const fetchVacEntitlements = (): Promise<VacationEntitlement[]> => sinTabla(async () => {
  const data = await selectAll('vacation_entitlements', { column: 'created_at' })
  return (data ?? []).map(mapVacEntitlement)
}, 'vacation_entitlements')
export const fetchVacRequests = (): Promise<VacationRequest[]> => sinTabla(async () => {
  const data = await selectAll('vacation_requests', { column: 'created_at', ascending: false })
  return (data ?? []).map(mapVacRequest)
}, 'vacation_requests')
export const saveEmployee = (e: Employee) => upsert('employees', employeeRow(e))
export const deleteEmployee = (id: string) => removeRow('employees', id)
export const saveVacEntitlement = (v: VacationEntitlement) => upsert('vacation_entitlements', vacEntitlementRow(v))
export const deleteVacEntitlement = (id: string) => removeRow('vacation_entitlements', id)
export const saveVacRequest = (v: VacationRequest) => upsert('vacation_requests', vacRequestRow(v))
export const deleteVacRequest = (id: string) => removeRow('vacation_requests', id)

/* ---- Prospectos / leads (CRM previo a Proyectos) ---- */
function mapProspect(r: any): Prospect {
  return {
    id: r.id, name: r.name ?? '', seller: r.seller ?? '',
    estado: (r.estado ?? 'Nuevo') as Prospect['estado'],
    resultado: (r.resultado ?? 'En espera') as Prospect['resultado'],
    ...(r.folio != null ? { folio: Number(r.folio) } : {}),
    ...(r.empresa ? { empresa: r.empresa } : {}),
    ...(r.email ? { email: r.email } : {}),
    ...(r.phone ? { phone: r.phone } : {}),
    ...(r.city ? { city: r.city } : {}),
    ...(r.entidad ? { entidad: r.entidad } : {}),
    ...(r.division ? { division: r.division } : {}),
    ...(r.fecha_asignacion ? { fechaAsignacion: r.fecha_asignacion } : {}),
    ...(r.ultimo_contacto ? { ultimoContacto: r.ultimo_contacto } : {}),
    ...(r.cotizacion ? { cotizacion: r.cotizacion } : {}),
    ...(r.cotizacion_path ? { cotizacionPath: r.cotizacion_path } : {}),
    ...((() => {
      const raw = typeof r.cotizaciones === 'string' ? (() => { try { return JSON.parse(r.cotizaciones) } catch { return [] } })() : r.cotizaciones
      return Array.isArray(raw) && raw.length
        ? { cotizaciones: raw.map((c: any) => ({ name: c.name ?? '', ...(c.path ? { path: c.path } : {}) })) }
        : {}
    })()),
    ...(r.costo != null ? { costo: Number(r.costo) } : {}),
    ...(r.sistema ? { sistema: r.sistema } : {}),
    ...(r.anuncio ? { anuncio: r.anuncio } : {}),
    ...(r.anuncio_codigo ? { anuncioCodigo: r.anuncio_codigo } : {}),
    ...(r.notas ? { notas: r.notas } : {}),
    ...((() => {
      // El JSONB puede llegar como arreglo (REST) o, en algunos casos de realtime, como texto.
      const raw = typeof r.comments === 'string' ? (() => { try { return JSON.parse(r.comments) } catch { return [] } })() : r.comments
      return Array.isArray(raw) && raw.length ? { comments: raw.map((c: any) => ({ id: String(c.id), author: c.author ?? '', authorName: c.authorName ?? '', text: c.text ?? '', at: c.at ?? '' })) } : {}
    })()),
    ...((() => {
      const raw = typeof r.evaluacion === 'string' ? (() => { try { return JSON.parse(r.evaluacion) } catch { return null } })() : r.evaluacion
      if (!raw || typeof raw !== 'object') return {}
      return { evaluacion: {
        necesidad: Number(raw.necesidad ?? 0), autoridad: Number(raw.autoridad ?? 0),
        informacion: Number(raw.informacion ?? 0), urgencia: Number(raw.urgencia ?? 0),
        presupuesto: Number(raw.presupuesto ?? 0),
        ...(raw.at ? { at: raw.at } : {}), ...(raw.by ? { by: raw.by } : {}), ...(raw.byName ? { byName: raw.byName } : {}),
      } }
    })()),
    ...(r.converted_project_id ? { convertedProjectId: r.converted_project_id } : {}),
    createdAt: r.created_at, ...(r.updated ? { updated: r.updated } : {}),
  }
}
function prospectRow(p: Prospect): Record<string, unknown> {
  // OJO: `folio` NO se manda. Lo asigna la base al crear (trigger de step47) y, al no
  // ir en el upsert, una edición nunca lo pisa.
  return {
    id: p.id, name: p.name, seller: p.seller, estado: p.estado, resultado: p.resultado,
    empresa: p.empresa ?? null, email: p.email ?? null, phone: p.phone ?? null, city: p.city ?? null,
    entidad: p.entidad ?? null,
    division: p.division ?? null,
    fecha_asignacion: orNull(p.fechaAsignacion), ultimo_contacto: orNull(p.ultimoContacto),
    cotizacion: p.cotizacion ?? null, cotizacion_path: p.cotizacionPath ?? null,
    cotizaciones: p.cotizaciones ?? [],
    costo: p.costo ?? null, sistema: p.sistema ?? null, anuncio: p.anuncio ?? null, anuncio_codigo: p.anuncioCodigo ?? null, notas: p.notas ?? null,
    comments: p.comments ?? [], evaluacion: p.evaluacion ?? null,
    converted_project_id: p.convertedProjectId ?? null, created_at: p.createdAt, updated: p.updated ?? null,
  }
}
export async function fetchProspects(): Promise<Prospect[]> {
  const data = await selectAll('prospects', { column: 'created_at', ascending: false })
  return (data ?? []).map(mapProspect)
}
export const saveProspect = (p: Prospect) => upsert('prospects', prospectRow(p))
export const deleteProspect = (id: string) => removeRow('prospects', id)

/* ---- Configuración global (clave/valor) — p. ej. saldo bancario ---- */
export async function fetchSettings(): Promise<AppSettings> {
  const data = await selectAll('app_settings', undefined, 'key')
  const map = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]))
  const wh = map['wh_days'] as Partial<Record<'S' | 'M' | 'L', unknown>> | undefined
  return {
    bankBalance: Number(map['bank_balance'] ?? 0),
    whDays: {
      S: Number(wh?.S ?? WAREHOUSE_DAYS_DEFAULT.S),
      M: Number(wh?.M ?? WAREHOUSE_DAYS_DEFAULT.M),
      L: Number(wh?.L ?? WAREHOUSE_DAYS_DEFAULT.L),
    },
    salesGoals: Object.fromEntries(Object.entries((map['sales_goals'] as Record<string, unknown>) ?? {}).map(([k, v]) => [k, Number(v)])),
    salesGoalsPersonal: Object.fromEntries(
      Object.entries((map['sales_goals_personal'] as Record<string, Record<string, unknown>>) ?? {}).map(([ym, bySeller]) => [
        ym,
        Object.fromEntries(Object.entries(bySeller ?? {}).map(([sid, v]) => [sid, v == null ? null : Number(v)])),
      ])),
  }
}
export const saveSetting = (key: string, value: unknown) =>
  upsert('app_settings', { key, value, updated_at: new Date().toISOString() })

/* ---- Actividad ---- */
function mapActivity(r: any): Activity {
  return { id: r.id, t: r.t, icon: r.icon, who: r.who, txt: r.txt, tgt: r.tgt ?? '', kind: r.kind }
}
export async function fetchActivity(): Promise<Activity[]> {
  const { data, error } = await supabase.from('activity').select('*').order('t', { ascending: false }).limit(40)
  if (error) throw error
  return (data ?? []).map(mapActivity)
}
export const saveActivity = (a: Activity) =>
  upsert('activity', { id: a.id, t: a.t, icon: a.icon, who: a.who, txt: a.txt, tgt: orNull(a.tgt), kind: a.kind })

/* ---- Notificaciones (dirigidas a un usuario; RLS las acota al destinatario) ---- */
function mapNotification(r: any): Notification {
  return {
    id: r.id,
    userId: r.user_id,
    kind: r.kind,
    title: r.title ?? '',
    body: r.body ?? '',
    read: !!r.read,
    createdAt: r.created_at,
    ...(r.project_id ? { projectId: r.project_id } : {}),
    ...(r.internal_payment_id ? { internalPaymentId: r.internal_payment_id } : {}),
    ...(r.actor_name ? { actorName: r.actor_name } : {}),
  }
}
/** Trae las notificaciones del usuario en sesión (RLS filtra por destinatario). */
export async function fetchNotifications(): Promise<Notification[]> {
  const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)
  if (error) throw error
  return (data ?? []).map(mapNotification)
}
/** Crea una notificación (para OTRO usuario). Usa INSERT puro y `return=minimal`
 *  (sin .select()): con `upsert` el ON CONFLICT DO UPDATE haría que el RLS evalúe
 *  la política de UPDATE sobre una fila ajena → 42501. El INSERT solo evalúa la
 *  política de INSERT (with check true). Los ids ya son únicos, no hay upsert que valga. */
export async function saveNotification(n: Notification): Promise<void> {
  const { error } = await supabase.from('notifications').insert({
    id: n.id, user_id: n.userId, kind: n.kind, title: n.title, body: n.body,
    read: n.read, created_at: n.createdAt, project_id: n.projectId ?? null,
    internal_payment_id: n.internalPaymentId ?? null, actor_name: n.actorName ?? null,
  })
  if (error) throw error
}
/** Marca una notificación como leída. */
export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id)
  if (error) throw error
}
/** Suscripción EN VIVO (Realtime/WebSocket) a las notificaciones de un usuario.
 *  Recibe INSERT/UPDATE de la tabla acotados al destinatario (el RLS también aplica)
 *  y llama onChange con la notificación mapeada. Devuelve una función para desuscribir.
 *  Requiere que la tabla `notifications` esté habilitada en la publicación
 *  `supabase_realtime` (Database → Replication en el panel). */
export function subscribeToNotifications(userId: string, onChange: (n: Notification) => void): () => void {
  const channel = supabase
    .channel(`notifications:${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => {
        const row = payload.new as Record<string, unknown> | null
        if (row && Object.keys(row).length) onChange(mapNotification(row))
      },
    )
    .subscribe()
  return () => { void supabase.removeChannel(channel) }
}

/** Marca como leídas todas las notificaciones del usuario en sesión. */
export async function markAllNotificationsRead(): Promise<void> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return
  const { error } = await supabase.from('notifications').update({ read: true }).eq('user_id', auth.user.id).eq('read', false)
  if (error) throw error
}

/* ============================================================
   REALTIME — sincronización en vivo de las tablas operativas
   ============================================================ */

/** Un cambio en vivo de datos: fila ya mapeada (upsert) o id (delete). */
export type DataChange =
  | { table: string; type: 'upsert'; row: any }
  | { table: string; type: 'delete'; id: string }

// Tabla (Postgres) → función que mapea su fila al tipo del front.
const REALTIME_MAP: Record<string, (r: any) => any> = {
  projects: mapProject,
  orders: mapOrder,
  payments: mapPayment,
  client_payments: mapClientPayment,
  commissions: mapCommission,
  clients: mapClient,
  suppliers: mapSupplier,
  sellers: mapSeller,
  remisiones: mapRemision,
  internal_payments: mapInternalPayment,
  movement_lists: mapMovementList,
  movements: mapMovement,
  campaigns: mapCampaign,
  material_requests: mapMaterialRequest,
  bank_transactions: mapBankTx,
  cfdi_docs: mapCfdi,
  prospects: mapProspect,
  agenda_events: mapAgendaEvent,
  warehouse_queue: mapWarehouseItem,
  inventory_families: mapInvFamily,
  inventory_items: mapInvItem,
  inventory_moves: mapInvMove,
  inventory_kits: mapInvKit,
  employees: mapEmployee,
  vacation_entitlements: mapVacEntitlement,
  vacation_requests: mapVacRequest,
}

/** Suscripción Realtime (WebSocket) a TODAS las tablas operativas. Por cada cambio
 *  llama onChange con la fila ya mapeada (upsert) o el id (delete). Requiere que las
 *  tablas estén en la publicación `supabase_realtime` (Database → Replication). */
export function subscribeToData(onChange: (c: DataChange) => void): () => void {
  const channel = supabase.channel('data-sync')
  for (const table of Object.keys(REALTIME_MAP)) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = (payload.old as any)?.id
          if (id != null) onChange({ table, type: 'delete', id: String(id) })
        } else {
          const r = payload.new as Record<string, unknown>
          if (r && Object.keys(r).length) onChange({ table, type: 'upsert', row: REALTIME_MAP[table](r) })
        }
      },
    )
  }
  channel.subscribe()
  return () => { void supabase.removeChannel(channel) }
}

/* ---- Clientes / Proveedores (escritura; lectura ya existe arriba) ---- */
export const saveClientRow = (c: Client) => upsert('clients', {
  id: c.id, name: c.name, city: c.city, contact: c.contact, phone: c.phone, email: c.email,
  since: orNull(c.since), razon_social: c.razonSocial ?? null, rfc: c.rfc ?? null,
  regimen_fiscal: c.regimenFiscal ?? null, cp: c.cp ?? null, uso_cfdi: c.usoCFDI ?? null,
  dias_credito: c.diasCredito ?? null, limite_credito: c.limiteCredito ?? null,
  metodo_pago: c.metodoPago ?? null, forma_pago: c.formaPago ?? null,
  pending: c.pending ?? false, requested_by: c.requestedBy ?? null,
})
export const deleteClient = (id: string) => removeRow('clients', id)
export const saveSupplierRow = (s: Supplier) => upsert('suppliers', {
  id: s.id, name: s.name, cat: s.cat, contact: s.contact, phone: s.phone, email: s.email, city: s.city,
  rating: s.rating, active: s.active, notes: s.notes, direccion: s.direccion ?? null,
  dias_credito: s.diasCredito ?? null, cuenta_banco: s.cuentaBanco ?? null, prefijo: s.prefijo ?? null,
  interno: s.interno ?? false,
})
export const deleteSupplier = (id: string) => removeRow('suppliers', id)

/* ---- Documentos (Supabase Storage, bucket privado "documentos") ---- */
const DOC_BUCKET = 'documentos'

/** Sube un archivo al bucket y devuelve su ruta (path) guardable. */
export async function uploadDoc(file: File, folder: string): Promise<string> {
  const safe = file.name.replace(/[^\w.\-]+/g, '_')
  const path = `${folder}/${Date.now()}_${safe}`
  const { error } = await supabase.storage.from(DOC_BUCKET).upload(path, file, { upsert: false })
  if (error) throw error
  return path
}

/** URL temporal firmada para ver/descargar un documento (por defecto 1 h).
 *  `download` = true o un nombre de archivo fuerza la descarga (Content-Disposition). */
export async function signedDocUrl(path: string, expiresSec = 3600, download?: boolean | string): Promise<string> {
  const opts = download ? { download } : undefined
  const { data, error } = await supabase.storage.from(DOC_BUCKET).createSignedUrl(path, expiresSec, opts)
  if (error) throw error
  return data.signedUrl
}

/** Borra un documento del bucket (best-effort). */
export async function deleteDoc(path: string): Promise<void> {
  const { error } = await supabase.storage.from(DOC_BUCKET).remove([path])
  if (error) throw error
}

/* ---- Carga inicial de TODO el estado (tras login) ---- */
export async function loadAll(): Promise<Partial<AppState>> {
  dataWarnings.length = 0
  const [clients, suppliers, users, sellers, projects, orders, payments, clientPayments, commissions, remisiones, internalPayments, movementLists, movements, campaigns, materialRequests, bankTxs, cfdiDocs, prospects, agendaEvents, warehouse, invFamilies, invItems, invMoves, invKits, invConsumedOrders, employees, vacationEntitlements, vacationRequests, settings, activity, notifications] =
    await Promise.all([
      fetchClients(), fetchSuppliers(), fetchUsers(), fetchSellers(), fetchProjects(),
      fetchOrders(), fetchPayments(), fetchClientPayments(), fetchCommissions(),
      fetchRemisiones(), fetchInternalPayments(), fetchMovementLists(), fetchMovements(), fetchCampaigns(), fetchMaterialRequests(), fetchBankTxs(), fetchCfdiDocs(), fetchProspects(), fetchAgendaEvents(), fetchWarehouse(),
      fetchInvFamilies(), fetchInvItems(), fetchInvMoves(), fetchInvKits(), fetchInvConsumedOrders(),
      fetchEmployees(), fetchVacEntitlements(), fetchVacRequests(),
      fetchSettings(), fetchActivity(), fetchNotifications(),
    ])
  // Los rechazados van aparte: `projects` solo trae los vivos (ver Project.rejected).
  return { clients, suppliers, users, sellers, projects: projects.filter(p => !p.rejected), rejectedProjects: projects.filter(p => p.rejected), orders, payments, clientPayments, commissions, remisiones, internalPayments, movementLists, movements, campaigns, materialRequests, bankTxs, cfdiDocs, prospects, agendaEvents, warehouse, invFamilies, invItems, invMoves, invKits, invConsumedOrders, employees, vacationEntitlements, vacationRequests, settings, activity, notifications, dataWarnings: [...dataWarnings] }
}
