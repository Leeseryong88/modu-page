"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ArrowRight, Maximize, Minimize, Pause, Play, RotateCcw } from "lucide-react";
import { GuideButton } from "./guide-button";
import timings from "./making-timings.json";
import "./making-demo.css";

const scenes = [
  {
    file: "choose",
    title: "예시 선택",
    text: "카페를 고르고 ‘이 예시로 시작하기’를 눌러요. 로그인하면 편집기가 열려요.",
  },
  {
    file: "write",
    title: "글자 수정",
    text: "‘모로커피’를 눌러 ‘모로의 아침’으로 바꾼 뒤 ‘완료’를 눌러요.",
  },
  {
    file: "photo",
    title: "사진 교체",
    text: "‘사진 교체’를 누르고 보관함에서 커피와 크루아상 사진을 골라요.",
  },
  {
    file: "preview",
    title: "미리보기",
    text: "‘미리보기’를 눌러 바꾼 글자와 사진이 방문자에게 어떻게 보일지 확인해요.",
  },
];

const phone = "(max-width: 639px) and (orientation: portrait)";
function subscribe(refresh: () => void) {
  const query = matchMedia(phone);
  query.addEventListener("change", refresh);
  return () => query.removeEventListener("change", refresh);
}
function motionAllowed() {
  const data = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !data?.saveData && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}
const clock = (t: number) => "0:" + String(Math.floor(t)).padStart(2, "0");

export function MakingDemo() {
  const portrait = useSyncExternalStore(
    subscribe,
    () => matchMedia(phone).matches,
    () => false,
  );
  const device = portrait ? "phone" : "wide";
  return <CafeDemo key={device} device={device} />;
}

function CafeDemo({ device }: { device: keyof typeof timings }) {
  const { starts, duration } = timings[device];
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const intent = useRef<"auto" | "play" | "stop">("auto");
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [full, setFull] = useState(false);
  const [ready, setReady] = useState(false);
  const active = Math.max(
    0,
    starts.findLastIndex((t) => time >= t),
  );
  const finished = time >= duration;
  const scene = scenes[active];
  const source = "/how-it-works/cafe-" + device + ".mp4";

  useEffect(() => {
    const film = video.current!;
    const panel = stage.current!;
    let visible = false;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      const shouldPlay = intent.current === "play" || (intent.current === "auto" && motionAllowed());
      if (!visible || document.hidden || !shouldPlay) film.pause();
      else if (!film.error) {
        if (!film.hasAttribute("src")) film.src = source;
        void film.play().catch(() => {
          /* The play button remains available when autoplay is blocked. */
        });
      }
    }
    function fullscreen() {
      setFull(document.fullscreenElement === panel);
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.45;
        update();
      },
      { threshold: [0, 0.45] },
    );
    observer.observe(panel);
    document.addEventListener("visibilitychange", update);
    document.addEventListener("fullscreenchange", fullscreen);
    motion.addEventListener("change", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      document.removeEventListener("fullscreenchange", fullscreen);
      motion.removeEventListener("change", update);
      film.pause();
    };
  }, [source]);

  function play(at: number) {
    const film = video.current!;
    intent.current = "play";
    if (!film.hasAttribute("src")) film.src = source;
    film.currentTime = at;
    setTime(at);
    void film.play().catch(() => setPlaying(false));
  }
  function toggle() {
    if (playing) {
      intent.current = "stop";
      video.current!.pause();
    } else play(finished ? 0 : time);
  }
  function seek(at: number, chapter = false) {
    if (chapter) {
      // On narrow screens the scene buttons sit above the player. Keep the
      // actual result and its playback controls in sight after a selection.
      const target = stage.current;
      const rect = target?.getBoundingClientRect();
      if (rect && (rect.bottom > window.innerHeight || rect.top < 0))
        target?.scrollIntoView({ block: "nearest", behavior: motionAllowed() ? "smooth" : "instant" });
      if (!failed && motionAllowed()) return play(at);
    }
    if (video.current?.hasAttribute("src") && !failed) video.current.currentTime = at;
    setTime(at);
  }
  async function expand() {
    const film = video.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    if (full) return document.exitFullscreen();
    if (document.fullscreenEnabled && stage.current?.requestFullscreen) {
      try {
        await stage.current.requestFullscreen();
        return;
      } catch {
        /* Use the native viewer if available. */
      }
    }
    if (film.webkitEnterFullscreen) {
      if (!playing) play(finished ? 0 : time);
      film.webkitEnterFullscreen();
    } else window.open(source, "_blank", "noopener,noreferrer");
  }
  const PlayIcon = playing ? Pause : finished ? RotateCcw : Play;
  const label = playing ? "일시정지" : finished ? "처음부터 다시 재생" : "재생";
  return (
    <section id="how-it-works" className="making" aria-labelledby="making-title">
      <div className="making-layout">
        <header>
          <span>만드는 방법</span>
          <h2 id="making-title">
            코딩 없이, <br />
            이렇게 만들어요
          </h2>
        </header>
        <div className="making-scenes">
          <ol aria-label="카페 홈페이지 제작 순서">
            {scenes.map((item, index) => (
              <li key={item.file}>
                <button
                  type="button"
                  aria-current={index === active ? "step" : undefined}
                  aria-controls="making-screen"
                  onClick={() => seek(starts[index], true)}
                >
                  <span aria-hidden="true">{index + 1}</span>
                  <strong>{item.title}</strong>
                  <span className="making-detail">{item.text}</span>
                </button>
              </li>
            ))}
          </ol>
          <p>{scene.text}</p>
        </div>
        <div
          ref={stage}
          id="making-screen"
          className="making-player"
          role="group"
          aria-label="카페 홈페이지 제작 영상"
        >
          <div className="making-frame">
            <video
              ref={video}
              preload="none"
              muted
              playsInline
              disablePictureInPicture
              aria-label={"실제 편집 화면 · " + scene.title}
              aria-describedby="making-instruction"
              onLoadedData={() => setReady(true)}
              onPlaying={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => setTime(Math.min(e.currentTarget.currentTime, duration))}
              onEnded={() => {
                intent.current = "stop";
                setTime(duration);
                setPlaying(false);
              }}
              onError={() => {
                intent.current = "stop";
                setFailed(true);
                setPlaying(false);
              }}
            />
            {(!ready || failed) && (
              <picture>
                <source media={phone} srcSet={"/how-it-works/" + scene.file + "-phone.webp"} />
                <img loading="lazy" alt={scene.text} src={"/how-it-works/" + scene.file + "-wide.webp"} />
              </picture>
            )}
          </div>
          <div className="making-controls">
            {failed ? (
              <p role="status">영상 대신 단계별 사진을 보여 드려요.</p>
            ) : (
              <>
                <button type="button" aria-label={label} title={label} onClick={toggle}>
                  <PlayIcon size={19} fill={finished ? "none" : "currentColor"} />
                </button>
                <input
                  aria-label="영상 재생 위치"
                  type="range"
                  min="0"
                  max={duration}
                  step="0.1"
                  value={time}
                  style={{ "--played": (100 * time) / duration + "%" } as CSSProperties}
                  aria-valuetext={clock(time) + " / " + clock(duration)}
                  onChange={(e) => seek(Number(e.target.value))}
                />
                <span aria-hidden>
                  {clock(time)} / {clock(duration)}
                </span>
              </>
            )}
            {!failed && (
              <button
                type="button"
                aria-label={full ? "전체 화면 닫기" : "크게 보기"}
                title={full ? "전체 화면 닫기" : "크게 보기"}
                onClick={expand}
              >
                {full ? <Minimize size={19} /> : <Maximize size={19} />}
              </button>
            )}
          </div>
          <span id="making-instruction" className="sr-only">
            {scene.text}
          </span>
        </div>
        <GuideButton className="mp-cta" source="cafe" mode="example">
          카페 예시로 시작하기 <ArrowRight />
        </GuideButton>
      </div>
    </section>
  );
}
