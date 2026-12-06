const RISK_PATTERNS = [
  ["financial", /zahlung|kauf|überweisung|investier|trade|buy|purchase|payment|transfer/i],
  ["account_change", /konto ändern|passwort|zugangsdaten|account settings|delete account|kündige.*vertrag/i],
  ["external_communication", /email.*send\w*|send\w*.*email|nachricht.*send\w*|send\w*.*nachricht|post\w*|veröffentlich\w*|publish\w*/i],
  ["destructive", /löschen|überschreiben|entfernen|destroy|wipe|delete files/i],
  ["security_sensitive", /umgehen|exploit|malware|credential|captcha|security control/i]
];
const CONSTRAINT_PATTERNS = [
  ["budget", /(?:budget|maximal|höchstens|unter|bis zu)\s?[^,.\n]{0,60}/i],
  ["time", /(?:heute|morgen|bis\s+\d{1,2}[.:]\d{2}|innerhalb\s+von\s+\d+\s+(?:tagen|stunden)|deadline)[^,.\n]{0,60}/i],
  ["format", /(?:als|im)\s+(?:pdf|docx|xlsx|csv|json|tabelle|liste|stichpunkte)/i],
  ["platform", /(?:auf|für)\s+(?:iphone|ios|android|windows|mac|cloudflare|github|vercel)[^,.\n]{0,50}/i]
];
function unique(values) { return [...new Set(values)]; }
function cap(value, max) { return String(value || "").trim().slice(0, max); }
export function buildReasoningFrame(task) {
  const input = cap(task, 10000);
  const sentences = input.split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
  const constraints = [];
  for (const [type, pattern] of CONSTRAINT_PATTERNS) {
    const match = input.match(pattern);
    if (match) constraints.push({ type, text: cap(match[0], 120) });
  }
  const risks = RISK_PATTERNS.filter(([, pattern]) => pattern.test(input)).map(([type]) => type);
  const asksForResearch = /recherch|aktuell|neueste|quellen|vergleiche|finde|suche|research|latest|sources/i.test(input);
  const asksForBuild = /baue|entwickle|implement|code|erstelle|programm|build|create|implement/i.test(input);
  const asksForDecision = /soll ich|empfiehl|welche.*besser|entscheide|recommend|which.*best/i.test(input);
  const ambiguous = input.length < 18 || /\b(irgendwas|irgendwie|mach mal|das da|whatever|something)\b/i.test(input);
  const verification = [
    "Ziel und Anforderungen gegen die Nutzeranfrage abgleichen",
    "Fakten, Annahmen und offene Fragen getrennt kennzeichnen",
    "Widersprüche und fehlende Voraussetzungen prüfen",
    "Ergebnis auf Vollständigkeit und praktische Umsetzbarkeit prüfen"
  ];
  if (asksForResearch) verification.push("Quellen und Aktualität prüfen; keine nicht eingesehenen Quellen behaupten");
  if (asksForBuild) verification.push("Schnittstellen, Fehlerpfade und automatisierte Tests prüfen");
  if (risks.length) verification.push("Mögliche externe oder irreversible Auswirkungen vor Ausführung prüfen");
  return Object.freeze({
    version: "1.0",
    taskType: asksForBuild ? "build" : asksForResearch ? "research" : asksForDecision ? "decision" : "general",
    objectives: unique(sentences.slice(0, 5).map(x => cap(x, 220))),
    constraints,
    riskFlags: risks,
    riskLevel: risks.length ? "review_required" : "standard",
    ambiguity: ambiguous ? "possible" : "low",
    verificationChecklist: verification
  });
}
export function assessReasoningOutcome(frame, answer, reports = []) {
  const text = typeof answer === "string" ? answer.trim() : "";
  const issues = [];
  if (!text) issues.push("empty_answer");
  if (frame?.ambiguity === "possible") issues.push("task_may_need_clarification");
  if (frame?.riskLevel === "review_required") issues.push("external_impact_requires_human_review");
  if (frame?.taskType === "research" && !/https?:\/\//i.test(text) && !/keine (?:externe )?recherche|keine quellen|quellen liegen nicht/i.test(text)) issues.push("research_sources_not_detected");
  const completed = reports.filter(item => item && item.status === "completed").length;
  return { passed: issues.length === 0, issues, completedReports: completed, checklist: frame?.verificationChecklist || [] };
}
