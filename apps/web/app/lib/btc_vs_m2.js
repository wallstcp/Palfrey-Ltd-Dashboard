export async function getBtcVsM2(){
  const now=new Date(); const out=[]; let btc=60000, m2=100;
  for(let i=103;i>=0;i--){ const d=new Date(now); d.setDate(d.getDate()-i*7);
    btc=Math.max(5000, btc+50+Math.sin(i/3)*500+(Math.random()-0.5)*400);
    m2 =Math.max(90,  m2 +0.1+Math.sin(i/8)*0.4+(Math.random()-0.5)*0.2);
    out.push({ date:d.toISOString().slice(0,10), a:Math.round(btc), b:Math.round(m2*100)/100 }); }
  return out;
}
export function fmtUsd(n){ return n>=1_000_000?`$${(n/1_000_000).toFixed(1)}M`:n>=1_000?`$${(n/1_000).toFixed(1)}k`:`$${n.toFixed(0)}`; }
