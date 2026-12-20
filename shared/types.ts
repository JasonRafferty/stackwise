export const TOPICS = [
  { id: 'arch', name: 'System Architecture' },
  { id: 'net', name: 'Networking & DNS' },
  { id: 'dev', name: 'Development' },
  { id: 'devops', name: 'DevOps & CI/CD' },
  { id: 'infra', name: 'Infrastructure' },
  { id: 'auto', name: 'Software Automation' },
] as const

export type TopicId = (typeof TOPICS)[number]['id']
export type Difficulty = 1 | 2 | 3
export const DIFFICULTIES: Record<Difficulty, string> = { 1: 'Beginner', 2: 'Intermediate', 3: 'Senior' }

export interface Question {
  id: string
  topic: TopicId
  difficulty: Difficulty
  /** Role this knowledge belongs to, e.g. "SRE", "Network Engineer" */
  role: string
  q: string
  /** Short, simple model answer */
  answer: string
  /** Multiple-choice options; options[0] is always the correct one (shuffled on display) */
  options: [string, string, string, string]
  /** 1-2 sentence "why" shown after answering */
  explain: string
  /** How this relates to test automation / Playwright work */
  automation?: string
  /** Key into the hand-made diagram library */
  concept?: string
  source?: 'seed' | 'ai'
  /** 'scenario' = troubleshooting a real-life incident */
  kind?: 'scenario'
  /** Error message / logs shown with a scenario */
  log?: string
  /** Why each wrong option (options[1..3]) is wrong */
  whyWrong?: string[]
}

/** 0 = wrong, 1 = partly right, 2 = right */
export type Score = 0 | 1 | 2

export interface Attempt {
  id: string
  questionId: string
  ts: number
  score: Score
  mode: 'mc' | 'text'
  answer?: string
}

export interface Grade {
  score: Score
  feedback: string
  modelAnswer: string
  /** Scenarios only: a follow-up question, like an incident review */
  followUp?: string
}

export interface Explanation {
  questionId: string
  markdown: string
  mermaid?: string
  updatedAt: number
}
