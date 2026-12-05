import {
  Award,
  BookOpen,
  MessagesSquare,
  MoonStar,
  Radio,
  Store,
  Users,
  Video,
  type LucideProps,
} from "lucide-react";
import type { IconName } from "@/lib/config";

const MAP: Record<IconName, React.ComponentType<LucideProps>> = {
  book: BookOpen,
  store: Store,
  chat: MessagesSquare,
  video: Video,
  live: Radio,
  moon: MoonStar,
  users: Users,
  award: Award,
};

/** 统一风格的紫色线条图标 */
export function LineIcon({ name, className, ...rest }: { name: IconName } & LucideProps) {
  const C = MAP[name] ?? BookOpen;
  return <C strokeWidth={1.6} className={className} {...rest} />;
}

export const ICON_NAMES = Object.keys(MAP) as IconName[];
