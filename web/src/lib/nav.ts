import type { ComponentType } from 'react';
import {
  IconToday,
  IconChat,
  IconFood,
  IconWorkout,
  IconRun,
  IconProgress,
  IconProfile,
  IconSettings,
} from '../components/Icons';

export type NavItem = {
  to: string;
  label: string;
  Icon: ComponentType;
  primary?: boolean;
};

export const NAV_SECTIONS: Array<{ id: string; title: string; items: NavItem[] }> = [
  {
    id: 'daily',
    title: 'Daily',
    items: [
      { to: '/today', label: 'Today', Icon: IconToday },
      { to: '/chat', label: 'Coach', Icon: IconChat, primary: true },
    ],
  },
  {
    id: 'track',
    title: 'Track',
    items: [
      { to: '/food', label: 'Nutrition', Icon: IconFood },
      { to: '/workout', label: 'Training', Icon: IconWorkout },
      { to: '/running', label: 'Running', Icon: IconRun },
      { to: '/progress', label: 'Progress', Icon: IconProgress },
    ],
  },
  {
    id: 'you',
    title: 'You',
    items: [
      { to: '/profile', label: 'Profile', Icon: IconProfile },
      { to: '/settings', label: 'Settings', Icon: IconSettings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

export const MOBILE_NAV_ITEMS = [
  { to: '/today', label: 'Today', Icon: IconToday },
  { to: '/chat', label: 'Coach', Icon: IconChat },
  { to: '/food', label: 'Nutrition', Icon: IconFood },
  { to: '/workout', label: 'Training', Icon: IconWorkout },
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function getMobilePageTitle(pathname: string): string {
  const exact = ALL_NAV_ITEMS.find((item) => item.to === pathname);
  if (exact) return exact.label;

  const prefix = ALL_NAV_ITEMS.find(
    (item) => item.to !== '/today' && item.to !== '/chat' && matchesPrefix(pathname, item.to)
  );
  if (prefix) return prefix.label;

  if (pathname.startsWith('/food')) return 'Nutrition';
  if (pathname.startsWith('/workout')) return 'Training';

  return 'Apex';
}
