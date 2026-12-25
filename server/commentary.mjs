/* One line per ball. A template line goes out with the ball; an AI line may replace it later. */

export function templateLine(b) {
  const who = `${b.bowler} to ${b.batter}`;
  const runs = `${b.runs} run${b.runs === 1 ? "" : "s"}`;

  if (b.wicket) return `${who}: OUT! ${b.batter} has to go.`;
  if (!b.legal) return `${who}: extra delivery, ${runs}.`;
  if (b.batRuns === 6) return `${who}: SIX! All the way over the rope.`;
  if (b.batRuns === 4) return `${who}: FOUR! Finds the boundary.`;
  if (b.runs === 0) return `${who}: no run.`;
  return `${who}: ${runs} taken.`;
}

const PROMPT = `Write one line of live cricket commentary (at most 18 words) for the delivery in the JSON.
Use only facts in the JSON. Do not mention shot type, fielders, field positions, dismissal type, team score, milestones or any number other than "runs".
Return plain text only.`;

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** Rejects lines that contradict or go beyond the ball data. Returns the clean line or null. */
export function checkLine(raw, b) {
  const line = String(raw || "").trim().replace(/^["']|["']$/g, "");
  if (!line || line.length > 140 || line.includes("\n")) return null;

  // Player names are removed first so that they are not read as cricket words.
  const text = line.toLowerCase();

  if ((text.match(/\d+/g) || []).some((n) => Number(n) !== b.runs)) return null;

  const allowedWords = [NUMBER_WORDS[b.runs - 1], b.wicket ? "one" : null];
  if (b.batRuns === 6) allowedWords.push("six");
  if (b.batRuns === 4) allowedWords.push("four");

  if (NUMBER_WORDS.some((w) => !allowedWords.includes(w) && new RegExp(`\\b${w}s?\\b`).test(text))) return null;

  if (/\b(bowled him|caught|lbw|stumped|run out|fifty|hundred|century|drive|pull|sweep|cover|mid-?wicket|long[- ](on|off)|fielder|keeper)\b/.test(text)) return null;
  if (b.batRuns !== 6 && /\b(maximum|sixer)\b/.test(text)) return null;
  if (b.batRuns !== 4 && b.batRuns !== 6 && /\bboundary\b/.test(text)) return null;

  const saysOut = /\b(out|wicket|dismiss(ed|al)?|gone|departs)\b/.test(text);
  if (b.wicket ? !saysOut : saysOut) return null;

  return line;
}

export function createCommentator(onLine) {
  const queue = [];
  let running = 0;
  let pausedUntil = 0;

  async function write(b, key) {
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const { batter, bowler, runs, batRuns, wicket, legal } = b;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: PROMPT }] },
          contents: [{
            role: "user",
            parts: [{ text: JSON.stringify({ batter, bowler, runs, runsOffBat: batRuns, wicket: !!wicket, extra: !legal }) }],
          }],
        }),
      }
    );

    // Over quota: keep the template lines for a minute instead of hammering the API.
    if (res.status === 429) pausedUntil = Date.now() + 60000;
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);

    const data = await res.json();
    const line = checkLine(data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join(""), b);
    if (line) onLine(b, line);
  }

  function pump(key) {
    while (running < 2 && queue.length && Date.now() >= pausedUntil) {
      running++;
      write(queue.shift(), key)
        .catch((e) => console.warn("AI commentary skipped:", e.message))
        .finally(() => {
          running--;
          pump(key);
        });
    }
  }

  /** Returns immediately; the live feed never waits for this. */
  return (ball) => {
    const key = process.env.GEMINI_API_KEY;
    if (!key || Date.now() < pausedUntil) return;
    queue.push(ball);
    if (queue.length > 5) queue.shift();
    pump(key);
  };
}