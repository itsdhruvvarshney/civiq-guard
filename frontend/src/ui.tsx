import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { CheckCircle2, X, ShieldCheck, Inbox, LoaderCircle, AlertCircle } from 'lucide-react'

export function Brand() {
  return (
    <div className="brand">
      <ShieldCheck size={34} strokeWidth={2.2} />
      <span>
        CIVIQ <b>GUARD</b>
        <small>Scan Wide. Deploy Narrow.</small>
      </span>
    </div>
  )
}
export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={'btn ' + className} {...props} />
}
export function Card({
  title,
  action,
  children,
  style = '',
}: {
  title: ReactNode
  action?: ReactNode
  children: ReactNode
  style?: string
}) {
  return (
    <section className={'card ' + style}>
      <div className="cardHead">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
const sourceLabels: Record<string, string> = {
  RESEARCH_REFERENCE: 'Research reference',
  SIMULATED_TELEMETRY: 'Simulated telemetry',
  LIVE_HARDWARE: 'Live hardware',
  VIDEO_INFERENCE: 'Video inference',
  HUMAN_VERIFIED: 'Human verified',
  OPEN_MAP_REFERENCE: 'Open map reference',
}

export function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  const source =
    typeof children === 'string' && Object.hasOwn(sourceLabels, children) ? children : undefined
  return (
    <span
      className={'badge ' + (source ? 'sourceBadge ' : '') + tone}
      title={source}
      data-source={source}
    >
      {source ? sourceLabels[source] : children}
    </span>
  )
}
export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div
      className="scroll"
      tabIndex={0}
      role="region"
      aria-label={headers.slice(0, 2).join(' and ') + ' table'}
    >
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={19} />
      {children}
    </div>
  )
}
export function Dialog({
  title,
  children,
  onClose,
  drawer = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className={drawer ? 'drawer' : ''}
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="dialogInside">
        <div className="flex">
          <h2>{title}</h2>
          <Button aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Toast({
  error,
  message,
  close,
}: {
  error: boolean
  message: string
  close: () => void
}) {
  return (
    <div className={'toast ' + (error ? 'error' : '')} role={error ? 'alert' : 'status'}>
      {error ? <AlertCircle /> : <CheckCircle2 />}
      {message}
      <button onClick={close} aria-label="Dismiss">
        <X />
      </button>
    </div>
  )
}
export function Loading() {
  return (
    <div className="empty" role="status">
      <LoaderCircle className="spin" />
      Loading local records…
    </div>
  )
}
export function Failure({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="empty">
      <AlertCircle />
      {message}
      <Button onClick={retry}>Retry</Button>
    </div>
  )
}
export function Bar({
  label,
  value,
  max = 100,
  note,
  color,
}: {
  label: string
  value: number
  max?: number
  note?: string
  color?: string
}) {
  return (
    <div className="bar">
      <div className="flex">
        <span>{label}</span>
        <b>{note ?? value}</b>
      </div>
      <div className="track">
        <i style={{ width: Math.min(100, (100 * value) / Math.max(1, max)) + '%', background: color }} />
      </div>
    </div>
  )
}
