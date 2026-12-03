import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Heart,
  Home,
  Inbox,
  LineChart,
  MessageCircle,
  PlusCircle,
  Settings,
  ShieldCheck,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { NavItem } from "@/lib/navigation";

const ICONS: Record<NavItem["icon"], LucideIcon> = {
  home: Home,
  students: GraduationCap,
  record: PlusCircle,
  reports: FileText,
  user: User,
  review: Inbox,
  assessment: ClipboardList,
  iep: ClipboardCheck,
  progress: LineChart,
  library: BookOpen,
  branches: Building2,
  staff: Users,
  schedule: CalendarDays,
  quality: ShieldCheck,
  finance: Wallet,
  settings: Settings,
  child: Heart,
  activity: Activity,
  messages: MessageCircle,
};

export function NavIcon({ name, className }: { name: NavItem["icon"]; className?: string }) {
  const Icon = ICONS[name] ?? BarChart3;
  return <Icon className={className} aria-hidden />;
}
