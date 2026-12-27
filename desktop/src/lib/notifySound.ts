// （2026-12-25 20:30）看板通知提示音：紧急 / 普通两段音频（打包进应用，离线可用）。
// 来源：I:\Downloads\420530__jfrecords__vmax-sourcream.wav（1.0s 急促双音 → 紧急）
//       I:\Downloads\727989__nevak36__notification.mp3（3.4s 上行音阶 → 普通）
import urgentUrl from "../assets/sounds/urgent.wav";
import normalUrl from "../assets/sounds/normal.mp3";

let current: HTMLAudioElement | null = null;

/** 播放通知提示音；volume 为 0–1。播放被拒（如自动播放策略）时回调 onError，不阻塞通知展示。 */
export function playNotifySound(urgent: boolean, volume = 0.8, onError?: (message: string) => void): void {
  try {
    stopNotifySound();
    const a = new Audio(urgent ? urgentUrl : normalUrl);
    a.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.8));
    current = a;
    const p = a.play();
    if (p && typeof p.catch === "function") {
      p.catch((e: any) => {
        // （2026-12-25 22:57）把被拦截的原因记进看板日志，便于排查「没声音」
        try {
          onError?.(String((e && (e.name || e.message)) || e));
        } catch {
          /* ignore */
        }
      });
    }
  } catch {
    /* 音频不可用时不影响通知展示 */
  }
}

export function stopNotifySound(): void {
  try {
    if (current) {
      current.pause();
      current.currentTime = 0;
      current = null;
    }
  } catch {
    current = null;
  }
}
