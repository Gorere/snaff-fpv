import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { fmt, fmtInt } from "../lib/data";
import { RTP_COLORS, RTP_WINDOW, formatRtp, rtpTone } from "../lib/rtp";
import { resetAll, useStore } from "../lib/store";

/** Profile popover opened from the avatar in the site header. */
export default function ProfileMenu() {
  const state = useStore((s) => s);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const tone = rtpTone(state.rtp.value);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setConfirming(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    setConfirming(false);
  }

  function resetProgress() {
    resetAll();
    close();
    // Reload so page-local selections and animation state cannot survive a reset.
    window.location.reload();
  }

  return (
    <>
      <button
        type="button"
        aria-label="Открыть профиль"
        aria-expanded={open}
        data-testid="profile-button"
        onClick={() => setOpen((value) => !value)}
        className="relative flex size-[3.3rem] shrink-0 overflow-hidden rounded-[0.2rem] border border-white/10 max-lg:size-[2.8rem]"
      >
        <img src="/cdn/fa/images/general/steamUserPlaceholder.webp" alt="" className="size-full object-cover" />
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/70 p-[2rem] backdrop-blur-[0.4rem]"
          onClick={(event) => event.target === event.currentTarget && close()}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Профиль"
            data-testid="profile-dialog"
            className="relative w-[46rem] max-w-full overflow-hidden rounded-[0.4rem] border border-white/15 bg-[#20252c] shadow-[0_2rem_8rem_rgba(0,0,0,0.65)]"
          >
            <header className="flex items-center justify-between gap-[1rem] bg-black/25 px-[2rem] py-[1.6rem]">
              <div className="flex items-center gap-[1.2rem]">
                <img src="/cdn/fa/images/general/steamUserPlaceholder.webp" alt="" className="size-[4.4rem] rounded-[0.2rem] object-cover" />
                <div>
                  <h2 className="font-oswald text-[2.4rem] uppercase leading-none text-white">Профиль</h2>
                  <p className="mt-[0.4rem] text-[1.2rem] text-white/45">Локальный симулятор · прогресс сохранён</p>
                </div>
              </div>
              <button type="button" aria-label="Закрыть профиль" onClick={close} className="grid size-[3.6rem] place-items-center rounded-[0.2rem] bg-white/5 text-[2rem] text-white/60 hover:bg-white/10 hover:text-white">
                ×
              </button>
            </header>

            <div className="grid grid-cols-2 gap-[1rem] p-[2rem]">
              <ProfileStat label="Баланс">
                <span className="font-sofia text-[2rem] font-bold text-white">{fmt(state.balance)}</span>
                <img src="/cdn/fa/icons/general/coin.svg" alt="" className="ml-[0.5rem] inline size-[1.8rem]" />
              </ProfileStat>
              <ProfileStat label="Предметов">
                <span className="font-sofia text-[2rem] font-bold text-white">{fmtInt(state.inventory.length)}</span>
              </ProfileStat>
              <ProfileStat label="Кейсов открыто">
                <span className="font-sofia text-[2rem] font-bold text-white">{fmtInt(state.casesOpened)}</span>
              </ProfileStat>
              <ProfileStat label="Апгрейдов">
                <span className="font-sofia text-[2rem] font-bold text-white">{fmtInt(state.upgradesWon)} / {fmtInt(state.upgradesMade)}</span>
              </ProfileStat>
            </div>

            <div className="mx-[2rem] rounded-[0.3rem] border border-white/10 bg-black/20 p-[1.6rem]">
              <div className="flex items-center justify-between gap-[1rem]">
                <span className="font-oswald text-[1.8rem] uppercase text-white/60">RTP</span>
                <strong className="font-sofia text-[2.6rem] font-bold tabular-nums" style={{ color: RTP_COLORS[tone] }} data-testid="profile-rtp-value">
                  {formatRtp(state.rtp.value)}
                </strong>
              </div>
              <p className="mt-[0.6rem] text-[1.2rem] leading-[1.4] text-white/45">
                Общий показатель по последним {state.rtp.history.length} из {RTP_WINDOW} результатов кейсов и апгрейдов. Ниже 100% — шанс немного ниже, выше 100% — немного выше.
              </p>
            </div>

            <div className="p-[2rem]">
              {confirming ? (
                <div className="rounded-[0.3rem] border border-[#EB4B4B]/40 bg-[#EB4B4B]/10 p-[1.6rem]" data-testid="reset-confirmation">
                  <p className="text-[1.4rem] leading-[1.4] text-white/80">
                    Сбросить весь прогресс? Баланс, инвентарь, кейсы, апгрейды, задания и RTP будут обнулены.
                  </p>
                  <div className="mt-[1.2rem] flex justify-end gap-[1rem]">
                    <button type="button" onClick={() => setConfirming(false)} className="h-[4rem] rounded-[0.2rem] bg-white/10 px-[1.6rem] text-[1.3rem] text-white hover:bg-white/15">
                      Отмена
                    </button>
                    <button type="button" onClick={resetProgress} data-testid="confirm-reset-progress" className="h-[4rem] rounded-[0.2rem] bg-[#EB4B4B] px-[1.6rem] font-bold text-white hover:bg-[#f06464]">
                      Сбросить всё
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="reset-progress"
                  onClick={() => setConfirming(true)}
                  className="h-[4.4rem] w-full rounded-[0.2rem] border border-[#EB4B4B]/35 bg-[#EB4B4B]/10 px-[1.6rem] font-oswald text-[1.6rem] uppercase text-[#FF8585] transition-colors hover:bg-[#EB4B4B]/20"
                >
                  Сбросить прогресс
                </button>
              )}
              <p className="mt-[1rem] text-center text-[1.1rem] text-white/35">Настройки звука и турбо-режима сохраняются.</p>
            </div>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}

function ProfileStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[0.2rem] border border-white/5 bg-black/20 p-[1.2rem]">
      <div className="text-[1.1rem] uppercase tracking-wider text-white/40">{label}</div>
      <div className="mt-[0.4rem]">{children}</div>
    </div>
  );
}
