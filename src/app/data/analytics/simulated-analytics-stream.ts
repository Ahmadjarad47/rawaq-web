import { PULSE_MS, createSimulator } from '../../domain/analytics/analytics';
import { AnalyticsStream, StreamHandlers } from '../ports/analytics.tokens';

/** in-browser traffic simulator speaking the exact SSE protocol (snapshot → hit/pulse); used when no endpoint answers */
export class SimulatedAnalyticsStream implements AnalyticsStream {
  constructor(private readonly seed = Math.floor(Math.random() * 1e9)) {}

  connect(h: StreamHandlers): () => void {
    const sim = createSimulator(Date.now(), this.seed);
    let hitTimer: ReturnType<typeof setTimeout> | undefined;
    h.status('simulated');
    h.event({ type: 'snapshot', data: sim.state });
    const next = () => { hitTimer = setTimeout(() => { h.event({ type: 'hit', data: sim.hit(Date.now()) }); next(); }, sim.nextDelay()); };
    next();
    const pulse = setInterval(() => h.event({ type: 'pulse', data: sim.pulse(Date.now()) }), PULSE_MS);
    return () => { clearTimeout(hitTimer); clearInterval(pulse); };
  }
}
