// Réguas em centímetros (em cima e à esquerda) que acompanham o zoom da folha.
// O zero fica no canto superior esquerdo do papel. A faixa roxa mostra o adesivo selecionado.

const T = 24; // espessura da régua em px

interface View {
  z: number;
  tx: number;
  ty: number;
}

export interface Extent {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function steps(z: number): { major: number; minor: number } {
  const major = [10, 20, 50, 100, 200].find((m) => m * z >= 46) ?? 500;
  const minor = [major / 10, major / 5, major / 2, major].find((m) => m * z >= 6) ?? major;
  return { major, minor };
}

const fmtCm = (mm: number) => (mm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function Ticks({ horizontal, view, length, sheet }: { horizontal: boolean; view: View; length: number; sheet: number }) {
  const { z } = view;
  const t0 = horizontal ? view.tx : view.ty;
  const { major, minor } = steps(z);
  const from = Math.floor((T - t0) / z / minor) * minor;
  const to = (length - t0) / z;
  const els = [];
  for (let v = Math.max(from, -10 * major); v <= to; v += minor) {
    const r = Math.round(v * 1000) / 1000;
    const p = t0 + r * z;
    if (p < T - 1) continue;
    const isMajor = Math.abs(r / major - Math.round(r / major)) < 1e-6;
    const isHalf = !isMajor && Math.abs((r * 2) / major - Math.round((r * 2) / major)) < 1e-6;
    const len = isMajor ? 11 : isHalf ? 7 : 4;
    const inside = r >= 0 && r <= sheet;
    const color = inside ? "#64748b" : "#cbd5e1";
    els.push(
      horizontal ? (
        <line key={r} x1={p} x2={p} y1={T} y2={T - len} stroke={color} strokeWidth={1} />
      ) : (
        <line key={r} y1={p} y2={p} x1={T} x2={T - len} stroke={color} strokeWidth={1} />
      ),
    );
    if (isMajor)
      els.push(
        horizontal ? (
          <text key={`t${r}`} x={p + 3} y={11} fontSize={10} fill={color} fontFamily="inherit">
            {fmtCm(r)}
          </text>
        ) : (
          <text key={`t${r}`} x={11} y={p + 3} fontSize={10} fill={color} fontFamily="inherit" transform={`rotate(-90 11 ${p + 3})`} textAnchor="end">
            {fmtCm(r)}
          </text>
        ),
      );
  }
  return <>{els}</>;
}

export default function Rulers({ view, w, h, sheetW, sheetH, sel }: { view: View; w: number; h: number; sheetW: number; sheetH: number; sel: Extent | null }) {
  if (!w || !h) return null;
  const { z, tx, ty } = view;
  const clampX = (v: number) => Math.max(T, Math.min(w, v));
  const clampY = (v: number) => Math.max(T, Math.min(h, v));
  return (
    <div className="pointer-events-none absolute inset-0 select-none" aria-hidden>
      {/* régua de cima */}
      <svg className="absolute left-0 top-0" width={w} height={T}>
        <rect width={w} height={T} fill="rgb(255 255 255 / 0.94)" />
        <rect x={clampX(tx)} y={0} width={Math.max(0, clampX(tx + sheetW * z) - clampX(tx))} height={T} fill="rgb(241 245 249)" />
        {sel && (
          <rect x={clampX(tx + sel.x0 * z)} y={0} width={Math.max(0, clampX(tx + sel.x1 * z) - clampX(tx + sel.x0 * z))} height={T} fill="rgb(124 58 237 / 0.18)" />
        )}
        <Ticks horizontal view={view} length={w} sheet={sheetW} />
        <line x1={0} x2={w} y1={T - 0.5} y2={T - 0.5} stroke="#e2e8f0" />
      </svg>
      {/* régua da esquerda */}
      <svg className="absolute left-0 top-0" width={T} height={h}>
        <rect width={T} height={h} fill="rgb(255 255 255 / 0.94)" />
        <rect x={0} y={clampY(ty)} width={T} height={Math.max(0, clampY(ty + sheetH * z) - clampY(ty))} fill="rgb(241 245 249)" />
        {sel && (
          <rect x={0} y={clampY(ty + sel.y0 * z)} width={T} height={Math.max(0, clampY(ty + sel.y1 * z) - clampY(ty + sel.y0 * z))} fill="rgb(124 58 237 / 0.18)" />
        )}
        <Ticks horizontal={false} view={view} length={h} sheet={sheetH} />
        <line y1={0} y2={h} x1={T - 0.5} x2={T - 0.5} stroke="#e2e8f0" />
      </svg>
      {/* canto */}
      <div className="absolute left-0 top-0 flex items-center justify-center border-b border-r border-slate-200 bg-white text-[9px] font-bold text-slate-500" style={{ width: T, height: T }}>
        cm
      </div>
    </div>
  );
}
