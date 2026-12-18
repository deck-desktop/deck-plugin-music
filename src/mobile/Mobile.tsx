// Music on Deck's phone app (the `Mobile` export), drawn with Deck's phone kit: a remote for the player on the PC
// (what plays and how far in, play and pause, back and next, shuffle, repeat, the volume), its queue, and the library
// (favorites, playlists, folders) to start something from. The sound is the PC's: the phone reads what the PC's player
// publishes (remote.ts, the music-now config, and the queue it saves as player) every 1.5 s, and asks it to act
// through the phone kit's command.
import { useEffect, useRef, useState } from "react";
import { Disc3, Folder, Heart, ListMusic, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2 } from "lucide-react";
import { configRead, readTrackMeta } from "../../shim/bridge.js";
import { Button, Group, Row, Stack, command, toast, useNav } from "../../shim/mobile.js";
import { readLibrary, EMPTY_LIBRARY, type MusicLibrary } from "../library";
import { listAudioFiles } from "../music-rust";
import type { Track } from "../player";
import { NOW_KEY, type NowPlaying } from "../remote";

const POLL_MS = 1500;
const errOf = (e: unknown) => String((e as Error)?.message ?? e);
const nameOf = (p: string) => p.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") ?? p;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const fmt = (s: number) => (s > 0 ? clock(s) : "–:––");
const send = (op: string, args: Record<string, unknown> = {}) =>
  command(op, args).catch((e: unknown) => { console.warn("[music]", op, "failed", e); toast(`Could not reach the player: ${errOf(e)}`, "error"); });

/** A config the PC writes, read every 1.5 s while the phone shows this; kept as it was when its text has not changed. */
function useConfig<T>(name: string, parse: (t: string) => T): T | null {
  const [v, setV] = useState<T | null>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const read = () => configRead(name).then((t) => { if (t !== last.current) { last.current = t; setV(parse(t)); } })
      .catch((e) => console.warn("[music] reading", name, "failed", e));
    void read();
    const iv = setInterval(() => { if (!document.hidden) void read(); }, POLL_MS);
    return () => clearInterval(iv);
  }, [name]);
  return v;
}
const useNow = () => useConfig<NowPlaying | null>(NOW_KEY, (t) => (t.trim() ? JSON.parse(t) : null));
const useQueue = () => useConfig<{ queue: Track[]; index: number }>("player", (t) => {
  const d = t.trim() ? JSON.parse(t) : {};
  return { queue: Array.isArray(d.queue) ? d.queue : [], index: typeof d.index === "number" ? d.index : 0 };
});

/** Where the track is now: counted on from when the PC said, while it plays. */
function usePosition(now: NowPlaying | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!now?.playing) return;
    const iv = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(iv);
  }, [now?.playing, now?.at]);
  if (!now) return 0;
  const p = now.pos + (now.playing ? (Date.now() - now.at) / 1000 : 0);
  return now.duration ? Math.min(p, now.duration) : p;
}

function NowCard({ now }: { now: NowPlaying | null }) {
  const pos = usePosition(now);
  const t = now?.track;
  const ctl = "grid shrink-0 place-items-center rounded-full text-text-secondary active:bg-white/10";
  const ctlSize = { width: 48, height: 48 };
  const on = { color: "var(--accent)" };
  if (!t) return <div className="mx-5 mt-6 flex items-start gap-3 text-[14px] leading-snug text-text-muted"><Disc3 size={19} className="mt-0.5 shrink-0" />Nothing is playing on the PC. Pick something from the library below.</div>;
  return (
    <div className="mx-4 mt-3 bg-panel p-4" style={{ borderRadius: 16 }}>
      <div className="flex items-center gap-3">
        <span className="grid shrink-0 place-items-center bg-card text-text-muted" style={{ width: 56, height: 56, borderRadius: 12 }}><Disc3 size={26} /></span>
        <div className="min-w-0">
          <div className="truncate text-[17px] font-semibold text-text-primary">{t.title || nameOf(t.path)}</div>
          <div className="truncate text-[14px] text-text-muted">{now?.listening ? "Listening with a teammate" : t.artist || "Unknown artist"}</div>
        </div>
      </div>
      <input type="range" min={0} max={Math.max(1, now?.duration ?? 0)} step={1} value={pos} disabled={now?.listening || !now?.duration} aria-label="Position"
        onChange={(e) => void send("seek", { t: Number(e.target.value) })} className="mt-4 w-full accent-[var(--accent)]" />
      <div className="flex justify-between text-[12px] tabular-nums text-text-muted"><span>{now?.duration ? clock(pos) : "–:––"}</span><span>{fmt(now?.duration ?? 0)}</span></div>
      <div className="mt-2 flex items-center justify-between">
        <button aria-label="Shuffle" disabled={now?.listening} onClick={() => void send("shuffle", { on: !now?.shuffle })} className={ctl} style={{ ...ctlSize, ...(now?.shuffle ? on : {}) }}><Shuffle size={20} /></button>
        <button aria-label="Back" disabled={now?.listening} onClick={() => void send("prev")} className={ctl} style={ctlSize}><SkipBack size={24} /></button>
        <button aria-label={now?.playing ? "Pause" : "Play"} onClick={() => void send("toggle")} className="grid shrink-0 place-items-center rounded-full text-white active:brightness-110" style={{ width: 64, height: 64, background: "var(--accent)" }}>
          {now?.playing ? <Pause size={26} fill="currentColor" strokeWidth={0} /> : <Play size={26} fill="currentColor" strokeWidth={0} style={{ marginLeft: 3 }} />}
        </button>
        <button aria-label="Next" disabled={now?.listening} onClick={() => void send("next")} className={ctl} style={ctlSize}><SkipForward size={24} /></button>
        <button aria-label={`Repeat: ${now?.repeat ?? "off"}`} disabled={now?.listening} onClick={() => void send("repeat")} className={ctl} style={{ ...ctlSize, ...(now?.repeat !== "off" ? on : {}) }}>
          {now?.repeat === "one" ? <Repeat1 size={20} /> : <Repeat size={20} />}
        </button>
      </div>
      <label className="mt-2 flex items-center gap-3 text-text-muted"><Volume2 size={18} />
        <input type="range" min={0} max={1} step={0.05} defaultValue={now?.volume ?? 1} key={now?.volume} aria-label="Volume"
          onChange={(e) => void send("volume", { v: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </label>
    </div>
  );
}

/** A set of tracks by path, named from their tags, each played on the PC with the rest after it. */
function Tracks({ load }: { load: () => Promise<string[]> }) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  useEffect(() => {
    (async () => {
      const paths = await load();
      const metas = paths.length ? await readTrackMeta(paths).catch((e) => { console.warn("[music] track metadata read failed", e); return []; }) : [];
      const by = new Map(metas.map((m) => [m.path, m]));
      setTracks(paths.map((p) => { const m = by.get(p); return { path: p, title: m?.title || nameOf(p), artist: m?.artist, artPath: m?.art_path || undefined }; }));
    })().catch((e) => { console.warn("[music] loading tracks failed", e); setTracks([]); });
  }, []);
  if (!tracks) return <p className="mx-5 mt-4 text-[14px] text-text-muted">Reading the tracks…</p>;
  if (!tracks.length) return <p className="mx-5 mt-4 text-[14px] text-text-muted">No tracks here.</p>;
  const play = (at: number, shuffle = false) => { void send("shuffle", { on: shuffle }).then(() => send("play", { tracks, at })).then(() => toast("Playing on the PC")); };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-8">
      <div className="mx-4 mt-3 flex gap-2">
        <Button kind="primary" icon={<Play size={17} />} onClick={() => play(0)} className="flex-1">Play</Button>
        <Button icon={<Shuffle size={17} />} onClick={() => play(Math.floor(Math.random() * tracks.length), true)} className="flex-1">Shuffle</Button>
      </div>
      <Group title={`${tracks.length} tracks`}>
        {tracks.map((t, i) => <Row key={t.path} label={<span className="block truncate">{t.title}</span>} note={t.artist} chevron={false} onClick={() => play(i)} />)}
      </Group>
    </div>
  );
}

function Home() {
  const nav = useNav();
  const now = useNow();
  const q = useQueue();
  const [lib, setLib] = useState<MusicLibrary>(EMPTY_LIBRARY);
  useEffect(() => { readLibrary().then(setLib, (e) => console.warn("[music] library load failed", e)); }, []);
  const open = (title: string, load: () => Promise<string[]>) => nav.push(<Tracks load={load} />, title);
  const queue = q?.queue ?? [], index = q?.index ?? 0;
  const upNext = queue.slice(index + 1, index + 6);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-8">
      <NowCard now={now} />
      {upNext.length > 0 && !now?.listening && (
        <Group title="Up next">
          {upNext.map((t, i) => <Row key={`${t.path}-${i}`} label={<span className="block truncate">{t.title || nameOf(t.path)}</span>} note={t.artist} chevron={false}
            onClick={() => void send("play", { tracks: queue, at: index + 1 + i })} />)}
        </Group>
      )}
      <Group title="Library">
        <Row icon={<Heart size={19} />} label="Favorites" value={String(lib.favorites.length)} onClick={() => open("Favorites", async () => lib.favorites)} />
        {lib.playlists.map((p) => <Row key={p.id} icon={<ListMusic size={19} />} label={p.name} value={String(p.tracks.length)} onClick={() => open(p.name, async () => p.tracks)} />)}
        {lib.folders.map((f) => <Row key={f.id} icon={<Folder size={19} />} label={f.name} onClick={() => open(f.name, () => listAudioFiles(f.path))} />)}
      </Group>
    </div>
  );
}

export function Mobile() {
  return <div className="flex h-full min-h-0 flex-col bg-app text-text-primary"><Stack root={<Home />} /></div>;
}
