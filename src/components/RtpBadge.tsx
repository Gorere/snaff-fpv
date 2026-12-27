import { useId } from "react";
import { RTP_COLORS, RTP_WINDOW, formatRtp, rtpTone } from "../lib/rtp";
import { useStore } from "../lib/store";

/** A compact RTP indicator with a hover/focus tooltip. */
export default function RtpBadge() {
  const value = useStore((s) => s.rtp.value);
  const rounds = useStore((s) => s.rtp.history.length);
  const tone = rtpTone(value);
  const tooltipId = useId();
  const color = RTP_COLORS[tone];
  const description = tone === "red"
    ? "Слишком много выигрышей: шанс немного снижен."
    : tone === "green"
      ? "Слишком много невыходов: шанс немного повышен."
      : "Почти нейтральный RTP: подкрутка минимальна.";

  return (
    <div className="group relative flex items-center" data-testid="rtp-indicator">
      <button
        type="button"
        className="flex h-[3rem] items-center justify-center rounded-[0.2rem] border border-white/10 bg-black/35 px-[1rem] font-oswald text-[1.4rem] uppercase tracking-[0.08em] text-white/70 transition-colors hover:border-white/25 hover:text-white"
        aria-label={`RTP — ${formatRtp(value)}`}
        aria-describedby={tooltipId}
        data-testid="rtp-button"
        data-rtp-value={formatRtp(value)}
      >
        RTP
      </button>
      <div
        id={tooltipId}
        role="tooltip"
        data-testid="rtp-tooltip"
        className="pointer-events-none absolute right-0 top-[calc(100%+0.8rem)] z-[80] w-[28rem] rounded-[0.3rem] border border-white/15 bg-[#171b21]/95 p-[1.6rem] opacity-0 shadow-[0_1rem_4rem_rgba(0,0,0,0.55)] backdrop-blur-[1rem] transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        <div className="flex items-center justify-between gap-[1rem]">
          <span className="font-oswald text-[1.8rem] uppercase text-white/60">RTP</span>
          <strong className="font-sofia text-[2.6rem] font-bold tabular-nums" style={{ color }} data-testid="rtp-tooltip-value">
            {formatRtp(value)}
          </strong>
        </div>
        <p className="mt-[0.8rem] text-[1.3rem] leading-[1.4] text-white/70">{description}</p>
        <p className="mt-[0.6rem] text-[1.1rem] leading-[1.4] text-white/40">
          Общий для кейсов и апгрейдов: последние {rounds} из {RTP_WINDOW} результатов. Изменение шанса не более ±10%.
        </p>
        <div className="mt-[1rem] flex gap-[1rem] text-[1.1rem] font-bold">
          <span className="text-[#FF6B6B]">90–95%</span>
          <span className="text-[#FFAE39]">96–100%</span>
          <span className="text-[#44C987]">101–110%</span>
        </div>
      </div>
    </div>
  );
}
