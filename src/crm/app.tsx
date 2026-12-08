// ============================================================
//  APP SHELL — sidebar, topbar, routing, tweaks
// ============================================================
import * as React from 'react'
import { StoreProvider, ViewAsRole, useStore, isAdminRole, isSuperadmin, isDireccion, roleLabel, canAuthorizeOC, ocPendingAuth } from './core/data'
import { signOut } from './core/api'
import { ProjectDetail, ProjectForm } from './views/projects/project_views'
import { DueSoonModal } from './views/projects/due_soon'
import { AgendaPage, AgendaTodayModal, AgendaAlerts } from './views/agenda/agenda'
import { WarehousePage } from './views/warehouse/warehouse'
import { InventoryPage } from './views/inventory/inventory'
import { Icon, type IconName } from './core/icons'
import { useIsMobile } from './core/ui'
import { useTweaks, TweaksPanel, TweakSection, TweakSlider, TweakToggle, TweakRadio, TweakColor } from './core/tweaks-panel'
import { DashboardPage } from './views/dashboard/dashboard'
import { ProjectsPage } from './views/projects/projects'
import { ProspectosPage, PerdidosPage } from './views/prospectos/prospectos'
import { HistorialPage } from './views/historial/historial'
import { SuppliersPage } from './views/suppliers/suppliers'
import { OrdersPage } from './views/orders/orders'
import { OcAuthPage } from './views/oc_auth/oc_auth'
import { PaymentsPage } from './views/payments/payments'
import { CobranzaPage } from './views/cobranza/cobranza'
import { ClientsPage } from './views/clients/clients'
import { CommissionsPage } from './views/commissions/commissions'
import { AsignacionPage } from './views/asignacion/asignacion'
import { RemisionesPage } from './views/remisiones/remisiones'
import { InternalPaymentsPage } from './views/internal_payments/internal_payments'
import { MovementsPage } from './views/movements/movements'
import { EstadisticasPage } from './views/estadisticas/estadisticas'
import { SalesStatsPage } from './views/ventas_stats/ventas_stats'
import { CampaignsPage } from './views/campaigns/campaigns'
import { PedidosPage } from './views/pedidos/pedidos'
import { EntregasPage } from './views/entregas/entregas'
import { LayoutsPage } from './views/layouts/layouts'
import { AdminPage } from './views/admin/admin'
import { VacacionesPage } from './views/vacaciones/vacaciones'
import { NotificationsBell } from './views/notifications/notifications'
import { SettingsPage } from './views/settings/settings'
import { LoginPage } from './views/login/login'
import type { Project, Role } from './core/types'
// import strakkLogo from '../assets/logos/strakk_logo.png'
//import strakkLogoBlanco from '../assets/logos/strakk_logo_blanco.png'
import cclogo from '../assets/logos/CCLOGO.png'

type Route = 'dashboard' | 'agenda' | 'vacaciones' | 'almacen' | 'inventario' | 'prospectos' | 'perdidos' | 'projects' | 'historial' | 'suppliers' | 'orders' | 'oc_auth' | 'entregas' | 'pedidos' | 'asignacion' | 'remisiones' | 'internal_payments' | 'movements' | 'payments' | 'cobranza' | 'clients' | 'commissions' | 'estadisticas' | 'ventas_stats' | 'campaigns' | 'layouts' | 'admin' | 'settings'
type CountKey = 'activeProjects' | 'suppliers' | 'orders' | 'payments' | 'clients' | 'ocPending'

// Las vistas se agrupan por ÁREA/función en la barra lateral. Las secciones que
// queden sin ítems visibles (por el rol) se ocultan solas. `SECTIONS` define el orden.
const SECTIONS = ['General', 'Comercial', 'Marketing', 'Compras', 'Logística', 'Finanzas'] as const
type Section = typeof SECTIONS[number]
const NAV: { id: Route; label: string; icon: IconName; countKey?: CountKey; adminOnly?: boolean; roles?: Role[]; section: Section }[] = [
  { id: 'dashboard',   label: 'Panel',        icon: 'dashboard',   section: 'General' },
  // Vacaciones: TODOS los roles (cada quien lo suyo; admin/super/dirección gestionan).
  { id: 'vacaciones',  label: 'Vacaciones',   icon: 'sun',         section: 'General' },
  // OJO: 'agenda' NO va aquí a propósito: se entra desde el botón del topbar
  // (junto al de modo oscuro). Sí sigue listada en ROLE_ROUTES porque esa lista
  // gobierna la navegación permitida por rol, no solo el menú lateral.
  // Estadísticas por origen y Campañas: admin/superadmin, Marketing y Dirección (solo lectura).
  { id: 'estadisticas', label: 'Estadísticas', icon: 'trendUp', roles: ['admin', 'superadmin', 'marketing', 'direccion'], section: 'Marketing' },
  { id: 'campaigns',   label: 'Campañas',     icon: 'layers', roles: ['admin', 'superadmin', 'marketing', 'direccion'], section: 'Marketing' },
  // Metas de venta: desglose mensual por vendedor. La ven TODOS los roles (está en
  // cada lista de ROLE_ROUTES); editar la meta solo admin y el gerente de ventas.
  { id: 'ventas_stats', label: 'Metas de venta', icon: 'trendUp', section: 'Comercial' },
  { id: 'prospectos',  label: 'Prospectos',   icon: 'clients',     section: 'Comercial' },
  { id: 'perdidos',    label: 'Perdidos',     icon: 'eyeOff',      section: 'Comercial' },
  { id: 'projects',    label: 'Proyectos',    icon: 'kanban',      section: 'Comercial' },
  { id: 'historial',   label: 'Historial',    icon: 'box',  roles: ['admin', 'superadmin', 'direccion'], section: 'Comercial' },
  { id: 'clients',     label: 'Clientes',     icon: 'clients',     section: 'Comercial' },
  { id: 'commissions', label: 'Comisiones',   icon: 'commissions', section: 'Comercial' },
  // Conteo de layout: sube el PDF del plano y cuenta marcos y vigas (herramienta, no guarda datos).
  { id: 'layouts',     label: 'Conteo de layout', icon: 'ruler',   section: 'Comercial' },
  { id: 'suppliers',   label: 'Proveedores',  icon: 'suppliers',   section: 'Compras' },
  { id: 'orders',      label: 'Órdenes de Compra', icon: 'orders',  section: 'Compras' },
  // Autorizar OC: bandeja de las OC pendientes. Solo la ve quien autoriza (canAuthorizeOC:
  // Javier Castañeda por correo y el superadmin); no depende del rol.
  { id: 'oc_auth',     label: 'Autorizar OC', icon: 'check', countKey: 'ocPending', section: 'Compras' },
  // Fechas de entrega: una fila por OC con su fecha de entrega y comentarios. La ven TODOS
  // los roles (está en cada lista de ROLE_ROUTES). Admin, dirección y David
  // Ríos capturan; ventas consulta SOLO las de sus proyectos; el resto consulta todas.
  { id: 'entregas',    label: 'Fechas de entrega', icon: 'calendar', section: 'Compras' },
  // Pedidos de material: qué está pedido y cuándo llega. Almacén, Logística y Admin
  // (Dirección en solo lectura); Javier Castañeda entra por correo (EXTRA_ROUTES).
  { id: 'pedidos',     label: 'Pedidos de material', icon: 'docPlus', roles: ['almacen', 'logistica', 'admin', 'superadmin', 'direccion'], section: 'Compras' },
  // Almacén: su cola de trabajo. La ven almacén, admin y dirección (lectura).
  { id: 'almacen',     label: 'Almacén',      icon: 'pkg', roles: ['almacen', 'admin', 'superadmin', 'direccion'], section: 'Logística' },
  // Inventario: existencias del almacén. Lo operan almacén y admin; dirección y logística lo consultan (solo lectura).
  { id: 'inventario',  label: 'Inventario',   icon: 'grid', roles: ['almacen', 'admin', 'superadmin', 'direccion', 'logistica'], section: 'Logística' },
  { id: 'asignacion',  label: 'Asignación',   icon: 'handshake',   section: 'Logística' },
  { id: 'remisiones',  label: 'Remisiones',   icon: 'truck',       section: 'Logística' },
  { id: 'payments',    label: 'Pagos',        icon: 'money',       section: 'Finanzas' },
  { id: 'cobranza',    label: 'Cobranza',     icon: 'download',    section: 'Finanzas' },
  { id: 'internal_payments', label: 'Pagos internos', icon: 'shield', section: 'Finanzas' },
  // Movimientos: solo admin/superadmin y dirección (gasto "por fuera" semanal).
  { id: 'movements',   label: 'Movimientos',  icon: 'box',         roles: ['admin', 'superadmin', 'direccion'], section: 'Finanzas' },
]
// Rutas permitidas por rol RESTRINGIDO. Los roles NO listados aquí (superadmin y
// dirección) ven TODAS las vistas. Para acotar un rol nuevo —p. ej. logística— agrega
// su entrada con las rutas que sí puede ver (incluidas las vistas nuevas que se creen
// para él). `settings` (Configuración) conviene incluirla siempre.
// OJO: esta lista también gobierna la NAVEGACIÓN (no solo el menú), así que debe incluir
// TODAS las rutas del rol, incluidas las que tienen whitelist propia por `roles`
// (estadisticas, campaigns, historial, movements) y la de Administración.
// NOTA: Dirección NO se lista aquí a propósito: ve todo como admin, pero cada vista
// lo trata como SOLO LECTURA (isDireccion) — puede ver todo, sin crear/editar/eliminar.
const ROLE_ROUTES: Partial<Record<Role, Route[]>> = {
  // Admin: todo MENOS Prospectos/Perdidos (comercial de ventas) y
  // Asignación/Remisiones (operación de logística). El superadmin sí ve todo.
  admin: [
    'dashboard', 'agenda', 'vacaciones', 'estadisticas', 'ventas_stats', 'campaigns',
    'projects', 'historial', 'clients', 'commissions', 'layouts',
    'suppliers', 'orders', 'entregas', 'pedidos', 'almacen', 'inventario',
    'payments', 'cobranza', 'internal_payments', 'movements',
    'admin', 'settings',
  ],
  // Almacén: SOLO su cola de trabajo y su inventario (+ panel recortado, agenda
  // y configuración). Nada de proyectos, pagos, comisiones ni movimientos.
  almacen: ['dashboard', 'almacen', 'inventario', 'pedidos', 'entregas', 'agenda', 'vacaciones', 'ventas_stats', 'settings'],
  ventas: ['dashboard', 'agenda', 'vacaciones', 'prospectos', 'perdidos', 'projects', 'orders', 'entregas', 'ventas_stats', 'layouts', 'settings'],
  // Logística: ve todos los proyectos, OC y proveedores, más sus módulos propios.
  // (Sin pagos, cobranza, clientes ni comisiones.)
  logistica: ['dashboard', 'agenda', 'vacaciones', 'projects', 'suppliers', 'orders', 'entregas', 'asignacion', 'remisiones', 'internal_payments', 'inventario', 'pedidos', 'ventas_stats', 'settings'],
  // Ingeniería: por ahora SOLO proyectos (solo lectura). Se ampliará después.
  ingenieria: ['dashboard', 'agenda', 'vacaciones', 'projects', 'entregas', 'ventas_stats', 'layouts', 'settings'],
  // Marketing: Estadísticas por origen, Campañas y Prospectos (solo lectura, ve a
  // todo el equipo) + agenda, metas y configuración personal.
  marketing: ['agenda', 'vacaciones', 'prospectos', 'estadisticas', 'campaigns', 'entregas', 'ventas_stats', 'settings'],
}
/** Vistas EXTRA por persona (por correo), además de las de su rol. Cada vista se le
 *  muestra CON EL ROL indicado (ver `ViewAsRole`), así que puede hacer en ella lo
 *  mismo que ese rol. Aquí: David Ríos (Marketing) trabaja las vistas de Logística
 *  y de Almacén como ellos. No incluye el Panel. */
const EXTRA_ROUTES: Record<string, Partial<Record<Route, Role>>> = {
  'drios@ccracksmexico.com': {
    projects: 'logistica', suppliers: 'logistica', orders: 'logistica',
    asignacion: 'logistica', remisiones: 'logistica', internal_payments: 'logistica',
    almacen: 'almacen', inventario: 'almacen', pedidos: 'logistica',
  },
  // Javier Castañeda (Ventas, gerente): también lleva los pedidos de material.
  'jcastaneda@ccracksmexico.com': { pedidos: 'logistica' },
}
type Who = { role?: Role | null; email?: string } | null | undefined
/** Rol con el que esta persona ve una vista prestada; undefined = no es prestada. */
const extraRoleFor = (u: Who, r: Route): Role | undefined => {
  const base = u?.role ? ROLE_ROUTES[u.role] : undefined
  if (!base || base.includes(r)) return undefined   // rol sin restricción o vista ya propia
  return (u?.email && EXTRA_ROUTES[u.email.toLowerCase()]?.[r]) || undefined
}
/** Vistas extra de esta persona que su rol NO le da por sí mismo. */
const extraRoutes = (u: Who): Route[] =>
  (Object.keys((u?.email && EXTRA_ROUTES[u.email.toLowerCase()]) || {}) as Route[]).filter(r => !!extraRoleFor(u, r))
/** Rutas a las que puede entrar el usuario; null = sin restricción (ve todo). */
const allowedRoutes = (u: Who): Route[] | null => {
  const base = (u?.role && ROLE_ROUTES[u.role]) || null
  return base ? [...base, ...extraRoutes(u), ...(canAuthorizeOC(u) ? ['oc_auth' as Route] : [])] : null
}
/** Ruta de aterrizaje del rol: el Panel si puede verlo, si no la primera ruta permitida.
 *  Evita que un rol sin acceso al Panel (p. ej. Marketing) caiga en él por defecto. */
const landingRoute = (u: Who): Route => {
  const allowed = allowedRoutes(u)
  if (!allowed || allowed.includes('dashboard')) return 'dashboard'
  return allowed[0] ?? 'dashboard'
}
const TITLES: Record<Route, string> = {
  dashboard: 'Panel general', agenda: 'Agenda', vacaciones: 'Vacaciones', prospectos: 'Prospectos', perdidos: 'Prospectos perdidos', projects: 'Proyectos', historial: 'Historial de proyectos', suppliers: 'Proveedores',
  orders: 'Órdenes de Compra', oc_auth: 'Autorizar órdenes de compra', entregas: 'Fechas de entrega', pedidos: 'Pedidos de material', almacen: 'Almacén', inventario: 'Inventario', asignacion: 'Asignación de servicios', remisiones: 'Remisiones de salida',
  internal_payments: 'Pagos internos', movements: 'Movimientos', payments: 'Pagos', cobranza: 'Cobranza', clients: 'Clientes', commissions: 'Comisiones',
  estadisticas: 'Estadísticas por origen', ventas_stats: 'Metas de venta', campaigns: 'Campañas',
  layouts: 'Conteo de layout', admin: 'Administración', settings: 'Configuración',
}

/* ---- accent helpers ---- */
function adjust(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16)
  let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt
  r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b))
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}
const alphaHex = (a: number) => Math.round(a * 255).toString(16).padStart(2, '0')

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": "#2f6feb",
  "density": "cómodo",
  "blueprint": 0,
  "light": true
}/*EDITMODE-END*/

type Tweaks = typeof TWEAK_DEFAULTS
type SetTweak = (keyOrEdits: keyof Tweaks | Partial<Tweaks>, val?: Tweaks[keyof Tweaks]) => void

function Sidebar({ route, setRoute, dark, onToggleTheme }: { route: Route; setRoute: (r: Route) => void; dark: boolean; onToggleTheme: () => void }) {
  const { state, dispatch } = useStore()
  const me = state.currentUser
  const counts: Record<CountKey, number> = {
    activeProjects: state.projects.filter(p => p.stage !== 'finalizado').length,
    suppliers: state.suppliers.filter(s => s.active).length,
    orders: state.orders.length,
    payments: state.payments.length,
    clients: state.clients.length,
    ocPending: state.orders.filter(o => ocPendingAuth(o) && !o.cancelled).length,
  }
  const allowed = allowedRoutes(me)
  const extra = extraRoutes(me)
  const nav = NAV.filter(n => {
    if (n.id === 'oc_auth') return canAuthorizeOC(me)   // por persona, no por rol
    if (extra.includes(n.id)) return true   // vista prestada por correo
    if (n.roles) return me?.role ? n.roles.includes(me.role) : false   // whitelist explícita de roles
    if (n.adminOnly) return isAdminRole(me?.role)
    return allowed ? allowed.includes(n.id) : true
  })
  return (
    <aside className="sidebar">
      <div className="brand flex-col items-stretch gap-2">
        <div className="flex items-center justify-center px-1.5 pt-1">
          <img src={cclogo} alt="CC RACKS MEXICO" className="brand-logo brand-logo-dark" />
          <img src={cclogo} alt="CC RACKS MEXICO" className="brand-logo brand-logo-light" />
        </div>
      </div>
      <nav className="nav">
        {/* Admin/superadmin y dirección ven las vistas AGRUPADAS por área (dirección ve
            todo en solo lectura); el resto de roles mantiene la lista plana ("Operación"). */}
        {(isAdminRole(me?.role) || isDireccion(me?.role)) ? (
          SECTIONS.map(section => {
            const items = nav.filter(n => n.section === section)
            if (items.length === 0) return null   // oculta secciones sin ítems visibles
            return (
              <React.Fragment key={section}>
                <div className="nav-sec">{section}</div>
                {items.map(n => (
                  <div key={n.id} className={'nav-item' + (route === n.id ? ' active' : '')} onClick={() => setRoute(n.id)} title={n.label}>
                    <Icon name={n.icon} size={18} />
                    <span className="nav-label">{n.label}</span>
                    {n.countKey && counts[n.countKey] != null && <span className="nav-count">{counts[n.countKey]}</span>}
                  </div>
                ))}
              </React.Fragment>
            )
          })
        ) : (
          <>
            <div className="nav-sec">Operación</div>
            {nav.map(n => (
              <div key={n.id} className={'nav-item' + (route === n.id ? ' active' : '')} onClick={() => setRoute(n.id)} title={n.label}>
                <Icon name={n.icon} size={18} />
                <span className="nav-label">{n.label}</span>
                {n.countKey && counts[n.countKey] != null && <span className="nav-count">{counts[n.countKey]}</span>}
              </div>
            ))}
          </>
        )}
      </nav>
      <div className="sidebar-foot">
        {/* Solo en teléfono: Administración y el tema bajan del topbar al cajón para
            dejarle espacio al título. */}
        {isAdminRole(me?.role) && (
          <div className={'nav-item mobile-only' + (route === 'admin' ? ' active' : '')} onClick={() => setRoute('admin')}>
            <Icon name="shield" size={18} />
            <span className="nav-label">Administración</span>
          </div>
        )}
        <div className="nav-item mobile-only" onClick={onToggleTheme}>
          <Icon name={dark ? 'sun' : 'moon'} size={18} />
          <span className="nav-label">{dark ? 'Modo claro' : 'Modo oscuro'}</span>
        </div>
        <div className={'nav-item' + (route === 'settings' ? ' active' : '')} onClick={() => setRoute('settings')} title="Configuración">
          <Icon name="gear" size={18} />
          <span className="nav-label">Configuración</span>
        </div>
        <div className="user-chip">
          <span className="avatar">{me?.initials ?? '?'}</span>
          <div className="brand-text flex-1 min-w-0">
            <div className="text-[12.5px] font-semibold truncate">{me?.name ?? 'Invitado'}</div>
            <div className="meta text-[10.5px] truncate">{me?.title || roleLabel(me?.role)}</div>
          </div>
          <button className="icon-btn shrink-0" title="Cerrar sesión" onClick={() => {
            // Limpia la marca "por vencer visto" para que el recordatorio reaparezca al próximo login.
            try { Object.keys(sessionStorage).filter(k => k.startsWith('due_soon_seen_')).forEach(k => sessionStorage.removeItem(k)) } catch { /* ignore */ }
            void signOut(); dispatch({ type: 'LOGOUT' })
          }}><Icon name="logout" size={16} /></button>
        </div>
      </div>
    </aside>
  )
}

function Shell({ t, setTweak }: { t: Tweaks; setTweak: SetTweak }) {
  const { state } = useStore()
  const me = state.currentUser
  const [route, setRoute] = React.useState<Route>(() => landingRoute(me))
  const [collapsed, setCollapsed] = React.useState(false)
  // Teléfono: el menú lateral es un cajón sobre el contenido (abre con el botón de
  // menú, cierra al elegir una vista o tocar fuera). En escritorio se colapsa a íconos.
  const isMobile = useIsMobile()
  const [navOpen, setNavOpen] = React.useState(false)
  const go = (r: Route) => { setRoute(r); setNavOpen(false) }
  const [openProj, setOpenProj] = React.useState<Project | null>(null)
  const [editProj, setEditProj] = React.useState<Project | null>(null)
  const [openIPId, setOpenIPId] = React.useState<string | null>(null)   // pago interno a abrir (desde notificación)
  const [openListId, setOpenMovId] = React.useState<string | null>(null) // movimiento a abrir (desde notificación)

  const onOpenProject = (p: Project) => { setOpenProj(p); setEditProj(null) }

  const page = () => {
    // Un rol restringido solo puede entrar a sus rutas; cualquier otra cae a su
    // ruta de aterrizaje (Panel, o la primera permitida si no tiene Panel).
    const allowed = allowedRoutes(me)
    const r: Route = (allowed && !allowed.includes(route)) ? landingRoute(me) : route
    // Vista prestada por correo: se muestra (y se opera) con el rol que la presta.
    const asRole = extraRoleFor(me, r)
    return asRole ? <ViewAsRole key={asRole} role={asRole}>{pageFor(r)}</ViewAsRole> : pageFor(r)
  }
  const pageFor = (r: Route) => {
    switch (r) {
      case 'dashboard':   return <DashboardPage onNavigate={(x) => setRoute(x as Route)} onOpenProject={onOpenProject} />
      case 'agenda':      return <AgendaPage onOpenProject={onOpenProject} />
      case 'vacaciones':  return <VacacionesPage />
      case 'almacen':     return <WarehousePage />
      case 'inventario':  return <InventoryPage />
      case 'prospectos':  return <ProspectosPage />
      case 'perdidos':    return <PerdidosPage />
      case 'projects':    return <ProjectsPage />
      case 'historial':   return <HistorialPage />
      case 'suppliers':   return <SuppliersPage />
      case 'orders':      return <OrdersPage />
      case 'oc_auth':     return canAuthorizeOC(me) ? <OcAuthPage /> : <OrdersPage />
      case 'entregas':    return <EntregasPage />
      case 'pedidos':     return <PedidosPage />
      case 'asignacion':  return <AsignacionPage />
      case 'remisiones':  return <RemisionesPage />
      case 'internal_payments': return <InternalPaymentsPage openId={openIPId} onConsumed={() => setOpenIPId(null)} />
      case 'movements':   return (isAdminRole(me?.role) || isDireccion(me?.role)) ? <MovementsPage openId={openListId} onConsumed={() => setOpenMovId(null)} /> : <DashboardPage onNavigate={(x) => setRoute(x as Route)} onOpenProject={onOpenProject} />
      case 'payments':    return <PaymentsPage />
      case 'cobranza':    return <CobranzaPage />
      case 'clients':     return <ClientsPage onOpenProject={onOpenProject} />
      case 'commissions': return <CommissionsPage />
      case 'estadisticas': return <EstadisticasPage />
      // Metas de venta: admin/dirección y ventas (ROLE_ROUTES acota al resto); la edición la gobierna la vista.
      case 'ventas_stats': return <SalesStatsPage onOpenProject={onOpenProject} />
      case 'campaigns':   return <CampaignsPage />
      case 'layouts':     return <LayoutsPage />
      case 'settings':    return <SettingsPage />
      case 'admin':       return isAdminRole(me?.role) ? <AdminPage /> : <DashboardPage onNavigate={(x) => setRoute(x as Route)} onOpenProject={onOpenProject} />
      default: return null
    }
  }

  return (
    <div className={'app' + (!isMobile && collapsed ? ' collapsed' : '') + (isMobile && navOpen ? ' nav-open' : '')}>
      <Sidebar route={route} setRoute={go} dark={!!t.light} onToggleTheme={() => setTweak('light', !t.light)} />
      <div className="nav-scrim" onClick={() => setNavOpen(false)}></div>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn" onClick={() => isMobile ? setNavOpen(o => !o) : setCollapsed(c => !c)} title={isMobile ? 'Menú' : 'Colapsar menú'}><Icon name="menu" size={17} /></button>
          <div className="min-w-0">
            <h1>{TITLES[route]}</h1>
            <div className="crumb">CC RACKS MEXICO S.A. DE C.V</div>
          </div>
          <div className="flex-1"></div>
          {me && <span className={'badge-role mr-1 role-' + me.role}>{isSuperadmin(me.role) ? 'Super' : roleLabel(me.role)}</span>}
          {isAdminRole(me?.role) && (
            <button className={'icon-btn desktop-only' + (route === 'admin' ? ' active' : '')} onClick={() => setRoute('admin')} title="Administración">
              <Icon name="shield" size={17} />
            </button>
          )}
          <button className={'icon-btn' + (route === 'agenda' ? ' active' : '')} onClick={() => setRoute('agenda')} title="Agenda">
            <Icon name="calendar" size={17} />
          </button>
          <button className="icon-btn desktop-only" onClick={() => setTweak('light', !t.light)} title={t.light ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
            <Icon name={t.light ? 'sun' : 'moon'} size={17} />
          </button>
          <NotificationsBell onOpenProject={onOpenProject} onOpenInternalPayment={(id) => { setRoute('internal_payments'); setOpenIPId(id) }} onOpenMovements={(id) => { setRoute('movements'); setOpenMovId(id) }} onOpenClients={() => setRoute('clients')} onOpenVacaciones={() => setRoute('vacaciones')} onOpenOrders={(auth) => setRoute(auth ? 'oc_auth' : 'orders')} />
        </header>
        {/* Franja roja si alguna tabla llegó incompleta desde Supabase: con datos a medias
            NO se debe pagar ni recalcular nada. Se ve para todos los roles. */}
        {state.dataWarnings?.length > 0 && (
          <div role="alert" className="px-5 py-2.5 text-[13px] font-semibold" style={{ background: 'var(--danger)', color: '#fff' }}>
            ⚠ Datos incompletos: {state.dataWarnings.join(' · ')}. Recarga la página; si el aviso sigue, no pagues comisiones y avisa al administrador.
          </div>
        )}
        <main className="content blueprint">
          <div className="content-inner" key={route}>{page()}</div>
        </main>
      </div>

      {/* recordatorio al iniciar sesión: proyectos por vencer (ventas/logística) */}
      <DueSoonModal onOpenProject={onOpenProject} />

      {/* recordatorio al iniciar sesión: agenda del día (todos los roles) */}
      <AgendaTodayModal onOpenAgenda={() => setRoute('agenda')} />

      {/* aviso en el momento exacto: toast al llegar la hora de una anotación */}
      <AgendaAlerts onOpenAgenda={() => setRoute('agenda')} />

      {/* cross-module project overlay */}
      {openProj && !editProj && <ProjectDetail project={openProj} onClose={() => setOpenProj(null)} onEdit={() => setEditProj(openProj)} />}
      {editProj && <ProjectForm project={editProj} onClose={() => { setEditProj(null) }} />}

      <TweaksPanel title="Tweaks">
        <TweakSection label="Marca" />
        <TweakColor label="Color de acento" value={t.accent} options={['#2f6feb', '#6366f1', '#0ea5e9', '#16a34a', '#1b2230']} onChange={(v) => setTweak('accent', v as string)} />
        <TweakSection label="Densidad y textura" />
        <TweakRadio label="Densidad" value={t.density} options={['compacto', 'cómodo']} onChange={(v) => setTweak('density', v as string)} />
        <TweakSlider label="Textura blueprint" value={t.blueprint} min={0} max={10} step={1} onChange={(v) => setTweak('blueprint', v)} />
        <TweakSection label="Tema" />
        <TweakToggle label="Modo oscuro" value={t.light} onChange={(v) => setTweak('light', v)} />
      </TweaksPanel>
    </div>
  )
}

function Root() {
  const { state } = useStore()
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS)

  // aplica el tema/tweaks a nivel global (login y app)
  React.useEffect(() => {
    const r = document.documentElement.style
    r.setProperty('--acc', t.accent)
    r.setProperty('--acc-bright', adjust(t.accent, 22))
    r.setProperty('--acc-dim', adjust(t.accent, -40))
    r.setProperty('--acc-ghost', t.accent + alphaHex(0.12))
    r.setProperty('--acc-ghost-2', t.accent + alphaHex(0.22))
    r.setProperty('--st-4', t.accent)
  }, [t.accent])
  React.useEffect(() => {
    const r = document.documentElement.style
    if (t.density === 'compacto') { r.setProperty('--pad', '14px'); r.setProperty('--gap', '11px'); r.setProperty('--row-h', '38px'); document.body.style.fontSize = '13px' }
    else { r.setProperty('--pad', '20px'); r.setProperty('--gap', '16px'); r.setProperty('--row-h', '44px'); document.body.style.fontSize = '14px' }
  }, [t.density])
  React.useEffect(() => {
    document.documentElement.style.setProperty('--grid-a', (t.blueprint / 100 + 0.005).toFixed(3))
  }, [t.blueprint])
  React.useEffect(() => {
    document.body.classList.toggle('light', !!t.light)
  }, [t.light])

  return state.currentUser ? <Shell t={t} setTweak={setTweak} /> : <LoginPage />
}

export default function App() {
  return <StoreProvider><Root /></StoreProvider>
}
