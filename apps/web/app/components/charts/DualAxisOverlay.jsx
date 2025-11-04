'use client';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';

export default function DualAxisOverlay({ data, xKey='date', aKey='a', bKey='b', aLabel='BTC', bLabel='M2', aFormatter=(v)=>v, bFormatter=(v)=>v }) {
  const mint = '#22c55e';                 // BTC color
  const slate = 'rgba(148,163,184,0.9)';  // M2 color

  return (
    <div style={{ height: 360 }}>
      <ResponsiveContainer width='100%' height='100%'>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 2, left: 0 }}>
          <CartesianGrid stroke='rgba(255,255,255,0.25)' strokeOpacity={0.08} />
          <XAxis dataKey={xKey} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--border)' }} minTickGap={24} />
          <YAxis yAxisId='L' tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
          <YAxis yAxisId='R' orientation='right' tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
          <Tooltip
            formatter={(v, name)=>{
              if (name === aLabel) return [aFormatter(v), aLabel];
              if (name === bLabel) return [bFormatter(v), bLabel];
              return [v, name];
            }}
            labelStyle={{ color:'#fff', opacity:.85 }}
            contentStyle={{ background:'rgba(0,0,0,0.9)', border:'1px solid var(--border)', borderRadius:12, color:'#fff' }}
          />
          <Legend wrapperStyle={{ color:'#fff' }} />
          <Line yAxisId='L' type='monotone' name={aLabel} dataKey={aKey} stroke={mint} strokeWidth={2.2} dot={false} activeDot={{ r: 3 }} />
          <Line yAxisId='R' type='monotone' name={bLabel} dataKey={bKey} stroke={slate} strokeWidth={2.2} dot={false} activeDot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
