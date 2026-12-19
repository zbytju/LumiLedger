import React from 'react';
import {
  ArrowLeftRight,
  Award,
  Baby,
  Banknote,
  BookHeart,
  BookOpen,
  Briefcase,
  Camera,
  Car,
  Cat,
  Coffee,
  CreditCard,
  Dumbbell,
  Film,
  Gamepad2,
  Gift,
  HeartPulse,
  Home,
  Landmark,
  MessageCircle,
  MoreHorizontal,
  Music,
  Plane,
  RotateCcw,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  TrendingUp,
  Utensils,
  Wallet,
  Wine,
  Zap,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; size?: number }>> = {
  Utensils,
  Coffee,
  Car,
  ShoppingBasket,
  ShoppingBag,
  Home,
  Gamepad2,
  HeartPulse,
  BookOpen,
  Gift,
  Cat,
  Plane,
  Smartphone,
  Dumbbell,
  Sparkles,
  MoreHorizontal,
  Briefcase,
  Award,
  TrendingUp,
  Zap,
  RotateCcw,
  Music,
  Camera,
  Film,
  Baby,
  Wine,
  Wallet,
  Landmark,
  Banknote,
  CreditCard,
  MessageCircle,
  BookHeart,
  ArrowLeftRight,
};

interface CategoryIconProps {
  icon: string;
  gradient?: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  icon,
  gradient,
  color = '#6366F1',
  size = 'md',
  className = '',
}) => {
  const IconComp = ICON_MAP[icon];
  const boxSizes = {
    xs: 'w-7 h-7 rounded-lg text-sm',
    sm: 'w-9 h-9 rounded-xl text-base',
    md: 'w-11 h-11 rounded-2xl text-lg',
    lg: 'w-13 h-13 rounded-2xl text-xl',
  };
  const iconSizes = { xs: 14, sm: 17, md: 20, lg: 24 };

  const bgStyle = gradient
    ? { background: gradient }
    : { background: `linear-gradient(135deg, ${color}, ${color}CC)` };

  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 text-white shadow-sm ${boxSizes[size]} ${className}`}
      style={bgStyle}
    >
      {IconComp ? (
        <IconComp size={iconSizes[size]} />
      ) : (
        <span className="leading-none select-none">{icon}</span>
      )}
    </div>
  );
};
