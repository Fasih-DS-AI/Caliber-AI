/**
 * Evidence grounding — a hallucination guard for a hiring tool.
 *
 * The agent cites resume "evidence" for each rating. Nothing stops it from
 * paraphrasing a claim that isn't actually there, which is a real risk when the
 * output drives a hiring decision. This runs a cheap, deterministic check that
 * each evidence claim's content words (and any figures) actually appear in the
 * resume, and flags the ones that don't. It's a heuristic safety net, not proof
 * — but it reliably catches invented metrics and off-resume claims.
 */

const STOPWORDS = new Set(
  "a,an,and,or,the,of,to,in,for,on,with,at,by,is,are,was,were,be,been,as,it,its,his,her,their,they,he,she,this,that,which,who,whom,you,your,i,we,our,from,into,over,under,about,including,include,included,such,also,using,used,use,has,have,had,not,no,but,then,than,so,very,strong,demonstrates,demonstrated,relevant,experience,candidate,role,years,year,work,working,ability,skills,skill,good,great,excellent,proven,track,record,hands"
    .split(","),
);

function tokenize(s: string): string[] {
  // Strip leading/trailing dots so a sentence-ending "engineer." matches "engineer".
  return (s.toLowerCase().match(/[a-z0-9+#.]+/g) ?? [])
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

/**
 * Is a single evidence claim supported by the resume text? (heuristic)
 *
 * Deliberately lenient on prose (the model paraphrases, so we allow crude
 * 5-char stemming and only flag when almost nothing overlaps) but strict on
 * figures — a fabricated metric like "improved CTR 35%" when the resume says
 * 18% is exactly what we want to catch.
 */
function isGrounded(claim: string, resumeLower: string, resumeTokens: Set<string>): boolean {
  const resumeNoCommas = resumeLower.replace(/,/g, "");
  const numbers = (claim.match(/\d[\d,.]*\+?%?/g) ?? []).map((n) => n.replace(/[,%]/g, ""));
  const numbersOk = numbers.every((n) => n.length < 2 || resumeNoCommas.includes(n));

  const contentTokens = tokenize(claim).filter((t) => t.length > 2 && !STOPWORDS.has(t));
  if (contentTokens.length === 0) return numbersOk;

  const hits = contentTokens.filter(
    (t) =>
      resumeTokens.has(t) ||
      resumeLower.includes(t) ||
      (t.length >= 5 && resumeLower.includes(t.slice(0, 5))), // crude stem: deployment ~ deployed
  );
  const wordScore = hits.length / contentTokens.length;

  return numbersOk && wordScore >= 0.3;
}

export interface GroundingResult {
  verified: number;
  flagged: number;
  issues: string[];
}

export function checkEvidenceGrounding(
  resume: string,
  report: {
    dimensions?: { label?: string; key?: string; evidence?: string }[];
    mustHaves?: { requirement?: string; note?: string }[];
  },
): GroundingResult {
  const resumeLower = resume.toLowerCase();
  const resumeTokens = new Set(tokenize(resumeLower));

  const claims: { where: string; text: string }[] = [];
  (report.dimensions ?? []).forEach((d) => {
    if (d.evidence?.trim()) claims.push({ where: d.label || d.key || "dimension", text: d.evidence });
  });
  (report.mustHaves ?? []).forEach((m) => {
    if (m.note?.trim()) claims.push({ where: m.requirement || "requirement", text: m.note });
  });

  let verified = 0;
  const issues: string[] = [];
  for (const c of claims) {
    if (isGrounded(c.text, resumeLower, resumeTokens)) {
      verified++;
    } else {
      const snippet = c.text.length > 90 ? `${c.text.slice(0, 90)}…` : c.text;
      issues.push(`${c.where}: “${snippet}” isn't clearly supported by the resume text.`);
    }
  }
  return { verified, flagged: issues.length, issues };
}
