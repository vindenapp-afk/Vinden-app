import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

/**
 * Stage 10 (WS2.3): OTLP export is now actually wired. When
 * OTEL_EXPORTER_OTLP_ENDPOINT is set (e.g. an ADOT/Tempo collector), traces
 * ship there in every environment; the exporter reads the standard OTEL_*
 * envs itself (endpoint, headers, sampling via OTEL_TRACES_SAMPLER). Without
 * it, tracing is a no-op. The console exporter is opt-in
 * (`OTEL_TRACES_CONSOLE=true`, non-production only): it prints ~50 lines per span
 * synchronously on every request, which in a busy dev session produced a 240 MB
 * log in under an hour. (A before/after benchmark showed no reliable change in
 * median latency, only the log volume — the reason for the change is noise, not speed.)
 */
const traceExporter = process.env.OTEL_EXPORTER_OTLP_ENDPOINT
  ? new OTLPTraceExporter()
  : process.env.OTEL_TRACES_CONSOLE === 'true' && process.env.NODE_ENV !== 'production'
    ? new ConsoleSpanExporter()
    : undefined;

const sdk = new NodeSDK({
  serviceName: process.env.OTEL_SERVICE_NAME ?? 'hatch-api',
  traceExporter,
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
    }),
  ],
});
sdk.start();
