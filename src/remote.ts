// The phone's remote for the player: what plays, published for the plugin's phone view (mobile/Mobile.tsx), and the
// `plugin-command` ops that view sends (the phone kit's command), acted on with the player's own actions. Mounted by
// PlayerProvider, which owns the audio element; the phone has none of its own.
//
// Published as the `music-now` config, written only when what plays changes (the track, playing or not, its length,
// the volume or the modes) or after a seek, never per position tick: the phone counts the position on from `at`.
import { useEffect, useRef, type RefObject } from "react";
import { listen } from "@tauri-apps/api/event";
import { configWrite } from "../shim/bridge.js";
import type { Track } from "./player";

export interface NowPlaying {
  track: Track | null; playing: boolean; duration: number; volume: number;
  shuffle: boolean; repeat: "off" | "all" | "one"; listening: boolean;
  /** Where it was, in seconds, at `at` (epoch ms). */
  pos: number; at: number;
}
export const NOW_KEY = "music-now";

interface Actions {
  play: (tracks: Track[], startAt?: number) => void; toggle: () => void; next: () => void; prev: () => void;
  seek: (t: number) => void; setVolume: (v: number) => void; cycleRepeat: () => void;
}

export function usePhoneRemote(actions: Actions, setShuffle: (b: boolean) => void, audio: RefObject<HTMLAudioElement | null>,
  state: Omit<NowPlaying, "pos" | "at">) {
  useEffect(() => {
    const un = listen<{ plugin: string; op: string; args: Record<string, unknown> }>("plugin-command", (e) => {
      const { plugin, op, args } = e.payload;
      if (plugin !== "music") return;
      switch (op) {
        case "toggle": actions.toggle(); break;
        case "next": actions.next(); break;
        case "prev": actions.prev(); break;
        case "seek": if (typeof args?.t === "number") actions.seek(args.t); break;
        case "volume": if (typeof args?.v === "number") actions.setVolume(Math.max(0, Math.min(1, args.v))); break;
        case "shuffle": setShuffle(!!args?.on); break;
        case "repeat": actions.cycleRepeat(); break;
        case "play": if (Array.isArray(args?.tracks)) actions.play(args.tracks as Track[], typeof args.at === "number" ? args.at : 0); break;
      }
    });
    return () => { void un.then((f) => f()).catch(() => {}); };
  }, [actions, setShuffle]);

  const now = useRef(state);
  now.current = state;
  const last = useRef("");
  const publish = useRef(() => {});
  publish.current = () => {
    const text = JSON.stringify({ ...now.current, pos: audio.current?.currentTime ?? 0, at: Date.now() });
    if (text === last.current) return;
    last.current = text;
    configWrite(NOW_KEY, text).catch((e) => console.warn("[music] now-playing save failed", e));
  };
  const { track, playing, duration, volume, shuffle, repeat, listening } = state;
  useEffect(() => { publish.current(); }, [track?.path, track?.streamUrl, playing, duration, volume, shuffle, repeat, listening]);
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const seeked = () => publish.current();
    a.addEventListener("seeked", seeked);
    return () => a.removeEventListener("seeked", seeked);
  }, [audio]);
}
