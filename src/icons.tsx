import { Code2, Globe, Infinity as Loop, Layers, Server, Workflow, type LucideIcon } from 'lucide-react'
import type { TopicId } from '../shared/types.ts'

export const TOPIC_ICONS: Record<TopicId, LucideIcon> = {
  arch: Layers,
  net: Globe,
  dev: Code2,
  devops: Loop,
  infra: Server,
  auto: Workflow,
}

export function TopicIcon({ topic, size = 20 }: { topic: TopicId; size?: number }) {
  const Icon = TOPIC_ICONS[topic]
  return <Icon size={size} strokeWidth={2.2} aria-hidden />
}
