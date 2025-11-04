export async function getBocBalanceSheet() {
  const now = new Date(); 
  const out = []; 
  let lvl = 500; // billions CAD
  for (let i = 104; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i * 7);
    lvl = Math.max(350, lvl + (Math.random() - 0.45) * 4 + Math.sin(i / 8) * 2);
    out.push({ date: d.toISOString().slice(0, 10), value: Math.round(lvl * 10) / 10 });
  }
  return out;
}

export async function getCadUsd() {
  const now = new Date(); 
  const out = []; 
  let fx = 0.75; // CADUSD
  for (let i = 104; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i * 7);
    fx = Math.min(0.90, Math.max(0.65, fx + (Math.random() - 0.5) * 0.01 + Math.sin(i / 12) * 0.005));
    out.push({ date: d.toISOString().slice(0, 10), value: Math.round(fx * 10000) / 10000 });
  }
  return out;
}

export const fmtBn = n => `C$${n.toFixed(1)}B`;
export const fmtFx = n => n.toFixed(4);
export function pct(a, b) { return ((b - a) / Math.abs(a)) * 100; }
