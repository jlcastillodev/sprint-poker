import { Spade } from 'lucide-react';

type LogoSize = 'sm' | 'md' | 'lg';

const SIZES: Record<LogoSize, { box: string; icon: string; radius: string; back: string; mid: string }> = {
  sm: {
    box: 'h-8 w-8',
    icon: 'h-4 w-4',
    radius: 'rounded-lg',
    back: 'translate-x-1 translate-y-1',
    mid: 'translate-x-0.5 translate-y-0.5',
  },
  md: {
    box: 'h-14 w-14',
    icon: 'h-7 w-7',
    radius: 'rounded-2xl',
    back: 'translate-x-2.5 translate-y-2.5',
    mid: 'translate-x-1 translate-y-1',
  },
  lg: {
    box: 'h-16 w-16',
    icon: 'h-8 w-8',
    radius: 'rounded-2xl',
    back: 'translate-x-3 translate-y-3',
    mid: 'translate-x-1.5 translate-y-1.5',
  },
};

interface SprintPokerLogoProps {
  size?: LogoSize;
  className?: string;
}

export default function SprintPokerLogo({ size = 'md', className = '' }: SprintPokerLogoProps) {
  const { box, icon, radius, back, mid } = SIZES[size];

  return (
    <div className={`relative ${box} ${className}`}>
      <div className={`absolute inset-0 ${back} ${radius} bg-gradient-primary opacity-20`} />
      <div className={`absolute inset-0 ${mid} ${radius} bg-gradient-primary opacity-40`} />
      <div className={`relative flex ${box} items-center justify-center ${radius} bg-gradient-primary shadow-lg shadow-primary/30`}>
        <Spade className={`${icon} text-white`} fill="currentColor" />
      </div>
    </div>
  );
}
