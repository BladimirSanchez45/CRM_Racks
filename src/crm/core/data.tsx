// ============================================================
//  DATA — stages, seed data, helpers, in-memory store
// ============================================================
import * as React from 'react'
import type {
  Action,
  Activity,
  AppState,
  Client,
  ClientPayment,
  Commission,
  Notification,
  OcStatus,
  Order,
  PayStatus,
  Payment,
  Project,
  Role,
  Seller,
  Stage,
  StageId,
  StateAction,
  User,
  Supplier,
  Remision,
  InternalPayment,
  Movement,
  MovementList,
  Campaign, MaterialRequest,
  BankTransaction,
  CfdiDoc,
  Prospect,
  AgendaEvent,
  WarehouseItem, WarehouseStatus,
  WarehouseSize,
  InventoryFamily,
  InventoryItem,
  InventoryMove, InventoryKit,
  Employee,
  VacationEntitlement,
  VacationRequest,
} from './types'
import { WAREHOUSE_DAYS_DEFAULT, SALES_GOAL_DEFAULT } from './types'
import {
  fetchMyProfile, signOut, loadAll,
  touchActivity, clearActivity, inactivityExpired,
  saveProject, saveNewProject, deleteProject as apiDeleteProject,
  saveOrder, saveOrderEntrega, deleteOrder as apiDeleteOrder,
  savePayment, deletePayment as apiDeletePayment,
  saveClientPayment, deleteClientPayment as apiDeleteClientPayment,
  saveCommission, deleteCommission, saveClientRow, deleteClient as apiDeleteClient, saveSupplierRow, deleteSupplier as apiDeleteSupplier, saveSeller, deleteSeller as apiDeleteSeller,
  saveRemision, deleteRemision as apiDeleteRemision,
  saveInternalPayment, deleteInternalPayment as apiDeleteInternalPayment,
  saveMovementList, deleteMovementList as apiDeleteMovementList,
  saveMovement, deleteMovement as apiDeleteMovement,
  saveCampaign, deleteCampaign as apiDeleteCampaign,
  saveMaterialRequest, deleteMaterialRequest as apiDeleteMaterialRequest,
  saveBankTx, insertBankTxs, deleteBankTx as apiDeleteBankTx,
  saveCfdiDoc, deleteCfdiDoc as apiDeleteCfdiDoc, deleteDoc as apiDeleteDoc,
  saveAgendaEvent, deleteAgendaEvent as apiDeleteAgendaEvent,
  saveWarehouseItem, deleteWarehouseItem as apiDeleteWarehouseItem,
  saveInvFamily, deleteInvFamily as apiDeleteInvFamily,
  saveInvItem, saveInvItems, deleteInvItem as apiDeleteInvItem, saveInvMove, saveInvKit, deleteInvKit as apiDeleteInvKit,
  saveProspect, deleteProspect as apiDeleteProspect,
  saveEmployee, deleteEmployee as apiDeleteEmployee,
  saveVacEntitlement, deleteVacEntitlement as apiDeleteVacEntitlement, saveVacRequest,
  saveActivity, saveSetting,
  saveNotification, markNotificationRead, markAllNotificationsRead, subscribeToNotifications,
  subscribeToData,
} from './api'
import { supabase } from './supabase'

/* ---- Roles ---- */
export const ROLE_LABELS: Record<Role, string> = {
  superadmin: 'Super Admin',
  admin: 'Administrador',
  ventas: 'Ventas',
  logistica: 'Logística',
  almacen: 'Almacén',
  direccion: 'Dirección',
  ingenieria: 'Ingeniería',
  marketing: 'Marketing',
}
export const roleLabel = (role?: Role | null) => (role ? ROLE_LABELS[role] : '—')
/** Acceso a nivel administrador (panel admin, gestión de usuarios). */
export const isAdminRole = (role?: Role | null) => role === 'admin' || role === 'superadmin'
/** Solo el programador: cosas exclusivas como suplantar usuarios o asignar el rol superadmin. */
export const isSuperadmin = (role?: Role | null) => role === 'superadmin'
/** Rol Ventas: acceso restringido (solo sus proyectos/OC, sin pagos/cobranza/etc.). */
export const isVentasRole = (role?: Role | null) => role === 'ventas'
/** Rol Logística: ve todos los proyectos/OC + asignación, remisiones y pagos internos. */
export const isLogisticaRole = (role?: Role | null) => role === 'logistica'
/** Rol Dirección: acceso de solo lectura a proyectos, OC, pagos, cobranza y pagos internos. */
export const isDireccion = (role?: Role | null) => role === 'direccion'
/** Gerentes de ventas (por correo): administran la meta mensual y ven el desglose
 *  de ventas por vendedor (vista "Metas de venta"). Participan en la meta y en las
 *  gráficas como cualquier otro vendedor (ver sel.vendedoresMeta). */
export const SALES_MANAGER_EMAILS = ['jcastaneda@ccracksmexico.com']
export const isSalesManager = (u?: { email?: string } | null) =>
  !!u?.email && SALES_MANAGER_EMAILS.includes(u.email.toLowerCase())
/** Quién captura las metas de venta (del equipo y por persona):
 *  admin, superadmin, dirección y el gerente de ventas (Javier). */
export const canEditSalesGoals = (u?: { role?: Role; email?: string } | null) =>
  !!u && (isAdminRole(u.role) || isDireccion(u.role) || isSalesManager(u))
/** Quién ve IVA, total y utilidad por proyecto en el Excel de ventas: admin,
 *  superadmin y las personas de esta lista (por correo). Los demás descargan el
 *  mismo archivo sin esas columnas. */
export const UTILIDAD_EXCEL_EMAILS = ['drios@ccracksmexico.com']
export const canExportUtilidad = (u?: { role?: Role; email?: string } | null) =>
  !!u && (isAdminRole(u.role) || (!!u.email && UTILIDAD_EXCEL_EMAILS.includes(u.email.toLowerCase())))
/** Quién ve además la columna "Costos" (lo que se rebaja a la venta para llegar a la
 *  utilidad): solo admin/superadmin. Los autorizados por correo ven la utilidad como
 *  total, sin el desglose de costos. */
export const canExportCostos = (u?: { role?: Role } | null) => !!u && isAdminRole(u.role)
/** Quién AUTORIZA las órdenes de compra (vista "Autorizar OC"): las personas de esta
 *  lista (por correo) y el superadmin como respaldo. Toda OC que cree o modifique
 *  (monto/proveedor) alguien más queda pendiente hasta que uno de ellos la libere. */
export const OC_AUTHORIZER_EMAILS = ['jcastaneda@ccracksmexico.com']
export const canAuthorizeOC = (u?: { role?: Role | null; email?: string } | null) =>
  !!u && (isSuperadmin(u.role) || (!!u.email && OC_AUTHORIZER_EMAILS.includes(u.email.toLowerCase())))
/** ¿La OC está esperando autorización? */
export const ocPendingAuth = (o?: Pick<Order, 'authStatus'> | null) => o?.authStatus === 'pendiente'
type OcAuthFields = Pick<Order, 'authStatus' | 'authBy' | 'authAt' | 'authRequestedBy'>
/** Estado de autorización con el que QUEDA una OC al guardarla (lo usan SAVE_ORDER y el
 *  PDF, para que el documento salga con la marca correcta):
 *   · OC nueva → pendiente (autorizada de una vez si la crea el propio autorizador);
 *   · OC pendiente → sigue pendiente (solo la libera AUTHORIZE_ORDER);
 *   · OC autorizada a la que alguien más le cambia MONTO o PROVEEDOR → vuelve a pendiente;
 *   · cualquier otro cambio conserva lo que tenía. */
export function ocAuthAfterSave(state: AppState, incoming: { id?: string; amount: number; supplierId: string }): OcAuthFields {
  const me = state.currentUser
  const prev = incoming.id ? state.orders.find(o => o.id === incoming.id) : undefined
  const pending = (): OcAuthFields => ({ authStatus: 'pendiente', ...(me?.id ? { authRequestedBy: me.id } : {}) })
  if (!prev) {
    return canAuthorizeOC(me) ? { authStatus: 'autorizada', authBy: me?.name ?? '', authAt: nowISO() } : pending()
  }
  const keep: OcAuthFields = {
    ...(prev.authStatus ? { authStatus: prev.authStatus } : {}),
    ...(prev.authBy ? { authBy: prev.authBy } : {}),
    ...(prev.authAt ? { authAt: prev.authAt } : {}),
    ...(prev.authRequestedBy ? { authRequestedBy: prev.authRequestedBy } : {}),
  }
  if (ocPendingAuth(prev)) return keep
  const changed = Math.abs((prev.amount || 0) - (incoming.amount || 0)) > 0.005 || prev.supplierId !== incoming.supplierId
  return changed && !canAuthorizeOC(me) ? pending() : keep
}
/** Rol Ingeniería: por ahora SOLO ve proyectos (solo lectura). Se ampliará después. */
export const isIngenieria = (role?: Role | null) => role === 'ingenieria'
/** Rol Marketing: por ahora SOLO ve el módulo de Estadísticas por origen (solo lectura). */
export const isMarketing = (role?: Role | null) => role === 'marketing'
/** Quién, teniendo Prospectos en SOLO LECTURA, puede abrir la ficha completa de un
 *  prospecto al darle clic (teléfono, correo, cotizaciones, notas): Dirección y las
 *  personas de esta lista (por correo). El resto de Marketing solo ve la tabla. */
export const PROSPECT_DETAIL_EMAILS = ['drios@ccracksmexico.com']
export const canOpenProspectDetail = (u?: { role?: Role; email?: string } | null) =>
  !!u && (isDireccion(u.role) || (!!u.email && PROSPECT_DETAIL_EMAILS.includes(u.email.toLowerCase())))
/** Quién puede MODIFICAR prospectos ya registrados (datos, resultado, comentarios, calidad):
 *  todos menos Dirección y Marketing, más las personas de esta lista (por correo). */
export const PROSPECT_EDIT_EMAILS = ['drios@ccracksmexico.com']
export const canEditProspects = (u?: { role?: Role; email?: string } | null) =>
  canManageProspects(u) || (!!u?.email && PROSPECT_EDIT_EMAILS.includes(u.email.toLowerCase()))
/** Quién además los crea, los elimina y registra, liga o deshace su venta en Proyectos. */
export const canManageProspects = (u?: { role?: Role } | null) =>
  !!u && !isDireccion(u.role) && !isMarketing(u.role)

/* ---- Agenda compartida ----
   Una anotación con `participants` aparece en la agenda de todos ellos. El
   "hecho" es INDIVIDUAL: cada quien la cierra en su agenda (`doneBy`) y el
   `done` del registro solo se enciende cuando ya la atendieron todos. */
/** Todas las agendas en las que aparece la anotación: dueño + invitados. */
export const agendaViewers = (e: Pick<AgendaEvent, 'userId' | 'participants'>): string[] =>
  [e.userId, ...(e.participants ?? [])].filter(Boolean)
/** ¿La anotación le aparece a esta persona (como dueño o como invitado)? */
export const agendaIsFor = (e: Pick<AgendaEvent, 'userId' | 'participants'>, userId?: string) =>
  !!userId && agendaViewers(e).includes(userId)
/** ¿Ya está atendida PARA esta persona? En las personales es el `done` de siempre. */
export const agendaDoneFor = (e: Pick<AgendaEvent, 'userId' | 'participants' | 'done' | 'doneBy'>, userId?: string) =>
  e.participants?.length ? (e.doneBy ?? []).includes(userId ?? '') : e.done
/** ¿Puede EDITAR el importe de una comisión pendiente? Solo Dirección y Admin/Super Admin.
 *  (Dirección no marca pagos, pero sí ajusta el total a pagar.) */
export const canEditCommissionAmount = (role?: Role | null) => isAdminRole(role) || isDireccion(role)

/** PUESTOS (no roles) de Ventas con visibilidad TOTAL: aunque su rol sea "ventas",
 *  Gerente General y Gerente de Ventas ven los prospectos de todo el equipo. */
export const PUESTOS_VENTAS_GLOBAL = ['GERENTE GENERAL', 'GERENTE DE VENTAS']
/** Normaliza un puesto para compararlo: mayúsculas, sin acentos ni espacios de más. */
const normTitle = (t?: string) =>
  (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().replace(/\s+/g, ' ')
/** Folio legible de un prospecto: "PROS-0042" ('' si la base aún no se lo asigna). */
export const prospectFolio = (p?: { folio?: number } | null): string =>
  p?.folio ? `PROS-${String(p.folio).padStart(4, '0')}` : ''
/** ¿El usuario ve TODOS los prospectos (no solo los suyos)?
 *  - Roles distintos de "ventas" (admin, superadmin, dirección…): sí.
 *  - Rol "ventas": solo si su PUESTO es Gerente General o Gerente de Ventas. */
export const canSeeAllProspects = (u?: { role?: Role; title?: string } | null): boolean => {
  if (!u) return false
  if (u.role !== 'ventas') return true
  return PUESTOS_VENTAS_GLOBAL.includes(normTitle(u.title))
}

/** Etiquetas de los estatus de la cola de almacén (las comparten Almacén e Inventario). */
export const WAREHOUSE_STATUS_LABEL: Record<WarehouseStatus, string> = {
  pendiente: 'Por iniciar', proceso: 'En proceso', pausado: 'Pausado', espera: 'Pendiente', preparado: 'Listo', por_enviar: 'Por enviar', listo: 'Terminado',
}
/** ¿El trabajo ya está preparado en almacén y solo espera salir? ("Listo" o "Por enviar"):
 *  sigue en la cola pero ya no suma carga, y su material ya se ocupó. */
export const whPreparado = (s: WarehouseStatus) => s === 'preparado' || s === 'por_enviar'

/** Comisión bancaria sobre la lista de movimientos "por fuera" (total = subtotal × (1 + tasa)).
 *  Bajó de 5.3% a 4.5% el 2026-09-10: las listas con fecha anterior conservan el 5.3%. */
const COMISION_BANCARIA_CAMBIO = '2026-09-10'
export const comisionBancaria = (list: { date: string }) => ((list.date || '') >= COMISION_BANCARIA_CAMBIO ? 0.045 : 0.053)
/** Etiqueta para la UI ("4.5%"), derivada de la tasa para que no se desfasen. */
export const comisionBancariaLabel = (list: { date: string }) => `${+(comisionBancaria(list) * 100).toFixed(2)}%`
/** Totales de una lista de movimientos. Los eliminados por Dirección (borrado suave) no suman. */
export const listTotals = (list: { date: string }, movs: Movement[]) => {
  const subtotal = movs.filter(m => m.changedByDireccion !== 'removed').reduce((a, m) => a + (m.amount || 0), 0)
  const comision = subtotal * comisionBancaria(list)
  return { subtotal, comision, total: subtotal + comision }
}

/* ---- Umbrales de alarma del INVENTARIO ----
   Son fijos para todas las claves (no hay mínimo por clave): a partir de aquí
   la existencia se pinta en rojo o en naranja. Si algún día hacen falta
   mínimos distintos por material, este es el único lugar que hay que tocar. */
/** Existencia en ROJO: urge resurtir. */
export const INV_ROJO = 5
/** Existencia en NARANJA: ya hay que irla pidiendo. */
export const INV_NARANJA = 8

/** ¿El usuario puede RECHAZAR (eliminar con motivo) este proyecto?
 *  - Admin / Super Admin: siempre.
 *  - Ventas: solo el suyo y solo ANTES de confirmar la venta (etapa "registro").
 *  - Otros roles: no. */
export const canRejectProject = (user: User | null | undefined, p: Project) => {
  if (!user) return false
  if (isAdminRole(user.role)) return true
  if (user.role === 'ventas') return p.seller === user.id && p.stage === 'registro'
  return false
}
/** Personas (por correo) que pueden EDITAR los datos de cualquier proyecto aunque su rol
 *  no lo permita. David Ríos (Marketing) ve Proyectos con la vista de Logística y además
 *  corrige sus datos (origen, anuncio, prospecto de origen…). NO incluye rechazar/eliminar. */
export const PROJECT_EDIT_EMAILS = ['drios@ccracksmexico.com']
/** ¿El usuario puede EDITAR los datos de este proyecto? Los mismos que pueden rechazarlo
 *  (admin siempre; ventas el suyo en "registro") más las personas de PROJECT_EDIT_EMAILS. */
export const canEditProject = (user: User | null | undefined, p: Project) =>
  canRejectProject(user, p) || (!!user?.email && PROJECT_EDIT_EMAILS.includes(user.email.toLowerCase()))

/* ---- The 11 pipeline stages (exact, in order) ---- */
export const STAGES: Stage[] = [
  { id: 'registro',     n: 1, label: 'Registro de Venta',            short: 'Registro de Venta',     color: 'var(--st-1)', icon: 'flag',        hint: 'Captura inicial de datos de la venta' },
  { id: 'creacion',     n: 2, label: 'Creación del Proyecto',        short: 'Creación del Proyecto',     color: 'var(--st-2)', icon: 'docPlus',     hint: 'Admin captura la info del correo del vendedor' },
  { id: 'asignacion',   n: 3, label: 'Asignación de Proveedor / OC', short: 'Asign. / OC',  color: 'var(--st-3)', icon: 'handshake',   hint: 'Proveedor elegido, OC creada, anticipo pagado' },
  { id: 'compra',       n: 4, label: 'Creacion de orden de Compra', short: 'Orden de Compra',  color: 'var(--st-10)', icon: 'doc',   hint: 'Creacion de orden de Compra' },
  { id: 'fabricacion',  n: 5, label: 'En Fabricación',               short: 'Fabricación',  color: 'var(--st-4)', icon: 'factory',     hint: 'Fabricación en proceso, logística da seguimiento' },
  { id: 'entrega_est',  n: 6, label: 'Entrega por vencer',           short: 'Por Vencer',   color: 'var(--st-5)', icon: 'calendar',    hint: 'Faltan ≤5 días para la entrega y el cliente aún no paga el total' },
  { id: 'vencido',      n: 7, label: 'Entrega vencida',              short: 'Vencido',      color: 'var(--st-11)', icon: 'alert',      hint: 'La fecha de entrega ya pasó y el cliente aún no paga el total' },
  { id: 'pago',         n: 8, label: 'Pago Recibido',                short: 'Pago Recibido',color: 'var(--st-6)', icon: 'money',       hint: 'Cliente pagó completo, logística coordina envío' },
  { id: 'coordinacion', n: 9, label: 'Coordinación Envío/Instalación',short: 'Coordinación',color: 'var(--st-7)', icon: 'truck',      hint: 'Define proveedores de servicio, crea remisión' },
  { id: 'instalacion',  n: 10, label: 'Instalación en Curso',        short: 'Instalación',  color: 'var(--st-8)', icon: 'layers',      hint: 'Material en destino con instaladores' },
  { id: 'finalizado',   n: 11, label: 'Finalizado',                  short: 'Finalizado',   color: 'var(--st-9)', icon: 'check',       hint: 'Carta fin de obra firmada, proyecto cerrado' },
]
export const STAGE_MAP = Object.fromEntries(STAGES.map(s => [s.id, s])) as Record<StageId, Stage>
export const stageIndex = (id: StageId) => STAGES.findIndex(s => s.id === id)
/** Etapas a las que solo entra el sistema (según fecha ETA); los botones manuales de
 *  "Avanzar / Regresar" las saltan para no ofrecer "Avanzar a Vencido". */
export const AUTO_ONLY_STAGES: ReadonlySet<StageId> = new Set<StageId>(['vencido'])
/** Siguiente / anterior etapa para el avance MANUAL (salta las etapas automáticas). */
export const manualNextStage = (id: StageId): Stage | undefined => STAGES.slice(stageIndex(id) + 1).find(s => !AUTO_ONLY_STAGES.has(s.id))
export const manualPrevStage = (id: StageId): Stage | undefined => STAGES.slice(0, stageIndex(id)).reverse().find(s => !AUTO_ONLY_STAGES.has(s.id))

/* ---- Helpers ---- */
// Todos los montos se muestran con 2 decimales (nada se redondea a entero).
const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MXN2 = MXN
export const fmtMoney = (n?: number) => MXN.format(n || 0)
export const fmtMoney2 = (n?: number) => MXN2.format(n || 0)
/** Captura de montos: el estado guarda solo dígitos y el input los muestra como
 *  dinero ("$919,540"). `moneyDigits` limpia lo tecleado; `fmtMoneyInput` lo pinta. */
export const moneyDigits = (s: string) => s.replace(/[^0-9]/g, '')
export const fmtMoneyInput = (digits: string) => (digits ? '$' + Number(digits).toLocaleString('es-MX') : '')
export const fmtK = (n?: number | null) => {
  if (n == null) return '—'
  if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M'
  if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k'
  return '$' + n
}
/* ---- Catálogo de SISTEMAS (lo que se cotiza y se vende) ----
   Lista cerrada para que las estadísticas no se fragmenten por cómo se escribe.
   Los formularios ofrecen estas opciones más "Otro (Especificar)" (texto libre). */
export const SISTEMAS = [
  'Minirack estándar', 'Minirack especial', 'Selectivo', 'Entrepiso', 'Mezzanine', 'Cantilever',
  'Pushback', 'Dinámico', 'Drive In', 'Carton Flow', 'Estantería', 'Accesorios',
]
export const SISTEMA_OTRO = 'Otro (Especificar)'
/** Sin acentos, minúsculas, espacios colapsados: para comparar textos capturados a mano. */
const normTexto = (t?: string) =>
  (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')
/** Lleva un sistema escrito a mano al catálogo ("MINIRACK", "mezanine", "Mini Estándar"…).
 *  Devuelve '' si viene vacío y 'Otro' si no se reconoce. Cuando un texto mezcla
 *  varios sistemas ("Mini y Selectivo") gana el sistema mayor, en el orden de abajo. */
export const normalizeSistema = (raw?: string): string => {
  const t = normTexto(raw)
  if (!t) return ''
  const exacto = SISTEMAS.find(s => normTexto(s) === t)
  if (exacto) return exacto
  if (/select|selecit/.test(t)) return 'Selectivo'
  if (/mez+anin/.test(t)) return 'Mezzanine'
  if (/entrepiso/.test(t)) return 'Entrepiso'
  if (/drive/.test(t)) return 'Drive In'
  if (/cantilever/.test(t)) return 'Cantilever'
  if (/push/.test(t)) return 'Pushback'
  if (/dinamic/.test(t)) return 'Dinámico'
  if (/carton/.test(t)) return 'Carton Flow'
  if (/mini|miiracks|minirak/.test(t)) return /especial/.test(t) ? 'Minirack especial' : 'Minirack estándar'
  if (/accesorio/.test(t)) return 'Accesorios'
  return 'Otro'
}
/* ---- Catálogo de ORÍGENES (de dónde llegó el lead / la venta) ----
   Los cuatro anuncios más cinco orígenes que NO son anuncio ("Prospección" = el
   vendedor buscó al cliente, no llegó solo). Lista cerrada para
   que "Estadísticas por origen" no se fragmente por cómo se escribe. Los formularios
   (proyecto y prospecto) ofrecen estas opciones más "Otro (Especificar)". */
export const ORIGENES = [
  'Google ADS', 'CTC Ad Racks Industriales', 'CTC Ad Mezzanines', 'CTC Ad Minirack',
  'Cliente existente', 'Referido', 'Contacto directo', 'Prospección', 'Distribuidor',
]
export const ORIGEN_OTRO = 'Otro (Especificar)'
/** Anuncios individuales de las campañas CTC, por código (CCMR 101…). Solo aplican a la
 *  división CC Racks: al registrar un proyecto o prospecto de CC Racks con una de estas
 *  campañas como origen aparece un desplegable para decir de cuál anuncio llegó.
 *  Racks Tapatíos no tiene anuncios individuales. */
const codigosAnuncio = (prefijo: string, n: number) => Array.from({ length: n }, (_, i) => `${prefijo} ${101 + i}`)
export const ANUNCIOS_CTC: Record<string, string[]> = {
  'CTC Ad Minirack': codigosAnuncio('CCMR', 3),
  'CTC Ad Mezzanines': codigosAnuncio('CCMZ', 13),
  'CTC Ad Racks Industriales': codigosAnuncio('CCRI', 13),
}
/** Códigos de anuncio que se pueden elegir para una división y un origen; [] si no aplica. */
export const anunciosDe = (division?: string, origen?: string): string[] =>
  division === 'CC Racks' && origen ? (ANUNCIOS_CTC[origen] || []) : []
/** Lleva un origen escrito a mano al catálogo ("cliente viejito", "Llegó por llamada",
 *  "google adds"…). Devuelve '' si viene vacío o si el texto solo dice que NO hubo
 *  anuncio / no se sabe ("No viene de un anuncio", "No dice origen"), y 'Otro' si
 *  no se reconoce. El orden de las reglas importa: "Cliente viejito, no llegó de
 *  anuncio" es Cliente existente; "recomendación de otro cliente" es Referido. */
export const normalizeOrigen = (raw?: string): string => {
  const t = normTexto(raw)
  if (!t) return ''
  const exacto = ORIGENES.find(o => normTexto(o) === t)
  if (exacto) return exacto
  if (/ctc.*industrial/.test(t)) return 'CTC Ad Racks Industriales'
  if (/ctc.*mez/.test(t)) return 'CTC Ad Mezzanines'
  if (/ctc.*mini/.test(t)) return 'CTC Ad Minirack'
  // "WebAd" fue el nombre anterior de este origen (step44 lo renombra en la base).
  if (/web ?ad|google ad/.test(t)) return 'Google ADS'
  if (/referid|recomend/.test(t)) return 'Referido'
  if (/distribuidor|dsitribuidor/.test(t)) return 'Distribuidor'
  // Antes de la regla de "cliente": "prospección de clientes" es Prospección.
  if (/prospecc/.test(t)) return 'Prospección'
  if (/cliente|antiguo|recuperad|cartera|ya era prospecto/.test(t)) return 'Cliente existente'
  if (/direct|visit|llamada|whats|correo|sucursal|cedis|linea|contact/.test(t)) return 'Contacto directo'
  // Solo dice que no hubo anuncio, o pusieron el sistema en vez del origen: sin origen.
  if (/anuncio|sin origen|no dice origen|respond|^(mini|select|mez|busca select|desistal)/.test(t)) return ''
  return 'Otro'
}
/** División con la que se vende: cada proyecto y prospecto nuevo debe decir
 *  si corresponde a CC Racks o a Racks Tapatíos (obligatorio al registrar). */
export const DIVISIONES = ['CC Racks', 'Racks Tapatíos']
/** Estados de la república (entidades federativas), para el campo "Estado" de proyectos y prospectos. */
export const ESTADOS_MX = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua',
  'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero',
  'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla',
  'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas',
  'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
]
export const MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic']
export const MESES_L = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
export const fmtDate = (d?: string) => { if (!d) return '—'; const x = new Date(d + 'T00:00:00'); return `${String(x.getDate()).padStart(2,'0')} ${MESES[x.getMonth()]} ${x.getFullYear()}` }
export const fmtDateShort = (d?: string) => { if (!d) return '—'; const x = new Date(d + 'T00:00:00'); return `${String(x.getDate()).padStart(2,'0')}/${String(x.getMonth()+1).padStart(2,'0')}/${String(x.getFullYear()).slice(2)}` }
// "Hoy" real (medianoche local), para que los días/vencimientos usen la fecha actual.
export const TODAY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d })()
export const TODAY_ISO = `${TODAY.getFullYear()}-${String(TODAY.getMonth() + 1).padStart(2, '0')}-${String(TODAY.getDate()).padStart(2, '0')}`
export const daysBetween = (d?: string) => { if (!d) return null; const x = new Date(d + 'T00:00:00'); return Math.round((x.getTime() - TODAY.getTime()) / 86400000) }
/** Días de `a` a `b` (fechas ISO 'YYYY-MM-DD'); null si falta alguna. */
export const diasEntre = (a?: string, b?: string) => {
  if (!a || !b) return null
  const x = new Date(a.slice(0, 10) + 'T00:00:00'), y = new Date(b.slice(0, 10) + 'T00:00:00')
  return Math.round((y.getTime() - x.getTime()) / 86400000)
}
/** Fecha local 'YYYY-MM-DD' de un timestamp ISO (created_at). Se usa la hora local
 *  para que un alta de las 7 pm no caiga en el día siguiente por el cambio a UTC. */
export const fechaLocal = (ts?: string) => {
  if (!ts) return ''
  if (ts.length <= 10) return ts
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts.slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// Suma `days` días a una fecha ISO (o a hoy si no se da base) y devuelve ISO (YYYY-MM-DD).
export const addDays = (days: number, base?: string) => {
  const d = base ? new Date(base + 'T00:00:00') : new Date(TODAY)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const ago = (d: string) => {
  const x = new Date(d); const diff = Math.round((TODAY.getTime() - x.getTime()) / 86400000)
  if (diff <= 0) return 'hoy'
  if (diff === 1) return 'ayer'
  if (diff < 7) return `hace ${diff} días`
  if (diff < 30) return `hace ${Math.round(diff/7)} sem`
  return `hace ${Math.round(diff/30)} meses`
}
let _id = 1000
// Id ÚNICO entre sesiones. Antes era solo `${p}-${++_id}` con un contador que se
// reinicia en cada recarga; como guardamos con upsert (INSERT ... ON CONFLICT DO
// UPDATE), un id repetido SOBREESCRIBE un registro existente en vez de crear uno
// nuevo (data-loss silencioso). El timestamp en base36 lo hace único por sesión y
// el contador evita choques dentro del mismo milisegundo. Cabe en VARCHAR(20).
export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}${(++_id).toString(36)}`

/** Abreviación de estado a partir de la ciudad ("Monterrey, N.L." → "N.L."). */
const CITY_ABBR: Record<string, string> = {
  'Ciudad de México': 'CDMX',
  'Estado de México': 'Edo. Méx.',
}
export const cityAbbr = (city?: string) => {
  if (!city) return '—'
  if (city.includes(',')) return city.split(',').pop()!.trim()
  return CITY_ABBR[city.trim()] || city.trim()
}

/* ---- Document helpers ---- */
export const docOK = (name: string) => ({ name, ok: true })
export const docNo = () => ({ name: '', ok: false })

/** Llave de un documento SIMPLE del proyecto (excluye las listas: cotizaciones,
 *  excels, evidencia y órdenes de compra). */
export type DocKey = Exclude<keyof Project['docs'], 'cotizacion' | 'excel' | 'evidencia' | 'ordenCompra'>
/** Llave de un documento de LISTA del proyecto que captura el usuario (varios archivos). */
export type DocListKey = 'cotizacion' | 'excel'
/** Máximo de archivos por lista (cotizaciones PDF / excels) en un proyecto,
 *  igual que las cotizaciones de un prospecto. */
export const MAX_DOCS_LISTA = 3
/** Etiquetas de los documentos simples de un proyecto, en orden.
 *  (Cotizaciones, Excels, Órdenes de compra y Evidencia se manejan aparte como listas.) */
export const DOC_LABELS: { key: DocKey; label: string }[] = [
  { key: 'layout', label: 'Lay out' },
  { key: 'anticipo', label: 'Anticipo' },
  { key: 'finiquito', label: 'Finiquito' },
  { key: 'remision', label: 'Remisión de salida' },
  { key: 'cartaFin', label: 'Carta fin de obra' },
]

/** Conteo de documentos completos de un proyecto (de 7).
 *  Cotizaciones y órdenes de compra son listas: cuentan como "1 hecho" si hay
 *  al menos una. (El Excel es opcional y no cuenta.) */
export function docCount(p: Project) {
  const d = p.docs
  const simples = [d.layout, d.anticipo, d.finiquito, d.remision, d.cartaFin]
  const done = simples.filter(x => x.ok).length
    + ((d.cotizacion || []).some(x => x.ok) ? 1 : 0)
    + ((d.ordenCompra?.length ?? 0) > 0 ? 1 : 0)
  return { done, total: 7 }
}

/* ---- Catálogo de Régimen Fiscal (SAT) ---- */
export const REGIMEN_FISCAL: Record<string, string> = {
  '601': 'General de Ley Personas Morales',
  '603': 'Personas Morales con Fines no Lucrativos',
  '605': 'Sueldos y Salarios e Ingresos Asimilados a Salarios',
  '606': 'Arrendamiento',
  '607': 'Régimen de Enajenación o Adquisición de Bienes',
  '608': 'Demás ingresos',
  '610': 'Residentes en el Extranjero sin Establecimiento Permanente',
  '611': 'Ingresos por Dividendos (socios y accionistas)',
  '612': 'Personas Físicas con Actividades Empresariales y Profesionales',
  '614': 'Ingresos por intereses',
  '615': 'Régimen de los ingresos por obtención de premios',
  '616': 'Sin obligaciones fiscales',
  '620': 'Sociedades Cooperativas de Producción que difieren ingresos',
  '621': 'Incorporación Fiscal',
  '622': 'Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras',
  '623': 'Opcional para Grupos de Sociedades',
  '624': 'Coordinados',
  '625': 'Actividades Empresariales con ingresos vía Plataformas Tecnológicas',
  '626': 'Régimen Simplificado de Confianza (RESICO)',
}
/** Etiqueta legible de un régimen fiscal: "612 · Personas Físicas…". */
export const regimenLabel = (code?: string) =>
  !code ? '—' : REGIMEN_FISCAL[code] ? `${code} · ${REGIMEN_FISCAL[code]}` : code

// Datos mock eliminados: el estado se carga desde Supabase tras el login.

// ============================================================
//  STORE — context + reducer
// ============================================================
const initial: AppState = {
  projects: [], rejectedProjects: [], suppliers: [], orders: [], payments: [], clientPayments: [],
  clients: [], sellers: [], commissions: [], remisiones: [], internalPayments: [],
  movementLists: [], movements: [], campaigns: [], materialRequests: [], bankTxs: [], cfdiDocs: [], prospects: [], agendaEvents: [], warehouse: [],
  invFamilies: [], invItems: [], invMoves: [], invKits: [], invConsumedOrders: [],
  employees: [], vacationEntitlements: [], vacationRequests: [],
  settings: { bankBalance: 0, whDays: WAREHOUSE_DAYS_DEFAULT, salesGoals: {}, salesGoalsPersonal: {} },
  activity: [], notifications: [],
  users: [], currentUser: null,   // todo se carga desde Supabase tras el login
  dataWarnings: [],
}

/* Helpers de fecha/usuario para las acciones. */
const today = () => new Date().toISOString().slice(0, 10)
const nowISO = () => new Date().toISOString()
const curMonth = () => new Date().toISOString().slice(0, 7)
const whoName = (s: AppState) => s.currentUser?.name ?? 'Sistema'

/** Siguiente código de proyecto: PRY-<año actual>-### = el mayor del año + 1. Cuenta
 *  también los RECHAZADOS, para no proponer un número que ya se usó. Es solo la propuesta:
 *  la base tiene la última palabra (trigger de step51) y nunca repite un número. */
export const nextProjectCode = (state: Pick<AppState, 'projects' | 'rejectedProjects'>) => {
  const year = new Date().getFullYear()
  const re = new RegExp(`^PRY-${year}-(\\d+)$`)
  const max = [...state.projects, ...state.rejectedProjects].reduce((m, p) => {
    const mt = re.exec(p.code || '')
    return mt ? Math.max(m, parseInt(mt[1], 10)) : m
  }, 0)
  return `PRY-${year}-${String(max + 1).padStart(3, '0')}`
}

/** Construye las comisiones de un proyecto finalizado según el estado ACTUAL:
 *  - principal: el % del vendedor del proyecto sobre la base (utilidad sin IVA).
 *  - override: el % de cada persona con override > 0 que NO sea el vendedor.
 *  `paid` (beneficiario → importe YA PAGADO) preserva el estado "pagada" y congela ese
 *  importe: dinero entregado no se reescribe aunque cambie la utilidad.
 *  `manual` (beneficiario → importe fijado por Dirección/Admin) gana sobre la fórmula. */
function buildCommissions(s: AppState, proj: Project, paid?: Map<string, number>, manual?: Map<string, number>): Commission[] {
  // Base = utilidad sin IVA (subtotal de venta − subtotal de compras/gastos).
  const base = sel.projectComisionBase(s, proj)
  const month = curMonth()
  const seller = s.sellers.find(x => x.id === proj.seller)
  // Importe = el ajustado a mano si existe; si no, el ya pagado; si no, la fórmula.
  const amountFor = (id: string, calc: number) =>
    manual?.has(id) ? manual.get(id)! : paid?.has(id) ? paid.get(id)! : calc
  const list: Commission[] = [{
    id: uid('cm'), projectId: proj.id, seller: proj.seller,
    amount: amountFor(proj.seller, Math.round(base * (seller ? seller.rate : 0.04))),
    status: paid?.has(proj.seller) ? 'paid' : 'pending', month,
    ...(manual?.has(proj.seller) ? { manual: true } : {}),
  }]
  for (const v of s.sellers) {
    if (v.overrideRate && v.overrideRate > 0 && v.id !== proj.seller) {
      list.push({
        id: uid('cm'), projectId: proj.id, seller: v.id,
        amount: amountFor(v.id, Math.round(base * v.overrideRate)),
        status: paid?.has(v.id) ? 'paid' : 'pending', month,
        ...(manual?.has(v.id) ? { manual: true } : {}),
      })
    }
  }
  return list
}

/* ---- Orden de la cola de almacén ----------------------------------
   La posición es un número FRACCIONADO: para mover un proyecto se calcula
   el punto medio entre sus nuevos vecinos, así el cambio escribe UNA sola
   fila en vez de renumerar toda la cola. */
export const byWhPosition = (a: WarehouseItem, b: WarehouseItem) => a.position - b.position
/** Posición para encolar al final. */
const nextWhPosition = (s: AppState) =>
  s.warehouse.reduce((max, w) => Math.max(max, w.position), 0) + 1000
/** Posición que debe tener un renglón para quedar en el índice `idx` de `rest`
 *  (la lista ordenada SIN ese renglón). */
function positionAt(rest: WarehouseItem[], idx: number): number {
  const i = Math.max(0, Math.min(idx, rest.length))
  const prev = rest[i - 1]?.position
  const next = rest[i]?.position
  if (prev == null && next == null) return 1000
  if (prev == null) return next! - 1000
  if (next == null) return prev + 1000
  return (prev + next) / 2
}

/** Reparte un TOTAL entre varias comisiones, proporcional a su importe actual.
 *  El último renglón absorbe el redondeo para que la suma cuadre exacta. */
export function splitTotal(items: Commission[], total: number): number[] {
  const base = items.reduce((a, c) => a + c.amount, 0)
  let asignado = 0
  return items.map((c, i) => {
    const amount = i === items.length - 1
      ? total - asignado
      : Math.round(base > 0 ? total * (c.amount / base) : total / items.length)
    asignado += amount
    return amount
  })
}

/* Reducer PURO: solo aplica cambios al estado local. La persistencia en
   Supabase la maneja el wrapper `dispatch` de StoreProvider. */
function upsertBy<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [item, ...list]
}

function reducer(state: AppState, a: StateAction): AppState {
  switch (a.type) {
    case 'HYDRATE': return { ...state, ...a.data }
    case 'LOGIN': return { ...state, currentUser: a.user }
    case 'LOGOUT': return { ...state, currentUser: null }
    case 'UPSERT_PROJECT':
      // Un proyecto vive en UNA de las dos listas según esté rechazado o no (así un
      // rechazo o una restauración hechos por otra persona llegan bien por Realtime).
      return a.project.rejected
        ? { ...state, projects: state.projects.filter(p => p.id !== a.project.id), rejectedProjects: upsertBy(state.rejectedProjects, a.project) }
        : { ...state, projects: upsertBy(state.projects, a.project), rejectedProjects: state.rejectedProjects.filter(p => p.id !== a.project.id) }
    case 'REMOVE_PROJECT':
      return {
        ...state,
        projects: state.projects.filter(p => p.id !== a.id),
        rejectedProjects: state.rejectedProjects.filter(p => p.id !== a.id),
        clientPayments: state.clientPayments.filter(c => c.projectId !== a.id),
        // Los abonos del banco ligados a ese proyecto vuelven a "sin asignar" (la base hace SET NULL).
        bankTxs: state.bankTxs.map(t => (t.projectId === a.id ? { ...t, projectId: undefined, clientPaymentId: undefined, paymentCreated: false } : t)),
      }
    case 'UPSERT_ORDER': return { ...state, orders: upsertBy(state.orders, a.order) }
    case 'REMOVE_ORDER':
      // Sus abonos y su renglón de la cola de almacén se van con ella (la base hace CASCADE).
      return { ...state, orders: state.orders.filter(o => o.id !== a.id), payments: state.payments.filter(p => p.orderId !== a.id), warehouse: state.warehouse.filter(w => w.orderId !== a.id) }
    case 'UPSERT_PAYMENT': return { ...state, payments: upsertBy(state.payments, a.payment) }
    case 'REMOVE_PAYMENT': return { ...state, payments: state.payments.filter(p => p.id !== a.id) }
    case 'UPSERT_CLIENT_PAYMENT': return { ...state, clientPayments: upsertBy(state.clientPayments, a.payment) }
    case 'REMOVE_CLIENT_PAYMENT': return { ...state, clientPayments: state.clientPayments.filter(c => c.id !== a.id) }
    case 'UPSERT_COMMISSION': return { ...state, commissions: upsertBy(state.commissions, a.commission) }
    case 'REMOVE_COMMISSION': return { ...state, commissions: state.commissions.filter(c => c.id !== a.id) }
    case 'UPSERT_CLIENT': return { ...state, clients: upsertBy(state.clients, a.client) }
    case 'REMOVE_CLIENT': return { ...state, clients: state.clients.filter(c => c.id !== a.id) }
    case 'UPSERT_SUPPLIER': return { ...state, suppliers: upsertBy(state.suppliers, a.supplier) }
    case 'REMOVE_SUPPLIER': return { ...state, suppliers: state.suppliers.filter(s => s.id !== a.id) }
    case 'UPSERT_SELLER': return { ...state, sellers: upsertBy(state.sellers, a.seller) }
    case 'REMOVE_SELLER': return { ...state, sellers: state.sellers.filter(s => s.id !== a.id) }
    case 'UPSERT_REMISION': return { ...state, remisiones: upsertBy(state.remisiones, a.remision) }
    case 'REMOVE_REMISION': return { ...state, remisiones: state.remisiones.filter(r => r.id !== a.id) }
    case 'UPSERT_INTERNAL_PAYMENT': return { ...state, internalPayments: upsertBy(state.internalPayments, a.payment) }
    case 'REMOVE_INTERNAL_PAYMENT': return { ...state, internalPayments: state.internalPayments.filter(p => p.id !== a.id) }
    case 'UPSERT_MOVEMENT_LIST': return { ...state, movementLists: upsertBy(state.movementLists, a.list) }
    case 'REMOVE_MOVEMENT_LIST': return { ...state, movementLists: state.movementLists.filter(l => l.id !== a.id), movements: state.movements.filter(m => m.listId !== a.id) }
    case 'UPSERT_MOVEMENT': return { ...state, movements: upsertBy(state.movements, a.movement) }
    case 'REMOVE_MOVEMENT': return { ...state, movements: state.movements.filter(m => m.id !== a.id) }
    case 'UPSERT_CAMPAIGN': return { ...state, campaigns: upsertBy(state.campaigns, a.campaign) }
    case 'REMOVE_CAMPAIGN': return { ...state, campaigns: state.campaigns.filter(c => c.id !== a.id) }
    case 'UPSERT_MATERIAL_REQUEST': return { ...state, materialRequests: upsertBy(state.materialRequests, a.request) }
    case 'REMOVE_MATERIAL_REQUEST': return { ...state, materialRequests: state.materialRequests.filter(m => m.id !== a.id) }
    case 'UPSERT_BANK_TX': return { ...state, bankTxs: upsertBy(state.bankTxs, a.tx) }
    case 'UPSERT_BANK_TXS': {
      // Lote: se ignoran los que ya existan por hash (mismo criterio que la base).
      const seen = new Set(state.bankTxs.map(t => t.hash))
      const fresh = a.txs.filter(t => !seen.has(t.hash))
      return fresh.length ? { ...state, bankTxs: [...fresh, ...state.bankTxs] } : state
    }
    case 'REMOVE_BANK_TX':
      // Sus CFDI se van con él (la base hace CASCADE).
      return { ...state, bankTxs: state.bankTxs.filter(t => t.id !== a.id), cfdiDocs: state.cfdiDocs.filter(d => d.bankTxId !== a.id) }
    case 'UPSERT_CFDI_DOC': return { ...state, cfdiDocs: upsertBy(state.cfdiDocs, a.doc) }
    case 'REMOVE_CFDI_DOC': return { ...state, cfdiDocs: state.cfdiDocs.filter(d => d.id !== a.id) }
    case 'UPSERT_PROSPECT': return { ...state, prospects: upsertBy(state.prospects, a.prospect) }
    case 'REMOVE_PROSPECT': return { ...state, prospects: state.prospects.filter(p => p.id !== a.id) }
    case 'UPSERT_AGENDA_EVENT': return { ...state, agendaEvents: upsertBy(state.agendaEvents, a.event) }
    case 'REMOVE_AGENDA_EVENT': return { ...state, agendaEvents: state.agendaEvents.filter(e => e.id !== a.id) }
    case 'UPSERT_WAREHOUSE_ITEM': return { ...state, warehouse: upsertBy(state.warehouse, a.item) }
    case 'REMOVE_WAREHOUSE_ITEM': return { ...state, warehouse: state.warehouse.filter(w => w.id !== a.id) }
    case 'UPSERT_INV_FAMILY': return { ...state, invFamilies: upsertBy(state.invFamilies, a.family) }
    case 'REMOVE_INV_FAMILY':
      // Al quitar la familia se van sus claves (y sus movimientos quedan huérfanos, sin mostrarse).
      return { ...state, invFamilies: state.invFamilies.filter(f => f.id !== a.id), invItems: state.invItems.filter(i => i.familyId !== a.id) }
    case 'UPSERT_INV_ITEM': return { ...state, invItems: upsertBy(state.invItems, a.item) }
    case 'REMOVE_INV_ITEM': return { ...state, invItems: state.invItems.filter(i => i.id !== a.id) }
    case 'UPSERT_INV_MOVE': return { ...state, invMoves: upsertBy(state.invMoves, a.move) }
    case 'UPSERT_INV_KIT': return { ...state, invKits: upsertBy(state.invKits, a.kit) }
    case 'REMOVE_INV_KIT': return { ...state, invKits: state.invKits.filter(k => k.id !== a.id) }
    case 'ADD_INV_CONSUMED_ORDER': return state.invConsumedOrders.includes(a.id) ? state : { ...state, invConsumedOrders: [...state.invConsumedOrders, a.id] }
    case 'UPSERT_EMPLOYEE': return { ...state, employees: upsertBy(state.employees, a.employee) }
    case 'REMOVE_EMPLOYEE':
      // Sus paquetes y solicitudes se van con él (la base hace CASCADE).
      return {
        ...state,
        employees: state.employees.filter(e => e.id !== a.id),
        vacationEntitlements: state.vacationEntitlements.filter(v => v.employeeId !== a.id),
        vacationRequests: state.vacationRequests.filter(v => v.employeeId !== a.id),
      }
    case 'UPSERT_VACATION_ENTITLEMENT': return { ...state, vacationEntitlements: upsertBy(state.vacationEntitlements, a.entitlement) }
    case 'REMOVE_VACATION_ENTITLEMENT': return { ...state, vacationEntitlements: state.vacationEntitlements.filter(v => v.id !== a.id) }
    case 'UPSERT_VACATION_REQUEST': return { ...state, vacationRequests: upsertBy(state.vacationRequests, a.request) }
    case 'REMOVE_VACATION_REQUEST': return { ...state, vacationRequests: state.vacationRequests.filter(v => v.id !== a.id) }
    case 'SET_SETTINGS': return { ...state, settings: a.settings }
    case 'PUSH_ACTIVITY': return { ...state, activity: [a.activity, ...state.activity].slice(0, 40) }
    case 'UPSERT_NOTIFICATION': return { ...state, notifications: upsertBy(state.notifications, a.notification) }
    case 'MARK_ALL_NOTIFICATIONS_READ': return { ...state, notifications: state.notifications.map(n => n.read ? n : { ...n, read: true }) }
    default: return state
  }
}

export interface StoreValue {
  state: AppState
  dispatch: React.Dispatch<Action>
}

const StoreCtx = React.createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, rawDispatch] = React.useReducer(reducer, initial)
  const stateRef = React.useRef(state)
  stateRef.current = state

  // Recarga TODO desde la base (resync tras un error de guardado).
  const reloadAll = React.useCallback(() => {
    loadAll()
      .then(data => rawDispatch({ type: 'HYDRATE', data }))
      .catch(err => console.error('[supabase] Error recargando datos:', err))
  }, [])

  // Ejecuta las escrituras en Supabase; si fallan, avisa y re-sincroniza.
  const persist = React.useCallback((thunks: (() => Promise<void>)[]) => {
    Promise.all(thunks.map(t => t())).catch(err => {
      console.error('[supabase] Error guardando, re-sincronizando:', err)
      alert('No se pudo guardar el cambio en la base. Se recargarán los datos.')
      reloadAll()
    })
  }, [reloadAll])

  // Crea y persiste una notificación dirigida (best-effort) para cada destinatario.
  // NO se agrega al estado local: son para OTROS usuarios (RLS las acota a su dueño).
  const notify = React.useCallback((recipients: { id: string }[], fields: Omit<Notification, 'id' | 'userId' | 'read' | 'createdAt'>) => {
    for (const u of recipients) {
      const notification: Notification = { id: uid('nt'), userId: u.id, read: false, createdAt: nowISO(), ...fields }
      saveNotification(notification).catch(err => console.error('[notif] no se pudo crear la notificación', err))
    }
  }, [])

  // Aviso: PRIMER cobro "Cobrado" del proyecto (transición 0→1) → ya se puede emitir
  // la OC al proveedor. Avisa a los administradores (no se repite en cobros siguientes).
  // Lo usan tanto el cobro capturado a mano como la conciliación desde Bancos.
  const notifyFirstCobro = React.useCallback((st: AppState, full: ClientPayment) => {
    if (full.status !== 'Cobrado' || !full.projectId) return
    const hadCobradoBefore = st.clientPayments.some(c => c.id !== full.id && c.projectId === full.projectId && c.status === 'Cobrado')
    if (hadCobradoBefore) return
    const proj = st.projects.find(p => p.id === full.projectId)
    const admins = st.users.filter(u => isAdminRole(u.role) && u.active && u.id !== st.currentUser?.id)
    notify(admins, {
      kind: 'client_anticipo_paid',
      title: `Anticipo recibido: ${proj?.code ?? ''}`,
      body: `Ya entró el anticipo${proj ? ` de ${sel.clientName(st, proj.client)}` : ''}. Puedes emitir la orden de compra.`,
      projectId: full.projectId,
    })
  }, [notify])

  // Avisa al VENDEDOR del proyecto que cambió de etapa (movida manual o auto-avance).
  // Solo aplica si ese vendedor tiene usuario con login (los vendedores del catálogo sin
  // usuario comparten id con el usuario cuando lo tienen) y no es quien hizo el cambio.
  const notifySellerStage = React.useCallback((st: AppState, proj: Project, stage: StageId, actor?: string) => {
    const sellerUser = st.users.find(u => u.id === proj.seller && u.active)
    if (!sellerUser || sellerUser.id === st.currentUser?.id) return
    const stg = STAGE_MAP[stage]
    const cliente = sel.clientName(st, proj.client)
    notify([{ id: sellerUser.id }], {
      kind: 'project_stage_moved',
      title: `${proj.code} → ${stg.short}`,
      body: actor
        ? `${actor} movió tu proyecto ${proj.code}${cliente && cliente !== '—' ? ` (${cliente})` : ''} a la etapa "${stg.label}".`
        : `Tu proyecto ${proj.code}${cliente && cliente !== '—' ? ` (${cliente})` : ''} avanzó automáticamente a la etapa "${stg.label}".`,
      projectId: proj.id,
      ...(actor ? { actorName: actor } : {}),
    })
  }, [notify])

  // Reconciliación de un proyecto a partir de sus datos:
  //  1) Finiquito: "paid" si el cliente cubrió el total con IVA (bidireccional).
  //  2) Etapa: auto-avance SOLO hacia adelante y a partir de "creación"
  //     (registro→creación es confirmación manual).
  const reconcileProject = React.useCallback((ns: AppState, pid: string) => {
    const proj = ns.projects.find(p => p.id === pid)
    if (!proj) return
    // 1) Finiquito reflejo de la cobranza.
    const total = sel.projectTotalConIva(proj)
    const finiquito: PayStatus = total > 0 && sel.projectCobrado(ns, pid) >= total - 0.5 ? 'paid' : 'pending'
    // 2) Etapa.
    let stage = proj.stage
    if (stageIndex(proj.stage) >= stageIndex('creacion')) {
      const target = autoStageFor(ns, proj)
      if (target && stageIndex(target) > stageIndex(proj.stage)) stage = target
    }
    if (stage === proj.stage && finiquito === proj.finiquito) return    // nada que cambiar
    const updated: Project = { ...proj, stage, finiquito, updated: today() }
    rawDispatch({ type: 'UPSERT_PROJECT', project: updated })
    const thunks: (() => Promise<void>)[] = [() => saveProject(updated)]
    if (stage !== proj.stage) {                                          // hubo avance de etapa
      const stg = STAGE_MAP[stage]
      const activity: Activity = { id: uid('a'), t: nowISO(), icon: stg.icon, who: 'Sistema', txt: `avanzó automáticamente a ${stg.short}`, tgt: proj.code, kind: 'info' }
      rawDispatch({ type: 'PUSH_ACTIVITY', activity })
      thunks.push(() => saveActivity(activity))
      // Su vendedor se entera del cambio de etapa (avance automático).
      notifySellerStage(ns, proj, stage)
      // Notificaciones de hand-off según la etapa alcanzada (se disparan UNA vez, en la
      // transición; al siguiente reconcile la etapa ya coincide y no se repiten).
      const others = (pred: (r: Role) => boolean) => ns.users.filter(u => u.active && u.id !== ns.currentUser?.id && pred(u.role))
      if (stage === 'entrega_est') {
        // Por Vencer: ≤5 días para la entrega y el cliente aún no liquida → avisa a admins.
        const saldo = sel.projectSaldoCliente(ns, updated)
        notify(others(r => isAdminRole(r)), {
          kind: 'project_due_soon',
          title: `Por vencer: ${proj.code}`,
          body: `Entrega en ≤${ENTREGA_EST_DIAS_PREVIOS} días y el cliente aún debe ${fmtMoney(saldo)}.`,
          projectId: proj.id,
        })
      } else if (stage === 'vencido') {
        // Vencido: la fecha de entrega ya pasó y el cliente sigue sin liquidar → avisa a admins.
        const saldo = sel.projectSaldoCliente(ns, updated)
        const dias = -(daysBetween(proj.eta) ?? 0)
        notify(others(r => isAdminRole(r)), {
          kind: 'project_overdue',
          title: `Vencido: ${proj.code}`,
          body: `La entrega venció hace ${dias} día${dias === 1 ? '' : 's'} y el cliente aún debe ${fmtMoney(saldo)}.`,
          projectId: proj.id,
        })
      } else if (stage === 'pago') {
        // Pago Recibido: el cliente liquidó → avisa a logística para coordinar el envío.
        const logi = others(r => r === 'logistica')
        notify(logi.length ? logi : others(r => isAdminRole(r)), {
          kind: 'project_paid',
          title: `Liquidado: ${proj.code}`,
          body: `${sel.clientName(ns, proj.client)} pagó el total. Coordina el envío/instalación.`,
          projectId: proj.id,
        })
      }
    }
    persist(thunks)
  }, [persist, notify, notifySellerStage])

  // Encola una OC en ALMACÉN (una sola vez) y avisa a los usuarios con ese rol. Solo aplica
  // a proveedores marcados "sus OC las trabaja almacén" y a OC YA AUTORIZADAS: una OC
  // pendiente de autorización entra a la cola hasta que se libera (AUTHORIZE_ORDER).
  const queueOrderInWarehouse = React.useCallback((s: AppState, full: Order, thunks: (() => Promise<void>)[]) => {
    if (ocPendingAuth(full)) return
    if (!sel.supplier(s, full.supplierId)?.interno || s.warehouse.some(w => w.orderId === full.id)) return
    const proj = full.projectId ? s.projects.find(p => p.id === full.projectId) : undefined
    const item: WarehouseItem = {
      id: uid('wh'), orderId: full.id, position: nextWhPosition(s),
      status: 'pendiente', enteredAt: nowISO(),
    }
    rawDispatch({ type: 'UPSERT_WAREHOUSE_ITEM', item })
    thunks.push(() => saveWarehouseItem(item))
    const alm = s.users.filter(u => u.role === 'almacen' && u.active && u.id !== s.currentUser?.id)
    const prov = sel.supplier(s, full.supplierId)?.name
    notify(alm, {
      kind: 'warehouse_queued',
      title: `Nueva OC en la cola: ${full.number}`,
      body: `${prov ? `${prov} · ` : ''}${proj ? `${proj.code} · ${sel.clientName(s, proj.client)}` : 'Sin proyecto'}. Clasifícala y ponla en su prioridad.`,
      ...(proj ? { projectId: proj.id } : {}),
      ...(s.currentUser?.name ? { actorName: s.currentUser.name } : {}),
    })
  }, [notify])

  // dispatch PÚBLICO: aplica el cambio localmente (optimista) y lo persiste.
  const dispatch = React.useCallback((action: Action) => {
    const s = stateRef.current
    // Recalcula las comisiones de un proyecto según el estado actual (vendedor, utilidad,
    // overrides), preservando por beneficiario las PAGADAS (estado e importe: dinero ya
    // entregado no se reescribe) y los importes AJUSTADOS A MANO por Dirección/Admin.
    // `calcState` permite calcular con datos recién modificados (p. ej. la OC nueva).
    // `clearManual` (ids) descarta esos ajustes manuales y devuelve la fórmula.
    // Devuelve cuántas filas cambiaron realmente (las iguales no se reescriben).
    const regenCommissions = (proj: Project, thunks: (() => Promise<void>)[], calcState: AppState = s, clearManual?: Set<string>): number => {
      const existing = s.commissions.filter(c => c.projectId === proj.id)
      const paid = new Map(existing.filter(c => c.status === 'paid').map(c => [c.seller, c.amount]))
      const manual = new Map(existing.filter(c => c.manual && !clearManual?.has(c.id)).map(c => [c.seller, c.amount]))
      // Cada persona CONSERVA el id de su comisión: se actualiza en vez de borrarla e insertar
      // otra. `persist` corre las escrituras en paralelo y, con el índice único por proyecto +
      // persona (step33), el alta podía llegar antes que la baja: error en pantalla y, en el
      // peor caso, la comisión se perdía. Solo se borran las de personas que ya no aplican.
      const porPersona = new Map(existing.map(c => [c.seller, c]))
      const nuevas = buildCommissions(calcState, proj, paid, manual).map(cm => {
        const prev = porPersona.get(cm.seller)
        return prev ? { ...cm, id: prev.id } : cm
      })
      const vigentes = new Set(nuevas.map(cm => cm.id))
      let cambios = 0
      for (const old of existing) {
        if (vigentes.has(old.id)) continue
        rawDispatch({ type: 'REMOVE_COMMISSION', id: old.id })
        thunks.push(() => deleteCommission(old.id))
        cambios++
      }
      for (const cm of nuevas) {
        // Sin cambio real (mismo importe, estado y ajuste): no se reescribe. Así el
        // recálculo masivo del mes solo toca las filas que de verdad difieren.
        const prev = porPersona.get(cm.seller)
        if (prev && prev.amount === cm.amount && prev.status === cm.status && !!prev.manual === !!cm.manual) continue
        rawDispatch({ type: 'UPSERT_COMMISSION', commission: cm })
        thunks.push(() => saveCommission(cm))
        cambios++
      }
      return cambios
    }
    switch (action.type) {
      case 'HYDRATE': rawDispatch(action); return
      case 'LOGIN': rawDispatch(action); return
      case 'LOGOUT': rawDispatch(action); return

      case 'MOVE_STAGE': {
        const proj = s.projects.find(p => p.id === action.id); if (!proj) return
        // Reglas de avance: al AVANZAR a una etapa con requisitos, bloquea si faltan.
        if (stageIndex(action.stage) > stageIndex(proj.stage)) {
          const reason = stageBlockedReason(s, proj, action.stage)
          if (reason) { alert(reason); return }
        }
        const updated: Project = { ...proj, stage: action.stage, updated: today(), ...(action.stage === 'finalizado' ? { closedOn: today() } : {}) }
        rawDispatch({ type: 'UPSERT_PROJECT', project: updated })
        const thunks: (() => Promise<void>)[] = [() => saveProject(updated)]
        // Su vendedor se entera de que le movieron el proyecto de etapa.
        notifySellerStage(s, proj, action.stage, whoName(s))
        if (action.stage === 'finalizado') {
          // Regenera SIEMPRE al finalizar (no solo la primera vez): si el proyecto se
          // regresó de etapa y vuelve a finalizar, las comisiones renacen con la
          // utilidad ACTUAL. regenCommissions preserva pagadas y ajustes manuales.
          regenCommissions(updated, thunks)
        } else if (proj.stage === 'finalizado') {
          // Salió de "finalizado": sus comisiones PENDIENTES se retiran (no hay nada
          // que pagar de un proyecto que no ha terminado; renacen al refinalizar).
          // Las PAGADAS se conservan: son historial de dinero realmente entregado.
          for (const c of s.commissions.filter(c => c.projectId === proj.id && c.status === 'pending')) {
            rawDispatch({ type: 'REMOVE_COMMISSION', id: c.id })
            thunks.push(() => deleteCommission(c.id))
          }
        }
        const stg = STAGE_MAP[action.stage]
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: stg.icon, who: whoName(s), txt: `movió a ${stg.short}`, tgt: proj.code, kind: 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }

      case 'SAVE_PROJECT': {
        // Un proyecto rechazado no se edita por aquí (se restaura con RESTORE_REJECTED_PROJECT).
        if (action.project.id && s.rejectedProjects.some(p => p.id === action.project.id)) return
        const isNew = !action.project.id || !s.projects.some(p => p.id === action.project.id)
        const full: Project = isNew
          // El código se calcula AL GUARDAR (no al abrir el formulario): si mientras tanto
          // alguien más registró una venta, no se propone un número ya tomado.
          ? { ...(action.project as Project), id: action.project.id ?? uid('p'), code: nextProjectCode(s), created: action.project.created || today(), updated: today() }
          : { ...(action.project as Project), updated: today() }
        rawDispatch({ type: 'UPSERT_PROJECT', project: full })
        const thunks: (() => Promise<void>)[] = []
        if (isNew) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'flag', who: whoName(s), txt: 'registró nueva venta', tgt: full.code, kind: 'new' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          // La base valida el código (step51). Si asignó otro (el número propuesto ya se
          // había usado o lo ganó otra persona), se corrige en pantalla y la Actividad se
          // guarda ya con el código definitivo.
          thunks.push(async () => {
            const code = await saveNewProject(full)
            if (code !== full.code) {
              const cur = stateRef.current.projects.find(p => p.id === full.id)
              if (cur) rawDispatch({ type: 'UPSERT_PROJECT', project: { ...cur, code } })
              alert(`El código ${full.code} ya estaba ocupado: la venta quedó registrada como ${code}.`)
            }
            await saveActivity({ ...activity, tgt: code })
          })
          // Cuando un VENDEDOR registra una venta, avisa a los administradores para que
          // den seguimiento al proceso. Best-effort: NO va en el lote del proyecto, así
          // que si falla no rompe ni alerta el guardado (solo se loguea). No se agrega al
          // estado local porque son notificaciones para OTROS usuarios (RLS las acota).
          if (s.currentUser?.role === 'ventas') {
            const clientName = sel.clientName(s, full.client)
            const admins = s.users.filter(u => isAdminRole(u.role) && u.active && u.id !== s.currentUser!.id)
            for (const adminUser of admins) {
              const notification: Notification = {
                id: uid('nt'), userId: adminUser.id, kind: 'project_created',
                title: `Nueva venta: ${full.code}`,
                body: `${whoName(s)} registró una venta${clientName ? ` de ${clientName}` : ''}. Da seguimiento al proceso.`,
                read: false, createdAt: nowISO(), projectId: full.id, actorName: whoName(s),
              }
              saveNotification(notification).catch(err =>
                console.error('[notif] no se pudo crear la notificación para', adminUser.email, err))
            }
          }
        } else {
          thunks.push(() => saveProject(full))
          // Edición: si el proyecto está finalizado y cambió el vendedor o el subtotal de
          // venta (base de la utilidad), recalcula sus comisiones.
          const prev = s.projects.find(p => p.id === full.id)
          if (full.stage === 'finalizado' && prev &&
              (prev.seller !== full.seller || (prev.ventaSubtotal || 0) !== (full.ventaSubtotal || 0))) {
            regenCommissions(full, thunks)
          }
        }
        persist(thunks); return
      }
      case 'DELETE_PROJECT':
        rawDispatch({ type: 'REMOVE_PROJECT', id: action.id })
        persist([() => apiDeleteProject(action.id)]); return

      // Rechazar un proyecto: NO se borra, se MARCA como rechazado con su motivo (sale de
      // todas las pantallas y un admin puede restaurarlo). Queda rastro en Actividad y se
      // avisa a los admins y al vendedor dueño. El prospecto ligado vuelve a "En espera"
      // o, si el rechazado era un DUPLICADO, se religa al proyecto que se queda.
      // Sus OC vivas y sus cobros se resuelven AQUÍ MISMO (action.orders / action.cobros):
      // antes se quedaban apuntando a un proyecto borrado y seguían su camino solas.
      case 'REJECT_PROJECT': {
        const proj = s.projects.find(p => p.id === action.id); if (!proj) return
        const thunks: (() => Promise<void>)[] = []
        const pr = s.prospects.find(x => x.convertedProjectId === action.id)
        if (pr) {
          const upd: Prospect = action.prospecto === 'relink' && action.relinkTo
            ? { ...pr, convertedProjectId: action.relinkTo, updated: nowISO() }   // sigue Vendido, en el proyecto bueno
            : { ...pr, convertedProjectId: undefined, resultado: 'En espera', updated: nowISO() }
          rawDispatch({ type: 'UPSERT_PROSPECT', prospect: upd })
          thunks.push(() => saveProspect(upd))
        }

        // ---- Órdenes de compra vivas ----
        const destino = (id?: string) => (id && id !== proj.id ? s.projects.find(p => p.id === id) : undefined)
        let orders = s.orders
        const destinos = new Map<string, Project>()          // proyectos que reciben OC
        const resumenOC: string[] = []
        for (const o of s.orders.filter(x => x.projectId === proj.id && !x.cancelled)) {
          const d = action.orders?.find(x => x.id === o.id)
          const dest = d?.action === 'move' ? destino(d.to) : undefined
          if (dest) {
            // La descripción automática ("PRY-… · cliente") sigue al proyecto nuevo.
            const auto = !o.description.trim() || o.description.trim().startsWith(proj.code)
            const moved: Order = { ...o, projectId: dest.id, ...(auto ? { description: `${dest.code} · ${sel.clientName(s, dest.client)}` } : {}) }
            rawDispatch({ type: 'UPSERT_ORDER', order: moved })
            thunks.push(() => saveOrder(moved))
            orders = upsertBy(orders, moved)
            const base = destinos.get(dest.id) ?? dest
            destinos.set(dest.id, moved.supplierId && !base.suppliers.includes(moved.supplierId)
              ? { ...base, suppliers: [...base.suppliers, moved.supplierId], updated: today() } : base)
            resumenOC.push(`${o.number} → ${dest.code}`)
          } else if (d?.action === 'cancel') {
            const cancelled: Order = { ...o, cancelled: true }
            rawDispatch({ type: 'UPSERT_ORDER', order: cancelled })
            thunks.push(() => saveOrder(cancelled))
            orders = upsertBy(orders, cancelled)
            // Si seguía en la cola de almacén (sin terminar), sale de ella.
            for (const w of s.warehouse.filter(x => x.orderId === o.id && x.status !== 'listo')) {
              rawDispatch({ type: 'REMOVE_WAREHOUSE_ITEM', id: w.id })
              thunks.push(() => apiDeleteWarehouseItem(w.id))
            }
            resumenOC.push(`${o.number} cancelada`)
          } else {
            resumenOC.push(`${o.number} queda por reasignar`)
          }
        }
        for (const [id, dest] of destinos) {
          if (dest !== s.projects.find(p => p.id === id)) {
            rawDispatch({ type: 'UPSERT_PROJECT', project: dest })
            thunks.push(() => saveProject(dest))
          }
          // La compra ahora le cuenta al proyecto destino: si ya está finalizado, recalcula.
          if (dest.stage === 'finalizado') regenCommissions(dest, thunks, { ...s, orders })
        }

        // ---- Cobros del cliente ----
        const cobros = s.clientPayments.filter(c => c.projectId === proj.id)
        const destCobros = action.cobros?.action === 'move' ? destino(action.cobros.to) : undefined
        let resumenCobros = ''
        if (cobros.length && destCobros) {
          let n = s.clientPayments.filter(c => c.projectId === destCobros.id).reduce((m, c) => Math.max(m, c.n), 0)
          for (const c of [...cobros].sort((a, b) => a.n - b.n)) {
            const moved: ClientPayment = { ...c, projectId: destCobros.id, n: ++n }
            rawDispatch({ type: 'UPSERT_CLIENT_PAYMENT', payment: moved })
            thunks.push(() => saveClientPayment(moved))
            // El abono del banco del que salió (y sus CFDI) lo siguen.
            const tx = s.bankTxs.find(t => t.clientPaymentId === c.id)
            if (tx) {
              const movedTx: BankTransaction = { ...tx, projectId: destCobros.id }
              rawDispatch({ type: 'UPSERT_BANK_TX', tx: movedTx })
              thunks.push(() => saveBankTx(movedTx))
              for (const doc of s.cfdiDocs.filter(x => x.bankTxId === tx.id)) {
                const md: CfdiDoc = { ...doc, projectId: destCobros.id }
                rawDispatch({ type: 'UPSERT_CFDI_DOC', doc: md })
                thunks.push(() => saveCfdiDoc(md))
              }
            }
          }
          resumenCobros = `${cobros.length} cobro${cobros.length === 1 ? '' : 's'} → ${destCobros.code}`
        } else if (cobros.length && action.cobros?.action === 'delete') {
          for (const c of cobros) {
            rawDispatch({ type: 'REMOVE_CLIENT_PAYMENT', id: c.id })
            // Si venía de un abono del banco, ese abono vuelve a "sin asignar" (primero se
            // suelta el abono y luego se borra el cobro al que apuntaba).
            const tx = s.bankTxs.find(t => t.clientPaymentId === c.id)
            if (tx) {
              const freed: BankTransaction = { ...tx, projectId: undefined, clientPaymentId: undefined, paymentCreated: false }
              rawDispatch({ type: 'UPSERT_BANK_TX', tx: freed })
              const freedDocs = s.cfdiDocs.filter(x => x.bankTxId === tx.id && x.projectId).map(x => ({ ...x, projectId: undefined }))
              for (const doc of freedDocs) rawDispatch({ type: 'UPSERT_CFDI_DOC', doc })
              thunks.push(() => saveBankTx(freed).then(() => apiDeleteClientPayment(c.id)))
              for (const doc of freedDocs) thunks.push(() => saveCfdiDoc(doc))
            } else {
              thunks.push(() => apiDeleteClientPayment(c.id))
            }
          }
          resumenCobros = `${cobros.length} cobro${cobros.length === 1 ? '' : 's'} eliminado${cobros.length === 1 ? '' : 's'}`
        }

        // Comisiones PENDIENTES: un proyecto rechazado no tiene nada por pagar. Las pagadas
        // se conservan (dinero ya entregado); renacen si se restaura y se vuelve a finalizar.
        for (const c of s.commissions.filter(c => c.projectId === proj.id && c.status === 'pending')) {
          rawDispatch({ type: 'REMOVE_COMMISSION', id: c.id })
          thunks.push(() => deleteCommission(c.id))
        }

        // El vendedor dueño se entera del rechazo Y del motivo (salvo que él mismo rechace).
        const sellerUser = s.users.find(u => u.id === proj.seller && u.active)
        if (sellerUser && sellerUser.id !== s.currentUser?.id) {
          notify([{ id: sellerUser.id }], {
            kind: 'project_rejected',
            title: `Tu proyecto ${proj.code} fue rechazado`,
            body: `${whoName(s)} rechazó ${proj.code} (${sel.clientName(s, proj.client)}) · Motivo: ${action.reason}`,
          })
        }
        const extra = [...resumenOC, resumenCobros].filter(Boolean).join(' · ')
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'close', who: whoName(s), txt: `rechazó el proyecto · Motivo: ${action.reason}${extra ? ` · ${extra}` : ''}`, tgt: proj.code, kind: 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        notify(s.users.filter(u => isAdminRole(u.role) && u.active && u.id !== s.currentUser?.id), {
          kind: 'project_rejected',
          title: `Proyecto rechazado: ${proj.code}`,
          body: `${whoName(s)} lo rechazó · ${sel.clientName(s, proj.client)} · Motivo: ${action.reason}${extra ? ` · ${extra}` : ''}`,
        })
        const rejected: Project = { ...proj, updated: today(), rejected: { at: nowISO(), by: whoName(s), reason: action.reason } }
        rawDispatch({ type: 'UPSERT_PROJECT', project: rejected })   // pasa a rejectedProjects
        thunks.push(() => saveProject(rejected))
        persist(thunks); return
      }

      // Restaurar un proyecto rechazado: vuelve a Proyectos tal como estaba (misma etapa,
      // mismo código). Las OC que se dejaron ligadas vuelven a contarle. Solo admin.
      case 'RESTORE_REJECTED_PROJECT': {
        if (!isAdminRole(s.currentUser?.role)) return
        const rej = s.rejectedProjects.find(p => p.id === action.id); if (!rej) return
        const restored: Project = { ...rej, updated: today() }
        delete restored.rejected
        rawDispatch({ type: 'UPSERT_PROJECT', project: restored })
        const thunks: (() => Promise<void>)[] = [() => saveProject(restored)]
        if (restored.stage === 'finalizado') regenCommissions(restored, thunks)
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'collapse', who: whoName(s), txt: 'restauró el proyecto rechazado', tgt: restored.code, kind: 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }

      case 'SAVE_SUPPLIER': {
        const full: Supplier = { ...(action.supplier as Supplier), id: action.supplier.id ?? uid('s') }
        rawDispatch({ type: 'UPSERT_SUPPLIER', supplier: full })
        persist([() => saveSupplierRow(full)]); return
      }
      case 'TOGGLE_SUPPLIER': {
        const sup = s.suppliers.find(x => x.id === action.id); if (!sup) return
        const updated: Supplier = { ...sup, active: !sup.active }
        rawDispatch({ type: 'UPSERT_SUPPLIER', supplier: updated })
        persist([() => saveSupplierRow(updated)]); return
      }
      case 'DELETE_SUPPLIER':
        rawDispatch({ type: 'REMOVE_SUPPLIER', id: action.id })
        persist([() => apiDeleteSupplier(action.id)]); return

      case 'SET_ORDER_CONSUMO_MANUAL': {
        // Consumo resuelto fuera del sistema (descontado a mano o material que no pasa por
        // inventario): la OC deja de aparecer como pendiente SIN tocar el kardex.
        const o = s.orders.find(x => x.id === action.id)
        if (!o || !!o.consumoManual === action.manual) return
        const full: Order = { ...o, consumoManual: action.manual }
        rawDispatch({ type: 'UPSERT_ORDER', order: full })
        persist([() => saveOrder(full)]); return
      }
      // Fecha de entrega / comentario de una OC desde la vista "Fechas de entrega": UPDATE
      // parcial (no pasa por SAVE_ORDER, así no dispara almacén, comisiones ni reescribe la OC).
      case 'SET_ORDER_ENTREGA': {
        const o = s.orders.find(x => x.id === action.id); if (!o) return
        const next: Order = { ...o }
        if (action.deliveryDate !== undefined) { if (action.deliveryDate) next.deliveryDate = action.deliveryDate; else delete next.deliveryDate }
        if (action.deliveryNotes !== undefined) { const t = action.deliveryNotes.trim(); if (t) next.deliveryNotes = t; else delete next.deliveryNotes }
        rawDispatch({ type: 'UPSERT_ORDER', order: next })
        persist([() => saveOrderEntrega(action.id, { deliveryDate: action.deliveryDate, deliveryNotes: action.deliveryNotes })]); return
      }
      case 'SAVE_ORDER': {
        // La bandera de consumo a mano no la edita el formulario de la OC: se conserva la que ya tenía.
        const prevOrder = action.order.id ? s.orders.find(o => o.id === action.order.id) : undefined
        // La autorización NUNCA la decide el formulario: se calcula aquí (ocAuthAfterSave).
        const incoming = { ...(action.order as Order) }
        delete incoming.authStatus; delete incoming.authBy; delete incoming.authAt; delete incoming.authRequestedBy
        const full: Order = {
          ...incoming, id: action.order.id ?? uid('oc'),
          ...ocAuthAfterSave(s, action.order),
          ...((action.order.consumoManual ?? prevOrder?.consumoManual) ? { consumoManual: true } : {}),
          // El comentario de entrega tampoco lo edita el formulario (vista "Fechas de entrega"):
          // se conserva en pantalla; en la base no se toca porque no va en el upsert.
          ...((action.order.deliveryNotes ?? prevOrder?.deliveryNotes) ? { deliveryNotes: action.order.deliveryNotes ?? prevOrder?.deliveryNotes } : {}),
        }
        rawDispatch({ type: 'UPSERT_ORDER', order: full })
        const thunks: (() => Promise<void>)[] = [() => saveOrder(full)]
        // Si la OC pertenece a un proyecto FINALIZADO, recalcula sus comisiones (cambia la utilidad).
        const proj = full.projectId ? s.projects.find(p => p.id === full.projectId) : undefined
        if (proj && proj.stage === 'finalizado') {
          regenCommissions(proj, thunks, { ...s, orders: upsertBy(s.orders, full) })
        }
        // El proveedor de la OC queda ASIGNADO al proyecto. Antes solo pasaba por el camino
        // "Asignar proveedor → crear OC"; con "Nueva OC" eligiendo el proyecto, la OC se
        // guardaba pero el proyecto seguía apareciendo en "Sin asignar" (PRY-2026-193).
        if (proj && full.supplierId && !proj.suppliers.includes(full.supplierId)) {
          const withSupplier: Project = { ...proj, suppliers: [...proj.suppliers, full.supplierId], updated: today() }
          rawDispatch({ type: 'UPSERT_PROJECT', project: withSupplier })
          thunks.push(() => saveProject(withSupplier))
        }
        // Cada OC entra a la COLA DE ALMACÉN (sin talla): la unidad de trabajo de almacén
        // es la orden de compra, así que un proyecto con varias OC genera varios renglones.
        // Solo proveedores "internos" y solo OC ya autorizadas (ver queueOrderInWarehouse).
        queueOrderInWarehouse(s, full, thunks)
        // Quedó PENDIENTE en este guardado (OC nueva, o autorizada a la que le cambiaron
        // monto/proveedor) → se avisa a quien autoriza. Guardados posteriores no repiten.
        if (ocPendingAuth(full) && !ocPendingAuth(prevOrder)) {
          const autorizan = s.users.filter(u => u.active && u.id !== s.currentUser?.id && canAuthorizeOC(u) && !isSuperadmin(u.role))
          const prov = sel.supplier(s, full.supplierId)?.name
          notify(autorizan, {
            kind: 'oc_auth_requested',
            title: `OC por autorizar: ${full.number}`,
            body: `${prov ? `${prov} · ` : ''}${fmtMoney(full.amount)}${proj ? ` · ${proj.code}` : ''}.${prevOrder ? ' Se modificó el monto o el proveedor de una OC ya autorizada.' : ''} Revísala y autorízala.`,
            ...(proj ? { projectId: proj.id } : {}),
            ...(s.currentUser?.name ? { actorName: s.currentUser.name } : {}),
          })
        }
        persist(thunks); return
      }
      case 'AUTHORIZE_ORDER': {
        if (!canAuthorizeOC(s.currentUser)) return
        const o = s.orders.find(x => x.id === action.id)
        if (!o || !ocPendingAuth(o)) return
        // Una OC de un proyecto RECHAZADO no se libera: primero se reasigna o se cancela.
        if (sel.orderRejectedProject(s, o)) return
        const full: Order = {
          ...o, authStatus: 'autorizada', authBy: whoName(s), authAt: nowISO(),
          ...(action.filePath ? { file: action.file || o.file, filePath: action.filePath } : {}),
        }
        rawDispatch({ type: 'UPSERT_ORDER', order: full })
        const thunks: (() => Promise<void>)[] = [() => saveOrder(full)]
        // Ya liberada: ahora sí entra a la cola de almacén (si su proveedor aplica).
        queueOrderInWarehouse(s, full, thunks)
        const proj = full.projectId ? s.projects.find(p => p.id === full.projectId) : undefined
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'check', who: whoName(s), txt: `autorizó la orden de compra${proj ? ` (${proj.code})` : ''}`, tgt: full.number, kind: 'done' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        const solicitante = s.users.find(u => u.id === o.authRequestedBy && u.active && u.id !== s.currentUser?.id)
        if (solicitante) {
          notify([solicitante], {
            kind: 'oc_authorized',
            title: `OC autorizada: ${full.number}`,
            body: `${whoName(s)} autorizó la orden de compra ${full.number} (${fmtMoney(full.amount)})${proj ? ` de ${proj.code}` : ''}. Ya puedes enviarla al proveedor.`,
            ...(proj ? { projectId: proj.id } : {}),
            actorName: whoName(s),
          })
        }
        persist(thunks); return
      }
      case 'DELETE_ORDER': {
        const ord = s.orders.find(o => o.id === action.id)
        rawDispatch({ type: 'REMOVE_ORDER', id: action.id })
        const thunks: (() => Promise<void>)[] = [() => apiDeleteOrder(action.id)]
        const proj = ord?.projectId ? s.projects.find(p => p.id === ord.projectId) : undefined
        if (proj && proj.stage === 'finalizado') {
          regenCommissions(proj, thunks, { ...s, orders: s.orders.filter(o => o.id !== action.id) })
        }
        persist(thunks); return
      }

      case 'SAVE_PAYMENT': {
        // Una OC pendiente de autorización no admite abonos NUEVOS.
        if (!action.payment.id && ocPendingAuth(s.orders.find(o => o.id === action.payment.orderId))) return
        const full: Payment = { ...(action.payment as Payment), id: action.payment.id ?? uid('pg') }
        rawDispatch({ type: 'UPSERT_PAYMENT', payment: full })
        persist([() => savePayment(full)]); return
      }
      case 'DELETE_PAYMENT':
        rawDispatch({ type: 'REMOVE_PAYMENT', id: action.id })
        persist([() => apiDeletePayment(action.id)]); return

      case 'SAVE_CLIENT_PAYMENT': {
        const full: ClientPayment = { ...(action.payment as ClientPayment), id: action.payment.id ?? uid('cp') }
        rawDispatch({ type: 'UPSERT_CLIENT_PAYMENT', payment: full })
        notifyFirstCobro(s, full)
        persist([() => saveClientPayment(full)]); return
      }
      case 'DELETE_CLIENT_PAYMENT': {
        rawDispatch({ type: 'REMOVE_CLIENT_PAYMENT', id: action.id })
        const thunks: (() => Promise<void>)[] = [() => apiDeleteClientPayment(action.id)]
        // Si el cobro venía de un abono del banco, ese abono vuelve a "sin asignar".
        const linked = s.bankTxs.find(t => t.clientPaymentId === action.id)
        if (linked) {
          const freed: BankTransaction = { ...linked, projectId: undefined, clientPaymentId: undefined, paymentCreated: false }
          rawDispatch({ type: 'UPSERT_BANK_TX', tx: freed })
          thunks.push(() => saveBankTx(freed))
        }
        persist(thunks); return
      }

      case 'SAVE_CLIENT': {
        const existing = s.clients.find(c => c.id === action.client.id)
        const full: Client = {
          ...(action.client as Client),
          id: action.client.id ?? uid('c'),
          since: action.client.since ?? existing?.since ?? today(),
        }
        rawDispatch({ type: 'UPSERT_CLIENT', client: full })
        const thunks: (() => Promise<void>)[] = [() => saveClientRow(full)]
        // Alta con aprobación: si es un cliente NUEVO propuesto (pending) por alguien que no
        // es admin, avisa a los administradores para que lo aprueben o rechacen.
        if (full.pending && !existing && !isAdminRole(s.currentUser?.role)) {
          const admins = s.users.filter(u => isAdminRole(u.role) && u.active && u.id !== s.currentUser?.id)
          for (const adminUser of admins) {
            const notification: Notification = {
              id: uid('nt'), userId: adminUser.id, kind: 'client_pending',
              title: `Cliente por aprobar: ${full.name}`,
              body: `${whoName(s)} registró un cliente nuevo${full.rfc ? ` (RFC ${full.rfc})` : ''}. Revísalo y apruébalo o recházalo en Clientes.`,
              read: false, createdAt: nowISO(), actorName: whoName(s),
            }
            saveNotification(notification).catch(err =>
              console.error('[notif] no se pudo crear la notificación para', adminUser.email, err))
          }
        }
        persist(thunks); return
      }
      case 'DELETE_CLIENT':
        rawDispatch({ type: 'REMOVE_CLIENT', id: action.id })
        persist([() => apiDeleteClient(action.id)]); return

      case 'TOGGLE_COMMISSION': {
        const com = s.commissions.find(c => c.id === action.id); if (!com) return
        const updated: Commission = { ...com, status: com.status === 'paid' ? 'pending' : 'paid' }
        rawDispatch({ type: 'UPSERT_COMMISSION', commission: updated })
        persist([() => saveCommission(updated)]); return
      }
      case 'RECALC_COMMISSIONS': {
        const proj = s.projects.find(p => p.id === action.id)
        if (!proj || proj.stage !== 'finalizado') return
        const thunks: (() => Promise<void>)[] = []
        regenCommissions(proj, thunks)
        persist(thunks); return
      }
      // Admin: recalcula las comisiones de TODOS los proyectos finalizados cuyo cierre
      // (closedOn) cae en el mes 'YYYY-MM'. Repone filas perdidas y empareja importes;
      // respeta pagadas y ajustes manuales. Solo escribe las filas que cambian.
      case 'RECALC_COMMISSIONS_MONTH': {
        if (!isAdminRole(s.currentUser?.role)) return
        const projs = s.projects.filter(p => p.stage === 'finalizado' && (p.closedOn || '').slice(0, 7) === action.month)
        if (!projs.length) return
        const thunks: (() => Promise<void>)[] = []
        let cambios = 0
        for (const proj of projs) cambios += regenCommissions(proj, thunks)
        const [y, m] = action.month.split('-')
        const mesLabel = `${MESES_L[Number(m) - 1] ?? m} ${y}`
        const activity: Activity = {
          id: uid('a'), t: nowISO(), icon: 'commissions', who: whoName(s),
          txt: `recalculó las comisiones de ${mesLabel}`, tgt: `${projs.length} proyectos · ${cambios} cambios`, kind: 'money',
        }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }
      // Dirección/Admin fijan el total a pagar de las comisiones PENDIENTES de una persona.
      case 'SET_COMMISSIONS_TOTAL': {
        if (!canEditCommissionAmount(s.currentUser?.role)) return
        const items = action.ids
          .map(id => s.commissions.find(c => c.id === id))
          .filter((c): c is Commission => !!c && c.status === 'pending')
        if (!items.length) return
        const total = Math.max(0, Math.round(action.total))
        const thunks: (() => Promise<void>)[] = []
        const montos = splitTotal(items, total)
        items.forEach((c, i) => {
          const updated: Commission = { ...c, amount: montos[i], manual: true }
          rawDispatch({ type: 'UPSERT_COMMISSION', commission: updated })
          thunks.push(() => saveCommission(updated))
        })
        const quien = sel.seller(s, items[0].seller)?.name || s.users.find(u => u.id === items[0].seller)?.name || '—'
        const activity: Activity = {
          id: uid('a'), t: nowISO(), icon: 'commissions', who: whoName(s),
          txt: `ajustó la comisión de ${quien} a ${fmtMoney(total)}`, tgt: `${items.length} comisión${items.length !== 1 ? 'es' : ''}`, kind: 'money',
        }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }
      // Quita el ajuste manual: regenera por fórmula los proyectos involucrados.
      case 'CLEAR_COMMISSIONS_MANUAL': {
        if (!canEditCommissionAmount(s.currentUser?.role)) return
        const items = s.commissions.filter(c => action.ids.includes(c.id) && c.manual)
        if (!items.length) return
        const ids = new Set(items.map(c => c.id))
        const thunks: (() => Promise<void>)[] = []
        for (const pid of new Set(items.map(c => c.projectId))) {
          const proj = s.projects.find(p => p.id === pid)
          if (proj) regenCommissions(proj, thunks, s, ids)
        }
        persist(thunks); return
      }

      case 'SAVE_SELLER': {
        const full: Seller = { ...(action.seller as Seller), id: action.seller.id ?? uid('v') }
        rawDispatch({ type: 'UPSERT_SELLER', seller: full })
        persist([() => saveSeller(full)]); return
      }
      case 'DELETE_SELLER':
        rawDispatch({ type: 'REMOVE_SELLER', id: action.id })
        persist([() => apiDeleteSeller(action.id)]); return

      case 'SAVE_REMISION': {
        const isNew = !action.remision.id || !s.remisiones.some(r => r.id === action.remision.id)
        const full: Remision = {
          ...(action.remision as Remision),
          id: action.remision.id ?? uid('rm'),
          createdBy: action.remision.createdBy ?? s.currentUser?.id ?? '',
          createdAt: action.remision.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_REMISION', remision: full })
        const thunks: (() => Promise<void>)[] = [() => saveRemision(full)]
        if (isNew) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'truck', who: whoName(s), txt: `creó la remisión ${full.number}`, tgt: full.number, kind: 'work' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        persist(thunks); return
      }
      case 'DELETE_REMISION':
        rawDispatch({ type: 'REMOVE_REMISION', id: action.id })
        persist([() => apiDeleteRemision(action.id)]); return

      case 'SAVE_INTERNAL_PAYMENT': {
        const isNew = !action.payment.id || !s.internalPayments.some(p => p.id === action.payment.id)
        const full: InternalPayment = {
          ...(action.payment as InternalPayment),
          id: action.payment.id ?? uid('ip'),
          requestedBy: action.payment.requestedBy ?? s.currentUser?.id ?? '',
          createdAt: action.payment.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_INTERNAL_PAYMENT', payment: full })
        const thunks: (() => Promise<void>)[] = [() => saveInternalPayment(full)]
        if (isNew) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: `solicitó un pago interno (${full.category})`, tgt: full.concept, kind: 'money' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
          // Avisa a los administradores que hay un pago pendiente de aprobación.
          if (full.status === 'Pendiente') {
            const admins = s.users.filter(u => isAdminRole(u.role) && u.active && u.id !== s.currentUser?.id)
            for (const adminUser of admins) {
              const notification: Notification = {
                id: uid('nt'), userId: adminUser.id, kind: 'internal_payment_requested',
                title: `Pago interno por aprobar: ${full.concept}`,
                body: `${whoName(s)} solicitó un pago de ${fmtMoney(full.amount)} (${full.category}). Requiere tu aprobación.`,
                read: false, createdAt: nowISO(), internalPaymentId: full.id, actorName: whoName(s),
              }
              saveNotification(notification).catch(err =>
                console.error('[notif] no se pudo crear la notificación para', adminUser.email, err))
            }
          }
        }
        // Si está ligado a un proyecto FINALIZADO, recalcula comisiones (cambia la utilidad).
        const ipProj = full.projectId ? s.projects.find(p => p.id === full.projectId) : undefined
        if (ipProj && ipProj.stage === 'finalizado') {
          regenCommissions(ipProj, thunks, { ...s, internalPayments: upsertBy(s.internalPayments, full) })
        }
        persist(thunks); return
      }
      case 'DELETE_INTERNAL_PAYMENT': {
        const ip = s.internalPayments.find(p => p.id === action.id)
        rawDispatch({ type: 'REMOVE_INTERNAL_PAYMENT', id: action.id })
        const thunks: (() => Promise<void>)[] = [() => apiDeleteInternalPayment(action.id)]
        const proj = ip?.projectId ? s.projects.find(p => p.id === ip.projectId) : undefined
        if (proj && proj.stage === 'finalizado') {
          regenCommissions(proj, thunks, { ...s, internalPayments: s.internalPayments.filter(p => p.id !== action.id) })
        }
        persist(thunks); return
      }

      case 'DECIDE_INTERNAL_PAYMENT': {
        const ip = s.internalPayments.find(p => p.id === action.id); if (!ip) return
        const thunks: (() => Promise<void>)[] = []

        // ---- SIN FACTURA aprobado → se convierte en MOVIMIENTO de la lista del jueves ----
        // No sigue el flujo de programar/pagar: el gasto se descuenta cuando Dirección
        // autoriza la lista y se sube su comprobante (evita descontar doble).
        let sinFacturaExtra: Partial<InternalPayment> = {}
        if (action.approve && ip.sinFactura) {
          const thursday = nextPayThursday()
          // Lista en Borrador de ESE jueves; si no existe, se crea.
          let list = s.movementLists.find(l => l.status === 'Borrador' && l.date === thursday)
          if (!list) {
            const last = [...s.movementLists].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
            list = {
              id: uid('ml'), name: payListName(thursday), date: thursday,
              bankBalance: last?.bankBalance ?? s.settings.bankBalance ?? 0,
              status: 'Borrador', createdBy: s.currentUser?.id ?? '', createdAt: nowISO(),
            }
            rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list })
            const l = list
            thunks.push(() => saveMovementList(l))
          }
          const mv: Movement = {
            id: uid('mv'), listId: list.id, date: today(),
            description: ip.concept, amount: ip.amount,
            ...(ip.projectId ? { projectId: ip.projectId } : {}),
            status: 'Pendiente', createdBy: s.currentUser?.id ?? '', createdAt: nowISO(),
            internalPaymentId: ip.id,
          }
          rawDispatch({ type: 'UPSERT_MOVEMENT', movement: mv })
          thunks.push(() => saveMovement(mv))
          sinFacturaExtra = { movementId: mv.id, movementListId: list.id }
        }

        const updated: InternalPayment = {
          ...ip,
          status: action.approve ? (ip.sinFactura ? 'En movimientos' : 'Aprobado') : 'Rechazado',
          approvedBy: s.currentUser?.id ?? '',
          decidedAt: nowISO(),
          ...sinFacturaExtra,
          ...(action.approve ? {} : { rejectReason: action.reason ?? '' }),
        }
        rawDispatch({ type: 'UPSERT_INTERNAL_PAYMENT', payment: updated })
        thunks.push(() => saveInternalPayment(updated))
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: action.approve ? 'check' : 'close', who: whoName(s), txt: `${action.approve ? 'aprobó' : 'rechazó'} el pago interno`, tgt: ip.concept, kind: action.approve ? 'done' : 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        // Avisa al solicitante la decisión.
        if (ip.requestedBy && ip.requestedBy !== s.currentUser?.id) {
          const notification: Notification = {
            id: uid('nt'), userId: ip.requestedBy, kind: 'internal_payment_decided',
            title: `Pago interno ${action.approve ? 'aprobado' : 'rechazado'}: ${ip.concept}`,
            body: action.approve
              ? (ip.sinFactura
                ? `${whoName(s)} aprobó tu pago SIN FACTURA de ${fmtMoney(ip.amount)}. Entró a la lista de movimientos del jueves ${fmtDate(nextPayThursday())}; se paga cuando Dirección autorice la lista.`
                : `${whoName(s)} aprobó tu pago de ${fmtMoney(ip.amount)}. Ya puedes agendarlo.`)
              : `${whoName(s)} rechazó tu pago de ${fmtMoney(ip.amount)}.${action.reason ? ` Motivo: ${action.reason}` : ''}`,
            read: false, createdAt: nowISO(), internalPaymentId: ip.id, actorName: whoName(s),
          }
          saveNotification(notification).catch(err =>
            console.error('[notif] no se pudo crear la notificación de decisión', err))
        }
        // Un rechazo saca el gasto de la utilidad; si el proyecto está finalizado, recalcula comisiones.
        const decProj = ip.projectId ? s.projects.find(p => p.id === ip.projectId) : undefined
        if (decProj && decProj.stage === 'finalizado') {
          regenCommissions(decProj, thunks, { ...s, internalPayments: upsertBy(s.internalPayments, updated) })
        }
        persist(thunks); return
      }

      case 'SAVE_MOVEMENT_LIST': {
        const isNew = !action.list.id || !s.movementLists.some(l => l.id === action.list.id)
        const full: MovementList = {
          ...(action.list as MovementList),
          id: action.list.id ?? uid('ml'),
          createdBy: action.list.createdBy ?? s.currentUser?.id ?? '',
          createdAt: action.list.createdAt ?? nowISO(),
          status: action.list.status ?? 'Borrador',
        }
        rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: full })
        const thunks: (() => Promise<void>)[] = [() => saveMovementList(full)]
        if (isNew) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: 'creó una lista de movimientos', tgt: full.name, kind: 'money' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        persist(thunks); return
      }
      case 'DELETE_MOVEMENT_LIST': {
        const list = s.movementLists.find(l => l.id === action.id)
        const movs = s.movements.filter(m => m.listId === action.id)
        rawDispatch({ type: 'REMOVE_MOVEMENT_LIST', id: action.id })   // quita lista + sus movimientos del estado
        const thunks: (() => Promise<void>)[] = [
          ...movs.map(m => () => apiDeleteMovement(m.id)),
          () => apiDeleteMovementList(action.id),
        ]
        // Recalcula comisiones de proyectos finalizados que perdían un movimiento autorizado.
        const nextMovs = s.movements.filter(m => m.listId !== action.id)
        const finalProjects = new Map<string, Project>()
        for (const m of movs) {
          if (m.status !== 'Autorizado' || !m.projectId) continue
          const proj = s.projects.find(p => p.id === m.projectId)
          if (proj && proj.stage === 'finalizado') finalProjects.set(proj.id, proj)
        }
        for (const proj of finalProjects.values()) regenCommissions(proj, thunks, { ...s, movements: nextMovs })
        if (list) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'trash', who: whoName(s), txt: 'eliminó una lista de movimientos', tgt: list.name, kind: 'info' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        persist(thunks); return
      }
      case 'SUBMIT_MOVEMENT_LIST': {
        const list = s.movementLists.find(l => l.id === action.id); if (!list || list.status !== 'Borrador') return
        const updated: MovementList = { ...list, status: 'Pendiente', sentAt: nowISO() }
        rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: updated })
        const thunks: (() => Promise<void>)[] = [() => saveMovementList(updated)]
        const movs = s.movements.filter(m => m.listId === list.id && m.changedByDireccion !== 'removed')
        const { total } = listTotals(list, movs)
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: `envió la lista "${list.name}" a autorización`, tgt: fmtMoney(total), kind: 'money' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        // Avisa a Dirección que hay una lista por autorizar.
        const dir = s.users.filter(u => u.role === 'direccion' && u.active && u.id !== s.currentUser?.id)
        notify(dir, {
          kind: 'movements_submitted',
          title: `Lista por autorizar: ${list.name}`,
          body: `${whoName(s)} envió "${list.name}" con ${movs.length} movimientos por ${fmtMoney(total)} (incluye ${comisionBancariaLabel(list)}). Requiere tu autorización.`,
          movementListId: list.id, actorName: whoName(s),
        })
        persist(thunks); return
      }
      case 'DECIDE_MOVEMENT_LIST': {
        // Solo se decide una lista Pendiente: un segundo clic (o un enlace a una lista ya
        // decidida) no debe volver a notificar ni duplicar la actividad.
        const list = s.movementLists.find(l => l.id === action.id); if (!list || list.status !== 'Pendiente') return
        const updatedList: MovementList = {
          ...list,
          status: action.approve ? 'Autorizada' : 'Rechazada',
          authorizedBy: s.currentUser?.id ?? '', decidedAt: nowISO(),
          ...(action.approve ? {} : { rejectReason: action.reason ?? '' }),
        }
        rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: updatedList })
        const thunks: (() => Promise<void>)[] = [() => saveMovementList(updatedList)]
        // Todos sus movimientos PENDIENTES pasan a Autorizado/Rechazado (los ya decididos y los eliminados se respetan).
        for (const m of s.movements.filter(x => x.listId === list.id && x.status === 'Pendiente' && x.changedByDireccion !== 'removed')) {
          const um: Movement = { ...m, status: action.approve ? 'Autorizado' : 'Rechazado', authorizedBy: s.currentUser?.id ?? '', decidedAt: nowISO(), ...(action.approve ? {} : { rejectReason: action.reason ?? '' }) }
          rawDispatch({ type: 'UPSERT_MOVEMENT', movement: um })
          thunks.push(() => saveMovement(um))
        }
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: action.approve ? 'check' : 'close', who: whoName(s), txt: `${action.approve ? 'autorizó' : 'rechazó'} la lista "${list.name}"`, tgt: list.name, kind: action.approve ? 'done' : 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        if (list.createdBy && list.createdBy !== s.currentUser?.id) {
          notify([{ id: list.createdBy }], {
            kind: 'movement_decided',
            title: `Lista ${action.approve ? 'autorizada' : 'rechazada'}: ${list.name}`,
            body: action.approve
              ? `${whoName(s)} autorizó tu lista "${list.name}".`
              : `${whoName(s)} rechazó tu lista "${list.name}".${action.reason ? ` Motivo: ${action.reason}` : ''}`,
            movementListId: list.id, actorName: whoName(s),
          })
        }
        // Aquí NO se recalculan comisiones: la utilidad solo descuenta listas PAGADAS (con
        // comprobante) y una lista recién decidida aún no lo está (ver SET_LIST_COMPROBANTE).
        persist(thunks); return
      }
      case 'REOPEN_MOVEMENT_LIST': {
        // Revierte una lista Autorizada a Pendiente para poder seguir editándola; Dirección la vuelve a
        // autorizar. No aplica si ya está pagada (con comprobante): primero hay que quitarlo.
        const list = s.movementLists.find(l => l.id === action.id)
        if (!list || list.status !== 'Autorizada' || list.comprobantePath) return
        const reopened: MovementList = { ...list, status: 'Pendiente', authorizedBy: undefined, decidedAt: undefined }
        rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: reopened })
        const thunks: (() => Promise<void>)[] = [() => saveMovementList(reopened)]
        // Sus movimientos autorizados vuelven a Pendiente (los rechazados y los eliminados se respetan).
        for (const m of s.movements.filter(x => x.listId === list.id && x.status === 'Autorizado' && x.changedByDireccion !== 'removed')) {
          const um: Movement = { ...m, status: 'Pendiente', authorizedBy: undefined, decidedAt: undefined }
          rawDispatch({ type: 'UPSERT_MOVEMENT', movement: um })
          thunks.push(() => saveMovement(um))
        }
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'doc', who: whoName(s), txt: `revirtió la autorización de la lista "${list.name}"`, tgt: list.name, kind: 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        // Avisa a Dirección (debe volver a autorizarla) y al creador, excepto a quien la revirtió.
        const me = s.currentUser?.id
        const dest = s.users.filter(u => u.active && u.id !== me && (u.role === 'direccion' || u.id === list.createdBy))
        notify(dest, {
          kind: 'movement_changed',
          title: `Lista reabierta: ${list.name}`,
          body: `${whoName(s)} revirtió la autorización de "${list.name}". Vuelve a Pendiente y requiere autorizarse de nuevo.`,
          movementListId: list.id, actorName: whoName(s),
        })
        // Sin recálculo de comisiones: solo se revierten listas SIN comprobante, y esas nunca
        // descontaron utilidad (ver projectMovementsCost).
        persist(thunks); return
      }
      case 'SET_LIST_COMPROBANTE': {
        const list = s.movementLists.find(l => l.id === action.id); if (!list) return
        const updated: MovementList = { ...list, comprobante: action.comprobante || undefined, comprobantePath: action.comprobantePath || undefined }
        rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: updated })
        const thunks: (() => Promise<void>)[] = [() => saveMovementList(updated)]
        const subio = !!action.comprobantePath
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: subio ? 'check' : 'doc', who: whoName(s), txt: subio ? `marcó como pagada la lista "${list.name}"` : `quitó el comprobante de "${list.name}"`, tgt: list.name, kind: subio ? 'done' : 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        // Subir/quitar comprobante cambia si los movimientos descuentan utilidad: recalcula comisiones
        // de los proyectos FINALIZADOS ligados a los movimientos autorizados de esta lista.
        const nextLists = upsertBy(s.movementLists, updated)
        const finalProjects = new Map<string, Project>()
        for (const m of s.movements.filter(m => m.listId === list.id && m.status === 'Autorizado' && m.changedByDireccion !== 'removed' && m.projectId)) {
          const proj = s.projects.find(p => p.id === m.projectId)
          if (proj && proj.stage === 'finalizado') finalProjects.set(proj.id, proj)
        }
        for (const proj of finalProjects.values()) regenCommissions(proj, thunks, { ...s, movementLists: nextLists })
        persist(thunks); return
      }

      case 'SAVE_MOVEMENT': {
        const isNew = !action.movement.id || !s.movements.some(m => m.id === action.movement.id)
        const prev = action.movement.id ? s.movements.find(m => m.id === action.movement.id) : undefined
        const parent = s.movementLists.find(l => l.id === action.movement.listId)
        // Dirección interviniendo una lista ya enviada (Pendiente): marca su cambio.
        const dirReview = isDireccion(s.currentUser?.role) && parent?.status === 'Pendiente'
        // Restaurar un movimiento eliminado (borrado suave) llega SIN marca: la anterior se descarta
        // y el renglón vuelve a sumar, sea quien sea quien lo restaure.
        const restoring = prev?.changedByDireccion === 'removed' && !(action.movement as Movement).changedByDireccion
        const dirMark: Movement['changedByDireccion'] | undefined = restoring ? undefined : dirReview
          ? (isNew ? 'added' : (prev?.changedByDireccion === 'added' ? 'added' : 'edited'))
          : (action.movement as Movement).changedByDireccion
        const full: Movement = {
          ...(action.movement as Movement),
          id: action.movement.id ?? uid('mv'),
          createdBy: action.movement.createdBy ?? s.currentUser?.id ?? '',
          createdAt: action.movement.createdAt ?? nowISO(),
          status: action.movement.status ?? 'Pendiente',
          ...(dirMark ? { changedByDireccion: dirMark } : {}),
        }
        rawDispatch({ type: 'UPSERT_MOVEMENT', movement: full })
        const thunks: (() => Promise<void>)[] = [() => saveMovement(full)]
        if (isNew) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: 'registró un movimiento', tgt: full.description, kind: 'money' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        // Avisa al admin (creador de la lista) que Dirección modificó/agregó algo.
        if (dirReview && parent && parent.createdBy && parent.createdBy !== s.currentUser?.id) {
          notify([{ id: parent.createdBy }], {
            kind: 'movement_changed',
            title: `Dirección modificó tu lista: ${parent.name}`,
            body: `${whoName(s)} ${isNew ? 'agregó' : 'editó'} el movimiento "${full.description}" (${fmtMoney(full.amount)}).`,
            movementListId: parent.id, actorName: whoName(s),
          })
        }
        // Si liga a un proyecto FINALIZADO y ya está autorizado, recalcula comisiones (cambia la utilidad).
        const mvProj = full.projectId ? s.projects.find(p => p.id === full.projectId) : undefined
        if (mvProj && mvProj.stage === 'finalizado') {
          regenCommissions(mvProj, thunks, { ...s, movements: upsertBy(s.movements, full) })
        }
        persist(thunks); return
      }
      case 'DELETE_MOVEMENT': {
        const mv = s.movements.find(m => m.id === action.id); if (!mv) return
        const parent = s.movementLists.find(l => l.id === mv.listId)
        const dirReview = isDireccion(s.currentUser?.role) && parent?.status === 'Pendiente'
        const thunks: (() => Promise<void>)[] = []
        if (dirReview) {
          // BORRADO SUAVE: sigue visible (tachado), no suma; queda marcado como eliminado por Dirección.
          const soft: Movement = { ...mv, changedByDireccion: 'removed' }
          rawDispatch({ type: 'UPSERT_MOVEMENT', movement: soft })
          thunks.push(() => saveMovement(soft))
          if (parent && parent.createdBy && parent.createdBy !== s.currentUser?.id) {
            notify([{ id: parent.createdBy }], {
              kind: 'movement_changed',
              title: `Dirección modificó tu lista: ${parent.name}`,
              body: `${whoName(s)} eliminó el movimiento "${mv.description}" (${fmtMoney(mv.amount)}).`,
              movementListId: parent.id, actorName: whoName(s),
            })
          }
          const proj = mv.projectId ? s.projects.find(p => p.id === mv.projectId) : undefined
          if (proj && proj.stage === 'finalizado') {
            regenCommissions(proj, thunks, { ...s, movements: upsertBy(s.movements, soft) })
          }
          persist(thunks); return
        }
        // Borrado normal (admin en Borrador).
        rawDispatch({ type: 'REMOVE_MOVEMENT', id: action.id })
        thunks.push(() => apiDeleteMovement(action.id))
        const proj = mv.projectId ? s.projects.find(p => p.id === mv.projectId) : undefined
        if (proj && proj.stage === 'finalizado') {
          regenCommissions(proj, thunks, { ...s, movements: s.movements.filter(m => m.id !== action.id) })
        }
        persist(thunks); return
      }
      case 'DECIDE_MOVEMENT': {
        const mv = s.movements.find(m => m.id === action.id); if (!mv) return
        const updated: Movement = {
          ...mv,
          status: action.approve ? 'Autorizado' : 'Rechazado',
          authorizedBy: s.currentUser?.id ?? '',
          decidedAt: nowISO(),
          ...(action.approve ? {} : { rejectReason: action.reason ?? '' }),
        }
        rawDispatch({ type: 'UPSERT_MOVEMENT', movement: updated })
        const thunks: (() => Promise<void>)[] = [() => saveMovement(updated)]
        const next = upsertBy(s.movements, updated)
        // Recalcula el estatus de la lista padre: se resuelve cuando ya no quedan movimientos pendientes.
        const list = s.movementLists.find(l => l.id === mv.listId)
        if (list && list.status === 'Pendiente') {
          const mine = next.filter(m => m.listId === list.id && m.changedByDireccion !== 'removed')
          if (!mine.some(m => m.status === 'Pendiente')) {
            const resolved: MovementList = {
              ...list,
              status: mine.some(m => m.status === 'Autorizado') ? 'Autorizada' : 'Rechazada',
              authorizedBy: s.currentUser?.id ?? '', decidedAt: nowISO(),
            }
            rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: resolved })
            thunks.push(() => saveMovementList(resolved))
            if (list.createdBy && list.createdBy !== s.currentUser?.id) {
              notify([{ id: list.createdBy }], {
                kind: 'movement_decided',
                title: `Lista ${resolved.status === 'Autorizada' ? 'autorizada' : 'rechazada'}: ${list.name}`,
                body: `${whoName(s)} terminó de revisar tu lista "${list.name}".`,
                movementListId: list.id, actorName: whoName(s),
              })
            }
          }
        }
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: action.approve ? 'check' : 'close', who: whoName(s), txt: `${action.approve ? 'autorizó' : 'rechazó'} un movimiento`, tgt: mv.description, kind: action.approve ? 'done' : 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        // Al autorizar/rechazar un movimiento ligado a proyecto FINALIZADO, recalcula comisiones.
        const decProj = mv.projectId ? s.projects.find(p => p.id === mv.projectId) : undefined
        if (decProj && decProj.stage === 'finalizado') {
          regenCommissions(decProj, thunks, { ...s, movements: next })
        }
        persist(thunks); return
      }

      case 'SAVE_CAMPAIGN': {
        const isNew = !action.campaign.id || !s.campaigns.some(c => c.id === action.campaign.id)
        const full: Campaign = {
          ...(action.campaign as Campaign),
          id: action.campaign.id ?? uid('cmp'),
          createdBy: action.campaign.createdBy ?? s.currentUser?.id,
          createdAt: action.campaign.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_CAMPAIGN', campaign: full })
        const thunks: (() => Promise<void>)[] = [() => saveCampaign(full)]
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'trendUp', who: whoName(s), txt: `${isNew ? 'registró' : 'actualizó'} la campaña`, tgt: full.name, kind: 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }
      case 'DELETE_CAMPAIGN': {
        rawDispatch({ type: 'REMOVE_CAMPAIGN', id: action.id })
        persist([() => apiDeleteCampaign(action.id)]); return
      }

      /* ---- Pedidos de material ---- */
      case 'SAVE_MATERIAL_REQUEST': {
        const isNew = !action.request.id || !s.materialRequests.some(m => m.id === action.request.id)
        const full: MaterialRequest = {
          ...(action.request as MaterialRequest),
          id: action.request.id ?? uid('pm'),
          createdBy: action.request.createdBy ?? s.currentUser?.id,
          createdAt: action.request.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_MATERIAL_REQUEST', request: full })
        const thunks: (() => Promise<void>)[] = [() => saveMaterialRequest(full)]
        if (isNew) {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'pkg', who: whoName(s), txt: 'registró un pedido de material', tgt: full.supplier || full.items[0]?.description || '', kind: 'info' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        persist(thunks); return
      }
      case 'DELETE_MATERIAL_REQUEST': {
        rawDispatch({ type: 'REMOVE_MATERIAL_REQUEST', id: action.id })
        persist([() => apiDeleteMaterialRequest(action.id)]); return
      }

      /* ---- Bancos: estado de cuenta ---- */
      case 'IMPORT_BANK_TXS': {
        const seen = new Set(s.bankTxs.map(t => t.hash))
        const full: BankTransaction[] = action.txs
          .filter(t => !seen.has(t.hash))
          .map(t => ({ ...(t as BankTransaction), id: t.id ?? uid('btx'), importedBy: t.importedBy ?? s.currentUser?.id, importedAt: t.importedAt ?? nowISO() }))
        if (!full.length) return
        rawDispatch({ type: 'UPSERT_BANK_TXS', txs: full })
        const abonos = full.filter(t => t.kind === 'abono').length
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: `importó ${full.length} movimiento${full.length === 1 ? '' : 's'} del estado de cuenta (${abonos} abono${abonos === 1 ? '' : 's'})`, tgt: full[0].bank, kind: 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        persist([() => insertBankTxs(full), () => saveActivity(activity)]); return
      }
      case 'ASSIGN_BANK_TX': {
        const tx = s.bankTxs.find(t => t.id === action.id); if (!tx) return
        const proj = s.projects.find(p => p.id === action.projectId); if (!proj) return
        const method = `${tx.bank}${tx.bankFrom ? ' · ' + tx.bankFrom : ''}${tx.reference ? ' · ' + tx.reference : ''}`
        let cp: ClientPayment
        let created = false
        const existing = action.clientPaymentId ? s.clientPayments.find(c => c.id === action.clientPaymentId) : undefined
        if (existing) {
          // Liga un cobro ya capturado (normalmente "Programado"): toma fecha/importe reales del banco.
          cp = { ...existing, status: 'Cobrado', date: tx.date, amount: tx.amount, method, concept: action.concept || existing.concept }
        } else {
          const n = Math.max(0, ...s.clientPayments.filter(c => c.projectId === proj.id).map(c => c.n)) + 1
          cp = { id: uid('cp'), projectId: proj.id, n, date: tx.date, amount: tx.amount, concept: action.concept || 'Abono', method, status: 'Cobrado', comments: `Conciliado con estado de cuenta ${tx.bank}${tx.detail ? ` · "${tx.detail}"` : ''}` }
          created = true
        }
        // Si el abono ya estaba ligado a OTRO cobro creado desde él, ese cobro se borra (se sustituye).
        const prevCreated = tx.paymentCreated && tx.clientPaymentId && tx.clientPaymentId !== cp.id ? tx.clientPaymentId : undefined
        const updated: BankTransaction = { ...tx, projectId: proj.id, clientPaymentId: cp.id, paymentCreated: created, category: 'cliente' }
        if (prevCreated) rawDispatch({ type: 'REMOVE_CLIENT_PAYMENT', id: prevCreated })
        rawDispatch({ type: 'UPSERT_CLIENT_PAYMENT', payment: cp })
        rawDispatch({ type: 'UPSERT_BANK_TX', tx: updated })
        notifyFirstCobro(s, cp)
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: `concilió un abono de ${fmtMoney(tx.amount)} con`, tgt: proj.code, kind: 'done' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        // Los CFDI ya cargados al abono siguen al proyecto nuevo.
        const movedDocs = s.cfdiDocs.filter(d => d.bankTxId === tx.id && d.projectId !== proj.id).map(d => ({ ...d, projectId: proj.id }))
        for (const d of movedDocs) rawDispatch({ type: 'UPSERT_CFDI_DOC', doc: d })
        // Orden importa (FK): primero el cobro, luego el abono que lo referencia, al final el borrado del anterior.
        persist([
          () => saveClientPayment(cp).then(() => saveBankTx(updated)).then(() => (prevCreated ? apiDeleteClientPayment(prevCreated) : Promise.resolve())),
          () => saveActivity(activity),
          ...movedDocs.map(d => () => saveCfdiDoc(d)),
        ]); return
      }
      case 'UNASSIGN_BANK_TX': {
        const tx = s.bankTxs.find(t => t.id === action.id); if (!tx) return
        const freed: BankTransaction = { ...tx, projectId: undefined, clientPaymentId: undefined, paymentCreated: false }
        rawDispatch({ type: 'UPSERT_BANK_TX', tx: freed })
        const toDelete = tx.paymentCreated ? tx.clientPaymentId : undefined
        if (toDelete) rawDispatch({ type: 'REMOVE_CLIENT_PAYMENT', id: toDelete })
        // Sus CFDI se quedan en el abono, pero sin proyecto.
        const freedDocs = s.cfdiDocs.filter(d => d.bankTxId === tx.id && d.projectId).map(d => ({ ...d, projectId: undefined }))
        for (const d of freedDocs) rawDispatch({ type: 'UPSERT_CFDI_DOC', doc: d })
        persist([
          () => saveBankTx(freed).then(() => (toDelete ? apiDeleteClientPayment(toDelete) : Promise.resolve())),
          ...freedDocs.map(d => () => saveCfdiDoc(d)),
        ]); return
      }
      case 'SET_BANK_TX_CATEGORY': {
        const tx = s.bankTxs.find(t => t.id === action.id); if (!tx) return
        const updated: BankTransaction = { ...tx, category: action.category, notes: action.notes ?? tx.notes }
        rawDispatch({ type: 'UPSERT_BANK_TX', tx: updated })
        persist([() => saveBankTx(updated)]); return
      }
      case 'DELETE_BANK_TX': {
        const tx = s.bankTxs.find(t => t.id === action.id); if (!tx) return
        rawDispatch({ type: 'REMOVE_BANK_TX', id: action.id })
        const toDelete = tx.paymentCreated ? tx.clientPaymentId : undefined
        if (toDelete) rawDispatch({ type: 'REMOVE_CLIENT_PAYMENT', id: toDelete })
        // Archivos de sus CFDI en Storage: se quitan best-effort (las filas caen por CASCADE).
        const files = s.cfdiDocs.filter(d => d.bankTxId === tx.id).flatMap(d => [d.pdfPath, d.xmlPath]).filter((p): p is string => !!p)
        for (const p of files) apiDeleteDoc(p).catch(() => { /* best-effort */ })
        persist([() => apiDeleteBankTx(action.id).then(() => (toDelete ? apiDeleteClientPayment(toDelete) : Promise.resolve()))]); return
      }
      case 'SAVE_CFDI_DOC': {
        const tx = s.bankTxs.find(t => t.id === action.doc.bankTxId); if (!tx) return
        const isNew = !action.doc.id || !s.cfdiDocs.some(d => d.id === action.doc.id)
        const full: CfdiDoc = {
          ...(action.doc as CfdiDoc),
          id: action.doc.id ?? uid('cfdi'),
          projectId: action.doc.projectId ?? tx.projectId,
          createdBy: action.doc.createdBy ?? s.currentUser?.id,
          createdAt: action.doc.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_CFDI_DOC', doc: full })
        const thunks: (() => Promise<void>)[] = [() => saveCfdiDoc(full)]
        if (isNew) {
          const proj = full.projectId ? s.projects.find(p => p.id === full.projectId) : undefined
          const label = full.kind === 'factura' ? 'la factura' : 'el complemento de pago'
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'doc', who: whoName(s), txt: `cargó ${label}${full.folio ? ` ${full.serie}${full.serie && full.folio ? '-' : ''}${full.folio}` : ''} del abono de ${fmtMoney(tx.amount)}`, tgt: proj?.code ?? tx.bank, kind: 'info' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        persist(thunks); return
      }
      case 'DELETE_CFDI_DOC': {
        const doc = s.cfdiDocs.find(d => d.id === action.id); if (!doc) return
        rawDispatch({ type: 'REMOVE_CFDI_DOC', id: action.id })
        for (const p of [doc.pdfPath, doc.xmlPath]) if (p) apiDeleteDoc(p).catch(() => { /* best-effort */ })
        persist([() => apiDeleteCfdiDoc(action.id)]); return
      }

      /* ---- Almacén: cola de trabajo ---- */
      case 'SAVE_WAREHOUSE_ITEM': {
        const prev = s.warehouse.find(w => w.id === action.item.id); if (!prev) return
        const updated: WarehouseItem = { ...prev, ...action.item }
        rawDispatch({ type: 'UPSERT_WAREHOUSE_ITEM', item: updated })
        persist([() => saveWarehouseItem(updated)]); return
      }
      case 'MOVE_WAREHOUSE_ITEM': {
        const item = s.warehouse.find(w => w.id === action.id); if (!item) return
        // Solo se reordena la cola ACTIVA (lo terminado ya no compite por prioridad).
        const activos = sel.warehouseQueue(s)
        const position = positionAt(activos.filter(w => w.id !== action.id), action.toIndex)
        if (position === item.position) return
        const updated: WarehouseItem = { ...item, position }
        rawDispatch({ type: 'UPSERT_WAREHOUSE_ITEM', item: updated })
        persist([() => saveWarehouseItem(updated)]); return
      }
      case 'SET_WAREHOUSE_STATUS': {
        const item = s.warehouse.find(w => w.id === action.id); if (!item) return
        const updated: WarehouseItem = {
          ...item,
          status: action.status,
          // Sella la primera vez que arranca y cuándo se terminó (o lo limpia al reabrir).
          ...(action.status === 'proceso' && !item.startedAt ? { startedAt: nowISO() } : {}),
          // "Listo" / "Por enviar" sellan readyAt la primera vez; se conserva al Terminar y se limpia al reabrir.
          ...(whPreparado(action.status) ? { readyAt: item.readyAt ?? nowISO() } : action.status === 'listo' ? {} : { readyAt: undefined }),
          ...(action.status === 'listo' ? { doneAt: nowISO() } : { doneAt: undefined }),
        }
        rawDispatch({ type: 'UPSERT_WAREHOUSE_ITEM', item: updated })
        const thunks: (() => Promise<void>)[] = [() => saveWarehouseItem(updated)]
        const ord = s.orders.find(o => o.id === item.orderId)
        const proj = ord?.projectId ? s.projects.find(p => p.id === ord.projectId) : undefined
        // Solo al ENTRAR a preparado ("Listo" o "Por enviar"); pasar de uno al otro no vuelve a avisar.
        if (whPreparado(action.status) && !whPreparado(item.status) && ord) {
          // Al quedar LISTO en almacén se avisa a LOGÍSTICA (coordina el envío) y al VENDEDOR del proyecto.
          const logi = s.users.filter(u => u.role === 'logistica' && u.active && u.id !== s.currentUser?.id)
          const vendedor = proj ? s.users.filter(u => u.id === proj.seller && u.active && u.id !== s.currentUser?.id) : []
          notify([...logi, ...vendedor], {
            kind: 'warehouse_done',
            title: `Almacén tiene lista la OC ${ord.number}`,
            body: proj
              ? `${proj.code} · ${sel.clientName(s, proj.client)} ya está listo en almacén.`
              : 'La orden de compra ya está lista en almacén.',
            ...(proj ? { projectId: proj.id } : {}),
            ...(s.currentUser?.name ? { actorName: s.currentUser.name } : {}),
          })
          const activity: Activity = {
            id: uid('a'), t: nowISO(), icon: 'pkg', who: whoName(s),
            txt: `marcó listo en almacén${proj ? ` (${proj.code})` : ''}`, tgt: ord.number, kind: 'done',
          }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        if (action.status === 'listo' && item.status !== 'listo' && ord) {
          // Terminado = ya salió de almacén; solo queda registro en la actividad.
          const activity: Activity = {
            id: uid('a'), t: nowISO(), icon: 'truck', who: whoName(s),
            txt: `dio salida de almacén${proj ? ` (${proj.code})` : ''}`, tgt: ord.number, kind: 'done',
          }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
        }
        persist(thunks); return
      }
      case 'REMOVE_FROM_WAREHOUSE': {
        rawDispatch({ type: 'REMOVE_WAREHOUSE_ITEM', id: action.id })
        persist([() => apiDeleteWarehouseItem(action.id)]); return
      }
      case 'SAVE_WAREHOUSE_DAYS': {
        const settings = { ...s.settings, whDays: action.days }
        rawDispatch({ type: 'SET_SETTINGS', settings })
        persist([() => saveSetting('wh_days', action.days)]); return
      }
      case 'SAVE_SALES_GOAL': {
        const salesGoals = { ...s.settings.salesGoals, [action.month]: action.goal }
        rawDispatch({ type: 'SET_SETTINGS', settings: { ...s.settings, salesGoals } })
        persist([() => saveSetting('sales_goals', salesGoals)]); return
      }
      case 'SAVE_SALES_GOAL_PERSONAL': {
        if (!canEditSalesGoals(s.currentUser)) return
        const mes = { ...(s.settings.salesGoalsPersonal[action.month] ?? {}), [action.sellerId]: action.goal }
        const salesGoalsPersonal = { ...s.settings.salesGoalsPersonal, [action.month]: mes }
        rawDispatch({ type: 'SET_SETTINGS', settings: { ...s.settings, salesGoalsPersonal } })
        persist([() => saveSetting('sales_goals_personal', salesGoalsPersonal)]); return
      }

      /* ---- Inventario ---- */
      case 'SAVE_INV_FAMILY': {
        const full: InventoryFamily = {
          ...(action.family as InventoryFamily),
          id: action.family.id ?? uid('if'),
          position: action.family.position ?? (s.invFamilies.reduce((m, f) => Math.max(m, f.position), 0) + 1000),
        }
        rawDispatch({ type: 'UPSERT_INV_FAMILY', family: full })
        persist([() => saveInvFamily(full)]); return
      }
      case 'DELETE_INV_FAMILY': {
        const items = s.invItems.filter(i => i.familyId === action.id)
        rawDispatch({ type: 'REMOVE_INV_FAMILY', id: action.id })
        persist([...items.map(i => () => apiDeleteInvItem(i.id)), () => apiDeleteInvFamily(action.id)]); return
      }
      case 'SAVE_INV_ITEM': {
        // Alta de clave o cambio de mínimo/nombre. La existencia NO se toca aquí:
        // solo cambia por INV_MOVE / INV_COUNT, que dejan rastro en el kardex.
        const prev = action.item.id ? s.invItems.find(i => i.id === action.item.id) : undefined
        const full: InventoryItem = {
          ...(action.item as InventoryItem),
          id: action.item.id ?? uid('ii'),
          qty: prev ? prev.qty : (action.item.qty ?? 0),
          counted: prev ? prev.counted : (action.item.counted ?? false),
          updatedAt: nowISO(),
        }
        rawDispatch({ type: 'UPSERT_INV_ITEM', item: full })
        persist([() => saveInvItem(full)]); return
      }
      case 'DELETE_INV_ITEM':
        rawDispatch({ type: 'REMOVE_INV_ITEM', id: action.id })
        persist([() => apiDeleteInvItem(action.id)]); return
      case 'SAVE_INV_KIT': {
        const full: InventoryKit = {
          ...(action.kit as InventoryKit),
          id: action.kit.id ?? uid('ik'),
          position: action.kit.position ?? (s.invKits.reduce((m, k) => Math.max(m, k.position), 0) + 1000),
        }
        rawDispatch({ type: 'UPSERT_INV_KIT', kit: full })
        persist([() => saveInvKit(full)]); return
      }
      case 'DELETE_INV_KIT':
        rawDispatch({ type: 'REMOVE_INV_KIT', id: action.id })
        persist([() => apiDeleteInvKit(action.id)]); return

      case 'INV_MOVE': {
        const item = s.invItems.find(i => i.id === action.itemId)
        if (!item || !action.delta) return
        // La existencia no baja de cero: si la salida se pasa, se recorta al saldo.
        const qty = Math.max(0, item.qty + action.delta)
        const delta = qty - item.qty
        if (!delta) return
        const updated: InventoryItem = { ...item, qty, counted: true, updatedAt: nowISO() }
        const move: InventoryMove = {
          id: uid('im'), itemId: item.id, motivo: action.motivo, qty: delta, balance: qty,
          userId: s.currentUser?.id ?? '', at: nowISO(),
          ...(action.ref ? { ref: action.ref } : {}),
          ...(action.orderId ? { orderId: action.orderId } : {}),
          ...(action.projectId ? { projectId: action.projectId } : {}),
        }
        rawDispatch({ type: 'UPSERT_INV_ITEM', item: updated })
        rawDispatch({ type: 'UPSERT_INV_MOVE', move })
        persist([() => saveInvItem(updated), () => saveInvMove(move)]); return
      }
      case 'INV_COUNT': {
        const item = s.invItems.find(i => i.id === action.itemId); if (!item) return
        const qty = Math.max(0, Math.round(action.counted))
        const delta = qty - item.qty
        // Contar y que cuadre TAMBIÉN es información: la clave queda marcada
        // como contada aunque no haya diferencia (deja de estar "sin contar").
        if (delta === 0 && item.counted) return
        const updated: InventoryItem = { ...item, qty, counted: true, updatedAt: nowISO() }
        rawDispatch({ type: 'UPSERT_INV_ITEM', item: updated })
        const thunks: (() => Promise<void>)[] = [() => saveInvItem(updated)]
        if (delta !== 0) {
          const move: InventoryMove = {
            id: uid('im'), itemId: item.id, motivo: 'Ajuste por conteo', qty: delta, balance: qty,
            userId: s.currentUser?.id ?? '', at: nowISO(), ref: action.ref || 'Conteo físico',
          }
          rawDispatch({ type: 'UPSERT_INV_MOVE', move })
          thunks.push(() => saveInvMove(move))
        }
        persist(thunks); return
      }
      case 'INV_ADD_ITEMS': {
        // Completar la cuadrícula: da de alta TODAS las combinaciones que falten,
        // en cero. Sin modales de por medio: la existencia se captura después
        // (a mano o en modo conteo), que es donde el trabajo sí vale la pena.
        const nuevos: InventoryItem[] = []
        for (const c of action.combos) {
          if (s.invItems.some(i => i.familyId === action.familyId && i.rowId === c.rowId && i.colId === c.colId)) continue
          if (nuevos.some(i => i.rowId === c.rowId && i.colId === c.colId)) continue
          nuevos.push({
            id: uid('ii'), familyId: action.familyId, rowId: c.rowId, colId: c.colId,
            qty: 0, counted: false, updatedAt: nowISO(),
          })
        }
        if (!nuevos.length) return
        for (const it of nuevos) rawDispatch({ type: 'UPSERT_INV_ITEM', item: it })
        persist([() => saveInvItems(nuevos)]); return
      }
      case 'INV_COUNT_CELL': {
        // Conteo directo sobre la celda. Si la clave no existía, nace aquí con el
        // número contado: dar de alta y capturar son UN solo gesto.
        const prev = s.invItems.find(i => i.familyId === action.familyId && i.rowId === action.rowId && i.colId === action.colId)
        const qty = Math.max(0, Math.round(action.counted))
        if (prev) {
          const delta = qty - prev.qty
          if (delta === 0 && prev.counted) return
          const updated: InventoryItem = { ...prev, qty, counted: true, updatedAt: nowISO() }
          rawDispatch({ type: 'UPSERT_INV_ITEM', item: updated })
          const thunks: (() => Promise<void>)[] = [() => saveInvItem(updated)]
          if (delta !== 0) {
            const move: InventoryMove = {
              id: uid('im'), itemId: prev.id, motivo: 'Ajuste por conteo', qty: delta, balance: qty,
              userId: s.currentUser?.id ?? '', at: nowISO(), ref: 'Conteo físico',
            }
            rawDispatch({ type: 'UPSERT_INV_MOVE', move })
            thunks.push(() => saveInvMove(move))
          }
          persist(thunks); return
        }
        // Clave nueva: solo tiene sentido crearla si de verdad hay algo que contar.
        if (qty <= 0) return
        const item: InventoryItem = {
          id: uid('ii'), familyId: action.familyId, rowId: action.rowId, colId: action.colId,
          qty, counted: true, updatedAt: nowISO(),
        }
        const move: InventoryMove = {
          id: uid('im'), itemId: item.id, motivo: 'Ajuste por conteo', qty, balance: qty,
          userId: s.currentUser?.id ?? '', at: nowISO(), ref: 'Alta por conteo',
        }
        rawDispatch({ type: 'UPSERT_INV_ITEM', item })
        rawDispatch({ type: 'UPSERT_INV_MOVE', move })
        persist([() => saveInvItem(item), () => saveInvMove(move)]); return
      }
      case 'INV_CONSUMO': {
        // Salida en lote del material que se usó en una OC. Una sola pasada:
        // descuenta cada clave y deja un renglón de kardex por partida.
        const thunks: (() => Promise<void>)[] = []
        let piezas = 0
        for (const line of action.lines) {
          const item = s.invItems.find(i => i.id === line.itemId)
          if (!item || !line.qty) continue
          const qty = Math.max(0, item.qty - line.qty)
          const delta = qty - item.qty
          if (!delta) continue
          const updated: InventoryItem = { ...item, qty, counted: true, updatedAt: nowISO() }
          const move: InventoryMove = {
            id: uid('im'), itemId: item.id, motivo: 'Salida a proyecto', qty: delta, balance: qty,
            userId: s.currentUser?.id ?? '', at: nowISO(),
            ...(action.ref ? { ref: action.ref } : {}),
            orderId: action.orderId,
            ...(action.projectId ? { projectId: action.projectId } : {}),
          }
          rawDispatch({ type: 'UPSERT_INV_ITEM', item: updated })
          rawDispatch({ type: 'UPSERT_INV_MOVE', move })
          thunks.push(() => saveInvItem(updated), () => saveInvMove(move))
          piezas += -delta
        }
        if (!thunks.length) return
        rawDispatch({ type: 'ADD_INV_CONSUMED_ORDER', id: action.orderId })
        const ord = s.orders.find(o => o.id === action.orderId)
        const activity: Activity = {
          id: uid('a'), t: nowISO(), icon: 'pkg', who: whoName(s),
          txt: `descontó ${piezas} pza de inventario`, tgt: ord?.number || action.ref || 'consumo', kind: 'work',
        }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }

      /* ---- Agenda personal ---- */
      case 'SAVE_AGENDA_EVENT': {
        const e = action.event
        // Por defecto la anotación es para uno mismo; admin/dirección pueden agendarle a otro.
        const owner = e.userId || s.currentUser?.id || ''
        // El dueño nunca va repetido en la lista de invitados.
        const participants = Array.from(new Set(e.participants ?? [])).filter(id => id && id !== owner)
        const viewers = [owner, ...participants]
        // Al compartir una anotación que ya estaba hecha, se respeta que el dueño ya la
        // atendió; y si alguien deja de estar invitado, se cae de `doneBy`.
        const doneBy = participants.length
          ? (e.doneBy ?? (e.done ? [owner] : [])).filter(id => viewers.includes(id))
          : []
        const full: AgendaEvent = {
          ...(e as AgendaEvent),
          id: e.id ?? uid('ag'),
          userId: owner,
          participants,
          doneBy,
          // En las compartidas, `done` = ya la atendieron TODOS.
          done: participants.length ? viewers.every(id => doneBy.includes(id)) : (e.done ?? false),
          createdBy: e.createdBy ?? s.currentUser?.id,
          createdAt: e.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_AGENDA_EVENT', event: full })
        persist([() => saveAgendaEvent(full)]); return
      }
      case 'DELETE_AGENDA_EVENT': {
        rawDispatch({ type: 'REMOVE_AGENDA_EVENT', id: action.id })
        persist([() => apiDeleteAgendaEvent(action.id)]); return
      }
      case 'TOGGLE_AGENDA_DONE': {
        const ev = s.agendaEvents.find(x => x.id === action.id); if (!ev) return
        // En una compartida se cierra la agenda que se está viendo (normalmente la propia;
        // un admin consultando la de otro la marca para ESE usuario, no para él).
        const who = action.userId || s.currentUser?.id || ''
        let updated: AgendaEvent
        if (ev.participants?.length) {
          const viewers = [ev.userId, ...ev.participants]
          if (!viewers.includes(who)) return   // ajeno a la anotación: no toca su estado
          const prev = ev.doneBy ?? []
          const doneBy = prev.includes(who) ? prev.filter(x => x !== who) : [...prev, who]
          updated = { ...ev, doneBy, done: viewers.every(id => doneBy.includes(id)) }
        } else {
          updated = { ...ev, done: !ev.done }
        }
        rawDispatch({ type: 'UPSERT_AGENDA_EVENT', event: updated })
        persist([() => saveAgendaEvent(updated)]); return
      }

      /* ---- Vacaciones ---- */
      case 'SAVE_EMPLOYEE': {
        const full: Employee = {
          ...(action.employee as Employee),
          id: action.employee.id ?? uid('emp'),
          createdAt: action.employee.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_EMPLOYEE', employee: full })
        persist([() => saveEmployee(full)]); return
      }
      case 'DELETE_EMPLOYEE': {
        rawDispatch({ type: 'REMOVE_EMPLOYEE', id: action.id })
        persist([() => apiDeleteEmployee(action.id)]); return
      }
      case 'SAVE_VACATION_ENTITLEMENT': {
        const full: VacationEntitlement = {
          ...(action.entitlement as VacationEntitlement),
          id: action.entitlement.id ?? uid('vce'),
          createdAt: action.entitlement.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_VACATION_ENTITLEMENT', entitlement: full })
        persist([() => saveVacEntitlement(full)]); return
      }
      case 'DELETE_VACATION_ENTITLEMENT': {
        rawDispatch({ type: 'REMOVE_VACATION_ENTITLEMENT', id: action.id })
        persist([() => apiDeleteVacEntitlement(action.id)]); return
      }
      case 'SETTLE_VACATION_PAID': {
        // Nómina liquidó (fin de año): mueve los días POR PAGAR a YA PAGADOS en
        // todos los paquetes del trabajador. El disponible no cambia (ya estaban
        // descontados); solo deja de aparecer como pendiente de pago.
        const packs = s.vacationEntitlements.filter(v => v.employeeId === action.employeeId && v.daysPaid > 0)
        if (!packs.length) return
        const thunks: (() => Promise<void>)[] = []
        let total = 0
        for (const p of packs) {
          const upd: VacationEntitlement = { ...p, daysSettled: (p.daysSettled || 0) + p.daysPaid, daysPaid: 0 }
          rawDispatch({ type: 'UPSERT_VACATION_ENTITLEMENT', entitlement: upd })
          thunks.push(() => saveVacEntitlement(upd))
          total += p.daysPaid
        }
        const emp = s.employees.find(e => e.id === action.employeeId)
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'money', who: whoName(s), txt: `marcó ${total} día${total !== 1 ? 's' : ''} de vacaciones como pagados en nómina`, tgt: emp?.name ?? '', kind: 'money' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        persist(thunks); return
      }
      case 'SAVE_VACATION_REQUEST': {
        const isNew = !action.request.id || !s.vacationRequests.some(r => r.id === action.request.id)
        const full: VacationRequest = {
          ...(action.request as VacationRequest),
          id: action.request.id ?? uid('vr'),
          status: action.request.status ?? 'Pendiente',
          requestedBy: action.request.requestedBy ?? s.currentUser?.id,
          createdAt: action.request.createdAt ?? nowISO(),
        }
        rawDispatch({ type: 'UPSERT_VACATION_REQUEST', request: full })
        const thunks: (() => Promise<void>)[] = [() => saveVacRequest(full)]
        const emp = s.employees.find(e => e.id === full.employeeId)
        if (isNew && full.status === 'Pendiente') {
          const activity: Activity = { id: uid('a'), t: nowISO(), icon: 'sun', who: whoName(s), txt: `solicitó vacaciones (${full.days} día${full.days !== 1 ? 's' : ''})`, tgt: emp?.name ?? '', kind: 'info' }
          rawDispatch({ type: 'PUSH_ACTIVITY', activity })
          thunks.push(() => saveActivity(activity))
          // Avisa a quienes aprueban: admin, superadmin y dirección.
          const gestores = s.users.filter(u => u.active && u.id !== s.currentUser?.id && (isAdminRole(u.role) || isDireccion(u.role)))
          notify(gestores, {
            kind: 'vacation_requested',
            title: `Vacaciones por aprobar: ${emp?.name ?? '—'}`,
            body: `${whoName(s)} solicitó ${full.days} día${full.days !== 1 ? 's' : ''} (${fmtDate(full.startDate)} → ${fmtDate(full.endDate)}). Requiere aprobación.`,
            ...(s.currentUser?.name ? { actorName: s.currentUser.name } : {}),
          })
        }
        persist(thunks); return
      }
      case 'DECIDE_VACATION_REQUEST': {
        const req = s.vacationRequests.find(r => r.id === action.id); if (!req || req.status !== 'Pendiente') return
        const thunks: (() => Promise<void>)[] = []
        const updated: VacationRequest = {
          ...req,
          status: action.approve ? 'Aprobada' : 'Rechazada',
          decidedBy: s.currentUser?.id,
          decidedAt: nowISO(),
          ...(action.approve ? {} : { rejectReason: action.reason ?? '' }),
        }
        rawDispatch({ type: 'UPSERT_VACATION_REQUEST', request: updated })
        thunks.push(() => saveVacRequest(updated))
        // Al aprobar, consume los días FIFO empezando por el paquete que vence antes.
        // Si el saldo no alcanza, el excedente cae en el ÚLTIMO paquete (queda en
        // negativo, visible, para que el gestor lo ajuste — el vencimiento es suave).
        if (action.approve) {
          const paquetes = sel.vacEntitlementsFor(s, req.employeeId)
          let restante = req.days
          for (let i = 0; i < paquetes.length && restante > 0; i++) {
            const p = paquetes[i]
            const disponible = p.days - p.daysTaken - p.daysPaid
            const usa = i === paquetes.length - 1 ? restante : Math.max(0, Math.min(disponible, restante))
            if (usa <= 0) continue
            restante -= usa
            const upd: VacationEntitlement = { ...p, daysTaken: p.daysTaken + usa }
            rawDispatch({ type: 'UPSERT_VACATION_ENTITLEMENT', entitlement: upd })
            thunks.push(() => saveVacEntitlement(upd))
          }
        }
        const emp = s.employees.find(e => e.id === req.employeeId)
        const activity: Activity = { id: uid('a'), t: nowISO(), icon: action.approve ? 'check' : 'close', who: whoName(s), txt: `${action.approve ? 'aprobó' : 'rechazó'} vacaciones (${req.days} día${req.days !== 1 ? 's' : ''})`, tgt: emp?.name ?? '', kind: action.approve ? 'done' : 'info' }
        rawDispatch({ type: 'PUSH_ACTIVITY', activity })
        thunks.push(() => saveActivity(activity))
        // Avisa al dueño (si su empleado tiene usuario ligado) y a quien capturó, sin duplicar.
        const destinos = new Set<string>()
        if (emp?.userId) destinos.add(emp.userId)
        if (req.requestedBy) destinos.add(req.requestedBy)
        destinos.delete(s.currentUser?.id ?? '')
        notify([...destinos].map(id => ({ id })), {
          kind: 'vacation_decided',
          title: `Vacaciones ${action.approve ? 'aprobadas' : 'rechazadas'}: ${emp?.name ?? '—'}`,
          body: action.approve
            ? `${whoName(s)} aprobó ${req.days} día${req.days !== 1 ? 's' : ''} del ${fmtDate(req.startDate)} al ${fmtDate(req.endDate)}.`
            : `${whoName(s)} rechazó la solicitud del ${fmtDate(req.startDate)} al ${fmtDate(req.endDate)}.${action.reason ? ` Motivo: ${action.reason}` : ''}`,
          ...(s.currentUser?.name ? { actorName: s.currentUser.name } : {}),
        })
        persist(thunks); return
      }

      case 'SAVE_PROSPECT': {
        // El folio lo asigna la base y llega por realtime: si el formulario se abrió antes
        // de que llegara, se conserva el que ya está en el estado para no perderlo en pantalla.
        const prev = action.prospect.id ? s.prospects.find(x => x.id === action.prospect.id) : undefined
        const full: Prospect = {
          ...(action.prospect as Prospect),
          folio: action.prospect.folio ?? prev?.folio,
          id: action.prospect.id ?? uid('pr'),
          createdAt: action.prospect.createdAt ?? nowISO(),
          updated: nowISO(),
        }
        rawDispatch({ type: 'UPSERT_PROSPECT', prospect: full })
        persist([() => saveProspect(full)]); return
      }
      case 'DELETE_PROSPECT': {
        rawDispatch({ type: 'REMOVE_PROSPECT', id: action.id })
        persist([() => apiDeleteProspect(action.id)]); return
      }

      case 'MARK_NOTIFICATION_READ': {
        const n = s.notifications.find(x => x.id === action.id); if (!n || n.read) return
        rawDispatch({ type: 'UPSERT_NOTIFICATION', notification: { ...n, read: true } })
        persist([() => markNotificationRead(action.id)]); return
      }
      case 'MARK_ALL_NOTIFICATIONS_READ': {
        if (!s.notifications.some(n => !n.read)) return
        rawDispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' })
        persist([() => markAllNotificationsRead()]); return
      }
    }
  }, [persist, notify, notifySellerStage, notifyFirstCobro, queueOrderInWarehouse])

  // Reconciliación: tras cualquier cambio en proyectos / OC / pagos / cobros
  // (incluida la carga inicial), recalcula etapa y finiquito de cada proyecto.
  // Idempotente: una vez correcto no hace nada, así que converge. También cubre
  // el avance por FECHA (entrega estimada) al recargar.
  React.useEffect(() => {
    for (const p of state.projects) reconcileProject(state, p.id)
  }, [state, reconcileProject])

  // Sesión Supabase: al montar restaura la sesión (si la hay) y, cuando hay
  // usuario, carga su perfil + TODOS los datos. Al cerrar sesión, limpia.
  React.useEffect(() => {
    let active = true

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      if (session?.user) {
        // Cierre por inactividad: si pasó el límite desde la última actividad (o no hay
        // marca), NO restaura la sesión y la cierra. Un login nuevo marca actividad ANTES
        // de autenticar (en signIn), así que aquí siempre se ve fresca y nunca se bloquea.
        // No se renueva la marca aquí a propósito: así un refresh de token automático no
        // mantiene viva una sesión inactiva.
        if (inactivityExpired()) { void signOut(); return }
        fetchMyProfile()
          .then(profile => {
            if (!active || !profile) return
            if (!profile.active) { void signOut(); return }   // usuario desactivado
            rawDispatch({ type: 'LOGIN', user: profile })
            loadAll()
              .then(data => { if (active) rawDispatch({ type: 'HYDRATE', data }) })
              .catch(err => console.error('[supabase] No se pudieron cargar los datos:', err))
          })
          .catch(err => console.error('[supabase] Error cargando el perfil:', err))
      } else {
        clearActivity()
        rawDispatch({ type: 'LOGOUT' })
      }
    })

    return () => { active = false; sub.subscription.unsubscribe() }
  }, [])

  // Realtime: notificaciones EN VIVO del usuario en sesión (WebSocket por Supabase).
  // Cuando llega un INSERT para él (p. ej. un vendedor registró una venta), aparece
  // al instante en la campana sin recargar. Se re-suscribe si cambia el usuario.
  const myId = state.currentUser?.id

  // Cierre de sesión por inactividad: mientras hay sesión, registra la actividad del
  // usuario (clic, teclado, scroll…) y, si pasa INACTIVITY_LIMIT_MS sin usar la app,
  // cierra la sesión. El chequeo periódico cubre el caso de tener la app abierta sin tocarla.
  React.useEffect(() => {
    if (!myId) return
    touchActivity()
    let last = 0
    const onActivity = () => { const t = Date.now(); if (t - last > 30_000) { last = t; touchActivity() } }
    const events: (keyof WindowEventMap)[] = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click']
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true }))
    const iv = window.setInterval(() => { if (inactivityExpired()) { clearActivity(); void signOut() } }, 60_000)
    return () => { events.forEach(e => window.removeEventListener(e, onActivity)); clearInterval(iv) }
  }, [myId])

  React.useEffect(() => {
    if (!myId) return
    return subscribeToNotifications(myId, (n) => rawDispatch({ type: 'UPSERT_NOTIFICATION', notification: n }))
  }, [myId])

  // Realtime de DATOS: cuando alguien crea/edita/borra un proyecto, OC, pago, cliente,
  // etc., el cambio aparece EN VIVO en las pantallas de los demás (sin recargar). El
  // upsert/remove por id es idempotente, así que el eco del propio cambio no molesta.
  React.useEffect(() => {
    if (!myId) return
    return subscribeToData((c) => {
      if (c.type === 'delete') {
        switch (c.table) {
          case 'projects':        rawDispatch({ type: 'REMOVE_PROJECT', id: c.id }); break
          case 'orders':          rawDispatch({ type: 'REMOVE_ORDER', id: c.id }); break
          case 'payments':        rawDispatch({ type: 'REMOVE_PAYMENT', id: c.id }); break
          case 'client_payments': rawDispatch({ type: 'REMOVE_CLIENT_PAYMENT', id: c.id }); break
          case 'commissions':     rawDispatch({ type: 'REMOVE_COMMISSION', id: c.id }); break
          case 'clients':         rawDispatch({ type: 'REMOVE_CLIENT', id: c.id }); break
          case 'suppliers':       rawDispatch({ type: 'REMOVE_SUPPLIER', id: c.id }); break
          case 'sellers':         rawDispatch({ type: 'REMOVE_SELLER', id: c.id }); break
          case 'remisiones':      rawDispatch({ type: 'REMOVE_REMISION', id: c.id }); break
          case 'internal_payments': rawDispatch({ type: 'REMOVE_INTERNAL_PAYMENT', id: c.id }); break
          case 'movement_lists':  rawDispatch({ type: 'REMOVE_MOVEMENT_LIST', id: c.id }); break
          case 'movements':       rawDispatch({ type: 'REMOVE_MOVEMENT', id: c.id }); break
          case 'campaigns':       rawDispatch({ type: 'REMOVE_CAMPAIGN', id: c.id }); break
          case 'material_requests': rawDispatch({ type: 'REMOVE_MATERIAL_REQUEST', id: c.id }); break
          case 'bank_transactions': rawDispatch({ type: 'REMOVE_BANK_TX', id: c.id }); break
          case 'cfdi_docs':       rawDispatch({ type: 'REMOVE_CFDI_DOC', id: c.id }); break
          case 'prospects':       rawDispatch({ type: 'REMOVE_PROSPECT', id: c.id }); break
          case 'agenda_events':   rawDispatch({ type: 'REMOVE_AGENDA_EVENT', id: c.id }); break
          case 'warehouse_queue': rawDispatch({ type: 'REMOVE_WAREHOUSE_ITEM', id: c.id }); break
          case 'inventory_families': rawDispatch({ type: 'REMOVE_INV_FAMILY', id: c.id }); break
          case 'inventory_items':    rawDispatch({ type: 'REMOVE_INV_ITEM', id: c.id }); break
          case 'inventory_kits':     rawDispatch({ type: 'REMOVE_INV_KIT', id: c.id }); break
          case 'employees':          rawDispatch({ type: 'REMOVE_EMPLOYEE', id: c.id }); break
          case 'vacation_entitlements': rawDispatch({ type: 'REMOVE_VACATION_ENTITLEMENT', id: c.id }); break
          case 'vacation_requests':  rawDispatch({ type: 'REMOVE_VACATION_REQUEST', id: c.id }); break
        }
      } else {
        switch (c.table) {
          case 'projects':        rawDispatch({ type: 'UPSERT_PROJECT', project: c.row }); break
          case 'orders':          rawDispatch({ type: 'UPSERT_ORDER', order: c.row }); break
          case 'payments':        rawDispatch({ type: 'UPSERT_PAYMENT', payment: c.row }); break
          case 'client_payments': rawDispatch({ type: 'UPSERT_CLIENT_PAYMENT', payment: c.row }); break
          case 'commissions':     rawDispatch({ type: 'UPSERT_COMMISSION', commission: c.row }); break
          case 'clients':         rawDispatch({ type: 'UPSERT_CLIENT', client: c.row }); break
          case 'suppliers':       rawDispatch({ type: 'UPSERT_SUPPLIER', supplier: c.row }); break
          case 'sellers':         rawDispatch({ type: 'UPSERT_SELLER', seller: c.row }); break
          case 'remisiones':      rawDispatch({ type: 'UPSERT_REMISION', remision: c.row }); break
          case 'internal_payments': rawDispatch({ type: 'UPSERT_INTERNAL_PAYMENT', payment: c.row }); break
          case 'movement_lists':  rawDispatch({ type: 'UPSERT_MOVEMENT_LIST', list: c.row }); break
          case 'movements':       rawDispatch({ type: 'UPSERT_MOVEMENT', movement: c.row }); break
          case 'campaigns':       rawDispatch({ type: 'UPSERT_CAMPAIGN', campaign: c.row }); break
          case 'material_requests': rawDispatch({ type: 'UPSERT_MATERIAL_REQUEST', request: c.row }); break
          case 'bank_transactions': rawDispatch({ type: 'UPSERT_BANK_TX', tx: c.row }); break
          case 'cfdi_docs':       rawDispatch({ type: 'UPSERT_CFDI_DOC', doc: c.row }); break
          case 'prospects':       rawDispatch({ type: 'UPSERT_PROSPECT', prospect: c.row }); break
          case 'agenda_events':   rawDispatch({ type: 'UPSERT_AGENDA_EVENT', event: c.row }); break
          case 'warehouse_queue': rawDispatch({ type: 'UPSERT_WAREHOUSE_ITEM', item: c.row }); break
          case 'inventory_families': rawDispatch({ type: 'UPSERT_INV_FAMILY', family: c.row }); break
          case 'inventory_items':    rawDispatch({ type: 'UPSERT_INV_ITEM', item: c.row }); break
          case 'inventory_moves':    rawDispatch({ type: 'UPSERT_INV_MOVE', move: c.row }); break
          case 'inventory_kits':     rawDispatch({ type: 'UPSERT_INV_KIT', kit: c.row }); break
          case 'employees':          rawDispatch({ type: 'UPSERT_EMPLOYEE', employee: c.row }); break
          case 'vacation_entitlements': rawDispatch({ type: 'UPSERT_VACATION_ENTITLEMENT', entitlement: c.row }); break
          case 'vacation_requests':  rawDispatch({ type: 'UPSERT_VACATION_REQUEST', request: c.row }); break
        }
      }
    })
  }, [myId])

  const value = React.useMemo<StoreValue>(() => ({ state, dispatch }), [state, dispatch])
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}

export function useStore(): StoreValue {
  const ctx = React.useContext(StoreCtx)
  if (!ctx) throw new Error('useStore debe usarse dentro de <StoreProvider>')
  return ctx
}

/** Hace que las vistas de adentro vean al usuario actual con OTRO rol. Solo cambia
 *  lo que LEEN las vistas (state.currentUser.role); el reducer y lo que se guarda
 *  siguen usando el usuario real (nombre, id y rol verdadero). Sirve para prestarle
 *  a una persona vistas que su rol no tiene, con los permisos del rol que las presta. */
export function ViewAsRole({ role, children }: { role: Role; children: React.ReactNode }) {
  const ctx = useStore()
  const value = React.useMemo<StoreValue>(() => {
    const me = ctx.state.currentUser
    return me ? { ...ctx, state: { ...ctx.state, currentUser: { ...me, role } } } : ctx
  }, [ctx, role])
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}

/* ---- Selectors ---- */
export const sel = {
  clientName: (state: AppState, id: string) => (state.clients.find(c => c.id === id) || ({} as Client)).name || '—',
  /** Prospecto del que nació el proyecto (el que se convirtió con "Registrar venta"), o undefined
   *  si el proyecto se registró directo. El vínculo vive en prospect.convertedProjectId. */
  prospectOf: (state: AppState, p: Project) => state.prospects.find(x => x.convertedProjectId === p.id),
  /** Fechas del proceso comercial de un proyecto, leídas del prospecto ligado:
   *  alta del prospecto (fecha de origen), fecha de asignación y días de la asignación
   *  (o del alta, si no hay asignación) al registro de la venta. */
  prospectoFechas: (state: AppState, p: Project) => {
    const pr = sel.prospectOf(state, p)
    if (!pr) return { prospecto: undefined, folio: '', alta: '', asignacion: '', diasCierre: null as number | null }
    const alta = fechaLocal(pr.createdAt), asignacion = pr.fechaAsignacion || ''
    return { prospecto: pr, folio: prospectFolio(pr), alta, asignacion, diasCierre: diasEntre(asignacion || alta, p.created) }
  },
  /** Abono del banco ligado a un cobro (si el cobro se concilió desde Bancos). */
  bankTxForPayment: (state: AppState, cpId: string) => state.bankTxs.find(t => t.clientPaymentId === cpId),
  /** CFDI (facturas / complementos) de un abono, en orden de carga. */
  cfdiForTx: (state: AppState, txId: string) => state.cfdiDocs.filter(d => d.bankTxId === txId),
  client: (state: AppState, id: string) => state.clients.find(c => c.id === id),
  seller: (state: AppState, id: string) => state.sellers.find(s => s.id === id),
  sellerName: (state: AppState, id: string) => (state.sellers.find(s => s.id === id) || ({} as Seller)).name || '—',
  /** Vendedores "reales": registros de comisión que SÍ venden (standalone sin login,
   *  o usuarios de rol Ventas). Excluye a empleados de otros roles que solo cobran
   *  override. Úsalo para el catálogo de Vendedores y para asignar proyectos. */
  vendedores: (state: AppState) => state.sellers.filter(s => {
    const u = state.users.find(x => x.id === s.id)
    return !u || u.role === 'ventas'
  }),
  supplier: (state: AppState, id: string) => state.suppliers.find(s => s.id === id),
  ordersForProject: (state: AppState, pid: string) => state.orders.filter(o => o.projectId === pid),
  ordersForSupplier: (state: AppState, sid: string) => state.orders.filter(o => o.supplierId === sid),
  projectsForClient: (state: AppState, cid: string) => state.projects.filter(p => p.client === cid),
  projectByCode: (state: AppState, code: string) => state.projects.find(p => p.code === code),
  budget: (p: Pick<Project, 'freight' | 'install'>) => (p.freight || 0) + (p.install || 0),
  /** Vendedores que participan de la meta mensual (reparto, barras y totales).
   *  Hoy son TODOS los vendedores, gerentes incluidos; si algún día alguien deja
   *  de contar, este es el único lugar que hay que filtrar. */
  vendedoresMeta: (state: AppState) => sel.vendedores(state),
  /** Meta de ventas de un mes ('YYYY-MM'): la capturada para ese mes o, si no
   *  hay, la del mes anterior más reciente con meta (o el default). Así solo se
   *  captura cuando la meta CAMBIA y los meses pasados conservan la suya. */
  salesGoal: (state: AppState, ym: string) => {
    const g = state.settings.salesGoals
    if (g[ym] != null) return g[ym]
    const prev = Object.keys(g).filter(k => k < ym).sort().pop()
    return prev ? g[prev] : SALES_GOAL_DEFAULT
  },
  /** Meta personal CAPTURADA para un vendedor en un mes, con la misma herencia:
   *  la de ese mes o la del mes anterior más reciente con captura para él.
   *  `undefined` = no tiene meta propia (usa el reparto). */
  salesGoalPersonalExplicit: (state: AppState, ym: string, sellerId: string): number | undefined => {
    const g = state.settings.salesGoalsPersonal
    const k = Object.keys(g).filter(m => m <= ym && g[m][sellerId] !== undefined).sort().pop()
    const v = k ? g[k][sellerId] : undefined
    return v != null && v > 0 ? v : undefined
  },
  /** Meta personal EFECTIVA de un vendedor: la capturada o, si no hay, el
   *  reparto (meta del equipo ÷ vendedores que participan). */
  salesGoalFor: (state: AppState, ym: string, sellerId: string): number => {
    const own = sel.salesGoalPersonalExplicit(state, ym, sellerId)
    if (own != null) return own
    const n = sel.vendedoresMeta(state).length
    return n > 0 ? sel.salesGoal(state, ym) / n : 0
  },
  /* ---- Almacén ---- */
  /** Cola ACTIVA (todo lo que no ha salido: por iniciar, en proceso, pausado y listo), en el orden que definió almacén. */
  warehouseQueue: (state: AppState) => state.warehouse.filter(w => w.status !== 'listo').sort(byWhPosition),
  /** Terminados, del más reciente al más viejo. */
  warehouseDone: (state: AppState) =>
    state.warehouse.filter(w => w.status === 'listo').sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')),
  /** Renglón de la cola de una OC (si entró). */
  warehouseForOrder: (state: AppState, oid: string) => state.warehouse.find(w => w.orderId === oid),
  /** Renglones de la cola de un PROYECTO: uno por cada OC suya que entró. */
  warehouseForProject: (state: AppState, pid: string) => {
    const ocs = new Set(state.orders.filter(o => o.projectId === pid).map(o => o.id))
    return state.warehouse.filter(w => ocs.has(w.orderId)).sort(byWhPosition)
  },
  /** Días de trabajo de un renglón (enteros): mandan los capturados a mano y, si
   *  no hay, los de la talla. 0 = sin clasificar (no suma a la carga). */
  warehouseDays: (state: AppState, w?: { size?: WarehouseSize; days?: number }) =>
    Math.round(w?.days != null ? w.days : (w?.size ? state.settings.whDays[w.size] ?? 0 : 0)),
  /** ¿El renglón ya tiene carga definida (por talla o a mano)? */
  warehouseClasificado: (w: { size?: WarehouseSize; days?: number }) => w.days != null || !!w.size,
  /** Resumen de carga para ventas: cuántos hay y cuántos días suman.
   *  Los proyectos SIN talla no suman días (se reportan aparte como "sin clasificar"). */
  warehouseLoad: (state: AppState) => {
    const q = sel.warehouseQueue(state)
    const proceso = q.filter(w => w.status === 'proceso')
    const pendiente = q.filter(w => w.status === 'pendiente')
    const pausado = q.filter(w => w.status === 'pausado')
    // Lo ya preparado ("Listo" / "Por enviar") sigue en la cola hasta que sale, pero ya no es carga.
    const preparado = q.filter(w => whPreparado(w.status))
    const carga = q.filter(w => !whPreparado(w.status))
    return {
      proceso: proceso.length,
      pendiente: pendiente.length,
      pausado: pausado.length,
      // "Pendiente" en pantalla: detenido porque le falta algo. Sigue siendo carga.
      espera: q.filter(w => w.status === 'espera').length,
      preparado: preparado.length,
      total: q.length,
      sinClasificar: carga.filter(w => !sel.warehouseClasificado(w)).length,
      // Los días son enteros (lo que sale el mismo día cuenta como 1).
      dias: carga.reduce((a, w) => a + sel.warehouseDays(state, w), 0),
      diasProceso: proceso.reduce((a, w) => a + sel.warehouseDays(state, w), 0),
    }
  },

  /* ---- Inventario ---- */
  /** Familias en el orden definido. */
  invFamilies: (state: AppState) => [...state.invFamilies].sort((a, b) => a.position - b.position),
  /** ¿La familia se dibuja como matriz? (tiene los dos atributos con valores). */
  invEsMatriz: (f: InventoryFamily) => (f.rows?.length ?? 0) > 0 && (f.cols?.length ?? 0) > 0,
  /** Claves de una familia. */
  invItemsForFamily: (state: AppState, fid: string) => state.invItems.filter(i => i.familyId === fid),
  /** Clave por combinación de atributos (undefined = esa medida no existe en catálogo). */
  invItemAt: (state: AppState, fid: string, rowId: string, colId: string) =>
    state.invItems.find(i => i.familyId === fid && i.rowId === rowId && i.colId === colId),
  /** Nombre legible de una clave: familia + sus atributos (o su nombre libre). */
  invLabel: (state: AppState, item: InventoryItem): string => {
    const fam = state.invFamilies.find(f => f.id === item.familyId)
    if (!fam) return item.label || '—'
    if (!sel.invEsMatriz(fam)) return item.label || '—'
    const r = fam.rows.find(x => x.id === item.rowId)?.label ?? ''
    const c = fam.cols.find(x => x.id === item.colId)?.label ?? ''
    return [fam.name.replace(/s$/, ''), r, c].filter(Boolean).join(' · ')
  },
  /** Nivel de existencia de una clave, para pintarla.
   *  Umbrales FIJOS para todo el inventario (INV_ROJO / INV_NARANJA).
   *  Caso aparte: un CERO que nunca se ha contado no es "se acabó", es
   *  "no sabemos" — se deja en gris para no llenar la matriz de alarmas
   *  falsas mientras el inventario se termina de capturar. */
  invNivel: (item: InventoryItem): 'zero' | 'low' | 'mid' | 'ok' =>
    item.qty <= 0 ? (item.counted ? 'low' : 'zero')
      : item.qty <= INV_ROJO ? 'low'
        : item.qty <= INV_NARANJA ? 'mid'
          : 'ok',
  /** Resumen para los KPI de la vista. */
  invResumen: (state: AppState) => {
    const items = state.invItems
    const hoy = TODAY_ISO
    return {
      piezas: items.reduce((a, i) => a + i.qty, 0),
      claves: items.length,
      conExistencia: items.filter(i => i.qty > 0).length,
      // Mismo criterio que el color de la celda: lo que se ve en rojo es lo que cuenta aquí.
      porResurtir: items.filter(i => sel.invNivel(i) === 'low').length,
      sinContar: items.filter(i => !i.counted).length,
      movsHoy: state.invMoves.filter(m => (m.at || '').slice(0, 10) === hoy).length,
    }
  },
  /** Kardex de una clave, del más reciente al más viejo. */
  invMovesForItem: (state: AppState, itemId: string) =>
    state.invMoves.filter(m => m.itemId === itemId).sort((a, b) => (a.at < b.at ? 1 : -1)),
  /** Kardex completo ordenado (el fetch ya lo acota a los últimos movimientos). */
  invMovesRecientes: (state: AppState) =>
    [...state.invMoves].sort((a, b) => (a.at < b.at ? 1 : -1)),
  /** ¿Hay salidas de esta OC en el kardex? (`invConsumedOrders` cubre lo que ya no cabe
   *  en los últimos movimientos cargados.) */
  invConsumoEnKardex: (state: AppState, orderId: string) =>
    state.invConsumedOrders.includes(orderId)
    || state.invMoves.some(m => m.orderId === orderId && m.motivo === 'Salida a proyecto'),
  /** ¿Ya se resolvió el consumo de esta OC? En el kardex, o marcado a mano (fuera del sistema). */
  invConsumoCapturado: (state: AppState, orderId: string) =>
    sel.invConsumoEnKardex(state, orderId) || !!state.orders.find(o => o.id === orderId)?.consumoManual,
  /** Piezas de un paquete en texto ("2 × Charola Mini + 2 × Viga Mini"), × `veces` paquetes. */
  invKitDesc: (state: AppState, kit: InventoryKit, veces = 1) =>
    kit.components.map(c => {
      const it = state.invItems.find(i => i.id === c.itemId)
      return `${c.qty * veces} × ${it ? sel.invLabel(state, it) : 'clave eliminada'}`
    }).join(' + '),
  /** Paquetes (kits) en el orden definido. */
  invKits: (state: AppState) => [...state.invKits].sort((a, b) => a.position - b.position),
  /** Cuántos paquetes completos se arman con la existencia actual de sus piezas. */
  invKitArmables: (state: AppState, kit: InventoryKit) => {
    let n = Infinity
    for (const c of kit.components) {
      if (c.qty <= 0) continue
      n = Math.min(n, Math.floor((state.invItems.find(i => i.id === c.itemId)?.qty ?? 0) / c.qty))
    }
    return n === Infinity ? 0 : n
  },

  /** Proyecto RECHAZADO al que sigue ligada una OC (o undefined). Una OC así quedó
   *  "por reasignar": se marca en pantalla y no se puede autorizar hasta moverla o cancelarla. */
  orderRejectedProject: (state: AppState, o: Pick<Order, 'projectId'>) =>
    o.projectId ? state.rejectedProjects.find(p => p.id === o.projectId) : undefined,
  /** Comisiones de un proyecto. */
  commissionsForProject: (state: AppState, pid: string) => state.commissions.filter(c => c.projectId === pid),
  /** ¿El proyecto está ARCHIVADO (va al Historial)? = Finalizado + tiene comisiones y
   *  TODAS están pagadas, salvo que el usuario lo haya "restaurado" a Proyectos. */
  isProjectArchived: (state: AppState, p: Project): boolean => {
    if (p.stage !== 'finalizado' || p.restored) return false
    const cms = state.commissions.filter(c => c.projectId === p.id)
    return cms.length > 0 && cms.every(c => c.status === 'paid')
  },

  /* ---- Selectores de OC / Pagos (réplica de las fórmulas del Excel) ---- */
  order: (state: AppState, oid: string) => state.orders.find(o => o.id === oid),
  paymentsForOrder: (state: AppState, oid: string) =>
    state.payments.filter(p => p.orderId === oid).sort((a, b) => a.n - b.n),
  /** Pagado = suma de abonos con estado "Pagado" (Control OC!G). */
  ocPaid: (state: AppState, oid: string) =>
    state.payments.filter(p => p.orderId === oid && p.status === 'Pagado').reduce((a, p) => a + p.amount, 0),
  /** Saldo = Monto Total − Pagado (Control OC!H). */
  ocBalance: (state: AppState, oc: Order) => oc.amount - sel.ocPaid(state, oc.id),
  /** % Pagado (Control OC!I). */
  ocPct: (state: AppState, oc: Order) => (oc.amount ? sel.ocPaid(state, oc.id) / oc.amount : 0),
  /** Fecha último pago = máx. fecha de abonos "Pagado" (Control OC!J). */
  ocLastPayment: (state: AppState, oid: string) => {
    const ds = state.payments.filter(p => p.orderId === oid && p.status === 'Pagado').map(p => p.date)
    return ds.length ? ds.reduce((a, b) => (a > b ? a : b)) : ''
  },
  /** Fecha próximo pago = mín. fecha de abonos "Programado" (Control OC!K). */
  ocNextPayment: (state: AppState, oid: string) => {
    const ds = state.payments.filter(p => p.orderId === oid && p.status === 'Programado').map(p => p.date)
    return ds.length ? ds.reduce((a, b) => (a < b ? a : b)) : ''
  },
  /** Estatus calculado (Control OC!M). */
  ocStatus: (state: AppState, oc: Order): OcStatus => {
    if (oc.cancelled) return 'Cancelada'
    if (sel.ocBalance(state, oc) <= 0) return 'Liquidada'
    const next = sel.ocNextPayment(state, oc.id)
    if (next && next < TODAY_ISO) return 'Vencida'
    if (sel.ocPaid(state, oc.id) > 0) return 'Parcial'
    return 'Pendiente'
  },

  /* ---- Cobros del cliente (ingresos por proyecto) ---- */
  clientPaymentsForProject: (state: AppState, pid: string) =>
    state.clientPayments.filter(c => c.projectId === pid).sort((a, b) => a.n - b.n),
  /** Total de la venta con IVA (subtotal × 1.16), redondeado a centavos. */
  projectTotalConIva: (p: { ventaSubtotal?: number }) => Math.round((p.ventaSubtotal || 0) * 1.16 * 100) / 100,
  /** Compras/gastos del proyecto CON IVA = suma de OC no canceladas (Order.amount ya trae IVA). */
  projectComprasConIva: (state: AppState, pid: string) =>
    state.orders.filter(o => o.projectId === pid && !o.cancelled).reduce((a, o) => a + (o.amount || 0), 0),
  /** Costo REAL de servicios (flete + instalación) que asignó logística.
   *  Es SOLO de control/comparación contra el presupuesto: NO resta utilidad por sí mismo.
   *  El gasto real se descuenta cuando se paga vía un pago interno (projectInternalPaymentsCost). */
  projectServiciosCost: (_state: AppState, p: Project) => (p.freightCost || 0) + (p.installCost || 0),
  /** Gastos por pagos internos asociados al proyecto (flete, viáticos, maniobras…).
   *  Solo cuentan los ya PAGADOS: un pago pendiente/aprobado/programado aún no resta utilidad.
   *  Es el ÚNICO lugar por el que un gasto operativo baja la utilidad (evita doble conteo con Asignación). */
  projectInternalPaymentsCost: (state: AppState, pid: string) =>
    state.internalPayments
      // Los SIN FACTURA que se fueron a una lista de movimientos NO cuentan aquí:
      // su gasto se descuenta vía projectMovementsCost (evita descontar doble).
      .filter(p => p.projectId === pid && p.status === 'Pagado' && !p.movementId)
      .reduce((a, p) => a + (p.amount || 0), 0),
  /** Los MISMOS pagos internos pero a SUBTOTAL (sin IVA), para restarlos de la utilidad
   *  sin IVA:
   *   · SIN factura → no traen IVA: se restan tal cual.
   *   · CON factura → se usa el `subtotal` capturado; si es un pago viejo que no lo tiene,
   *     se deriva quitándole el IVA al total (amount / 1.16). */
  projectInternalPaymentsSub: (state: AppState, pid: string) =>
    state.internalPayments
      .filter(p => p.projectId === pid && p.status === 'Pagado' && !p.movementId)
      .reduce((a, p) => a + (p.sinFactura
        ? (p.amount || 0)
        : (p.subtotal != null ? p.subtotal : (p.amount || 0) / 1.16)), 0),
  /** Gastos por movimientos "por fuera" ligados al proyecto. Solo cuentan los AUTORIZADOS,
   *  no eliminados, y cuya LISTA ya tiene comprobante de pago (lista pagada): hasta que se
   *  sube el comprobante no se descuenta la utilidad. */
  projectMovementsCost: (state: AppState, pid: string) => {
    const paidLists = new Set(state.movementLists.filter(l => !!l.comprobantePath).map(l => l.id))
    return state.movements
      .filter(m => m.projectId === pid && m.status === 'Autorizado' && m.changedByDireccion !== 'removed' && paidLists.has(m.listId))
      .reduce((a, m) => a + (m.amount || 0), 0)
  },
  /** Utilidad SIN IVA = subtotal de la venta − subtotal de compras (OC) − pagos internos
   *  (a subtotal: a los con factura se les quita el IVA) − movimientos (sin factura, tal cual). */
  projectUtilidadSub: (state: AppState, p: Project) =>
    (p.ventaSubtotal || 0) - sel.projectComprasConIva(state, p.id) / 1.16
      - sel.projectInternalPaymentsSub(state, p.id)
      - sel.projectMovementsCost(state, p.id),
  /** Base para calcular comisiones = utilidad sin IVA (nunca negativa). */
  projectComisionBase: (state: AppState, p: Project) => Math.max(0, sel.projectUtilidadSub(state, p)),
  /** Cobrado = suma de cobros con estado "Cobrado". */
  projectCobrado: (state: AppState, pid: string) =>
    state.clientPayments.filter(c => c.projectId === pid && c.status === 'Cobrado').reduce((a, c) => a + c.amount, 0),
  /** Saldo por cobrar = total con IVA − cobrado. */
  projectSaldoCliente: (state: AppState, p: Project) => sel.projectTotalConIva(p) - sel.projectCobrado(state, p.id),
  /** ¿El proyecto ya tiene el anticipo del cliente COBRADO? (al menos un cobro real).
   *  Regla de negocio: no se puede emitir la OC al proveedor sin antes asegurar el ingreso. */
  projectHasAnticipo: (state: AppState, pid: string) =>
    state.clientPayments.some(c => c.projectId === pid && c.status === 'Cobrado' && c.amount > 0),
  /** ¿Se pagó (status "Pagado") algún abono/anticipo al proveedor en las OC del proyecto? */
  projectAnticipoProveedor: (state: AppState, pid: string) =>
    sel.ordersForProject(state, pid).some(o => sel.ocPaid(state, o.id) > 0),

  /* ---- Remisiones de salida ---- */
  remisionesForProject: (state: AppState, pid: string) =>
    state.remisiones.filter(r => r.projectId === pid).sort((a, b) => (a.date < b.date ? 1 : -1)),

  /* ---- Pagos internos ---- */
  internalPaymentsForProject: (state: AppState, pid: string) =>
    state.internalPayments.filter(p => p.projectId === pid),
  userName: (state: AppState, id: string) => (state.users.find(u => u.id === id) || ({} as User)).name || '—',

  /* ---- Vacaciones ---- */
  /** Empleado ligado al usuario (para "mis vacaciones"). */
  employeeForUser: (state: AppState, userId?: string) =>
    userId ? state.employees.find(e => e.userId === userId && e.active) : undefined,
  /** Paquetes de un empleado en orden de consumo FIFO: primero el que vence antes
   *  (sin vencimiento al final), y a igualdad, el más viejo. */
  vacEntitlementsFor: (state: AppState, empId: string) =>
    state.vacationEntitlements.filter(v => v.employeeId === empId).sort((a, b) => {
      if (a.expiresOn && b.expiresOn && a.expiresOn !== b.expiresOn) return a.expiresOn < b.expiresOn ? -1 : 1
      if (!!a.expiresOn !== !!b.expiresOn) return a.expiresOn ? -1 : 1
      return a.createdAt < b.createdAt ? -1 : 1
    }),
  /** Solicitudes de un empleado, de la más reciente a la más vieja. */
  vacRequestsFor: (state: AppState, empId: string) =>
    state.vacationRequests.filter(r => r.employeeId === empId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
  /** Saldo de un empleado. `vencidos` = disponibles dentro de paquetes ya vencidos
   *  (alerta: NO se descuentan solos, el gestor decide). */
  vacBalance: (state: AppState, empId: string) => {
    const pk = state.vacationEntitlements.filter(v => v.employeeId === empId)
    const asignados = pk.reduce((a, v) => a + v.days, 0)
    const tomados = pk.reduce((a, v) => a + v.daysTaken, 0)
    // `pagados` = POR PAGAR en nómina; `liquidados` = ya pagados. Ambos
    // descuentan del disponible (están comprometidos o ya cobrados).
    const pagados = pk.reduce((a, v) => a + v.daysPaid, 0)
    const liquidados = pk.reduce((a, v) => a + (v.daysSettled || 0), 0)
    const vencidos = pk.filter(v => v.expiresOn && v.expiresOn < TODAY_ISO)
      .reduce((a, v) => a + Math.max(0, v.days - v.daysTaken - v.daysPaid - (v.daysSettled || 0)), 0)
    return { asignados, tomados, pagados, liquidados, disponibles: asignados - tomados - pagados - liquidados, vencidos }
  },
}

/* ---- Vacaciones: helpers ---- */
/** Días de vacaciones por AÑOS de servicio cumplidos (LFT 2023, "vacaciones dignas"):
 *  año 1 → 12, +2 por año hasta 20 en el año 5; después +2 por cada bloque de 5
 *  (años 6-10 → 22, 11-15 → 24, …). Es el DEFAULT sugerido; el gestor puede ajustar. */
export function diasVacacionesLFT(anios: number): number {
  if (anios <= 0) return 0
  if (anios <= 5) return 10 + 2 * anios
  return 22 + 2 * Math.floor((anios - 6) / 5)
}
/** Años de servicio CUMPLIDOS a la fecha dada (default hoy). */
export function aniosServicio(hireDate: string, at: string = TODAY_ISO): number {
  if (!hireDate) return 0
  const h = new Date(hireDate + 'T00:00:00'), a = new Date(at + 'T00:00:00')
  let y = a.getFullYear() - h.getFullYear()
  if (a.getMonth() < h.getMonth() || (a.getMonth() === h.getMonth() && a.getDate() < h.getDate())) y--
  return Math.max(0, y)
}
/** Próximo aniversario de ingreso (ISO) a partir de hoy. */
export function proximoAniversario(hireDate: string): string {
  const h = new Date(hireDate + 'T00:00:00')
  const now = new Date(TODAY_ISO + 'T00:00:00')
  const d = new Date(now.getFullYear(), h.getMonth(), h.getDate())
  if (d <= now) d.setFullYear(d.getFullYear() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Días HÁBILES (L-V) de un rango inclusivo; 0 si el rango es inválido. */
export function businessDaysLV(start: string, end: string): number {
  if (!start || !end || end < start) return 0
  let n = 0
  const d = new Date(start + 'T00:00:00'), fin = new Date(end + 'T00:00:00')
  while (d <= fin) {
    const dow = d.getDay()
    if (dow !== 0 && dow !== 6) n++
    d.setDate(d.getDate() + 1)
  }
  return n
}

/** Siguiente folio consecutivo con prefijo (ej. nextFolio(remisiones, 'REM') → "REM-2026-001"). */
export function nextFolio(items: { number: string }[], prefix: string, year = new Date().getFullYear()): string {
  const max = items.reduce((m, it) => {
    const mt = /(\d+)\s*$/.exec(it.number || '')
    return mt ? Math.max(m, parseInt(mt[1], 10)) : m
  }, 0)
  return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`
}

/* ============================================================
   AUTO-AVANCE DE ETAPA (según las acciones del flujo)
   ============================================================
   Calcula la etapa que le corresponde a un proyecto por sus DATOS, dentro del
   tramo AUTOMÁTICO (asignación → pago). Devuelve null si aún no cumple ninguna
   condición automática. Las etapas manuales —registro, creación (confirmación
   del cliente) y las de logística (coordinación, instalación, finalizado)— NO
   las decide esta función. La reconciliación del store solo avanza, nunca
   regresa, y respeta el candado manual registro→creación. */
/* ============================================================
   Corte semanal de pagos SIN FACTURA (van a la lista de Movimientos)
   Los pagos se hacen los JUEVES; la ventana para entrar a la lista de ese
   jueves va de lunes hasta el jueves a las 2:00 pm. Pasado el corte, el gasto
   aprobado entra a la lista del jueves SIGUIENTE.
   ============================================================ */
export const CORTE_DIA = 4     // jueves (0 = domingo)
export const CORTE_HORA = 14   // 2:00 pm

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Jueves de pago al que entra un gasto aprobado AHORA (respeta el corte de las 2 pm). */
export function nextPayThursday(now: Date = new Date()): string {
  const dow = now.getDay()
  let diff = (CORTE_DIA - dow + 7) % 7            // días hasta el próximo jueves (0 = hoy)
  // Si hoy es jueves y ya pasaron las 2 pm, se pasa al jueves siguiente.
  if (diff === 0 && now.getHours() >= CORTE_HORA) diff = 7
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff)
  return isoDate(d)
}

/** Nombre sugerido de la lista de ese jueves (ej. "Lista jue 16 jul"). */
export function payListName(thursdayISO: string): string {
  const [y, m, d] = thursdayISO.split('-').map(Number)
  const f = new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'short', day: '2-digit', month: 'short' }).replace(/\.|,/g, '')
  return `Lista ${f}`
}

/** Info del corte para mostrar en la UI: jueves destino, fecha límite y tiempo restante. */
export function payCutoff(now: Date = new Date()): { thursday: string; deadline: Date; msLeft: number } {
  const thursday = nextPayThursday(now)
  const [y, m, d] = thursday.split('-').map(Number)
  const deadline = new Date(y, m - 1, d, CORTE_HORA, 0, 0)
  return { thursday, deadline, msLeft: deadline.getTime() - now.getTime() }
}

/** Días antes de la fecha ETA en que el proyecto entra a "Por Vencer". */
export const ENTREGA_EST_DIAS_PREVIOS = 5
export function autoStageFor(state: AppState, p: Project): StageId | null {
  // 7 · Pago Recibido — el cliente cubrió el total con IVA (incluye finiquito).
  const total = sel.projectTotalConIva(p)
  if (total > 0 && sel.projectCobrado(state, p.id) >= total - 0.5) return 'pago'
  const anticipoProveedor = sel.projectAnticipoProveedor(state, p.id)
  // 7 · Vencido — material en fabricación, la fecha ETA ya pasó y el cliente no ha pagado.
  // 6 · Por Vencer — material en fabricación y faltan ≤ 5 días para la fecha ETA.
  //     Se adelanta el salto a esta etapa para detectar a tiempo los proyectos
  //     próximos a vencer que aún no han recibido el pago del cliente.
  const etaDays = daysBetween(p.eta)
  if (anticipoProveedor && p.eta && etaDays != null) {
    if (etaDays < 0) return 'vencido'
    if (etaDays <= ENTREGA_EST_DIAS_PREVIOS) return 'entrega_est'
  }
  // 5 · Fabricación — se pagó anticipo al proveedor.
  if (anticipoProveedor) return 'fabricacion'
  // 4 · Orden de Compra — ya existe la OC del proyecto.
  if (sel.ordersForProject(state, p.id).length > 0) return 'compra'
  // 3 · Asignación — hay proveedor asignado (aún sin OC).
  if (p.suppliers.length > 0) return 'asignacion'
  return null
}

/* ============================================================
   REQUISITOS PARA AVANZAR DE ETAPA (etapas manuales de logística)
   ============================================================
   Devuelve el motivo (texto) si NO se puede avanzar a `target`, o null si se puede.
   Solo se evalúa al AVANZAR (no al regresar). Reglas:
   · Coordinación  → requiere costo de flete E instalación asignados.
   · Instalación   → requiere al menos una remisión de salida creada.
   · Finalizado    → requiere ≥1 OC del proyecto, el pedido FINIQUITADO (cliente liquidó
                     el total con IVA), la Carta fin de obra y ≥1 imagen de evidencia. */
export function stageBlockedReason(state: AppState, p: Project, target: StageId): string | null {
  if (target === 'coordinacion') {
    if (!((p.freightCost || 0) > 0 && (p.installCost || 0) > 0))
      return 'Para pasar a Coordinación primero asigna el costo de flete e instalación en "Asignación de servicios".'
  }
  if (target === 'instalacion') {
    if (sel.remisionesForProject(state, p.id).length === 0)
      return 'Para pasar a Instalación primero crea la remisión de salida del proyecto.'
  }
  if (target === 'finalizado') {
    // Sin OC no hubo compra: el proyecto no puede darse por terminado, salvo que esté
    // marcado como SURTIDO DE ALMACÉN PROPIO (material de aquí, sin OC a proveedor).
    if (!p.surtidoAlmacen && sel.ordersForProject(state, p.id).length === 0)
      return 'Para Finalizar el proyecto debe tener al menos una orden de compra, o estar marcado como "Surtido de almacén propio" en Editar datos.'
    // Finiquito: el cliente debe haber liquidado el total con IVA. Se calcula en vivo con
    // la misma regla que la reconciliación (no depende de que `finiquito` ya esté guardado).
    const totalCliente = sel.projectTotalConIva(p)
    const saldo = totalCliente - sel.projectCobrado(state, p.id)
    if (!(totalCliente > 0) || saldo > 0.5)
      return totalCliente > 0
        ? `Para Finalizar el pedido debe estar finiquitado: el cliente aún debe ${fmtMoney(saldo)}.`
        : 'Para Finalizar el proyecto necesita un monto de venta y el cobro total del cliente.'
    if (!p.docs?.cartaFin?.ok)
      return 'Para Finalizar primero sube la Carta fin de obra (carta de terminación).'
    if (!(p.docs?.evidencia || []).some(d => d.ok))
      return 'Para Finalizar primero sube al menos una imagen de evidencia de la obra terminada.'
  }
  return null
}
