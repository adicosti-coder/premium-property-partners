/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import {
  Body, Container, Head, Heading, Html, Preview, Section, Text, Hr,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

interface AnomalyItem {
  metric: string
  severity: string
  observed?: number | null
  baseline?: number | null
  created_at: string
}

interface Props {
  anomalies: AnomalyItem[]
  critical: number
  warnings: number
  info: number
}

const AutomationAnomalyNotifier: React.FC<Props> = ({ anomalies = [], critical = 0, warnings = 0, info = 0 }) => (
  <Html>
    <Head />
    <Preview>{`🚨 ${anomalies.length} anomalii automatizări (${critical} critice)`}</Preview>
    <Body style={{ fontFamily: 'system-ui, -apple-system, sans-serif', backgroundColor: '#f6f6f6', padding: '20px' }}>
      <Container style={{ backgroundColor: '#fff', borderRadius: 8, padding: 24, maxWidth: 640 }}>
        <Heading style={{ color: '#0c2340', fontSize: 22, margin: 0 }}>
          🚨 Anomalii automatizări — {anomalies.length} noi
        </Heading>
        <Text style={{ color: '#666', marginTop: 4 }}>
          {critical} critice · {warnings} warning · {info} info
        </Text>
        <Hr style={{ margin: '20px 0' }} />
        {anomalies.map((a, i) => (
          <Section key={i} style={{ borderBottom: '1px solid #eee', padding: '8px 0' }}>
            <Text style={{ margin: 0, fontFamily: 'monospace', fontSize: 13 }}>
              {a.metric} — {a.severity}
            </Text>
            <Text style={{ margin: '2px 0 0', color: '#666', fontSize: 12 }}>
              Observat: {a.observed ?? '—'}{a.baseline ? ` (vs ${a.baseline})` : ''} · {new Date(a.created_at).toLocaleString('ro-RO')}
            </Text>
          </Section>
        ))}
        <Hr style={{ margin: '20px 0' }} />
        <Text style={{ fontSize: 12, color: '#999' }}>
          Detalii complete în Automation Control Center: https://realtrust.ro/admin
        </Text>
      </Container>
    </Body>
  </Html>
)

export const template: TemplateEntry = {
  component: AutomationAnomalyNotifier,
  subject: (data: Record<string, any>) =>
    `🚨 ${(data?.anomalies?.length ?? 0)} anomalii automatizări (${data?.critical ?? 0} critice)`,
  displayName: 'Automation Anomaly Notifier',
  previewData: {
    anomalies: [
      { metric: 'job.consecutive_failures:exemplu', severity: 'critical', observed: 3, baseline: 0, created_at: '2026-12-16T10:00:00Z' },
    ],
    critical: 1,
    warnings: 0,
    info: 0,
  },
}
