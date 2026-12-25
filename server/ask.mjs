/* "Ask the match": answers are built from stored data only. No language model, so no invented numbers. */

const REFUSAL =
  "I can't answer that from this match's data. Try the score, runs needed, run rate, wickets, a player's figures or a particular over.";

// A question containing any other word is refused rather than half-understood.
const KNOWN = new Set(
  `a an and are at ball balls bat batsman batsmen batter batters batting been best boundaries boundary bowl bowled bowler
  bowlers bowling by can chase come concede conceded count crease crr current currently deliveries delivery did do does down
  economy extra extras face faced fall fallen far figures for four fours from game get give given got ground had has have
  hit hits how i in india indian indias innings is it its last latest leading left lost many match me most much name need
  needed needs not now number of on opponent our out over overs picked play playing please previous rate remain remaining
  require required requires result rrr run runs score scored scorer show six sixes so stadium stats still strike striker
  take taken takes target team teams tell the there they this to took top total us venue versus vs was we were what whats
  where which who whos wicket wickets win winning with won yet you australia`.split(/\s+/)
);

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : word.endsWith("x") ? "es" : "s"}`;

const leaders = (list, key) => {
  const max = Math.max(0, ...list.map((p) => p[key]));
  return { max, names: list.filter((p) => max && p[key] === max).map((p) => p.name).join(" and ") };
};

export function answerQuestion(question, { score: s, balls, match, batterNames, bowlerNames }) {
  const q = String(question).toLowerCase().replace(/['’]s\b/g, "").replace(/['’]/g, "");
  const words = q.match(/[a-z]+|\d+/g) || [];
  const everyone = [...batterNames, ...bowlerNames];

  const hits = everyone.filter((n) => n.toLowerCase().split(" ").some((part) => words.includes(part)));
  const full = everyone.filter((n) => q.includes(n.toLowerCase()));
  const players = full.length ? full : hits;
  const nameParts = new Set(players.flatMap((n) => n.toLowerCase().split(" ")));

  const overAsked = q.match(/\bover (\d{1,2})\b/);
  const unknown = words.some(
    (w) => !nameParts.has(w) && !KNOWN.has(w) && !(overAsked && w === overAsked[1])
  );
  const has = (re) => re.test(q);
  const no = { answer: REFUSAL, grounded: false };
  const yes = (answer) => ({ answer, grounded: true });

  if (unknown) return no;
  // Only India's chase is stored ball by ball.
  if (has(/australia/) && !has(/india|need/) && has(/scor|\bruns\b|\bbat/)) return no;

  if (players.length > 1) {
    return players.every((n) => n.endsWith("Yadav"))
      ? yes(`Which one: ${players.join(" or ")}?`)
      : no;
  }

  if (players.length === 1) {
    const name = players[0];
    if (has(/\bover\b|last|this|previous/)) return no;

    if (bowlerNames.includes(name)) {
      const b = s.bowling.find((x) => x.name === name);
      if (!b.legal && !b.runs) return yes(`${name} has not bowled yet.`);
      if (has(/economy/)) return yes(`${name}'s economy is ${((b.runs * 6) / (b.legal || 1)).toFixed(2)}.`);
      if (has(/scor|four|six|strike|faced|\bbat|\bout\b/)) return no;
      return yes(`${name}: ${b.overs} overs, ${plural(b.runs, "run")} conceded, ${plural(b.wickets, "wicket")}.`);
    }

    if (has(/wicket|economy|bowl|conced/)) return no;
    const b = s.batters.find((x) => x.name === name);
    if (!b) return yes(`${name} has not batted yet.`);
    if (has(/four|boundar/)) return has(/six|boundar/)
      ? yes(`${name} has hit ${plural(b.fours, "four")} and ${plural(b.sixes, "six")}.`)
      : yes(`${name} has hit ${plural(b.fours, "four")}.`);
    if (has(/six/)) return yes(`${name} has hit ${plural(b.sixes, "six")}.`);
    if (has(/strike/)) return yes(`${name}'s strike rate is ${b.strikeRate}.`);
    if (has(/\bout\b/)) return yes(`${name} is ${b.out ? "out" : "not out"}, on ${b.runs} from ${plural(b.balls, "ball")}.`);
    return yes(`${name} has ${plural(b.runs, "run")} from ${plural(b.balls, "ball")}${b.out ? " and is out" : ""}.`);
  }

  if (has(/top scorer|top scored|leading scorer|most runs|best (batter|batsman)/)) {
    const t = leaders(s.batters, "runs");
    return yes(t.max ? `Top score: ${t.names} with ${plural(t.max, "run")}.` : "No batter has scored yet.");
  }
  if (has(/most wickets|best bowler|leading bowler|top bowler/)) {
    const t = leaders(s.bowling, "wickets");
    return yes(t.max ? `Most wickets: ${t.names} with ${t.max}.` : "No bowler has taken a wicket yet.");
  }
  if (has(/most (sixes|fours)/)) {
    const key = has(/most sixes/) ? "sixes" : "fours";
    const t = leaders(s.batters, key);
    return yes(t.max ? `Most ${key}: ${t.names} with ${t.max}.` : `No ${key} yet.`);
  }
  if (has(/most|best|top|leading/)) return no;

  if (overAsked || has(/(last|this|previous|latest) over/)) {
    if (!balls.length) return yes("No balls have been bowled yet.");
    const current = balls[balls.length - 1].over_no;
    const lastDone = s.legal % 6 === 0 ? current : current - 1;
    const n = overAsked ? Number(overAsked[1]) - 1 : has(/this|latest/) ? current : lastDone;
    const list = balls.filter((b) => b.over_no === n);
    if (!list.length) return yes(n < 0 ? "No over has been completed yet." : `Over ${n + 1} has not been bowled.`);
    const runs = list.reduce((t, b) => t + b.runs, 0);
    const wickets = list.filter((b) => b.wicket).length;
    const partial = list.filter((b) => b.legal).length < 6 ? " so far" : "";
    return yes(`Over ${n + 1}: ${plural(runs, "run")} and ${plural(wickets, "wicket")}${partial}.`);
  }
  if (has(/(last|latest|previous) (ball|delivery)/)) {
    const b = balls[balls.length - 1];
    return yes(b ? b.commentary : "No balls have been bowled yet.");
  }
  if (has(/last|previous|latest/)) return no;

  if (has(/required|rrr/)) return yes(s.done ? `The match is over. ${s.result}.` : `The required run rate is ${s.requiredRate.toFixed(2)}.`);
  if (has(/economy|strike rate/)) return no;
  if (has(/\brate\b|crr/)) return yes(`India's current run rate is ${s.runRate.toFixed(2)}.`);
  if (has(/need|to win|remain|left/)) {
    if (has(/wicket/)) return yes(`India have ${plural(10 - s.wickets, "wicket")} in hand.`);
    return yes(s.done ? `The match is over. ${s.result}.` : `India need ${plural(s.need, "run")} from ${plural(s.ballsLeft, "ball")}.`);
  }
  if (has(/who (is )?(won|win|winning)|result/)) return s.done ? yes(`${s.result}.`) : no;
  if (has(/target/)) return yes(`India's target is ${s.target}.`);
  if (has(/who.*\bout\b/)) {
    const out = s.batters.filter((b) => b.out).map((b) => b.name);
    return yes(out.length ? `Out so far: ${out.join(", ")}.` : "Nobody is out yet.");
  }
  if (has(/wicket/)) return yes(`India have lost ${plural(s.wickets, "wicket")}.`);
  if (has(/four|six|boundar/)) {
    const fours = s.batters.reduce((t, b) => t + b.fours, 0);
    const sixes = s.batters.reduce((t, b) => t + b.sixes, 0);
    return yes(`India have hit ${plural(fours, "four")} and ${plural(sixes, "six")}.`);
  }
  if (has(/extra/)) return yes(`India have received ${plural(balls.filter((b) => !b.legal).length, "extra delivery").replace("deliverys", "deliveries")}.`);
  if (has(/who.*(batting|at the crease|striker)/)) {
    if (s.done) return yes(`The match is over. ${s.result}.`);
    return yes(`At the crease: ${s.batters.filter((b) => b.batting).map((b) => b.name).join(" and ")}.`);
  }
  if (has(/who.*bowl/)) return yes(`${s.bowler.name} ${s.done ? "bowled last" : "is the current bowler"}.`);
  if (has(/overs?\b/)) return yes(`${s.overs} overs have been bowled.`);
  if (has(/venue|stadium|ground|where/)) return yes(`The match is at ${match.venue}.`);
  if (has(/who.*play|teams|opponent|versus|\bvs\b/)) return yes(`${match.home} are playing ${match.away}.`);
  if (has(/score|how many runs|total/)) return yes(`India are ${s.runs}/${s.wickets} after ${s.overs} overs.`);

  return no;
}