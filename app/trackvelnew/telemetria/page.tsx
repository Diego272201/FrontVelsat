'use client';

import dynamic from 'next/dynamic';

// ECharts necesita `window`: la vista se carga solo en el navegador
const TelemetriaView = dynamic(() => import('./TelemetriaView'), { ssr: false });

export default function TelemetriaPage() {
  return <TelemetriaView />;
}
