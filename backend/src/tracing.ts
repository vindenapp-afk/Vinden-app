import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

/**
 * Stage 10 (WS2.3): OTLP export is now actually wired. When
 * OTEL_EXPORTER_OTLP_ENDPOINT is set (e.g. an ADOT/Tempo collector), traces
 * ship there in every environment; the exporter reads the standard OTEL_*
 * envs itself (endpoint, headers, sampling via OTEL_TRACES_SAMPLER). Without
 * it, dev keeps the console exporter and production stays a no-op — exactly
 * the pre-Stage-10 behavior.
 */
const traceExporter = process.env.OTEL_EXPORTER_OTLP_ENDPOINT
  ? new OTLPTraceExporter()
  : process.env.NODE_ENV !== 'production'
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
