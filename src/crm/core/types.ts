// ============================================================
//  MODELO DE DATOS DEL CRM
//  Tipos compartidos por todos los módulos.
// ============================================================
import type { IconName } from './icons'

/** Las 11 etapas del pipeline, en orden. */
export type StageId =
  | 'registro'
  | 'creacion'
  | 'asignacion'
  | 'compra'
  | 'fabricacion'
  | 'entrega_est'
  | 'vencido'
  | 'pago'
  | 'coordinacion'
  | 'instalacion'
  | 'finalizado'

export interface Stage {
  id: StageId
  n: number
  label: string
  short: string
  color: string
  icon: IconName
  hint: string
}

export interface Seller {
  id: string
  name: string
  initials: string
  rate: number
  /** Comisión "override": % que este vendedor gana sobre las ventas de TODOS los demás
   *  (además de su propio `rate` en sus ventas). Solo lo tienen casos especiales. 0 / undefined = sin override. */
  overrideRate?: number
}

/** Roles de acceso. Por ahora todos ven todo; a futuro se limitará por rol. */
/** superadmin = acceso total + cosas exclusivas (p. ej. suplantar usuarios).
 *  admin = gestión normal. El resto son roles operativos. */
export type Role = 'superadmin' | 'admin' | 'ventas' | 'logistica' | 'almacen' | 'direccion' | 'ingenieria' | 'marketing'

export interface User {
  id: string
  name: string
  email: string
  password?: string       // solo se usa al CREAR/cambiar (lo maneja Supabase Auth, no se guarda en la tabla)
  role: Role
  initials: string
  title?: string          // puesto / cargo
  active: boolean
}

export interface Client {
  id: string
  name: string              // Nombre comercial
  city: string
  contact: string
  phone: string
  email: string
  since: string
  /* ---- Datos fiscales (SAT) — opcionales ---- */
  razonSocial?: string      // Razón social
  rfc?: string
  regimenFiscal?: string    // clave SAT, p.ej. '601'
  cp?: string               // código postal
  usoCFDI?: string
  diasCredito?: number
  limiteCredito?: number
  metodoPago?: string
  formaPago?: string
  /* ---- Alta con aprobación: un vendedor puede proponer un cliente; queda
     "pending" hasta que un administrador lo aprueba (o lo rechaza = se elimina). ---- */
  pending?: boolean          // true = propuesto por un vendedor, falta aprobación del admin
  requestedBy?: string       // userId de quien lo propuso
}

export interface Supplier {
  id: string
  name: string
  cat: string
  contact: string
  phone: string
  email: string
  city: string
  rating: number
  active: boolean
  notes: string
  /* ---- Campos del catálogo de proveedores (Excel) — opcionales ---- */
  direccion?: string
  diasCredito?: number       // Días Crédito
  cuentaBanco?: string       // Cuenta / Banco
  prefijo?: string           // Prefijo de Factura (p.ej. "IR")
  /** ¿Las OC de este proveedor las TRABAJA ALMACÉN? Solo esas entran a la cola.
   *  OJO: no es "interno vs externo". Hay proveedores con los que sí se trabaja
   *  (un herrero, por ejemplo) cuyo material no pasa por almacén: esos van en false.
   *  El nombre de la columna es `interno` por historia; lo que decide es esto. */
  interno?: boolean
}

/* ============================================================
   ÓRDENES DE COMPRA + PAGOS (modelo del Excel "Control OC")
   ============================================================ */

/** Condiciones de pago de la OC (Config!E). */
export type Condicion =
  | 'Contado'
  | 'Crédito'
  | 'Anticipo'
  | 'Contra entrega'
  | 'Parcialidades'

/** Estatus de la OC — CALCULADO a partir de sus abonos (Config!A). */
export type OcStatus =
  | 'Pendiente'
  | 'Parcial'
  | 'Liquidada'
  | 'Vencida'
  | 'Cancelada'

/** Estado de cada abono/pago (Config!C). */
export type PaymentStatus = 'Pagado' | 'Programado' | 'Cancelado'

/** Partida de material dentro de una OC (lista que sube el vendedor). */
export interface OcItem {
  id: string
  parte?: string            // No. de parte (del cotizador)
  color?: string            // Color
  material?: string         // Material (ej. Columna, Viga Primaria)
  description: string       // Descripción
  dimensiones?: string      // Dimensiones
  qty: number               // cantidad
  unitPrice: number         // costo unitario
  supplierId?: string       // proveedor de esta partida (puede diferir del de la OC)
}

/** Orden de Compra (hoja "Control OC"). */
export interface Order {
  id: string
  number: string            // OC
  date: string              // Fecha OC
  supplierId: string        // Proveedor
  description: string       // Descripción
  conditions: string        // Condiciones (texto libre, p.ej. "50% anticipo - 30 días finiquito")
  amount: number            // Monto Total (con IVA si hay materiales)
  responsible: string       // Responsable (vendedor)
  file: string              // archivo adjunto (OC firmada) — nombre visible
  filePath?: string         // ruta del adjunto en Supabase Storage
  deliveryDate?: string     // fecha estimada de entrega de la OC
  /** Comentario sobre la entrega (vista "Fechas de entrega"). Se guarda aparte del resto
   *  de la OC (acción SET_ORDER_ENTREGA), no desde su formulario. Columna de step48. */
  deliveryNotes?: string
  projectId?: string        // proyecto asociado
  items?: OcItem[]          // lista de materiales (opcional)
  cancelled?: boolean       // override manual → Estatus "Cancelada"
  /** Consumo de inventario resuelto A MANO (fuera del sistema): deja de aparecer
   *  como pendiente en Inventario → Consumo por OC. No toca el kardex. */
  consumoManual?: boolean
  /** Autorización de la OC (step50). Toda OC nueva nace 'pendiente' y la libera el
   *  autorizador (vista "Autorizar OC"). Sin valor = autorizada (OC anteriores al paso 50).
   *  Mientras está pendiente no entra a almacén, no admite abonos y su PDF sale marcado. */
  authStatus?: 'pendiente' | 'autorizada'
  authBy?: string           // nombre de quien autorizó
  authAt?: string           // ISO de la autorización
  authRequestedBy?: string  // id del usuario que la mandó a autorizar (se le avisa al autorizarla)
}

/** Estado de un cobro al cliente. */
export type ClientPaymentStatus = 'Cobrado' | 'Programado' | 'Cancelado'

/** Cobro que el CLIENTE nos hace por un proyecto (ingreso). */
export interface ClientPayment {
  id: string
  projectId: string         // proyecto al que pertenece el cobro
  n: number                 // No. de cobro
  date: string              // Fecha
  amount: number            // Importe
  concept: string           // Concepto (Anticipo, Finiquito, Abono…)
  method: string            // Forma de pago / Ref.
  status: ClientPaymentStatus
  comments: string
  file?: string             // Comprobante de pago — nombre visible
  filePath?: string         // Ruta del comprobante en Supabase Storage
}

/** Abono / pago de una OC (hoja "Pagos"). */
export interface Payment {
  id: string
  orderId: string           // OC (id interno)
  n: number                 // No. Abono
  date: string              // Fecha Pago
  amount: number            // Importe
  method: string            // Método / Ref.
  status: PaymentStatus     // Estado Pago
  comments: string          // Comentarios
}

/* ============================================================
   REMISIONES DE SALIDA DE MATERIAL (módulo de logística)
   ============================================================ */

/** Estatus de una remisión de salida. */
export type RemisionStatus = 'Borrador' | 'Emitida' | 'Entregada' | 'Cancelada'

/** Partida de material que sale en una remisión. */
export interface RemisionItem {
  id: string
  code?: string             // Código del material (CODIGO en la remisión)
  description: string       // Descripción del material
  qty: number               // Cantidad
  unit?: string             // Unidad (pza, tarima, ml…)
  orderId?: string          // OC de la que salió la partida (vacío = capturada a mano / Excel)
  orderNumber?: string      // Número de esa OC, copiado para el PDF y por si la OC cambia después
}

/** Cómo se entrega el material: el cliente lo recoge en almacén, se lleva a su
 *  domicilio, o se manda a la sucursal de la paquetería (ocurre). */
export type RemisionDeliveryType = 'recoleccion' | 'domicilio' | 'ocurre'

/** Almacén del que sale el material: Guadalajara o Ciudad de México. */
export type RemisionOrigin = 'GDL' | 'CDMX'

/** Domicilio exacto de entrega de una remisión (columna `address`, step49). */
export interface RemisionAddress {
  calle?: string
  numero?: string
  colonia?: string
  municipio?: string
  estado?: string           // catálogo ESTADOS_MX
  cp?: string
}

/** Remisión de salida del material hacia el destino del proyecto. */
export interface Remision {
  id: string
  number: string            // Folio de remisión (ej. REM-2026-001)
  projectId: string         // Proyecto asociado
  date: string              // Fecha de salida
  carrierId?: string        // Proveedor de flete / transportista (Supplier)
  destination: string       // Domicilio en una línea (se arma de `address`; texto libre en remisiones viejas)
  address?: RemisionAddress // Domicilio exacto por campos (step49)
  deliveryType?: RemisionDeliveryType  // Cómo se entrega (step49); vacío en remisiones anteriores
  origin?: RemisionOrigin   // Almacén del que sale el material (step49); vacío = GDL
  division?: string         // Formato del PDF: 'CC Racks' | 'Racks Tapatíos' (DIVISIONES); vacío = CC Racks
  phone?: string            // Teléfono de contacto en destino (autollenado del cliente, editable)
  receivedBy?: string       // Persona que recibe en destino
  items: RemisionItem[]     // Partidas de material que salen
  status: RemisionStatus
  notes: string
  file: string              // Archivo adjunto (remisión firmada) — nombre visible
  filePath?: string         // Ruta del adjunto en Supabase Storage
  createdBy: string         // userId de quien la creó
  createdAt: string         // ISO
}

/* ============================================================
   PAGOS INTERNOS (logística cotiza → admin aprueba → se paga)
   ============================================================ */

/** Categoría del pago interno (gasto operativo de logística). */
export type InternalPaymentCategory = 'Flete' | 'Instalación' | 'Viáticos' | 'Maniobras' | 'Material' | 'Otro'

/** Estatus del pago interno a lo largo del flujo de aprobación.
 *  Pendiente → (admin) Aprobado | Rechazado → (logística) Programado → Pagado. */
export type InternalPaymentStatus =
  | 'Pendiente'     // creado por logística, espera aprobación del admin
  | 'Aprobado'      // admin lo aprobó; listo para programar/pagar
  | 'Rechazado'     // admin lo rechazó (con motivo)
  | 'Programado'    // logística agendó la fecha de pago
  | 'Pagado'        // ya se ejecutó el pago
  | 'Cancelado'     // logística lo canceló
  /** SIN FACTURA aprobado: se convirtió en un movimiento de la lista semanal.
   *  Ya no se paga por aquí; el gasto descuenta utilidad cuando la LISTA se marca pagada. */
  | 'En movimientos'

/** Solicitud de pago interno (flete, instalación, viáticos…) que requiere
 *  aprobación del administrador antes de proceder. */
export interface InternalPayment {
  id: string
  concept: string                 // Concepto del pago
  category: InternalPaymentCategory
  projectId?: string              // Proyecto relacionado (opcional)
  supplierId?: string             // Proveedor a pagar (opcional)
  amount: number                  // TOTAL a pagar (con IVA si lleva factura)
  /** Solo para pagos CON FACTURA: monto sin IVA capturado por logística.
   *  El `amount` = subtotal × 1.16. Es lo que resta de la utilidad SIN IVA. */
  subtotal?: number
  origen?: string                 // Ubicación de origen (para Flete / Instalación)
  destino?: string                // Ubicación de destino (para Flete / Instalación)
  scheduledDate?: string          // Fecha en que se quiere agendar el pago
  status: InternalPaymentStatus
  requestedBy: string             // userId del solicitante (logística)
  approvedBy?: string             // userId del admin que decidió
  decidedAt?: string              // ISO de la aprobación/rechazo
  rejectReason?: string           // Motivo si se rechazó
  notes: string                   // Notas / justificación
  file: string                    // Cotización adjunta — nombre visible
  filePath?: string               // Ruta del adjunto en Supabase Storage
  comprobante?: string            // Comprobante de pago — nombre visible (requisito para liberar/pagar)
  comprobantePath?: string        // Ruta del comprobante en Supabase Storage
  /** SIN FACTURA: al aprobarse NO sigue el flujo normal; se manda como movimiento a la
   *  lista semanal (que autoriza Dirección). Sin marcar / false = con factura (flujo normal). */
  sinFactura?: boolean
  movementId?: string             // movimiento generado al aprobar (si es sin factura)
  movementListId?: string         // lista de movimientos a la que entró
  createdAt: string               // ISO
}

/** Estatus de una LISTA de movimientos "por fuera" (cada jueves = una lista).
 *  Borrador → (admin envía) Pendiente → (dirección) Autorizada | Rechazada. */
export type MovementListStatus = 'Borrador' | 'Pendiente' | 'Autorizada' | 'Rechazada'

/** Lista semanal de gastos "por fuera" que autoriza Dirección. Agrupa sus
 *  movimientos y guarda su propio saldo de cuenta (snapshot). */
export interface MovementList {
  id: string
  name: string              // nombre de la lista (ej. "Lista jue 26 jun")
  date: string              // fecha de la lista (default hoy)
  bankBalance: number       // saldo de cuenta capturado para ESTA lista
  status: MovementListStatus
  createdBy: string         // userId de quien la armó
  sentAt?: string           // ISO en que se envió a autorización
  authorizedBy?: string     // userId de dirección que decidió
  decidedAt?: string        // ISO de la autorización/rechazo
  rejectReason?: string     // motivo si se rechazó
  comprobante?: string      // comprobante de pago de la lista — nombre visible
  comprobantePath?: string  // ruta del comprobante en Supabase Storage. Al subirlo, la lista
                            // se considera PAGADA y recién entonces descuenta utilidad.
  createdAt: string         // ISO
}

/** Estatus de un movimiento individual dentro de una lista. */
export type MovementStatus = 'Pendiente' | 'Autorizado' | 'Rechazado'

/** Movimiento "por fuera" perteneciente a una lista. Puede ligarse opcionalmente
 *  a un proyecto (descuenta de su utilidad cuando queda Autorizado). */
export interface Movement {
  id: string
  listId: string            // lista a la que pertenece
  date: string              // fecha del movimiento (default hoy)
  description: string        // concepto libre (ej. "Flete Cristian Morales", "Nóminas")
  amount: number
  projectId?: string        // proyecto ligado (opcional)
  status: MovementStatus
  createdBy: string         // userId de quien lo creó
  authorizedBy?: string     // userId de dirección que decidió
  decidedAt?: string        // ISO de la autorización/rechazo
  rejectReason?: string     // motivo si se rechazó
  /** Marca de intervención de Dirección sobre la lista ya enviada (Pendiente):
   *  'added' = lo agregó Dirección, 'edited' = lo modificó, 'removed' = lo eliminó (borrado suave,
   *  sigue visible tachado y no suma al total). Dirección es la autoridad final. */
  changedByDireccion?: 'added' | 'edited' | 'removed'
  /** Si nació de un pago interno SIN FACTURA aprobado, guarda su id (trazabilidad). */
  internalPaymentId?: string
  createdAt: string         // ISO
}

/** Configuración global de la app (valores escalares persistidos). */
export interface AppSettings {
  bankBalance: number       // saldo de la cuenta bancaria (manual) — en desuso (cada lista guarda el suyo)
  /** Días de trabajo por talla de almacén (Chico / Mediano / Grande). */
  whDays: WarehouseDays
  /** Metas de ventas por mes ('YYYY-MM' → subtotal sin IVA). Editable por admin.
   *  Un mes sin meta capturada hereda la del mes anterior más reciente (o el default). */
  salesGoals: Record<string, number>
  /** Metas PERSONALES por mes ('YYYY-MM' → { vendedorId → subtotal sin IVA }).
   *  Quien no tiene meta propia recibe el reparto (meta del equipo ÷ vendedores).
   *  Misma herencia que salesGoals: un mes sin captura toma la del mes anterior
   *  más reciente para ese vendedor; `null` = "vuelve al reparto" desde ese mes. */
  salesGoalsPersonal: Record<string, Record<string, number | null>>
}

export const SALES_GOAL_DEFAULT = 6_400_000

/** Referencia a un documento adjunto. `path` = ruta en Supabase Storage. */
export interface DocRef {
  name: string
  ok: boolean
  path?: string
}

export interface ProjectDocs {
  /** Cotizaciones en PDF (varias: a veces se cotizan opciones o fases). Los
   *  proyectos viejos guardaban UN objeto; api.normalizeDocs lo vuelve lista. */
  cotizacion: DocRef[]
  layout: DocRef            // Lay out
  anticipo: DocRef          // Comprobante de anticipo
  ordenCompra: DocRef[]     // Órdenes de compra (una por OC generada; varios espacios)
  finiquito: DocRef         // Comprobante de finiquito
  remision: DocRef          // Remisión de salida
  cartaFin: DocRef          // Carta fin de obra
  /** Excel(es) del proyecto: cotizadores / control en hoja de cálculo (varios).
   *  Mismo legado que `cotizacion`: objeto único → lista. */
  excel: DocRef[]
  evidencia?: DocRef[]      // Imágenes de evidencia de obra terminada (varias). Requisito para finalizar.
}

/** Estado de pago / finiquito. */
export type PayStatus = 'paid' | 'pending'

export interface Project {
  id: string
  code: string
  stage: StageId
  client: string
  seller: string
  city: string
  entidad?: string          // Estado de la república al que va (catálogo ESTADOS_MX); aparte de la ciudad
  division?: string            // 'CC Racks' | 'Racks Tapatíos' (catálogo DIVISIONES); obligatorio al registrar, vacío en registros viejos
  alias?: string            // Nombre interno / alias con el que el vendedor ubica al cliente (la razón social a veces no la reconocen)
  origen?: string           // Origen del lead/venta (Google ADS, CTC Ad…)
  anuncioCodigo?: string    // Anuncio individual de la campaña CTC (CCMR 101…); solo división CC Racks (catálogo ANUNCIOS_CTC)
  sistemaVendido?: string   // Sistema vendido (tipo de rack/solución)
  ventaSubtotal?: number    // Subtotal de la venta (YA incluye flete e instalación). IVA y total se calculan de aquí.
  freight: number           // Presupuesto de flete (informativo; incluido en ventaSubtotal)
  install: number           // Presupuesto de instalación (informativo; incluido en ventaSubtotal)
  /* ---- Asignación de servicios (logística): proveedor + costo REAL ---- */
  freightSupplierId?: string  // proveedor de flete asignado
  freightCost?: number        // costo real del flete (lo que cobra el proveedor) — resta utilidad
  installSupplierId?: string  // proveedor de instalación (cuadrilla) asignado
  installCost?: number        // costo real de instalación — resta utilidad
  weeks: number
  obs: string
  docs: ProjectDocs
  suppliers: string[]
  eta: string
  finiquito: PayStatus
  created: string
  updated: string
  closedOn?: string
  remision?: string
  /** "Restaurado": el usuario lo regresó del Historial a Proyectos manualmente, así que
   *  NO se vuelve a archivar aunque esté finalizado con comisiones pagadas. */
  restored?: boolean
  /** Pedido SURTIDO DE ALMACÉN PROPIO: no lleva OC a proveedor. Lo marca admin/logística
   *  y permite Finalizar sin OC (la regla general exige al menos una). */
  surtidoAlmacen?: boolean
  /** RECHAZADO (step51): el proyecto ya NO se borra al rechazarlo; queda marcado con quién,
   *  cuándo y por qué. Los rechazados viven en `state.rejectedProjects` (no en `projects`),
   *  así que ninguna pantalla ni reporte los cuenta; un admin puede restaurarlos. */
  rejected?: { at: string; by: string; reason: string }
}

/** Qué hacer con una OC viva del proyecto que se rechaza. */
export type RejectOrderDecision =
  | { id: string; action: 'cancel' }            // la OC se cancela (y sale de la cola de almacén)
  | { id: string; action: 'move'; to: string }  // pasa a otro proyecto
  | { id: string; action: 'keep' }              // se queda ligada al rechazado: queda marcada y no se puede autorizar
/** Qué hacer con los cobros del proyecto que se rechaza. */
export type RejectCobrosDecision =
  | { action: 'move'; to: string }              // pasan a otro proyecto (con su abono del banco)
  | { action: 'delete' }                        // se eliminan; su abono del banco vuelve a "sin asignar"

export type CommissionStatus = 'paid' | 'pending'

export interface Commission {
  id: string
  projectId: string
  seller: string
  amount: number
  status: CommissionStatus
  month: string
  /** Monto AJUSTADO A MANO por Dirección/Admin: el recálculo (automático o manual)
   *  respeta este importe en vez de volver a aplicar la fórmula. */
  manual?: boolean
}

export interface Activity {
  id: string
  t: string
  icon: IconName
  who: string
  txt: string
  tgt: string
  kind: 'done' | 'money' | 'new' | 'work' | 'info'
}

/** Tipos de notificación.
 *  - project_created: un vendedor registró una venta → se avisa a los administradores.
 *  - client_anticipo_paid: entró el primer cobro del cliente → se avisa a admins (ya pueden emitir la OC).
 *  - project_due_soon: el proyecto entró a "Por Vencer" (≤5 días de entrega y sin pagar) → se avisa a admins.
 *  - project_overdue: el proyecto entró a "Vencido" (la fecha de entrega ya pasó y sigue sin pagar) → se avisa a admins.
 *  - project_paid: el cliente liquidó el total → se avisa a logística (coordinar envío/instalación).
 *  - internal_payment_requested: logística solicitó un pago interno → se avisa a los administradores.
 *  - internal_payment_decided: el admin aprobó/rechazó un pago interno → se avisa al solicitante. */
export type NotificationKind =
  | 'project_assigned'
  | 'project_created'
  | 'client_anticipo_paid'
  | 'project_due_soon'
  | 'project_overdue'
  | 'project_paid'
  | 'internal_payment_requested'
  | 'internal_payment_decided'
  | 'movements_submitted'        // admin envió la lista de movimientos → se avisa a dirección
  | 'movement_decided'           // dirección autorizó/rechazó la lista → se avisa al creador
  | 'movement_changed'           // dirección modificó (agregó/editó/eliminó) la lista → se avisa al creador
  | 'client_pending'             // un vendedor propuso un cliente nuevo → se avisa a los administradores
  | 'project_stage_moved'        // el proyecto cambió de etapa → se avisa a SU vendedor
  | 'project_rejected'           // se rechazó (eliminó) un proyecto con motivo → se avisa a los admins
  | 'warehouse_queued'           // entró un proyecto a la cola de almacén → se avisa a Almacén
  | 'warehouse_done'             // almacén dejó LISTA una OC (preparada, espera salir) → se avisa a logística y al vendedor
  | 'vacation_requested'         // alguien solicitó vacaciones → se avisa a admin/superadmin/dirección
  | 'vacation_decided'           // se aprobó/rechazó la solicitud → se avisa al solicitante
  | 'oc_auth_requested'          // se creó/modificó una OC → se avisa al autorizador de OC
  | 'oc_authorized'              // se autorizó la OC → se avisa a quien la mandó a autorizar

/** Notificación dirigida a un usuario concreto (a diferencia del feed de
 *  actividad, que es global). Se entrega por id de usuario destinatario. */
export interface Notification {
  id: string
  userId: string          // destinatario (id de usuario)
  kind: NotificationKind
  title: string
  body: string
  read: boolean
  createdAt: string       // ISO
  projectId?: string      // entidad relacionada (para abrir el detalle)
  internalPaymentId?: string  // pago interno relacionado (para abrir el detalle)
  movementId?: string     // movimiento relacionado (para abrir el detalle)
  movementListId?: string // lista de movimientos relacionada (para abrir el detalle)
  actorName?: string      // quién la originó
}

/* ============================================================
   VACACIONES — empleados, paquetes de días y solicitudes
   ============================================================ */

/** Trabajador (RH). No todos tienen login: `userId` liga al usuario del CRM
 *  cuando existe (así ve y pide lo suyo); sin userId, lo gestiona un admin. */
export interface Employee {
  id: string
  name: string
  hireDate: string        // ISO (fecha de entrada)
  userId?: string         // usuario del CRM ligado (opcional)
  active: boolean
  createdAt: string
}

/** PAQUETE de días de vacaciones. Cada aniversario genera uno (LFT, editable).
 *  Saldo del paquete = days − daysTaken − daysPaid − daysSettled. El vencimiento
 *  es SUAVE: pasar la fecha solo alerta en la UI, nunca descuenta solo. */
export interface VacationEntitlement {
  id: string
  employeeId: string
  label: string           // "Año 5 (2026)", "Saldo inicial…"
  days: number            // otorgados
  daysTaken: number       // tomados (descanso)
  daysPaid: number        // POR PAGAR en nómina (comprometidos; se liquidan a fin de año)
  daysSettled: number     // YA PAGADOS en nómina (liquidados): al pagarlos se mueven aquí
  obtainedOn?: string     // aniversario que lo generó (ISO)
  expiresOn?: string      // aniversario + 6 meses (ISO)
  notes: string
  createdAt: string
}

export type VacationRequestStatus = 'Pendiente' | 'Aprobada' | 'Rechazada' | 'Cancelada'

/** Solicitud de vacaciones (flujo espejo de pagos internos). */
export interface VacationRequest {
  id: string
  employeeId: string
  startDate: string       // ISO
  endDate: string         // ISO
  days: number            // hábiles L-V del rango
  notes: string
  status: VacationRequestStatus
  requestedBy?: string    // usuario que capturó (el empleado o un admin)
  decidedBy?: string
  decidedAt?: string
  rejectReason?: string
  createdAt: string
}

/** Anuncio dentro de una campaña de marketing. Toma un trozo del presupuesto total
 *  de la campaña; el % es derivado (amount / campaign.budget). */
export interface CampaignAd {
  id: string
  name: string            // nombre del anuncio (ej. "Anuncio 1", "Google ADS Mezzanines")
  amount: number          // presupuesto asignado al anuncio (MXN)
}

/** Campaña de marketing: presupuesto total repartido entre 1..n anuncios.
 *  La ve el rol Marketing (y admin). */
export interface Campaign {
  id: string
  name: string            // nombre de la campaña
  budget: number          // presupuesto TOTAL de la campaña (MXN)
  ads: CampaignAd[]       // anuncios que la componen (con su % del total)
  createdBy?: string      // usuario que la registró
  createdAt: string       // ISO
}

/* ---- PEDIDOS DE MATERIAL ----
   Registro ligero de "alguien pidió material": quién, cuándo, qué y cuándo llega.
   Sirve para saber qué está pedido y cuándo va a llegar. NO es una OC: no lleva
   importes, pagos ni afecta inventario. */
export interface MaterialRequestItem {
  id: string
  description: string     // qué se pidió
  qty: string             // cantidad en texto libre ("20", "3 cajas", "120 m")
}
/** 'pedido' = ya se pidió y no ha llegado · 'recibido' = ya llegó · 'cancelado'. */
export type MaterialRequestStatus = 'pedido' | 'recibido' | 'cancelado'
export interface MaterialRequest {
  id: string
  requestedBy: string     // quién lo solicitó (nombre, texto libre)
  requestedAt: string     // 'YYYY-MM-DD' — cuándo se pidió
  supplier: string        // a quién se le pidió (texto libre)
  reference?: string      // para qué es: proyecto, cliente, stock…
  items: MaterialRequestItem[]
  eta?: string            // 'YYYY-MM-DD' — cuándo se espera que llegue
  status: MaterialRequestStatus
  receivedAt?: string     // 'YYYY-MM-DD' — cuándo llegó de verdad
  notes?: string
  createdBy?: string
  createdAt: string       // ISO
}

/* ============================================================
   BANCOS — renglones del estado de cuenta importados (BBVA .exp/.txt)
   ============================================================ */
export type BankTxKind = 'abono' | 'cargo'
/** Clasificación automática (editable) de un abono:
 *  cliente = cobro de un cliente (pendiente de asignar a proyecto)
 *  tpv = venta con terminal punto de venta · efectivo = depósito en efectivo
 *  devolucion = SPEI devuelto (no es ingreso) · prueba = transferencia de $0.01
 *  no_aplica = marcado a mano como "no es cobro" (traspasos, reembolsos…) */
export type BankTxCategory = 'cliente' | 'tpv' | 'efectivo' | 'devolucion' | 'prueba' | 'no_aplica'
export interface BankTransaction {
  id: string
  bank: string              // 'BBVA'
  date: string              // YYYY-MM-DD
  kind: BankTxKind
  amount: number
  balance?: number          // saldo después del movimiento (como lo reporta el banco)
  concept: string           // texto completo del banco
  detail: string            // texto libre del pagador ("PAGO FACTURA 1750")
  reference: string         // clave de rastreo / referencia
  numRef: string            // referencia numérica: SPEI → la que capturó el cliente (suele ser folio de factura); cuenta BBVA → id del pagador
  bankFrom: string          // banco emisor (SPEI)
  hash: string              // huella única del renglón (dedupe entre importaciones)
  category: BankTxCategory
  projectId?: string        // proyecto al que se asignó el abono
  clientPaymentId?: string  // cobro (client_payments) ligado
  paymentCreated: boolean   // el cobro se creó desde este abono (se borra al desasignar)
  notes: string
  importedBy?: string
  importedAt: string        // ISO
}

/** Documento fiscal ligado a un abono: factura (CFDI tipo I) o complemento de pago (tipo P).
 *  Un abono puede tener varios; el estado (Sin factura / Falta complemento / Facturado)
 *  se calcula en core/cfdi.ts. Los datos se leen del XML al subirlo (editables). */
export type CfdiKind = 'factura' | 'complemento'
export interface CfdiDoc {
  id: string
  bankTxId: string          // abono al que pertenece
  projectId?: string        // proyecto del abono al momento de cargarlo
  kind: CfdiKind
  uuid: string              // folio fiscal
  serie: string
  folio: string
  fecha: string             // factura: emisión · complemento: fecha de pago (YYYY-MM-DD)
  total: number             // factura: Total · complemento: Monto pagado
  metodoPago: string        // PUE | PPD (factura)
  rfcReceptor: string
  nombreReceptor: string
  relatedUuid: string       // complemento: UUID de la factura que paga
  pdf?: string
  pdfPath?: string
  xml?: string
  xmlPath?: string
  notes: string
  createdBy?: string
  createdAt: string         // ISO
}

/** Etapa de seguimiento de un prospecto (antes de convertirlo en Proyecto). */
export type ProspectEstado = 'Nuevo' | 'Contactado' | 'Cotizado' | 'Negociación'
/** Resultado/desenlace del prospecto. 'Vendido' habilita registrar la venta (Proyecto). */
export type ProspectResultado = 'En espera' | 'Vendido' | 'Perdido'

/** Comentario dentro del hilo de seguimiento de un prospecto. */
export interface ProspectComment {
  id: string
  author: string       // userId de quien comentó
  authorName: string   // nombre (snapshot) para mostrar aunque cambie el usuario
  text: string
  at: string           // ISO
}

/** Evaluación rápida de calidad del prospecto. Cada criterio se califica 5, 3 o 1.
 *  Puntaje = suma de los 5 criterios (5 a 25):
 *  20-25 Caliente · 15-19 Bueno · 10-14 Tibio · <10 Frío. */
export interface ProspectEvaluation {
  necesidad: number      // A. Necesidad real
  autoridad: number      // B. Autoridad de decisión
  informacion: number    // C. Información técnica
  urgencia: number       // D. Urgencia
  presupuesto: number    // E. Presupuesto o avance
  at?: string            // ISO de la evaluación
  by?: string            // userId de quien evaluó
  byName?: string        // nombre (snapshot)
}

/** Prospecto / lead que un vendedor gestiona ANTES de registrar la venta como Proyecto.
 *  Guarda datos sueltos del contacto; al marcarse como Vendido se puede convertir en
 *  Proyecto prellenando el formulario con estos datos. */
export interface Prospect {
  id: string
  /** Folio consecutivo (se muestra PROS-0001). Lo asigna la BASE al crear el prospecto
   *  (step47) y no cambia: es la clave para rastrearlo hasta su venta. El front solo lo lee. */
  folio?: number
  name: string                 // Nombre del prospecto / contacto
  seller: string               // vendedor dueño del prospecto (seller id)
  empresa?: string
  email?: string
  phone?: string
  city?: string
  entidad?: string             // Estado de la república (catálogo ESTADOS_MX); aparte de la ciudad
  division?: string               // 'CC Racks' | 'Racks Tapatíos' (catálogo DIVISIONES); obligatorio al registrar
  fechaAsignacion?: string     // Fecha de asignación (ISO date)
  estado: ProspectEstado
  ultimoContacto?: string      // Fecha del último contacto (ISO date); base del "Seguimiento"
  /** Cotización principal (legado, se conserva = primera de `cotizaciones`). */
  cotizacion?: string          // Nombre del archivo de cotización
  cotizacionPath?: string      // Ruta del archivo en Storage
  /** Cotizaciones del prospecto (hasta 10; también llegan de Raxium): a veces se cotiza más de una opción. */
  cotizaciones?: { name: string; path?: string }[]
  costo?: number               // COSTO / monto cotizado (prellenaría el subtotal de la venta)
  resultado: ProspectResultado
  sistema?: string             // Sistema (→ project.sistemaVendido)
  anuncio?: string             // Anuncio / origen del lead (→ project.origen)
  anuncioCodigo?: string       // Anuncio individual de la campaña CTC (CCMR 101…); solo CC Racks (→ project.anuncioCodigo)
  notas?: string
  comments?: ProspectComment[] // Hilo de comentarios de seguimiento
  evaluacion?: ProspectEvaluation  // Evaluación rápida de calidad (5 criterios)
  convertedProjectId?: string  // id del Proyecto creado al registrar la venta (si ya se convirtió)
  createdAt: string            // ISO
  updated?: string             // ISO
}

/* ---- ALMACÉN: cola de trabajo ---- */

/** Talla de trabajo. Solo sirve para CUANTIFICAR la carga (días por talla,
 *  configurables en Administración); no calcula fechas de nada. */
export type WarehouseSize = 'S' | 'M' | 'L'
/** Estado dentro de la cola, que almacén cambia a mano. Puede haber VARIOS
 *  en 'proceso' a la vez. 'pausado' = ya se había arrancado y se detuvo (por
 *  ejemplo, para darle prioridad a otro): se distingue de 'pendiente', que
 *  nunca se ha tocado. 'preparado' ("Listo" en pantalla) = almacén ya lo tiene
 *  preparado y espera a que salga: sigue en la cola pero ya no suma carga.
 *  'por_enviar' ("Por enviar" en pantalla) = ya preparado y a la espera del envío:
 *  se trata igual que 'preparado' (sigue en la cola, no suma carga, conserva readyAt).
 *  'listo' ("Terminado" en pantalla) = ya salió de almacén; deja la cola.
 *  'espera' ("Pendiente" en pantalla) = detenido porque le falta algo (material,
 *  información…): sigue en la cola y sigue sumando carga. OJO: la clave
 *  'pendiente' es la que en pantalla dice "Por iniciar"; no son lo mismo. */
export type WarehouseStatus = 'pendiente' | 'proceso' | 'pausado' | 'espera' | 'preparado' | 'por_enviar' | 'listo'

/** Renglón de la cola de almacén: uno por ORDEN DE COMPRA.
 *  La unidad de trabajo de almacén es la OC (el material que llega de un
 *  proveedor), no el proyecto: un proyecto con tres OC son tres trabajos. */
export interface WarehouseItem {
  id: string
  orderId: string
  /** Orden manual. Es fraccionado a propósito: mover un proyecto escribe UNA sola fila. */
  position: number
  /** Talla: atajo para llenar los días. Sin talla NI días = "sin clasificar". */
  size?: WarehouseSize
  /** Días capturados A MANO para este trabajo. Si existe, GANA sobre los días de
   *  la talla: sirve para lo que no cabe en el molde (1 día, 20 días).
   *  SIEMPRE entero y mínimo 1: lo que sale el mismo día cuenta como 1 día. */
  days?: number
  status: WarehouseStatus
  /** Fecha en que ALMACÉN estima terminar. Informativa y exclusiva de este módulo:
   *  NO toca el ETA ni ninguna otra fecha del proyecto. */
  estimatedDone?: string   // 'YYYY-MM-DD'
  notes?: string
  enteredAt: string        // ISO — cuándo cayó a la cola
  startedAt?: string       // ISO — al pasar a 'proceso'
  readyAt?: string         // ISO — al pasar a 'preparado' ("Listo"); la imprime el sticker de salida
  doneAt?: string          // ISO — al pasar a 'listo'
}
/** Días de trabajo que vale cada talla (configurable en Administración). */
export type WarehouseDays = Record<WarehouseSize, number>
export const WAREHOUSE_DAYS_DEFAULT: WarehouseDays = { S: 2, M: 4, L: 8 }

/* ---- INVENTARIO: existencias de almacén ----
   Stock GENERAL: una sola bolsa. De dónde vino el material queda como
   trazabilidad en el movimiento, no como una existencia por proyecto. */

/** Valor de un atributo de la familia (un peralte, una longitud, un calibre). */
export interface InventoryAttr {
  id: string
  label: string
  /** Equivalencia o aclaración que se muestra chiquita debajo (p. ej. "8 ft"). */
  sub?: string
}

/** Familia de inventario: agrupa claves que comparten los mismos atributos.
 *  Con DOS atributos (fila y columna) la vista se dibuja como MATRIZ; con uno
 *  o ninguno, como lista simple. Así "Vigas" es una cuadrícula peralte × largo
 *  y "Tornillería" es una lista, sin forzar a ninguna al molde de la otra. */
export interface InventoryFamily {
  id: string
  name: string
  unit: string              // pza, m, kg, caja…
  rowLabel?: string         // nombre del atributo de fila; vacío = lista simple
  colLabel?: string         // nombre del atributo de columna
  rows: InventoryAttr[]
  cols: InventoryAttr[]
  position: number
}

/** Clave de inventario (SKU): la combinación concreta que tiene existencia.
 *  `qty` es el ACUMULADO de sus movimientos; nunca se edita directo.
 *  No hay mínimo por clave: la alarma es por umbrales FIJOS de todo el
 *  inventario (ver INV_ROJO / INV_NARANJA en data.tsx). */
export interface InventoryItem {
  id: string
  familyId: string
  rowId?: string            // valor del atributo de fila (familias con matriz)
  colId?: string            // valor del atributo de columna
  label?: string            // nombre libre (familias de lista, sin atributos)
  sub?: string
  qty: number               // existencia actual
  counted: boolean          // ¿ya se le capturó un conteo alguna vez?
  updatedAt: string         // ISO
}

/** Motivo de un movimiento de inventario. */
export type InventoryMotivo = 'Entrada' | 'Salida a proyecto' | 'Ajuste por conteo' | 'Devolución'

/** Renglón del kardex: toda variación de existencia pasa por aquí. */
export interface InventoryMove {
  id: string
  itemId: string
  motivo: InventoryMotivo
  qty: number               // delta con signo (+ entra, − sale)
  balance: number           // saldo que quedó tras el movimiento
  userId: string
  ref?: string              // folio de OC, código de proyecto o nota libre
  orderId?: string
  projectId?: string
  at: string                // ISO
}

/** PAQUETE (kit): nombre comercial que se arma con varias claves, p. ej.
 *  "Nivel Mini" = 2 charolas + 2 vigas. NO tiene existencia propia: el stock
 *  vive en sus piezas. Sirve para que una partida de OC que diga "12 niveles"
 *  se descomponga sola en sus piezas al capturar el consumo. */
export interface InventoryKit {
  id: string
  name: string
  components: { itemId: string; qty: number }[]   // piezas por UN paquete
  position: number
}

/* ---- AGENDA personal (pendientes, recordatorios y citas) ---- */

/** Tipo de anotación en la agenda:
 *  - pendiente: algo por hacer a cierta hora (se puede marcar como hecho).
 *  - recordatorio: un aviso puntual (llamar, dar seguimiento…).
 *  - cita: reunión/visita con horario de inicio-fin y ubicación. */
export type AgendaKind = 'pendiente' | 'recordatorio' | 'cita'

/** Entidad del CRM a la que se puede ligar un evento (opcional). */
export type AgendaLinkKind = 'project' | 'prospect' | 'client'

/** Evento de la agenda. La agenda es PERSONAL: cada evento pertenece a un usuario
 *  (`userId`) y solo él la ve, salvo admin/dirección que pueden consultar la de
 *  cualquiera y agendarle cosas (queda registrado en `createdBy`).
 *  Una anotación COMPARTIDA (`participants`) además aparece en la agenda de cada
 *  invitado; ahí el "hecho" es individual y se lleva en `doneBy`. */
export interface AgendaEvent {
  id: string
  userId: string          // dueño / organizador de la anotación
  participants?: string[] // invitados: la ven en su propia agenda (no incluye al dueño)
  doneBy?: string[]       // solo compartidas: quiénes ya la atendieron
  kind: AgendaKind
  title: string
  date: string            // 'YYYY-MM-DD'
  start: string           // 'HH:MM' — hora de inicio / hora del aviso
  end?: string            // 'HH:MM' — solo citas
  location?: string       // solo citas (dirección, planta, oficina…)
  notes?: string
  done: boolean           // atendida; en las compartidas, cuando YA la atendieron todos
  linkKind?: AgendaLinkKind   // vínculo opcional con el CRM
  linkId?: string
  createdBy?: string      // quién lo registró (≠ userId si un admin lo agendó)
  createdAt: string       // ISO
}

/** Estado global de la aplicación. */
export interface AppState {
  prospects: Prospect[]
  projects: Project[]
  /** Proyectos RECHAZADOS (no se borran): fuera de `projects` para que nada los cuente. */
  rejectedProjects: Project[]
  suppliers: Supplier[]
  orders: Order[]
  payments: Payment[]
  clientPayments: ClientPayment[]
  clients: Client[]
  sellers: Seller[]
  commissions: Commission[]
  remisiones: Remision[]
  internalPayments: InternalPayment[]
  movementLists: MovementList[]
  movements: Movement[]
  campaigns: Campaign[]
  materialRequests: MaterialRequest[]
  bankTxs: BankTransaction[]
  cfdiDocs: CfdiDoc[]
  agendaEvents: AgendaEvent[]
  warehouse: WarehouseItem[]
  invFamilies: InventoryFamily[]
  invItems: InventoryItem[]
  invMoves: InventoryMove[]
  invKits: InventoryKit[]
  /** OC con salida en el kardex (incluye lo que ya no cabe en los últimos movimientos cargados). */
  invConsumedOrders: string[]
  employees: Employee[]
  vacationEntitlements: VacationEntitlement[]
  vacationRequests: VacationRequest[]
  settings: AppSettings
  activity: Activity[]
  notifications: Notification[]
  users: User[]
  currentUser: User | null
  /** Avisos de carga INCOMPLETA (la base reporta más filas de las que llegaron).
   *  Vacío = todo cargó completo. La app los muestra en una franja roja. */
  dataWarnings: string[]
}

// ---- Payloads de creación/edición (el reducer rellena id/fechas) ----
export type ProjectInput = Omit<Project, 'id' | 'created' | 'updated'> & {
  id?: string
  created?: string
  updated?: string
}
export type SupplierInput = Omit<Supplier, 'id'> & { id?: string }
export type OrderInput = Omit<Order, 'id'> & { id?: string }
export type PaymentInput = Omit<Payment, 'id'> & { id?: string }
export type ClientPaymentInput = Omit<ClientPayment, 'id'> & { id?: string }
export type ClientInput = Omit<Client, 'id' | 'since'> & {
  id?: string
  since?: string
}
export type UserInput = Omit<User, 'id'> & { id?: string }
export type SellerInput = Omit<Seller, 'id'> & { id?: string }
export type RemisionInput = Omit<Remision, 'id' | 'createdBy' | 'createdAt'> & {
  id?: string
  createdBy?: string
  createdAt?: string
}
export type InternalPaymentInput = Omit<InternalPayment, 'id' | 'requestedBy' | 'createdAt'> & {
  id?: string
  requestedBy?: string
  createdAt?: string
}
export type MovementInput = Omit<Movement, 'id' | 'createdBy' | 'createdAt'> & {
  id?: string
  createdBy?: string
  createdAt?: string
}
export type MovementListInput = Omit<MovementList, 'id' | 'createdBy' | 'createdAt'> & {
  id?: string
  createdBy?: string
  createdAt?: string
}
export type AgendaEventInput = Omit<AgendaEvent, 'id' | 'userId' | 'done' | 'createdBy' | 'createdAt'> & {
  id?: string
  userId?: string       // por defecto, el usuario en sesión
  done?: boolean
  createdBy?: string
  createdAt?: string
}
export type CampaignInput = Omit<Campaign, 'id' | 'createdBy' | 'createdAt'> & {
  id?: string
  createdBy?: string
  createdAt?: string
}
export type MaterialRequestInput = Omit<MaterialRequest, 'id' | 'createdBy' | 'createdAt'> & {
  id?: string
  createdBy?: string
  createdAt?: string
}
export type BankTransactionInput = Omit<BankTransaction, 'id' | 'importedBy' | 'importedAt'> & {
  id?: string
  importedBy?: string
  importedAt?: string
}
export type CfdiDocInput = Omit<CfdiDoc, 'id' | 'createdBy' | 'createdAt'> & {
  id?: string
  createdBy?: string
  createdAt?: string
}
export type ProspectInput = Omit<Prospect, 'id' | 'createdAt'> & {
  id?: string
  createdAt?: string
}
export type InventoryFamilyInput = Omit<InventoryFamily, 'id' | 'position'> & {
  id?: string
  position?: number
}
export type InventoryKitInput = Omit<InventoryKit, 'id' | 'position'> & {
  id?: string
  position?: number
}
export type InventoryItemInput = Omit<InventoryItem, 'id' | 'qty' | 'counted' | 'updatedAt'> & {
  id?: string
  qty?: number
  counted?: boolean
  updatedAt?: string
}
export type EmployeeInput = Omit<Employee, 'id' | 'createdAt'> & {
  id?: string
  createdAt?: string
}
export type VacationEntitlementInput = Omit<VacationEntitlement, 'id' | 'createdAt'> & {
  id?: string
  createdAt?: string
}
export type VacationRequestInput = Omit<VacationRequest, 'id' | 'status' | 'requestedBy' | 'createdAt'> & {
  id?: string
  status?: VacationRequestStatus
  requestedBy?: string
  createdAt?: string
}

/** Acciones del store. */
export type Action =
  | { type: 'HYDRATE'; data: Partial<AppState> }
  | { type: 'MOVE_STAGE'; id: string; stage: StageId }
  | { type: 'SAVE_PROJECT'; project: ProjectInput }
  | { type: 'DELETE_PROJECT'; id: string }
  // Rechazar un proyecto CON MOTIVO: NO lo borra, lo marca como rechazado (sale de todas
  // las pantallas; se puede restaurar), deja rastro en Actividad y avisa a los admins y
  // al vendedor dueño. `prospecto` decide qué pasa con el prospecto ligado:
  // 'espera' (default) = vuelve a "En espera" (la venta no se concretó);
  // 'relink' = sigue Vendido apuntando a `relinkTo` (el rechazado era un DUPLICADO).
  // `orders` / `cobros`: qué pasa con cada OC viva y con los cobros del proyecto.
  | { type: 'REJECT_PROJECT'; id: string; reason: string; prospecto?: 'espera' | 'relink'; relinkTo?: string; orders?: RejectOrderDecision[]; cobros?: RejectCobrosDecision }
  // Regresa un proyecto rechazado a Proyectos (solo admin).
  | { type: 'RESTORE_REJECTED_PROJECT'; id: string }
  | { type: 'SAVE_SUPPLIER'; supplier: SupplierInput }
  | { type: 'TOGGLE_SUPPLIER'; id: string }
  | { type: 'DELETE_SUPPLIER'; id: string }
  | { type: 'SAVE_ORDER'; order: OrderInput }
  // Fecha de entrega y/o comentario de una OC (vista "Fechas de entrega"). Solo toca los
  // campos que vienen definidos; '' los borra.
  | { type: 'SET_ORDER_ENTREGA'; id: string; deliveryDate?: string; deliveryNotes?: string }
  /** Marca/desmarca el consumo de inventario de la OC como resuelto a mano. */
  | { type: 'SET_ORDER_CONSUMO_MANUAL'; id: string; manual: boolean }
  /** Autoriza una OC pendiente (solo el autorizador). `file`/`filePath` = PDF regenerado
   *  ya sin la marca de "pendiente", si se pudo generar. */
  | { type: 'AUTHORIZE_ORDER'; id: string; file?: string; filePath?: string }
  | { type: 'DELETE_ORDER'; id: string }
  | { type: 'SAVE_PAYMENT'; payment: PaymentInput }
  | { type: 'DELETE_PAYMENT'; id: string }
  | { type: 'SAVE_CLIENT_PAYMENT'; payment: ClientPaymentInput }
  | { type: 'DELETE_CLIENT_PAYMENT'; id: string }
  | { type: 'SAVE_CLIENT'; client: ClientInput }
  | { type: 'DELETE_CLIENT'; id: string }
  | { type: 'TOGGLE_COMMISSION'; id: string }
  | { type: 'RECALC_COMMISSIONS'; id: string }   // recalcula las comisiones de un proyecto finalizado
  // Admin: recalcula las comisiones de TODOS los proyectos cerrados en el mes 'YYYY-MM'
  // (repone filas perdidas y empareja importes; respeta pagadas y ajustes manuales).
  | { type: 'RECALC_COMMISSIONS_MONTH'; month: string }
  // Dirección/Admin fijan el TOTAL a pagar de un grupo de comisiones PENDIENTES
  // (se prorratea entre ellas y quedan marcadas como ajustadas a mano).
  | { type: 'SET_COMMISSIONS_TOTAL'; ids: string[]; total: number }
  // Quita el ajuste manual y devuelve esas comisiones a la fórmula.
  | { type: 'CLEAR_COMMISSIONS_MANUAL'; ids: string[] }
  | { type: 'SAVE_SELLER'; seller: SellerInput }
  | { type: 'DELETE_SELLER'; id: string }
  | { type: 'SAVE_REMISION'; remision: RemisionInput }
  | { type: 'DELETE_REMISION'; id: string }
  | { type: 'SAVE_INTERNAL_PAYMENT'; payment: InternalPaymentInput }
  | { type: 'DELETE_INTERNAL_PAYMENT'; id: string }
  /** Decisión del admin sobre un pago interno (aprobar/rechazar). */
  | { type: 'DECIDE_INTERNAL_PAYMENT'; id: string; approve: boolean; reason?: string }
  | { type: 'SAVE_MOVEMENT_LIST'; list: MovementListInput }
  | { type: 'DELETE_MOVEMENT_LIST'; id: string }
  /** Admin envía la lista a autorización: Borrador → Pendiente, avisa a dirección. */
  | { type: 'SUBMIT_MOVEMENT_LIST'; id: string }
  /** Decisión de dirección sobre la LISTA completa (autorizar/rechazar todo). */
  | { type: 'DECIDE_MOVEMENT_LIST'; id: string; approve: boolean; reason?: string }
  /** Revierte una lista Autorizada (sin comprobante) a Pendiente para seguir editándola. */
  | { type: 'REOPEN_MOVEMENT_LIST'; id: string }
  /** Sube/quita el comprobante de pago de la lista (al subirlo, descuenta utilidad). */
  | { type: 'SET_LIST_COMPROBANTE'; id: string; comprobante?: string; comprobantePath?: string }
  | { type: 'SAVE_MOVEMENT'; movement: MovementInput }
  | { type: 'DELETE_MOVEMENT'; id: string }
  /** Decisión de dirección sobre un movimiento individual (autorizar/rechazar). */
  | { type: 'DECIDE_MOVEMENT'; id: string; approve: boolean; reason?: string }
  | { type: 'SAVE_CAMPAIGN'; campaign: CampaignInput }
  | { type: 'DELETE_CAMPAIGN'; id: string }
  | { type: 'SAVE_MATERIAL_REQUEST'; request: MaterialRequestInput }
  | { type: 'DELETE_MATERIAL_REQUEST'; id: string }
  /* ---- Bancos ---- */
  /** Importa renglones del estado de cuenta (ya parseados y sin duplicados). */
  | { type: 'IMPORT_BANK_TXS'; txs: BankTransactionInput[] }
  /** Asigna un abono a un proyecto: crea un cobro "Cobrado" o liga/actualiza uno existente. */
  | { type: 'ASSIGN_BANK_TX'; id: string; projectId: string; clientPaymentId?: string; concept: string }
  /** Quita la asignación (y borra el cobro si nació desde el abono). */
  | { type: 'UNASSIGN_BANK_TX'; id: string }
  | { type: 'SET_BANK_TX_CATEGORY'; id: string; category: BankTxCategory; notes?: string }
  | { type: 'DELETE_BANK_TX'; id: string }
  /** Factura / complemento de pago de un abono (PDF + XML en Storage). */
  | { type: 'SAVE_CFDI_DOC'; doc: CfdiDocInput }
  | { type: 'DELETE_CFDI_DOC'; id: string }
  /* ---- Almacén ---- */
  // Edita talla, fecha estimada o notas de un renglón de la cola.
  | { type: 'SAVE_WAREHOUSE_ITEM'; item: Partial<WarehouseItem> & { id: string } }
  // Reordena: mueve el renglón a la posición `toIndex` de la cola activa.
  | { type: 'MOVE_WAREHOUSE_ITEM'; id: string; toIndex: number }
  // Cambia el estado (sella startedAt / doneAt y avisa al marcar "listo").
  | { type: 'SET_WAREHOUSE_STATUS'; id: string; status: WarehouseStatus }
  // Saca una OC de la cola (entró por error: proveedor externo, OC cancelada…).
  | { type: 'REMOVE_FROM_WAREHOUSE'; id: string }
  // Días de trabajo por talla (Administración).
  | { type: 'SAVE_WAREHOUSE_DAYS'; days: WarehouseDays }
  // Meta de ventas de UN mes ('YYYY-MM'); la edita admin desde el panel.
  | { type: 'SAVE_SALES_GOAL'; month: string; goal: number }
  // Meta PERSONAL de un vendedor para UN mes; `goal: null` la quita (vuelve al reparto).
  | { type: 'SAVE_SALES_GOAL_PERSONAL'; month: string; sellerId: string; goal: number | null }
  /* ---- Inventario ---- */
  | { type: 'SAVE_INV_FAMILY'; family: InventoryFamilyInput }
  | { type: 'DELETE_INV_FAMILY'; id: string }
  // Alta de clave o cambio de su mínimo/nombre. NUNCA toca la existencia.
  | { type: 'SAVE_INV_ITEM'; item: InventoryItemInput }
  | { type: 'DELETE_INV_ITEM'; id: string }
  // Paquetes (kits): solo definición; no mueven existencia por sí mismos.
  | { type: 'SAVE_INV_KIT'; kit: InventoryKitInput }
  | { type: 'DELETE_INV_KIT'; id: string }
  /** Registra un movimiento: `delta` con signo. Es el ÚNICO camino por el que
   *  cambia la existencia (actualiza la clave y escribe el renglón del kardex). */
  | { type: 'INV_MOVE'; itemId: string; motivo: InventoryMotivo; delta: number; ref?: string; orderId?: string; projectId?: string }
  /** Conteo físico: fija la existencia en `counted` y deja el ajuste en el kardex. */
  | { type: 'INV_COUNT'; itemId: string; counted: number; ref?: string }
  /** Consumo de una OC en lote: varias salidas de un jalón, con la misma referencia. */
  | { type: 'INV_CONSUMO'; orderId: string; projectId?: string; ref?: string; lines: { itemId: string; qty: number }[] }
  /** Alta EN LOTE de claves de una familia (completar la cuadrícula de un jalón).
   *  Las combinaciones que ya existen se ignoran; las nuevas nacen en cero. */
  | { type: 'INV_ADD_ITEMS'; familyId: string; combos: { rowId: string; colId: string }[] }
  /** Conteo sobre una CELDA: si la clave todavía no existe, la crea y le aplica el
   *  conteo de un solo golpe. Es lo que permite llenar la matriz escribiendo encima,
   *  sin dar de alta nada por separado. */
  | { type: 'INV_COUNT_CELL'; familyId: string; rowId: string; colId: string; counted: number }
  /* ---- Vacaciones ---- */
  | { type: 'SAVE_EMPLOYEE'; employee: EmployeeInput }
  | { type: 'DELETE_EMPLOYEE'; id: string }
  | { type: 'SAVE_VACATION_ENTITLEMENT'; entitlement: VacationEntitlementInput }
  | { type: 'DELETE_VACATION_ENTITLEMENT'; id: string }
  // Nómina liquidó: mueve los días POR PAGAR a YA PAGADOS en todos los paquetes del trabajador.
  | { type: 'SETTLE_VACATION_PAID'; employeeId: string }
  | { type: 'SAVE_VACATION_REQUEST'; request: VacationRequestInput }
  /** Decisión del gestor (admin/superadmin/dirección): aprobar consume días FIFO. */
  | { type: 'DECIDE_VACATION_REQUEST'; id: string; approve: boolean; reason?: string }
  | { type: 'SAVE_AGENDA_EVENT'; event: AgendaEventInput }
  | { type: 'DELETE_AGENDA_EVENT'; id: string }
  | { type: 'TOGGLE_AGENDA_DONE'; id: string; userId?: string }   // userId: en qué agenda se marca (compartidas); por defecto, la propia
  | { type: 'SAVE_PROSPECT'; prospect: ProspectInput }
  | { type: 'DELETE_PROSPECT'; id: string }
  | { type: 'MARK_NOTIFICATION_READ'; id: string }
  | { type: 'MARK_ALL_NOTIFICATIONS_READ' }
  | { type: 'LOGIN'; user: User }
  | { type: 'LOGOUT' }

/** Acciones PURAS del reducer (estado local). La capa de store traduce
 *  las acciones de arriba a estas + persistencia en Supabase. */
export type StateAction =
  | { type: 'HYDRATE'; data: Partial<AppState> }
  | { type: 'LOGIN'; user: User }
  | { type: 'LOGOUT' }
  | { type: 'UPSERT_PROJECT'; project: Project }
  | { type: 'REMOVE_PROJECT'; id: string }
  | { type: 'UPSERT_ORDER'; order: Order }
  | { type: 'REMOVE_ORDER'; id: string }
  | { type: 'UPSERT_PAYMENT'; payment: Payment }
  | { type: 'REMOVE_PAYMENT'; id: string }
  | { type: 'UPSERT_CLIENT_PAYMENT'; payment: ClientPayment }
  | { type: 'REMOVE_CLIENT_PAYMENT'; id: string }
  | { type: 'UPSERT_COMMISSION'; commission: Commission }
  | { type: 'REMOVE_COMMISSION'; id: string }
  | { type: 'UPSERT_CLIENT'; client: Client }
  | { type: 'REMOVE_CLIENT'; id: string }
  | { type: 'UPSERT_SUPPLIER'; supplier: Supplier }
  | { type: 'REMOVE_SUPPLIER'; id: string }
  | { type: 'UPSERT_SELLER'; seller: Seller }
  | { type: 'REMOVE_SELLER'; id: string }
  | { type: 'UPSERT_REMISION'; remision: Remision }
  | { type: 'REMOVE_REMISION'; id: string }
  | { type: 'UPSERT_INTERNAL_PAYMENT'; payment: InternalPayment }
  | { type: 'REMOVE_INTERNAL_PAYMENT'; id: string }
  | { type: 'UPSERT_MOVEMENT_LIST'; list: MovementList }
  | { type: 'REMOVE_MOVEMENT_LIST'; id: string }
  | { type: 'UPSERT_MOVEMENT'; movement: Movement }
  | { type: 'REMOVE_MOVEMENT'; id: string }
  | { type: 'UPSERT_CAMPAIGN'; campaign: Campaign }
  | { type: 'REMOVE_CAMPAIGN'; id: string }
  | { type: 'UPSERT_MATERIAL_REQUEST'; request: MaterialRequest }
  | { type: 'REMOVE_MATERIAL_REQUEST'; id: string }
  | { type: 'UPSERT_BANK_TX'; tx: BankTransaction }
  | { type: 'UPSERT_BANK_TXS'; txs: BankTransaction[] }
  | { type: 'REMOVE_BANK_TX'; id: string }
  | { type: 'UPSERT_CFDI_DOC'; doc: CfdiDoc }
  | { type: 'REMOVE_CFDI_DOC'; id: string }
  | { type: 'UPSERT_AGENDA_EVENT'; event: AgendaEvent }
  | { type: 'REMOVE_AGENDA_EVENT'; id: string }
  | { type: 'UPSERT_WAREHOUSE_ITEM'; item: WarehouseItem }
  | { type: 'REMOVE_WAREHOUSE_ITEM'; id: string }
  | { type: 'UPSERT_INV_FAMILY'; family: InventoryFamily }
  | { type: 'REMOVE_INV_FAMILY'; id: string }
  | { type: 'UPSERT_INV_ITEM'; item: InventoryItem }
  | { type: 'REMOVE_INV_ITEM'; id: string }
  | { type: 'UPSERT_INV_MOVE'; move: InventoryMove }
  | { type: 'UPSERT_INV_KIT'; kit: InventoryKit }
  | { type: 'REMOVE_INV_KIT'; id: string }
  | { type: 'ADD_INV_CONSUMED_ORDER'; id: string }
  | { type: 'UPSERT_EMPLOYEE'; employee: Employee }
  | { type: 'REMOVE_EMPLOYEE'; id: string }
  | { type: 'UPSERT_VACATION_ENTITLEMENT'; entitlement: VacationEntitlement }
  | { type: 'REMOVE_VACATION_ENTITLEMENT'; id: string }
  | { type: 'UPSERT_VACATION_REQUEST'; request: VacationRequest }
  | { type: 'REMOVE_VACATION_REQUEST'; id: string }
  | { type: 'UPSERT_PROSPECT'; prospect: Prospect }
  | { type: 'REMOVE_PROSPECT'; id: string }
  | { type: 'SET_SETTINGS'; settings: AppSettings }
  | { type: 'PUSH_ACTIVITY'; activity: Activity }
  | { type: 'UPSERT_NOTIFICATION'; notification: Notification }
  | { type: 'MARK_ALL_NOTIFICATIONS_READ' }
