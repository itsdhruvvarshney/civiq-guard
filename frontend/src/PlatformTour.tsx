import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { Button } from './ui'

export const tourSteps = [
  [
    'research',
    'Start with the published benchmark',
    'Read the MoRTH national figures and their source. The local corridor data is labelled separately.',
  ],
  [
    'overview',
    'Open the command centre',
    'Inspect assessed roads, fleet passes, events and feedback nodes in the selected scenario.',
  ],
  [
    'map',
    'Explore the scanned network',
    'Pan or zoom the offline map. Switch between Priority, Coverage and Nodes in Network layers.',
  ],
  [
    'map',
    'Open a segment with repeated evidence',
    'Select a coloured marker. The detail panel shows pass counts, event flags and the confidence of the evidence.',
  ],
  [
    'analysis',
    'Inspect road-user and visibility findings',
    'Review simulated detections, then open Fleet & Audits to run OpenCV on the synthetic optics clip. The map Curves layer shows geometry screening.',
  ],
  [
    'risk',
    'Explain a priority score',
    'Select a priority segment and inspect the weighted inputs, confidence and coverage behind the ranking.',
  ],
  [
    'speed',
    'Review radar speed readings',
    'Select Simulated telemetry. Compare the speed distribution with the operational threshold.',
  ],
  [
    'nodes',
    'Run the roadside node',
    'In Device registry select a node. Start it, inject a speed above its threshold, then disconnect and reconnect.',
  ],
  [
    'nodes',
    'Inspect power and battery',
    'Review synthetic energy telemetry. Change the design inputs to see how capacity and load affect estimated autonomy.',
  ],
  [
    'plans',
    'Create a targeted intervention',
    'Use a field-survey recommendation or select a treatment and road. Enter the planning estimate and add the proposal.',
  ],
  [
    'plans',
    'Record intervention completion',
    'Assign a field engineer, save an approved status, then complete with a short field note.',
  ],
  [
    'impact',
    'Compare before and after',
    'Open an existing matched trial for radar distributions. Use Compare observation periods to change the evidence window.',
  ],
] as const

export function PlatformTour({
  step,
  move,
  close,
  illustrative,
}: {
  step: number
  move: (index: number) => void
  close: () => void
  illustrative: boolean
}) {
  const [, title, explanation] = tourSteps[step]
  const phase = [
    'Context',
    'Scan wide',
    'Scan wide',
    'Scan wide',
    'Analyse',
    'Prioritise',
    'Deploy narrow',
    'Deploy narrow',
    'Deploy narrow',
    'Deploy narrow',
    'Deploy narrow',
    'Verify',
  ][step]
  const description =
    step === 4 && !illustrative
      ? 'Inspect your processed road footage or use Fleet & Audits to submit an authorised clip. The map Curves layer shows geometry screening.'
      : explanation
  return (
    <section className="platformTour" aria-label="Platform overview">
      <div>
        <small>
          Platform overview · {phase} · {step + 1} of {tourSteps.length}
        </small>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="row">
        <Button
          type="button"
          aria-label="Previous tour step"
          disabled={step === 0}
          onClick={() => move(step - 1)}
        >
          <ArrowLeft />
        </Button>
        {step < tourSteps.length - 1 ? (
          <Button type="button" onClick={() => move(step + 1)}>
            Next step <ArrowRight />
          </Button>
        ) : (
          <Button type="button" onClick={close}>
            Finish overview
          </Button>
        )}
        <Button type="button" aria-label="Skip walkthrough" onClick={close}>
          <X />
        </Button>
      </div>
    </section>
  )
}
