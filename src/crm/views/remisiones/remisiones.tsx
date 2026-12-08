// ============================================================
//  REMISIONES DE SALIDA — documento de salida del material del
//  proyecto hacia el destino. Folio, transportista, destino,
//  partidas de material, estatus y PDF firmado.
// ============================================================
import * as React from 'react'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { useStore, sel, fmtDateShort, fmtDate, TODAY_ISO, nextFolio, uid, isDireccion, ESTADOS_MX, DIVISIONES } from '../../core/data'
import { uploadDoc } from '../../core/api'
import { Modal, Field, Input, TextArea, Select, FileField, Badge, Empty, KPI, useUnsavedGuard, useFitTableHeight } from '../../core/ui'
import { Icon } from '../../core/icons'
import { importMaterialsFromExcel } from '../../core/excel'
import type { AppState, Order, Remision, RemisionAddress, RemisionDeliveryType, RemisionInput, RemisionItem, RemisionOrigin, RemisionStatus } from '../../core/types'

/* ---- Tipo de entrega ---- */
const DELIVERY_TYPES: { id: RemisionDeliveryType; label: string }[] = [
  { id: 'domicilio', label: 'Entrega a domicilio' },
  { id: 'ocurre', label: 'Entrega a ocurre' },
  { id: 'recoleccion', label: 'Recolección' },
]
export const deliveryTypeLabel = (t?: RemisionDeliveryType | '') => DELIVERY_TYPES.find(d => d.id === t)?.label ?? ''

/* ---- Domicilio de entrega ---- */
const ADDRESS_KEYS = ['calle', 'numero', 'colonia', 'municipio', 'estado', 'cp'] as const
const hasAddress = (a?: RemisionAddress) => !!a && ADDRESS_KEYS.some(k => (a[k] || '').trim())
/** Domicilio en una línea: "Calle #Num, Col. Colonia, Municipio, Estado, C.P. 00000". */
export function formatAddress(a?: RemisionAddress): string {
  if (!a) return ''
  const t = (k: typeof ADDRESS_KEYS[number]) => (a[k] || '').trim()
  return [
    [t('calle'), t('numero') && '#' + t('numero')].filter(Boolean).join(' '),
    t('colonia') && 'Col. ' + t('colonia'),
    t('municipio'), t('estado'),
    t('cp') && 'C.P. ' + t('cp'),
  ].filter(Boolean).join(', ')
}

/* ---- Material: partidas de una OC convertidas a partidas de remisión ---- */
function ocToItems(o: Order): RemisionItem[] {
  return (o.items ?? []).map(it => ({
    id: uid('ri'),
    code: it.parte || '',
    description: [it.material, it.description, it.dimensiones].filter(Boolean).join(' ').trim() + (it.color ? ` (${it.color})` : ''),
    qty: it.qty,
    unit: 'pza',
    orderId: o.id,
    orderNumber: o.number,
  }))
}

/** Agrupa las partidas por OC (en orden de aparición); las capturadas a mano van al final. */
function groupItems(items: RemisionItem[]): { key: string; label: string; items: RemisionItem[] }[] {
  const groups: { key: string; label: string; items: RemisionItem[] }[] = []
  for (const it of items) {
    if (!it.orderId) continue
    let g = groups.find(x => x.key === it.orderId)
    if (!g) { g = { key: it.orderId, label: 'OC ' + (it.orderNumber || ''), items: [] }; groups.push(g) }
    g.items.push(it)
  }
  const manual = items.filter(it => !it.orderId)
  if (manual.length) groups.push({ key: '', label: groups.length ? 'Otras partidas' : '', items: manual })
  return groups
}

/* ---- Almacén de salida: domicilio del bloque ORIGEN del PDF ---- */
const ORIGINS: Record<RemisionOrigin, { label: string; calle: string; colonia: string; cp: string }> = {
  GDL: { label: 'Guadalajara (GDL)', calle: 'Francisco Villa #250', colonia: 'Victor Hugo', cp: '45190' },
  CDMX: { label: 'Ciudad de México (CDMX)', calle: 'Camino de las minas #13', colonia: 'Jorge Jimenez Cantu', cp: '56515' },
}

/* ---- Formato del PDF por división: razón social, logo y colores ----
   `logo` es un archivo de /public; si no existe, el encabezado lleva el nombre en texto
   y no hay marca de agua. `main` = títulos, tabla y firmas; `bar` = barras ORIGEN/DESTINO. */
type RGB = [number, number, number]
const BRANDS: Record<string, { razonSocial: string; logo: string; main: RGB; bar: RGB; tint: RGB }> = {
  'CC Racks': { razonSocial: 'CC RACKS MEXICO', logo: '/ccracks_logo.png', main: [23, 58, 138], bar: [192, 57, 43], tint: [232, 236, 245] },
  'Racks Tapatíos': { razonSocial: 'RACKS TAPATIOS', logo: '/rackstapatios_logo.jpg', main: [27, 84, 150], bar: [217, 98, 43], tint: [233, 240, 248] },
}
const brandOf = (division?: string) => BRANDS[division || ''] ?? BRANDS['CC Racks']

/* ---- Carga una imagen (logo) para incrustarla en el PDF; null si no existe ----
   La devuelve en un canvas. Si el logo trae fondo de color sólido (JPG sin transparencia,
   como el de Racks Tapatíos), ese fondo se vuelve transparente para que no se vea un
   recuadro sobre la hoja blanca ni en la marca de agua. */
function loadImage(url: string): Promise<HTMLCanvasElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onerror = () => resolve(null)
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = img.naturalWidth; c.height = img.naturalHeight
        const ctx = c.getContext('2d')
        if (!ctx || !c.width || !c.height) return resolve(null)
        ctx.drawImage(img, 0, 0)
        const data = ctx.getImageData(0, 0, c.width, c.height)
        const px = data.data
        const [br, bg, bb, ba] = [px[0], px[1], px[2], px[3]]   // color de la esquina = fondo
        if (ba === 255) {
          for (let i = 0; i < px.length; i += 4) {
            const d = Math.abs(px[i] - br) + Math.abs(px[i + 1] - bg) + Math.abs(px[i + 2] - bb)
            if (d < 36) px[i + 3] = 0                            // fondo
            else if (d < 90) px[i + 3] = Math.round(255 * (d - 36) / 54)   // borde suavizado
          }
          ctx.putImageData(data, 0, 0)
        }
        resolve(c)
      } catch { resolve(null) }
    }
    img.src = url
  })
}

/* ---- Construye el PDF (vector) de la remisión y lo devuelve como Blob ----
   Replica el formato impreso: encabezado con logo, bloques ORIGEN/DESTINO,
   tabla de material con marca de agua, y firmas. */
export async function buildRemisionPdf(state: AppState, r: Remision): Promise<Blob> {
  const proj = state.projects.find(p => p.id === r.projectId)
  const client = proj ? sel.client(state, proj.client) : undefined
  const carrier = r.carrierId ? sel.supplier(state, r.carrierId) : undefined
  const brand = brandOf(r.division)
  const origen = ORIGINS[r.origin ?? 'GDL'] ?? ORIGINS.GDL
  const logo = await loadImage(window.location.origin + brand.logo)

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const M = 14
  // Colores de la división (los nombres vienen del formato original de CC Racks).
  const BLUE = brand.main
  const RED = brand.bar

  // ---- Encabezado ----
  let y = M
  if (logo) {
    const h = 20, w = h * (logo.width / logo.height)
    doc.addImage(logo, 'PNG', M, y, w, h)
  } else {
    // Sin archivo de logo: el nombre de la división en texto.
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLUE); doc.setFontSize(12)
    doc.text(brand.razonSocial, M, y + 11)
  }
  doc.setFont('helvetica', 'bolditalic'); doc.setTextColor(...BLUE); doc.setFontSize(26)
  doc.text('REMISION', W / 2, y + 13, { align: 'center' })
  doc.setFontSize(10); doc.setTextColor(30)
  doc.setFont('helvetica', 'bold'); doc.text('FECHA:', W - M - 48, y + 6)
  doc.setFont('helvetica', 'normal'); doc.text(fmtDate(r.date), W - M - 30, y + 6)
  doc.setFont('helvetica', 'bold'); doc.text('FOLIO:', W - M - 48, y + 12)
  doc.text(r.number, W - M - 30, y + 12)
  y += 26

  // ---- Helpers de bloque ----
  const bar = (label: string) => {
    doc.setFillColor(...RED); doc.rect(M, y, W - 2 * M, 6, 'F')
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
    doc.text(label, W / 2, y + 4.2, { align: 'center' })
    y += 9
  }
  const row = (k: string, v: string, k2?: string, v2?: string) => {
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(30); doc.text(k, M, y)
    doc.setFont('helvetica', 'italic'); doc.setTextColor(...BLUE); doc.text(v || '', M + 30, y)
    if (k2) {
      doc.setFont('helvetica', 'bold'); doc.setTextColor(30); doc.text(k2, W - M - 55, y)
      doc.setFont('helvetica', 'normal'); doc.setTextColor(30); doc.text(v2 || '', W - M - 35, y)
    }
    y += 5.5
  }

  bar('ORIGEN')
  // El teléfono solo se muestra una vez, en DESTINO (es el del cliente).
  row('Razon social:', brand.razonSocial)
  row('Calle:', origen.calle)
  row('Colonia:', origen.colonia)
  row('C.P:', origen.cp)
  y += 2

  bar('DESTINO')
  // Teléfono = exactamente el que está en el campo "Teléfono" del modal (precargado del
  // cliente al elegir proyecto si lo tiene; vacío si no, para capturarlo a mano).
  row('Cliente:', r.receivedBy || (client ? client.name : ''), 'Telefono:', r.phone || '')
  if (r.deliveryType) row('Entrega:', deliveryTypeLabel(r.deliveryType) + (r.deliveryType === 'recoleccion' ? ' en almacen' : ''))
  if (r.deliveryType === 'recoleccion') {
    // El cliente recoge en almacén: no hay domicilio de entrega.
  } else if (hasAddress(r.address)) {
    const a = r.address!
    row('Domicilio:', [a.calle, a.numero && '#' + a.numero].filter(Boolean).join(' '))
    row('Colonia:', a.colonia || '', 'C.P:', a.cp || '')
    row('Municipio:', a.municipio || '', 'Estado:', a.estado || '')
  } else {
    // Remisiones anteriores al domicilio por campos: destino en texto libre y C.P. del cliente.
    row('Domicilio:', r.destination)
    row('C.P:', client ? (client.cp || '') : '')
  }
  if (carrier) row('Transporte:', carrier.name)
  if (r.notes) row('Nota de envio:', r.notes)
  y += 2

  // ---- Marca de agua (logo tenue) detrás de la tabla ----
  const tableStart = y
  if (logo) {
    try {
      const GS = (doc as unknown as { GState?: new (o: object) => unknown }).GState
      if (GS) (doc as unknown as { setGState: (g: unknown) => void }).setGState(new GS({ opacity: 0.08 }))
      // Ancho 120 mm, o menos si el logo es alto (cuadrado), para que no pase de 70 mm de alto.
      const ww = Math.min(120, 70 * (logo.width / logo.height)), wh = ww * (logo.height / logo.width)
      doc.addImage(logo, 'PNG', (W - ww) / 2, tableStart + 28, ww, wh)
      if (GS) (doc as unknown as { setGState: (g: unknown) => void }).setGState(new GS({ opacity: 1 }))
    } catch { /* sin marca de agua si el motor no soporta opacidad */ }
  }

  // ---- Tabla de material (mín. 12 filas como el formato) ----
  // Las partidas se agrupan por OC, con un renglón de encabezado por cada una.
  type Cell = string | { content: string; colSpan: number; styles: Record<string, unknown> }
  const body: Cell[][] = []
  for (const g of groupItems(r.items)) {
    if (g.label) body.push([{ content: g.label, colSpan: 3, styles: { fontStyle: 'bold', textColor: BLUE, fillColor: brand.tint, halign: 'left' } }])
    for (const it of g.items) body.push([it.code || '', it.description || '', String(it.qty ?? '')])
  }
  while (body.length < 12) body.push(['', '', ''])
  autoTable(doc, {
    startY: tableStart,
    head: [['CODIGO', 'DESCRIPCION', 'CANTIDAD']],
    body,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 1.8, lineColor: [216, 221, 228], textColor: 30, fillColor: false as unknown as undefined },
    headStyles: { fillColor: BLUE, textColor: 255, halign: 'center', fontStyle: 'bolditalic' },
    columnStyles: { 0: { halign: 'center', cellWidth: 28 }, 2: { halign: 'center', cellWidth: 28 } },
    margin: { left: M, right: M },
  })

  // ---- Firmas + pie ----
  let fy = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY) + 22
  doc.setDrawColor(...BLUE); doc.setLineWidth(0.5)
  const sigW = 60
  const leftX = M + 14, rightX = W - M - 14 - sigW
  doc.line(leftX, fy, leftX + sigW, fy); doc.line(rightX, fy, rightX + sigW, fy)
  doc.setFont('helvetica', 'bolditalic'); doc.setFontSize(8.5); doc.setTextColor(...BLUE)
  doc.text('AUTORIZO SALIDA MATERIAL', leftX + sigW / 2, fy + 4, { align: 'center' })
  doc.text('RECIBIO', rightX + sigW / 2, fy + 4, { align: 'center' })
  fy += 18
  const cX = (W - sigW) / 2
  doc.line(cX, fy, cX + sigW, fy)
  doc.text('AUTORIZO FABRICACION', cX + sigW / 2, fy + 4, { align: 'center' })
  fy += 16
  doc.setFont('helvetica', 'bold'); doc.setTextColor(120); doc.setFontSize(8)
  doc.text('Con la firma de este documento doy por hecha la entrega,', W / 2, fy, { align: 'center' })
  doc.text('asi como tambien el buen estado del material entregado.', W / 2, fy + 4, { align: 'center' })

  return doc.output('blob')
}

/* ---- Genera el PDF y lo abre en una pestaña para ver/imprimir (no lo sube). ---- */
export async function printRemision(state: AppState, r: Remision) {
  const blob = await buildRemisionPdf(state, r)
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank')
}

const STATUSES: RemisionStatus[] = ['Borrador', 'Emitida', 'Entregada', 'Cancelada']
const STATUS_COLOR: Record<RemisionStatus, string> = {
  Borrador: 'var(--tx-2)', Emitida: 'var(--st-5)', Entregada: 'var(--ok)', Cancelada: 'var(--tx-3)',
}
export const remisionStatusBadge = (s: RemisionStatus) => <Badge color={STATUS_COLOR[s]}>{s}</Badge>
const statusBadge = remisionStatusBadge

const FLETE_CAT = 'Fletes y transporte'

type FormState = {
  id?: string
  number: string
  projectId: string
  date: string
  carrierId: string
  destination: string
  address: Required<RemisionAddress>
  deliveryType: RemisionDeliveryType | ''
  origin: RemisionOrigin
  division: string
  phone: string
  receivedBy: string
  items: RemisionItem[]
  status: RemisionStatus
  notes: string
  file: string
  filePath?: string
}
const emptyAddress = (): Required<RemisionAddress> => ({ calle: '', numero: '', colonia: '', municipio: '', estado: '', cp: '' })

/* ---- Formulario de remisión ---- */
function RemisionForm({ remision, onClose, readOnly }: { remision?: Remision; onClose: () => void; readOnly?: boolean }) {
  const { state, dispatch } = useStore()
  const [r, setR] = React.useState<FormState>(() => remision ? {
    ...remision, carrierId: remision.carrierId ?? '', phone: remision.phone ?? '', receivedBy: remision.receivedBy ?? '',
    address: { ...emptyAddress(), ...(remision.address ?? {}) }, deliveryType: remision.deliveryType ?? '',
    origin: remision.origin ?? 'GDL', division: remision.division ?? state.projects.find(p => p.id === remision.projectId)?.division ?? '',
  } : {
    // id estable desde el inicio: así "Generar PDF" y "Guardar" usan el mismo registro (upsert), sin duplicar.
    id: uid('rm'), number: nextFolio(state.remisiones, 'REM'), projectId: '', date: TODAY_ISO, carrierId: '',
    destination: '', address: emptyAddress(), deliveryType: '', origin: 'GDL', division: '', phone: '', receivedBy: '', items: [], status: 'Borrador', notes: '', file: '',
  })
  const set = (k: keyof FormState, v: unknown) => setR(s => ({ ...s, [k]: v }))
  const setAddr = (k: keyof RemisionAddress, v: string) => setR(s => ({ ...s, address: { ...s.address, [k]: v } }))
  const { requestClose, guard } = useUnsavedGuard(r, onClose)

  // OC vigentes del proyecto elegido, y en qué OTRAS remisiones (no canceladas) ya salió cada una.
  const projectOrders = r.projectId ? sel.ordersForProject(state, r.projectId).filter(o => !o.cancelled) : []
  const usedIn = (orderId: string) => state.remisiones
    .filter(x => x.id !== r.id && x.status !== 'Cancelada' && x.items.some(it => it.orderId === orderId))
    .map(x => x.number)
  const includedOrderIds = new Set(r.items.map(it => it.orderId).filter(Boolean) as string[])

  // Al elegir proyecto: carga el material de sus OC que todavía no están en otra remisión
  // (quita el de las OC del proyecto anterior) y precarga municipio, estado y teléfono si están vacíos.
  const onPickProject = (pid: string) => {
    const proj = state.projects.find(p => p.id === pid)
    const cli = proj ? sel.client(state, proj.client) : undefined
    const nuevas = pid === r.projectId ? [] : sel.ordersForProject(state, pid)
      .filter(o => !o.cancelled && usedIn(o.id).length === 0)
      .flatMap(ocToItems)
    setR(s => ({
      ...s, projectId: pid,
      items: pid === s.projectId ? s.items : [...nuevas, ...s.items.filter(it => !it.orderId)],
      address: { ...s.address, municipio: s.address.municipio || (proj?.city ?? ''), estado: s.address.estado || (proj?.entidad ?? '') },
      phone: s.phone || (cli?.phone ?? ''),
      // El formato sigue a la división del proyecto (los proyectos viejos no la tienen: se elige aquí).
      division: proj?.division || s.division,
    }))
  }

  // Incluir / quitar una OC completa. Al incluirla entra con las cantidades de la OC.
  const toggleOrder = (o: Order) => setR(s => {
    const dentro = s.items.some(it => it.orderId === o.id)
    if (dentro) return { ...s, items: s.items.filter(it => it.orderId !== o.id) }
    const manual = s.items.filter(it => !it.orderId)
    return { ...s, items: [...s.items.filter(it => it.orderId), ...ocToItems(o), ...manual] }
  })

  const addItem = () => setR(s => ({ ...s, items: [...s.items, { id: uid('ri'), code: '', description: '', qty: 1, unit: 'pza' }] }))
  const setItem = (id: string, k: keyof RemisionItem, v: unknown) =>
    setR(s => ({ ...s, items: s.items.map(it => it.id === id ? { ...it, [k]: v } : it) }))
  const delItem = (id: string) => setR(s => ({ ...s, items: s.items.filter(it => it.id !== id) }))

  // Importa material del MISMO Excel del cotizador que la OC (hoja "Cotizador Selectivo").
  const fileRef = React.useRef<HTMLInputElement>(null)
  const [importing, setImporting] = React.useState(false)
  const [importErr, setImportErr] = React.useState('')
  const onImport = async (file: File) => {
    setImporting(true); setImportErr('')
    try {
      const ocItems = await importMaterialsFromExcel(file)
      const nuevos: RemisionItem[] = ocItems.map(it => ({
        id: uid('ri'),
        code: it.parte || '',
        description: [it.material, it.description, it.dimensiones].filter(Boolean).join(' ').trim(),
        qty: it.qty,
        unit: 'pza',
      }))
      setR(s => ({ ...s, items: [...s.items, ...nuevos] }))
    } catch (e) {
      setImportErr(e instanceof Error ? e.message : 'No se pudo leer el Excel.')
    } finally { setImporting(false) }
  }

  const carriers = state.suppliers.filter(s => s.active && (s.cat === FLETE_CAT))
  const carrierList = carriers.length ? carriers : state.suppliers.filter(s => s.active)
  const valid = r.projectId && r.number && r.date && r.deliveryType && r.division
  const pickup = r.deliveryType === 'recoleccion'   // el cliente recoge: sin domicilio de entrega
  const docFolder = `remisiones/${r.number || 'nuevas'}`

  // `destination` = domicilio en una línea (lo usa la lista). Si no se capturó domicilio por
  // campos, se conserva el texto que ya tenía (remisiones anteriores) y `address` no se manda,
  // salvo que antes sí tuviera: entonces se manda vacío para limpiarlo.
  const payload = (): RemisionInput => ({
    ...r,
    destination: pickup ? 'Recolección en almacén'
      : hasAddress(r.address) ? formatAddress(r.address).slice(0, 200) : (remision?.address ? '' : r.destination),
    address: !pickup && hasAddress(r.address) ? r.address : (remision?.address ? {} : undefined),
    deliveryType: r.deliveryType || undefined,
    division: r.division || undefined,
    carrierId: r.carrierId || undefined,
    receivedBy: r.receivedBy || undefined,
    items: r.items.map(it => ({ ...it, qty: +it.qty || 0 })),
  })
  const [generating, setGenerating] = React.useState(false)
  // Genera el PDF real de la remisión, lo SUBE como "Remisión firmada", guarda la remisión
  // con ese archivo y lo coloca en el documento "Remisión de salida" del proyecto asociado.
  // Devuelve el blob y los datos del archivo para previsualizar/registrar.
  const buildStoreRemision = async () => {
    const rem = { ...payload(), createdBy: remision?.createdBy ?? '', createdAt: remision?.createdAt ?? '' } as Remision
    const blob = await buildRemisionPdf(state, rem)
    const fileName = `Remision_${r.number}.pdf`
    const path = await uploadDoc(new File([blob], fileName, { type: 'application/pdf' }), `remisiones/${r.number || 'nuevas'}`)
    dispatch({ type: 'SAVE_REMISION', remision: { ...payload(), file: fileName, filePath: path } })
    const proj = state.projects.find(p => p.id === r.projectId)
    if (proj) {
      dispatch({
        type: 'SAVE_PROJECT',
        project: { ...proj, remision: r.number, docs: { ...proj.docs, remision: { name: fileName, ok: true, path } } },
      })
    }
    return { blob, fileName, path }
  }
  // Guardar: SIEMPRE (re)genera el PDF y lo guarda en la remisión y en el proyecto, de modo
  // que al crear o editar quede siempre actualizado.
  const save = async () => {
    setGenerating(true)
    try {
      await buildStoreRemision()
      onClose()
    } catch (e) {
      // Si el PDF falla, guarda al menos los datos para no perder el trabajo.
      dispatch({ type: 'SAVE_REMISION', remision: payload() })
      alert('Se guardó la remisión, pero no se pudo generar el PDF: ' + (e instanceof Error ? e.message : 'error desconocido'))
      onClose()
    } finally {
      setGenerating(false)
    }
  }
  // Generar PDF: igual que guardar, pero deja el modal abierto y abre el PDF en una pestaña.
  const genPdf = async () => {
    setGenerating(true)
    try {
      const { blob, fileName, path } = await buildStoreRemision()
      setR(s => ({ ...s, file: fileName, filePath: path }))
      window.open(URL.createObjectURL(blob), '_blank')
    } catch (e) {
      alert('No se pudo generar/guardar el PDF: ' + (e instanceof Error ? e.message : 'error desconocido'))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <Modal width={680} icon={readOnly ? 'truck' : remision ? 'edit' : 'plus'} title={readOnly ? 'Detalle de remisión' : remision ? 'Editar remisión' : 'Nueva remisión de salida'} sub={r.number} onClose={requestClose}
      footer={readOnly ? <>
        <button className={'btn btn-ghost' + (generating ? ' opacity-50' : '')} disabled={generating} onClick={genPdf}><Icon name="download" size={14} /> {generating ? 'Generando…' : 'Ver PDF'}</button>
        <div className="flex-1"></div>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      </> : <>
        <button className="btn btn-ghost" onClick={requestClose}>Cancelar</button>
        {remision && <button className="btn btn-danger" onClick={() => { dispatch({ type: 'DELETE_REMISION', id: remision.id }); onClose() }}><Icon name="trash" size={14} /> Eliminar</button>}
        <button className={'btn btn-ghost' + (!valid || generating ? ' opacity-50' : '')} disabled={!valid || generating} onClick={genPdf} title="Genera el PDF, lo guarda en la remisión del proyecto y lo abre">
          <Icon name="download" size={14} /> {generating ? 'Generando…' : 'Generar PDF'}
        </button>
        <div className="flex-1"></div>
        <button className={'btn btn-primary' + (!valid || generating ? ' opacity-50' : '')} disabled={!valid || generating} onClick={save}><Icon name="check" size={15} /> {generating ? 'Guardando…' : 'Guardar'}</button>
      </>}>
      <fieldset disabled={readOnly} className="contents">
      <div className="grid grid-cols-3 gap-3.5">
        <Field label="Folio"><Input className="input mono" value={r.number} onChange={e => set('number', e.target.value)} /></Field>
        <Field label="Fecha de salida"><Input type="date" value={r.date} onChange={e => set('date', e.target.value)} /></Field>
        <Field label="Estatus">
          <Select value={r.status} onChange={e => set('status', e.target.value)}>
            {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Proyecto" span={3}>
          <Select value={r.projectId} onChange={e => onPickProject(e.target.value)}>
            <option value="">Selecciona…</option>
            {state.projects.map(p => <option key={p.id} value={p.id}>{p.code} · {sel.clientName(state, p.client)}</option>)}
          </Select>
        </Field>
        <Field label="Formato">
          <Select value={r.division} onChange={e => set('division', e.target.value)}>
            <option value="">Selecciona…</option>
            {DIVISIONES.map(d => <option key={d} value={d}>{d}</option>)}
          </Select>
        </Field>
        <Field label="Sale de">
          <Select value={r.origin} onChange={e => set('origin', e.target.value)}>
            {(Object.keys(ORIGINS) as RemisionOrigin[]).map(o => <option key={o} value={o}>{ORIGINS[o].label}</option>)}
          </Select>
        </Field>
        <Field label="Transportista / flete">
          <Select value={r.carrierId} onChange={e => set('carrierId', e.target.value)}>
            <option value="">Sin asignar…</option>
            {carrierList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </div>

      {/* domicilio de entrega */}
      <div className="mt-4">
        <div className="grid grid-cols-3 gap-3.5 mb-3.5">
          <Field label="Tipo de entrega">
            <Select value={r.deliveryType} onChange={e => set('deliveryType', e.target.value)}>
              <option value="">Selecciona…</option>
              {DELIVERY_TYPES.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
            </Select>
          </Field>
          {pickup && <>
            <Field label="Teléfono"><Input value={r.phone} onChange={e => set('phone', e.target.value)} placeholder="Tel. de quien recoge" /></Field>
            <Field label="Recoge"><Input value={r.receivedBy} onChange={e => set('receivedBy', e.target.value)} placeholder="Nombre de quien recoge" /></Field>
          </>}
        </div>
        {!pickup && <>
        <div className="label-k mb-2">{r.deliveryType === 'ocurre' ? 'Domicilio de la sucursal (ocurre)' : 'Domicilio de entrega'}</div>
        {remision && !remision.address && remision.destination && (
          <div className="meta mb-2">Destino capturado antes: <b>{remision.destination}</b>. Al llenar estos campos se sustituye por el domicilio completo.</div>
        )}
        <div className="grid grid-cols-3 gap-3.5">
          <Field label="Calle" span={2}><Input value={r.address.calle} onChange={e => setAddr('calle', e.target.value)} placeholder="Calle o avenida" /></Field>
          <Field label="Número"><Input value={r.address.numero} onChange={e => setAddr('numero', e.target.value)} placeholder="Ext. / Int." /></Field>
          <Field label="Colonia"><Input value={r.address.colonia} onChange={e => setAddr('colonia', e.target.value)} /></Field>
          <Field label="Municipio"><Input value={r.address.municipio} onChange={e => setAddr('municipio', e.target.value)} /></Field>
          <Field label="Estado">
            <Select value={r.address.estado} onChange={e => setAddr('estado', e.target.value)}>
              <option value="">Selecciona…</option>
              {r.address.estado && !ESTADOS_MX.includes(r.address.estado) && <option value={r.address.estado}>{r.address.estado}</option>}
              {ESTADOS_MX.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          <Field label="Código postal"><Input value={r.address.cp} onChange={e => setAddr('cp', e.target.value)} inputMode="numeric" maxLength={5} /></Field>
          <Field label="Teléfono"><Input value={r.phone} onChange={e => set('phone', e.target.value)} placeholder="Tel. de contacto en destino" /></Field>
          <Field label="Recibe (en destino)"><Input value={r.receivedBy} onChange={e => set('receivedBy', e.target.value)} placeholder="Nombre de quien recibe" /></Field>
        </div>
        </>}
      </div>

      {/* órdenes de compra del proyecto: de aquí sale el material */}
      {r.projectId && (
        <div className="mt-4">
          <div className="label-k mb-2">Órdenes de compra del proyecto ({projectOrders.length})</div>
          {projectOrders.length === 0 ? (
            <div className="meta">Este proyecto no tiene órdenes de compra. Captura el material a mano o impórtalo del Excel.</div>
          ) : (
            <div className="border border-line rounded-[8px] overflow-hidden">
              {projectOrders.map(o => {
                const otras = usedIn(o.id)
                const sup = sel.supplier(state, o.supplierId)
                const n = (o.items ?? []).length
                return (
                  <label key={o.id} className="flex items-center gap-2.5 px-3 py-2 border-b border-line last:border-b-0 text-[12px]" style={{ cursor: n ? 'pointer' : 'default' }}>
                    <input type="checkbox" checked={includedOrderIds.has(o.id)} disabled={!n} onChange={() => toggleOrder(o)} />
                    <span className="mono text-acc font-semibold">{o.number}</span>
                    <span className="text-tx-1">{sup ? sup.name : '—'}</span>
                    <span className="meta">{n ? `${n} partida${n === 1 ? '' : 's'}` : 'sin material capturado'}</span>
                    <span className="flex-1"></span>
                    {otras.length > 0 && <Badge color="var(--warn)">Ya en {otras.join(', ')}</Badge>}
                  </label>
                )
              })}
            </div>
          )}
          {projectOrders.length > 1 && <div className="meta mt-1.5">Marca varias para una sola remisión con el material separado por OC, o deja una sola para hacer una remisión por cada OC.</div>}
        </div>
      )}

      {/* partidas de material */}
      <div className="mt-4">
        <div className="spread mb-2">
          <span className="label-k">Material que sale ({r.items.length})</span>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost btn-sm" disabled={importing} onClick={() => fileRef.current?.click()}><Icon name="doc" size={13} /> {importing ? 'Importando…' : 'Importar de Excel'}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={addItem}><Icon name="plus" size={13} /> Agregar partida</button>
          </div>
        </div>
        {importErr && <div className="text-[11.5px] mb-2" style={{ color: 'var(--danger)' }}>{importErr}</div>}
        <input ref={fileRef} type="file" accept=".xlsx,.xlsm,.xls" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onImport(f); e.currentTarget.value = '' }} />
        {r.items.length === 0 ? <div className="meta">Sin partidas. Elige el proyecto para cargar el material de sus órdenes de compra, o agrégalas a mano.</div> : (
          <div className="border border-line rounded-[8px] overflow-hidden">
            <table className="tbl">
              <thead><tr><th className="w-[90px]">Código</th><th>Descripción</th><th className="num w-[90px]">Cantidad</th><th className="w-[80px]">Unidad</th><th className="w-[40px]"></th></tr></thead>
              <tbody>
                {groupItems(r.items).map(g => (
                  <React.Fragment key={g.key || 'manual'}>
                    {g.label && (
                      <tr style={{ cursor: 'default' }}>
                        <td colSpan={5} className="text-[11.5px] font-semibold text-acc" style={{ background: 'var(--bg-3)' }}>{g.label} · {g.items.length} partida{g.items.length === 1 ? '' : 's'}</td>
                      </tr>
                    )}
                    {g.items.map(it => (
                      <tr key={it.id} style={{ cursor: 'default' }}>
                        <td><Input value={it.code ?? ''} onChange={e => setItem(it.id, 'code', e.target.value)} placeholder="Código" /></td>
                        <td><Input value={it.description} onChange={e => setItem(it.id, 'description', e.target.value)} placeholder="Material…" /></td>
                        <td><Input type="number" value={it.qty} onChange={e => setItem(it.id, 'qty', e.target.value)} /></td>
                        <td><Input value={it.unit ?? ''} onChange={e => setItem(it.id, 'unit', e.target.value)} placeholder="pza" /></td>
                        <td><button className="icon-btn w-7 h-7" title="Quitar" onClick={() => delItem(it.id)}><Icon name="trash" size={13} /></button></td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3.5">
        <Field label="Notas" span={2}><TextArea value={r.notes} onChange={e => set('notes', e.target.value)} placeholder="Observaciones de la salida…" /></Field>
        <div className="col-span-2">
          <FileField label="Remisión firmada (PDF / imagen)" value={r.file} path={r.filePath} folder={docFolder}
            onChange={v => setR(s => ({ ...s, file: v.name, filePath: v.path || undefined }))} accept=".pdf,.jpg,.png,.xlsx" />
        </div>
      </div>
      </fieldset>
      {guard}
    </Modal>
  )
}

export function RemisionesPage() {
  const tabla = useFitTableHeight()
  const { state } = useStore()
  const readOnly = isDireccion(state.currentUser?.role)   // dirección: ver sin crear/editar/eliminar
  const [form, setForm] = React.useState<Remision | {} | null>(null)
  const [fStatus, setFStatus] = React.useState('')
  const [q, setQ] = React.useState('')

  // Buscador: sin acentos ni mayúsculas; cada palabra debe aparecer en algún dato de la remisión
  // (folio, proyecto, alias, cliente, destino, transportista, quien recibe, OC o material).
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const words = norm(q).split(/\s+/).filter(Boolean)
  const matches = (r: Remision) => {
    if (!words.length) return true
    const proj = state.projects.find(p => p.id === r.projectId)
    const carrier = r.carrierId ? sel.supplier(state, r.carrierId) : undefined
    const text = norm([
      r.number, proj?.code, proj?.alias, proj ? sel.clientName(state, proj.client) : '',
      r.destination, carrier?.name, r.receivedBy, r.phone, r.notes, deliveryTypeLabel(r.deliveryType), r.division,
      ...r.items.flatMap(it => [it.orderNumber, it.code, it.description]),
    ].filter(Boolean).join(' '))
    return words.every(w => text.includes(w))
  }

  const rows = state.remisiones
    .filter(r => !fStatus || r.status === fStatus)
    .filter(matches)
    .sort((a, b) => (a.date < b.date ? 1 : -1))

  const emitidas = state.remisiones.filter(r => r.status === 'Emitida').length
  const entregadas = state.remisiones.filter(r => r.status === 'Entregada').length

  return (
    <div>
      <div className="spread mb-[18px]">
        <div className="sec-title m-0"><h2>Remisiones de salida</h2><span className="sub">Salida de material a destino</span></div>
        {!readOnly && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" size={15} /> Nueva remisión</button>}
      </div>

      <div className="grid grid-cols-3 gap-3.5 mb-4">
        <KPI label="Remisiones" value={state.remisiones.length} icon="truck" accent />
        <KPI label="Emitidas (en tránsito)" value={emitidas} icon="truck" />
        <KPI label="Entregadas" value={entregadas} icon="check" />
      </div>

      <div className="flex gap-2 mb-3.5 items-center flex-wrap">
        <div className="relative flex-[1_1_220px] max-w-[300px]">
          <Icon name="search" size={15} className="absolute left-[11px] top-2.5 text-tx-3" />
          <input className="input pl-[34px]" placeholder="Buscar folio, proyecto, cliente, OC…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <span className="label-k">Filtrar:</span>
        <div className="seg">
          <button className={!fStatus ? 'on' : ''} onClick={() => setFStatus('')}>Todas</button>
          {STATUSES.map(s => <button key={s} className={fStatus === s ? 'on' : ''} onClick={() => setFStatus(s)}>{s}</button>)}
        </div>
        <span className="meta">{rows.length} de {state.remisiones.length}</span>
      </div>

      <div className="card overflow-hidden">
        <div ref={tabla.ref} className="overflow-auto" style={{ maxHeight: tabla.maxH }}>
          <table className="tbl">
            <thead><tr><th>Folio</th><th>Proyecto</th><th>Fecha</th><th>Entrega</th><th>Destino</th><th>Transportista</th><th className="num">Partidas</th><th>Estatus</th></tr></thead>
            <tbody>
              {rows.map(r => {
                const proj = state.projects.find(p => p.id === r.projectId)
                const carrier = r.carrierId ? sel.supplier(state, r.carrierId) : undefined
                return (
                <tr key={r.id} onClick={() => setForm(r)}>
                  <td><span className="mono text-acc font-semibold">{r.number}</span></td>
                  <td className="text-[12px]">{proj ? <><span className="mono text-tx-1">{proj.code}</span><div className="meta">{sel.clientName(state, proj.client)}</div></> : <span className="text-tx-3">—</span>}</td>
                  <td className="num text-tx-1 text-[12px]">{fmtDateShort(r.date)}</td>
                  <td className="text-[12px]">{deliveryTypeLabel(r.deliveryType) || <span className="text-tx-3">—</span>}</td>
                  <td className="text-[12px]">{r.deliveryType === 'recoleccion' ? <span className="text-tx-3">—</span> : (r.destination || '—')}</td>
                  <td className="text-[12px]">{carrier ? carrier.name : <span className="text-tx-3">—</span>}</td>
                  <td className="num mono text-[12px]">{r.items.length}</td>
                  <td>{statusBadge(r.status)}</td>
                </tr>
              ) })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon="truck">{q || fStatus ? 'Ninguna remisión coincide con la búsqueda' : 'Sin remisiones registradas'}</Empty>}
      </div>

      {form && <RemisionForm remision={'id' in form ? form : undefined} onClose={() => setForm(null)} readOnly={readOnly} />}
    </div>
  )
}
