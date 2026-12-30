// After both local recordings, concatenate without rescaling or re-encoding.
// Only reviewed movies and the four real stills per device go into public/.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";

const root = ".local/modu-qa/making/";
const timings = {};
for (const device of ["wide", "phone"]) {
  const parts = ["choose", "write", "photo", "preview"].map((name) => name + "-" + device + ".mp4");
  const starts = [];
  let elapsed = 0;
  const stats = (name) =>
    JSON.parse(
      execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=width,height,nb_frames,r_frame_rate,duration,codec_name",
          "-of",
          "json",
          root + name,
        ],
        { encoding: "utf8" },
      ),
    ).streams[0];
  for (const part of parts) {
    const stream = stats(part);
    assert.equal(stream.r_frame_rate, "30/1");
    assert.equal(stream.codec_name, "h264");
    assert.deepEqual([stream.width, stream.height], device === "wide" ? [1280, 768] : [780, 1520]);
    starts.push(Number(elapsed.toFixed(3)));
    elapsed += Number(stream.nb_frames) / 30;
  }
  const order = root + "shots-" + device + ".txt";
  await writeFile(order, parts.map((file) => "file '" + file + "'").join("\n") + "\n");
  const name = "cafe-" + device + ".mp4";
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "concat",
    "-i",
    order,
    "-c:v",
    "copy",
    "-an",
    "-movflags",
    "+faststart",
    root + name,
  ]);
  const assembled = stats(name);
  assert(Math.abs(Number(assembled.duration) - elapsed) < 0.01);
  timings[device] = { starts, duration: Number(assembled.duration) };
}
console.log(timings);
await writeFile(root + "making-timings.json", JSON.stringify(timings, null, 2) + "\n");
