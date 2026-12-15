// ============================================================
//  HISTORIAL DE PROYECTOS — proyectos finalizados con comisiones ya pagadas.
//  Se archivan automáticamente (para no acumularlos en Proyectos). Solo consulta;
//  se pueden restaurar a Proyectos desde el detalle si hiciera falta.
//
//  Pestaña "Rechazados": los proyectos rechazados ya NO se borran; se consultan aquí
//  con su motivo y un administrador puede restaurarlos.
// ============================================================
import * as React from 'react'
import { useStore, sel, fmtMoney, fmtDate, isVentasRole } from '../../core/data'
import { KPI, Empty } from '../../core/ui'
import { ProjectsTable } from '../projects/projects'
import { ProjectDetail } from '../projects/project_views'
import type { Project } from '../../core/types'

export function HistorialPage() {
  const { state } = useStore()
  const me = state.currentUser
  const isVentas = isVentasRole(me?.role)
  const [detail, setDetail] = React.useState<Project | null>(null)
  const [tab, setTab] = React.useState<'archivados' | 'rechazados'>('archivados')
  const [rejDetail, setRejDetail] = React.useState<Project | null>(null)

  // Rechazados (lo más reciente arriba). Ventas solo los suyos.
  const rejected = state.rejectedProjects
    .filter(p => !isVentas || p.seller === me?.id)
    .sort((a, b) => ((a.rejected?.at || '') < (b.rejected?.at || '') ? 1 : -1))
  // OC que se dejaron "por reasignar": siguen ligadas al rechazado y no están canceladas.
  const ocPorReasignar = (p: Project) => state.orders.filter(o => o.projectId === p.id && !o.cancelled)

  // Archivados = finalizados con comisiones pagadas (no restaurados). Ventas solo los suyos.
  const archived = state.projects
    .filter(p => sel.isProjectArchived(state, p) && (!isVentas || p.seller === me?.id))
    .sort((a, b) => ((a.closedOn || a.updated || '') < (b.closedOn || b.updated || '') ? 1 : -1))

  const ventaTotal = archived.reduce((a, p) => a + sel.projectTotalConIva(p), 0)
  const utilidad = archived.reduce((a, p) => a + sel.projectUtilidadSub(state, p), 0)

  const openDetail = (p: Project) => setDetail(p)

  return (
    <div>
      <div className="spread mb-[18px]">
        <div className="sec-title m-0">
          <h2>Historial de proyectos</h2>
          <span className="sub">{tab === 'archivados'
            ? <>Finalizados con comisiones pagadas · {archived.length} proyecto{archived.length === 1 ? '' : 's'}</>
            : <>Proyectos rechazados · {rejected.length} proyecto{rejected.length === 1 ? '' : 's'}</>}</span>
        </div>
        <div className="flex gap-1.5">
          <button className={'btn ' + (tab === 'archivados' ? 'btn-primary' : 'btn-ghost')} onClick={() => setTab('archivados')}>Archivados</button>
          <button className={'btn ' + (tab === 'rechazados' ? 'btn-primary' : 'btn-ghost')} onClick={() => setTab('rechazados')}>Rechazados{rejected.length ? ` (${rejected.length})` : ''}</button>
        </div>
      </div>

      {tab === 'rechazados' && (
        rejected.length === 0 ? (
          <Empty icon="check">No hay proyectos rechazados. Cuando se rechaza un proyecto ya no se borra: queda aquí con su motivo y se puede restaurar.</Empty>
        ) : (
          <div className="card overflow-auto">
            <table className="tbl">
              <thead><tr><th>Proyecto</th><th>Cliente</th><th>Vendedor</th><th className="text-right">Venta (c/IVA)</th><th>Rechazado</th><th>Motivo</th><th>OC por reasignar</th></tr></thead>
              <tbody>
                {rejected.map(p => {
                  const ocs = ocPorReasignar(p)
                  return (
                    <tr key={p.id} className="cursor-pointer" onClick={() => setRejDetail(p)}>
                      <td><span className="mono text-acc font-semibold">{p.code}</span>{p.alias && <div className="meta">{p.alias}</div>}</td>
                      <td>{sel.clientName(state, p.client)}</td>
                      <td>{sel.sellerName(state, p.seller)}</td>
                      <td className="text-right mono">{fmtMoney(sel.projectTotalConIva(p))}</td>
                      <td className="whitespace-nowrap">{fmtDate(p.rejected?.at?.slice(0, 10))}<div className="meta">{p.rejected?.by}</div></td>
                      <td className="text-[12.5px] max-w-[320px]">{p.rejected?.reason}</td>
                      <td>{ocs.length
                        ? <span className="font-semibold" style={{ color: 'var(--danger)' }}>{ocs.map(o => o.number).join(', ')}</span>
                        : <span className="text-tx-3">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'archivados' && <>

      <div className="grid grid-cols-3 gap-3.5 mb-4">
        <KPI label="Proyectos archivados" value={archived.length} icon="check" accent />
        <KPI label="Venta acumulada (c/IVA)" value={ventaTotal} format={fmtMoney} icon="money" />
        <KPI label="Utilidad acumulada (s/IVA)" value={utilidad} format={fmtMoney} icon="commissions" />
      </div>

      {archived.length === 0 ? (
        <Empty icon="check">Aún no hay proyectos archivados. Un proyecto llega aquí cuando se finaliza y se pagan todas sus comisiones.</Empty>
      ) : (
        <>
          <ProjectsTable projects={archived} onOpen={openDetail} historial />
        </>
      )}

      </>}

      {rejDetail && <ProjectDetail project={rejDetail} onClose={() => setRejDetail(null)} onEdit={() => {}} rechazado />}
      {detail && <ProjectDetail project={detail} onClose={() => setDetail(null)} onEdit={() => {}} historial />}
    </div>
  )
}
