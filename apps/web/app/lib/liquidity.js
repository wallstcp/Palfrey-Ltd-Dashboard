export async function getGlobalLiquiditySeries(){
  const now=new Date(); const out=[];
  for(let i=103;i>=0;i--){ const d=new Date(now); d.setDate(d.getDate()-i*7);
    const base=1000+(103-i)*2; const noise=Math.sin(i/4)*15;
    out.push({ date:d.toISOString().slice(0,10), value:Math.round((base+noise)*100)/100 }); }
  return out;
}
export function pctChange(a,b){ return ((b-a)/Math.abs(a))*100; }
