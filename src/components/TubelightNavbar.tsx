import type { LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { cn } from '../lib/utils';

export interface NavItem {
  name: string;
  url: string;
  icon: LucideIcon;
  id?: string;
}

interface NavBarProps {
  items: NavItem[];
  activeTab?: string;
  onSelectItem?: (item: NavItem) => void;
  layoutId?: string;
  compactMobile?: boolean;
  className?: string;
}

export const NavBar: React.FC<NavBarProps> = ({
  items,
  activeTab: controlledActiveTab,
  onSelectItem,
  layoutId = 'nexus-tubelight',
  compactMobile = false,
  className,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState<string>(
    items[0]?.name || ''
  );
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (controlledActiveTab !== undefined) {
      setInternalActiveTab(controlledActiveTab);
    }
  }, [controlledActiveTab]);

  const currentTab = controlledActiveTab ?? internalActiveTab;

  const handleClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    item: NavItem
  ) => {
    if (onSelectItem) {
      e.preventDefault();
      onSelectItem(item);
    }
    setInternalActiveTab(item.name);
  };

  return (
    <nav
      aria-label="Primary landing sections"
      className={cn(
        'inline-flex items-center gap-1 p-1 rounded-xl border border-[#FFFFFF]/14 bg-[#17152D]/82 backdrop-blur-md shadow-[0_10px_30px_-14px_rgba(8,7,20,0.75)]',
        className
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = currentTab === item.name;

        return (
          <a
            key={item.name}
            href={item.url}
            onClick={(e) => handleClick(e, item)}
            aria-current={isActive ? 'location' : undefined}
            aria-label={item.name}
            className={cn(
              'relative inline-flex items-center justify-center gap-2 rounded-lg text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7BC5C0]',
              compactMobile ? 'px-3 py-2' : 'px-3.5 py-1.5',
              isActive
                ? 'text-[#FFFFFF]'
                : 'text-[#C8C4E3] hover:text-[#FFFFFF]'
            )}
          >
            <Icon
              className={cn(
                'w-3.5 h-3.5 shrink-0 transition-colors duration-150',
                isActive ? 'text-[#7BC5C0]' : 'text-[#9793BC]'
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                compactMobile ? 'hidden sm:inline' : 'inline'
              )}
            >
              {item.name}
            </span>

            {isActive && (
              <motion.div
                layoutId={layoutId}
                transition={
                  reducedMotion
                    ? { duration: 0.01 }
                    : {
                        type: 'spring',
                        stiffness: 340,
                        damping: 30,
                      }
                }
                className="absolute inset-0 rounded-lg bg-linear-to-b from-[#FFFFFF]/12 via-[#7779C9]/14 to-[#4E9994]/10 border border-[#FFFFFF]/14 -z-10"
                aria-hidden="true"
              >
                {/* Restrained observatory tubelight filament & soft atmospheric glow */}
                <div className="absolute -top-px left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-linear-to-r from-[#7779C9] via-[#7BC5C0] to-[#4E9994]" />
                <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-10 h-3 rounded-full bg-[#7BC5C0]/25 blur-sm pointer-events-none" />
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-[#7779C9]/25 blur-xs pointer-events-none" />
              </motion.div>
            )}
          </a>
        );
      })}
    </nav>
  );
};
